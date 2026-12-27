// One-off "Crease has been updated" email to existing users, from hello@creasecricket.app via Resend.
// Safe to call by anyone: it only sends while app_settings 'app_update' (set in the SQL editor by the
// project owner) says go, only to the emails listed there, and only once each (sent list kept there too).
// Shape of app_settings.value: {"go":true,"to":[{"email":"...","name":"..."}],"sent":["..."]}
import { createClient } from "jsr:@supabase/supabase-js@2";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") ?? "Hamish at Crease <hello@creasecricket.app>";
const REPLY_TO = Deno.env.get("REPLY_TO") ?? "";
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return String(k.default ?? Object.values(k)[0] ?? ""); } catch { return ""; }
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ITEMS = [
  "A one-minute setup, including how to put Crease on your home screen (iPhone, Samsung or Android)",
  "Logging a session is now one quick question at a time",
  "Personalised gym plans built around what you want to improve (Premium)",
  "Nets chase: set a target like \"10 off 6\" and play a real finish in the nets",
];
function build(name: string) {
  const hi = name ? `Hey ${name},` : "Hey,";
  const text = `${hi}

Hamish here, the 17-year-old quick from Brisbane who built Crease. You signed up a little while ago, so I wanted to let you know the app's had a big update over the holidays:

${ITEMS.map((i) => "- " + i).join("\n")}

Open it here: https://creasecricket.app/app/

One favour: reply and tell me what stopped you using it, or what you'd want it to do. I read every reply.

Cheers,
Hamish
Founder, Crease

You're getting this because you have a Crease account. Reply "unsubscribe" and I won't email you again.`;
  const html = `<div style="background:#000;padding:32px 16px;font-family:Inter,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#101413;border-radius:24px;padding:32px;color:#F2F5F3">
<p style="font-size:26px;font-weight:800;margin:0 0 24px;letter-spacing:-1px">crease<span style="color:#C8F031">.</span></p>
<p style="font-size:22px;font-weight:700;margin:0 0 16px">${esc(hi)}</p>
<p style="color:#C9D1CC;line-height:1.55">Hamish here, the 17-year-old quick from Brisbane who built Crease. You signed up a little while ago, so I wanted to let you know the app's had a big update over the holidays:</p>
<ul style="color:#F2F5F3;line-height:1.6;padding-left:20px">${ITEMS.map((i) => `<li style="margin:0 0 6px">${esc(i)}</li>`).join("")}</ul>
<p style="margin:24px 0"><a href="https://creasecricket.app/app/" style="background:#C8F031;color:#000;text-decoration:none;font-weight:800;padding:14px 24px;border-radius:999px;display:inline-block">Open Crease</a></p>
<p style="color:#C9D1CC;line-height:1.55">One favour: reply and tell me what stopped you using it, or what you'd want it to do. I read every reply.</p>
<p style="line-height:1.55">Cheers,<br>Hamish<br><span style="color:#9AA59F">Founder, Crease</span></p>
<p style="color:#9AA59F;font-size:12px;margin-top:28px">You're getting this because you have a Crease account. Reply "unsubscribe" and I won't email you again.</p>
</div></div>`;
  return { text, html };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { data: row } = await db.from("app_settings").select("value").eq("key", "app_update").maybeSingle();
  let cfg: { go?: boolean; to?: { email: string; name?: string }[]; sent?: string[] } = {};
  try { cfg = JSON.parse(String(row?.value ?? "{}")); } catch { /* */ }
  if (!cfg.go) return new Response(JSON.stringify({ sent: 0, reason: "not switched on" }), { status: 403, headers: cors });
  const sent = new Set((cfg.sent ?? []).map((e) => e.toLowerCase()));
  const out: string[] = [], failed: string[] = [];
  for (const r of cfg.to ?? []) {
    const email = String(r.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || sent.has(email)) continue;
    const { text, html } = build(String(r.name ?? "").trim().split(/\s+/)[0] ?? "");
    const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_EMAIL, to: [email], subject: "Crease just got a big update", text, html, ...(REPLY_TO ? { reply_to: REPLY_TO } : {}) }) });
    if (res.ok) { sent.add(email); out.push(email); } else { failed.push(email); console.error("Resend", res.status, await res.text()); }
  }
  cfg.sent = [...sent]; cfg.go = false; // switches itself off after each run
  await db.from("app_settings").upsert({ key: "app_update", value: JSON.stringify(cfg) });
  return new Response(JSON.stringify({ sent: out.length, to: out, failed }), { headers: { ...cors, "Content-Type": "application/json" } });
});
