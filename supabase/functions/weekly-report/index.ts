// Emails Hamish a weekly Crease report every Sunday 6pm Brisbane (cron in weekly_report.sql).
// Only ever emails NOTIFY_EMAIL, at most once every 6 days, so calling it by hand is harmless.
// Named players: 18+ only, and only those who turned on the leaderboard. Secrets: RESEND_API_KEY.
import { createClient } from "jsr:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") ?? "Crease <hello@creasecricket.app>";
const NOTIFY_EMAIL = Deno.env.get("NOTIFY_EMAIL") ?? "hamishneil62@gmail.com";
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return String(k.default ?? Object.values(k)[0] ?? ""); } catch { return ""; }
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const short = (n: string) => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || "Player"; };

Deno.serve(async (req) => {
  const force = new URL(req.url).searchParams.get("force") === "1" && req.headers.get("authorization") === `Bearer ${serverKey()}`;
  const { data: last } = await db.from("app_settings").select("value").eq("key", "weekly_report_sent").maybeSingle();
  if (!force && last && Date.now() - Date.parse(last.value) < 6 * 864e5) return new Response("already sent this week", { status: 200 });
  const { data: r, error } = await db.rpc("weekly_report");
  if (error || !r) return new Response("report failed: " + (error?.message ?? "no data"), { status: 500 });

  const money = (c: number) => "A$" + (Number(c || 0) / 100).toFixed(2);
  const stat = (v: unknown, l: string) => `<td style="padding:10px;background:#181E1C;border-radius:14px;text-align:center"><div style="font-size:26px;font-weight:800;color:#C8F031">${esc(v)}</div><div style="font-size:12px;color:#9AA59F">${esc(l)}</div></td>`;
  const fast = (r.fastest ?? []) as { name: string; club: string; email: string; kmh: number; speed_pb: number }[];
  const overs = (r.most_overs ?? []) as { name: string; club: string; overs: number }[];
  const fastRows = fast.length ? fast.map((p, i) => `<tr><td style="padding:6px 0">${i + 1}. <b>${esc(short(p.name))}</b>${p.club ? ` <span style="color:#9AA59F">${esc(p.club)}</span>` : ""}</td><td style="text-align:right;font-weight:800;color:#C8F031">${esc(p.kmh)} km/h</td></tr><tr><td colspan="2" style="font-size:12px;color:#9AA59F;padding-bottom:6px">${esc(p.email)}${p.speed_pb && p.kmh >= p.speed_pb ? " · new PB" : ""}</td></tr>`).join("") : `<tr><td style="color:#9AA59F">No speed checks from 18+ leaderboard players this week.</td></tr>`;
  const overRows = overs.length ? overs.map((p, i) => `<tr><td style="padding:6px 0">${i + 1}. <b>${esc(short(p.name))}</b>${p.club ? ` <span style="color:#9AA59F">${esc(p.club)}</span>` : ""}</td><td style="text-align:right;font-weight:800">${esc(p.overs)} overs</td></tr>`).join("") : `<tr><td style="color:#9AA59F">No overs logged by 18+ leaderboard players this week.</td></tr>`;

  const html = `<div style="background:#000;padding:28px 14px;font-family:Inter,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#101413;border-radius:24px;padding:28px;color:#F2F5F3">
<p style="font-size:24px;font-weight:800;margin:0 0 4px">crease<span style="color:#C8F031">.</span> weekly</p><p style="color:#9AA59F;margin:0 0 20px">The last 7 days</p>
<table style="width:100%;border-spacing:8px"><tr>${stat(r.visitors, "site visitors")}${stat(r.new_users, "new users")}${stat(r.sales, "sales · " + money(r.revenue_cents))}</tr>
<tr>${stat(r.active, "players active")}${stat(r.sessions, "sessions logged")}${stat(r.speed_checks, "speed checks")}</tr></table>
<h3 style="margin:22px 0 6px">⚡ Fastest bowlers this week</h3><table style="width:100%">${fastRows}</table>
<h3 style="margin:22px 0 6px">🏏 Most overs this week</h3><table style="width:100%">${overRows}</table>
<p style="font-size:13px;color:#9AA59F;line-height:1.5;margin-top:22px">Named lists only show players who are 18 or over and have turned on the leaderboard. Want to use someone's clip in an ad? Email them and ask first. Crease never uploads their videos, so they'd need to send it to you. ${esc(r.users)} users in total.</p>
</div></div>`;
  const text = `Crease weekly: ${r.visitors} visitors, ${r.new_users} new users, ${r.sales} sales (${money(r.revenue_cents)}), ${r.active} players active, ${r.sessions} sessions, ${r.speed_checks} speed checks.\nFastest (18+, leaderboard on): ${fast.map((p) => `${short(p.name)} ${p.kmh} km/h (${p.email})`).join("; ") || "none"}.`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [NOTIFY_EMAIL], subject: `Crease weekly: ${r.visitors} visitors, ${r.sales} sales, fastest ${fast[0] ? fast[0].kmh + " km/h" : "—"}`, html, text }),
  });
  if (!res.ok) return new Response("send failed: " + (await res.text()), { status: 502 });
  await db.from("app_settings").upsert({ key: "weekly_report_sent", value: new Date().toISOString() });
  return new Response("sent", { status: 200 });
});
