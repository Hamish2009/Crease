// Stripe -> Crease. Records every paid checkout in public.purchases (shown on the admin Sales tab),
// marks refunds, and switches Premium on for buyers who paid from inside the app (client_reference_id = user id).
// Needs one secret: STRIPE_WEBHOOK_SECRET (the whsec_... signing secret from the Stripe webhook). Deploy with JWT verification OFF.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return String(k.default ?? Object.values(k)[0] ?? ""); } catch { return ""; }
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());

async function verify(raw: string, header: string): Promise<boolean> {
  if (!SECRET || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t); const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].every((c, i) => c === hex[i]));
}

// Prices (AUD cents, before any code): Premium 1999/mo or 14900/yr, Pro 999/mo or 7900/yr, Family 24900/yr (up to 4 players), Club 40000 one-off.
function planOf(sub: number, mode: string): [string, string] {
  if (sub === 1999) return ["premium", "monthly"]; if (sub === 14900) return ["premium", "yearly"];
  if (sub === 999) return ["pro", "monthly"]; if (sub === 7900) return ["pro", "yearly"];
  if (sub === 24900) return ["family", "yearly"];
  if (sub === 40000) return ["club", "one-off"];
  return ["other", mode === "subscription" ? "subscription" : "one-off"];
}
// After a new paid checkout: tell the buyer where the app is and how Premium switches on (best effort, never blocks).
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") ?? "Hamish at Crease <hello@creasecricket.app>";
const NOTIFY_EMAIL = Deno.env.get("NOTIFY_EMAIL") ?? "hamishneil62@gmail.com";
async function sendMail(to: string, subject: string, text: string, html?: string) {
  if (!RESEND_API_KEY) return;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, text, ...(html ? { html } : {}) }) });
    if (!r.ok) console.error("Resend error", r.status, await r.text());
  } catch (e) { console.error("Resend failed", e); }
}
function unlockedEmail(email: string, plan: string, name: string | null) {
  const P = plan === "pro" ? "Pro" : plan === "family" ? "Family" : "Premium", hi = name ? `Hi ${name.split(" ")[0]},` : "Hi,";
  const url = "https://creasecricket.app/app/";
  const text = `${hi}

Thanks for buying Crease ${P}. You're all set.

To use it:
1. Open ${url} on your phone.
2. Sign in, or create your account, with this email: ${email}
3. ${P} switches on by itself as soon as you're signed in.

Tip: add Crease to your home screen so it opens like an app (Share, then Add to Home Screen on iPhone).

${plan === "family" ? "Family plan: once you're signed in, go to Me, then Family plan, and add up to 4 players' emails. Each of them gets Premium as soon as they sign in with that email." : "If you paid for your son or daughter, they should sign in with this same email, or just reply and tell me the email they use and I'll switch it over."}

Any trouble, reply to this email and I'll sort it.

Hamish
Crease`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">
<p>${hi}</p><p>Thanks for buying <b>Crease ${P}</b>. You're all set.</p>
<p><b>To use it:</b></p><ol><li>Open <a href="${url}">creasecricket.app/app</a> on your phone.</li>
<li>Sign in, or create your account, with this email: <b>${email}</b></li><li>${P} switches on by itself as soon as you're signed in.</li></ol>
<p><a href="${url}" style="display:inline-block;background:#C8F031;color:#111;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:999px">Open Crease</a></p>
<p style="color:#555;font-size:14px">Tip: add Crease to your home screen so it opens like an app (Share, then Add to Home Screen on iPhone).</p>
<p>${plan === "family" ? "<b>Family plan:</b> once you're signed in, go to <b>Me</b>, then <b>Family plan</b>, and add up to 4 players' emails. Each of them gets Premium as soon as they sign in with that email." : "If you paid for your son or daughter, they should sign in with this same email, or just reply and tell me the email they use and I'll switch it over."}</p>
<p>Any trouble, reply to this email and I'll sort it.</p><p>Hamish<br>Crease</p></div>`;
  return { text, html };
}
const esc = (v: unknown) => String(v ?? "").replace(/[<>&]/g, "");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const raw = await req.text();
  if (!(await verify(raw, req.headers.get("stripe-signature") ?? ""))) return new Response("bad signature", { status: 400 });
  const ev = JSON.parse(raw), o = ev.data?.object ?? {};
  try {
    if (ev.type === "checkout.session.completed" && o.payment_status !== "unpaid") {
      const [plan, billing] = planOf(Number(o.amount_subtotal ?? 0), String(o.mode ?? ""));
      const uid = uuid.test(String(o.client_reference_id ?? "")) ? String(o.client_reference_id) : null;
      const row = { id: o.id, created_at: new Date((o.created ?? Date.now() / 1000) * 1000).toISOString(),
        email: o.customer_details?.email ?? o.customer_email ?? null, name: o.customer_details?.name ?? null,
        plan, billing, amount_cents: Number(o.amount_total ?? 0), discount_cents: Number(o.total_details?.amount_discount ?? 0),
        currency: String(o.currency ?? "aud"), user_id: null as string | null, payment_intent: o.payment_intent ?? null,
        subscription: o.subscription ? String(o.subscription) : null,
        subscription_status: o.mode === "subscription" ? "active" : null };
      if (uid) { const { data } = await db.from("profiles").select("id").eq("id", uid).maybeSingle(); if (data) row.user_id = uid; }
      // Bought from the website after opening an ambassador's link (the site adds ref-CODE to the checkout link).
      const ref = /^ref-([A-Z0-9]{3,20})$/.exec(String(o.client_reference_id ?? ""))?.[1] ?? null;
      const { data: seen } = await db.from("purchases").select("id").eq("id", o.id).maybeSingle();
      const { error } = await db.from("purchases").upsert(row, { onConflict: "id" }); if (error) throw error;
      if (ref) { const { error: re } = await db.from("purchases").update({ ref_code: ref }).eq("id", o.id); if (re) console.error("ref_code not saved", re); } // never lose a sale over this
      if (!seen && row.email && (plan === "premium" || plan === "pro" || plan === "family")) {
        const m = unlockedEmail(esc(row.email), plan, row.name ? esc(row.name) : null);
        await sendMail(row.email, `You're in: how to open Crease ${plan === "pro" ? "Pro" : plan === "family" ? "Family" : "Premium"}`, m.text, m.html);
      }
      if (!seen) await sendMail(NOTIFY_EMAIL, `New Crease sale: ${plan} ${billing}, A$${(row.amount_cents / 100).toFixed(2)}`,
        `${row.name ?? "Someone"} (${row.email ?? "no email"}) just bought ${plan} ${billing} for A$${(row.amount_cents / 100).toFixed(2)}.`);
    } else if ((ev.type === "customer.subscription.created" || ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") && o.id) {
      const status = ev.type === "customer.subscription.deleted" ? "canceled" : String(o.status ?? "unknown");
      const { error } = await db.from("purchases").update({ subscription_status: status }).eq("subscription", String(o.id));
      if (error) throw error;
      if (status === "canceled") { const { error: ce } = await db.from("purchases").update({ canceled_at: new Date((o.ended_at ?? o.canceled_at ?? Date.now() / 1000) * 1000).toISOString() }).eq("subscription", String(o.id)); if (ce) console.error("canceled_at not saved", ce); }
    } else if (ev.type === "charge.refunded" && o.refunded === true) { // full refunds only: a partial refund keeps their plan on
      if (o.payment_intent) { const { error } = await db.from("purchases").update({ status: "refunded" }).eq("payment_intent", o.payment_intent); if (error) throw error; }
      // Monthly and yearly checkouts come without a payment id, so find the first payment by email, amount and time.
      const email = String(o.billing_details?.email ?? o.receipt_email ?? "").trim().toLowerCase(), paid = Number(o.created ?? 0) * 1000;
      if (email && paid) {
        const { data, error } = await db.from("purchases").select("id,email,created_at").eq("amount_cents", Number(o.amount ?? 0)).is("payment_intent", null).not("subscription", "is", null);
        if (error) throw error;
        const hit = (data ?? []).filter((p) => String(p.email ?? "").toLowerCase() === email && Math.abs(Date.parse(p.created_at) - paid) < 864e5)
          .sort((a, b) => Math.abs(Date.parse(a.created_at) - paid) - Math.abs(Date.parse(b.created_at) - paid))[0];
        if (hit) { const { error: he } = await db.from("purchases").update({ status: "refunded" }).eq("id", hit.id); if (he) throw he; }
      }
    }
  } catch (e) { console.error(e); return new Response("error", { status: 500 }); }
  return new Response("ok");
});
