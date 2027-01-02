// Sends the Crease welcome email the moment someone joins the waitlist.
// Triggered by a Supabase Database Webhook on INSERT into public.waitlist (see README).
// Needs one secret: RESEND_API_KEY. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are built in.
// No shared password needed: it only emails someone who is really on the waitlist,
// joined in the last 15 minutes and hasn't been welcomed yet (welcomed_at, see email.sql).
import { createClient } from "jsr:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") ?? "Hamish at Crease <hello@creasecricket.app>";
const REPLY_TO = Deno.env.get("REPLY_TO") ?? "";
// Hamish asked (19 Dec 2026) for an email every time someone joins the waitlist.
const NOTIFY_EMAIL = Deno.env.get("NOTIFY_EMAIL") ?? "hamishneil62@gmail.com";
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return String(k.default ?? Object.values(k)[0] ?? ""); } catch { return ""; }
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());

const LINES: Record<string, string> = {
  player: "Crease films your batting and bowling, shows you exactly what to fix, and tracks your bowling load so you stay off the injury list.",
  parent: "Crease gives you a private link to see how much your child is bowling and whether they're at risk of overdoing it, plus notes from their coach.",
  coach: "Crease shows you how much each of your bowlers is bowling, flags anyone doing too much, and lets you message your whole squad.",
  club: "Crease helps your coaches keep an eye on how much their young bowlers are bowling, message their squads, and give junior parents their own view. Ask me about a founding-club deal for your club.",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function build(role: string) {
  const line = LINES[role] ?? LINES.player;
  const text = `Hey,

Thanks for joining the Crease waitlist. You're one of our founding members.

${line}

What you get as a founding member:
- 20% off Pro or Premium for your first year
- Early access before anyone else
- Joining is free, no card needed

One quick favour: reply and tell me the one thing you'd most want Crease to fix in your game. I read every reply.

Cheers,
Hamish
Founder, Crease

You're getting this because you joined the Crease waitlist. Reply "unsubscribe" and I'll take you off the list.`;

  const html = `<div style="background:#000;padding:32px 16px;font-family:Inter,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#101413;border-radius:24px;padding:32px;color:#F2F5F3">
<p style="font-size:26px;font-weight:800;margin:0 0 24px;letter-spacing:-1px">crease<span style="color:#C8F031">.</span></p>
<p style="font-size:22px;font-weight:700;margin:0 0 16px">You're in. Your founding spot is held.</p>
<p style="color:#C9D1CC;line-height:1.55">${esc(line)}</p>
<div style="background:#C8F031;color:#000;border-radius:18px;padding:18px 20px;margin:20px 0">
<p style="margin:0 0 6px;font-weight:800">What you get as a founding member</p>
<p style="margin:0;line-height:1.6"><b>20% off Pro or Premium for your first year</b><br>Early access before anyone else<br>Joining is free, no card needed</p>
</div>
<p style="color:#C9D1CC;line-height:1.55">One quick favour: reply and tell me the one thing you'd most want Crease to fix in your game. I read every reply.</p>
<p style="line-height:1.55">Cheers,<br>Hamish<br><span style="color:#9AA59F">Founder, Crease</span></p>
<p style="color:#9AA59F;font-size:12px;margin-top:28px">You're getting this because you joined the Crease waitlist. Reply "unsubscribe" and you'll be taken off the list.</p>
</div></div>`;
  return { text, html };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let payload: { type?: string; table?: string; record?: { id?: string } };
  try { payload = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
  const id = payload.record?.id;
  if (payload.type !== "INSERT" || payload.table !== "waitlist" || !id) return new Response("Ignored", { status: 200 });

  // Claim the row: only a real, fresh, not-yet-welcomed sign-up gets an email, and only once.
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: row, error } = await db.from("waitlist").update({ welcomed_at: new Date().toISOString() })
    .eq("id", id).is("welcomed_at", null).gte("created_at", since).select("email,role").maybeSingle();
  if (error) { console.error("DB error", error); return new Response("DB error", { status: 500 }); }
  if (!row) return new Response("Ignored", { status: 200 });
  const email = String(row.email).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return new Response("Bad email", { status: 200 });

  const { text, html } = build(String(row.role ?? "player"));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: [email],
      subject: "You're in: your Crease founding spot is held",
      text,
      html,
      ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
    }),
  });
  if (!res.ok) {
    console.error("Resend error", res.status, await res.text());
    await db.from("waitlist").update({ welcomed_at: null }).eq("id", id); // allow a retry
    return new Response("Email failed", { status: 502 });
  }
  // Tell Hamish someone joined (best effort: a failure here never blocks the welcome).
  try {
    const { count } = await db.from("waitlist").select("id", { count: "exact", head: true });
    const role = String(row.role ?? "player");
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [NOTIFY_EMAIL],
        subject: `New Crease sign-up (${role}): ${count ?? "?"} on the waitlist`,
        text: `Someone just joined the Crease waitlist.\n\nEmail: ${email}\nThey said they're a: ${role}\nWaitlist total: ${count ?? "?"}\n\nThey've been sent the welcome email. Reply to them yourself within the hour if you can.`,
      }),
    });
  } catch (e) { console.error("Notify failed", e); }
  return new Response("Sent", { status: 200 });
});
