// Crease push notifications.
//   GET  (any signed-in user)          -> { publicKey }
//   POST { mode: "test" } (signed in)  -> sends a test notification to that player's phones
//   POST { mode: "cron", kind }       -> daily job: kind "today" at 9am (today's training), kind "streak" at 7pm (streak about to end)
// Secrets (set by the project owner in Supabase > Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => { try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return Object.values(k)[0] as string; } catch { return ""; } })();
// Clean pasted keys: drop spaces, line breaks, quotes and "=" padding, and use URL-safe characters.
const clean = (k: string) => k.replace(/["'\s=]/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const PUB = clean(Deno.env.get("VAPID_PUBLIC_KEY") ?? ""), PRIV = clean(Deno.env.get("VAPID_PRIVATE_KEY") ?? "");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const GYM: Record<string, { name: string; w: Record<string, string> }> = {"faster":{"name":"Bowl faster","w":{"A":"Power legs","B":"Upper body and pop","C":"Bowler armour"}},"sixes":{"name":"Hit sixes","w":{"A":"Rotate and drive","B":"Base and grip","C":"Explosive"}},"durable":{"name":"Injury-proof","w":{"A":"Lower body armour","B":"Shoulders and trunk","C":"Move well"}},"fitness":{"name":"Fitness","w":{"A":"Speed between wickets","B":"Repeat sprints","C":"Engine"}},"aero":{"name":"Aerobic","w":{"A":"Steady run","B":"Mixed cardio","C":"Long intervals"}},"ana":{"name":"Anaerobic","w":{"A":"Flat-out sprints","B":"Repeat efforts","C":"Bowler's spell"}}};
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; prefs: Record<string, boolean> };
const admin = () => createClient(URL_, SERVICE, { auth: { persistSession: false } });

async function send(db: ReturnType<typeof admin>, subs: Sub[], msg: { title: string; body: string; url?: string; tag?: string }) {
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 6 * 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subs").delete().eq("id", s.id); // phone unsubscribed
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!PUB || !PRIV) return json({ error: "Notifications aren't set up yet (missing VAPID keys)." }, 503);
  try { webpush.setVapidDetails("mailto:hello@creasecricket.app", PUB, PRIV); }
  catch (e) { console.error(e); return json({ error: "The notification keys in Supabase look wrong. Make new keys and paste them again." }, 500); }
  if (req.method === "GET") return json({ publicKey: PUB });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => ({}));
  const db = admin();

  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Australia/Brisbane" }));
  const hour = now.getHours();
  const ds = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const day = ds(now), yest = ds(new Date(now.getTime() - 864e5));
  // Streak: days in a row with a check-in, session or workout (or a drill ticked today).
  const since = ds(new Date(now.getTime() - 400 * 864e5));
  async function streakOf(uid: string, drills: { done: string | null }[] = []) {
    const [c, se, w] = await Promise.all(["checkins", "sessions", "workouts"].map((t) => db.from(t).select("day").eq("user_id", uid).gte("day", since)));
    const days = new Set<string>([...(c.data ?? []), ...(se.data ?? []), ...(w.data ?? [])].map((r: { day: string }) => r.day));
    if (drills.some((d) => d.done === day)) days.add(day);
    const doneToday = days.has(day);
    let n = 0, d = new Date(now.getTime() - (doneToday ? 0 : 864e5));
    while (days.has(ds(d))) { n++; d = new Date(d.getTime() - 864e5); }
    return { n, doneToday };
  }
  type Prof = { id: string; gym_plan: string | null; drills: { name: string; done: string | null }[]; focus: { text: string; day: string; done: boolean }[] };
  async function todayMsg(p: Prof) {
    const lines: string[] = [];
    for (const f of (p.focus ?? []).filter((f) => f.day === day && !f.done).slice(0, 2)) lines.push(`Work on: ${f.text}`);
    const keys = String(p.gym_plan ?? "").split(",").filter((k) => GYM[k]);
    if (keys.length) {
      const { data: wo } = await db.from("workouts").select("day,plan,workout").eq("user_id", p.id).order("day", { ascending: false }).limit(10);
      const recent = (wo ?? []).some((w: { day: string }) => w.day === day || w.day === yest);
      if (!recent) {
        const rot: [string, string][] = []; for (const w of ["A", "B", "C"]) for (const k of keys) rot.push([k, w]);
        const last = (wo ?? []).find((w: { plan: string }) => keys.includes(w.plan)) as { plan: string; workout: string } | undefined;
        const i = last ? rot.findIndex(([k, w]) => k === last.plan && w === last.workout) : -1;
        const [nk, nw] = rot[(i + 1) % rot.length];
        lines.push(`Gym: ${GYM[nk].w[nw]} (${GYM[nk].name})`);
      }
    }
    const todo = (p.drills ?? []).filter((d) => d.done !== day);
    if (todo.length) lines.push(todo.length === 1 ? `Drill: ${todo[0].name}` : `Drills: ${todo[0].name} + ${todo.length - 1} more`);
    const k = await streakOf(p.id, p.drills ?? []);
    const sk = k.n < 2 ? "" : (k.doneToday ? `🔥 ${k.n}-day streak. Nice!` : `🔥 Keep your ${k.n}-day streak going`); if (sk) { lines.splice(2); lines.push(sk); }
    const msg = lines.length
      ? { title: "Today's training 🏏", body: lines.slice(0, 3).join("\n"), url: "/app/", tag: "today" }
      : { title: "Today's training 🏏", body: "Nothing planned. Rest up, or log a session and add a drill.", url: "/app/", tag: "today" };
    return msg;
  }

  if (body.mode === "test") {
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Sign in first." }, 401);
    const { data: subs } = await db.from("push_subs").select("*").eq("user_id", u.user.id);
    let msg = { title: "Crease", body: "Notifications are on. Nice! 🏏", url: "/app/", tag: "test" };
    if (body.kind === "today") { const { data: pr } = await db.from("profiles").select("id,gym_plan,drills,focus").eq("id", u.user.id).maybeSingle(); if (pr) msg = await todayMsg(pr as Prof); }
    const sent = await send(db, (subs ?? []) as Sub[], msg);
    return json({ sent });
  }

  if (body.mode === "coach") {
    // A coach just posted a squad message: notify the players in that squad (once, within 10 minutes of posting).
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Sign in first." }, 401);
    const { data: m } = await db.from("squad_messages").select("id,squad_id,coach_id,body,pushed,created_at").eq("id", String(body.message_id ?? "")).maybeSingle();
    if (!m || m.coach_id !== u.user.id) return json({ error: "Not your message." }, 403);
    if (m.pushed || Date.now() - new Date(m.created_at).getTime() > 10 * 60e3) return json({ sent: 0 });
    await db.from("squad_messages").update({ pushed: true }).eq("id", m.id);
    const [{ data: sq }, { data: coach }, { data: mem }] = await Promise.all([
      db.from("squads").select("name").eq("id", m.squad_id).maybeSingle(),
      db.from("profiles").select("name").eq("id", m.coach_id).maybeSingle(),
      db.from("squad_members").select("player_id").eq("squad_id", m.squad_id)]);
    const ids = (mem ?? []).map((r: { player_id: string }) => r.player_id);
    if (!ids.length) return json({ sent: 0 });
    const { data: subs } = await db.from("push_subs").select("*").in("user_id", ids);
    const who = String(coach?.name ?? "Your coach").trim().split(/\s+/)[0];
    const text = String(m.body).trim(), short = text.length > 160 ? text.slice(0, 157) + "…" : text;
    const sent = await send(db, ((subs ?? []) as Sub[]).filter((s) => s.prefs?.coach !== false), { title: `📣 Coach ${who} · ${sq?.name ?? "your squad"}`, body: short, url: "/app/", tag: "coach-" + m.squad_id });
    return json({ sent });
  }

  if (body.mode === "csnote") {
    // A coach saved a session note: notify the players in that session (only within 10 minutes of the note being saved).
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Sign in first." }, 401);
    const { data: x } = await db.from("coach_sessions").select("id,squad_id,coach_id,title,player_ids,coach_note,note_at").eq("id", String(body.session_id ?? "")).maybeSingle();
    if (!x || x.coach_id !== u.user.id) return json({ error: "Not your session." }, 403);
    if (!x.coach_note || !x.note_at || Date.now() - new Date(x.note_at).getTime() > 10 * 60e3) return json({ sent: 0 });
    let ids: string[] = (x.player_ids ?? []) as string[];
    if (!ids.length) { const { data: mem } = await db.from("squad_members").select("player_id").eq("squad_id", x.squad_id); ids = (mem ?? []).map((r: { player_id: string }) => r.player_id); }
    if (!ids.length) return json({ sent: 0 });
    const [{ data: coach }, { data: subs }] = await Promise.all([db.from("profiles").select("name").eq("id", x.coach_id).maybeSingle(), db.from("push_subs").select("*").in("user_id", ids)]);
    const who = String(coach?.name ?? "Your coach").trim().split(/\s+/)[0];
    const text = String(x.coach_note).trim(), short = text.length > 160 ? text.slice(0, 157) + "…" : text;
    const sent = await send(db, ((subs ?? []) as Sub[]).filter((s) => s.prefs?.coach !== false), { title: `📝 Coach ${who} · after ${String(x.title ?? "training").toLowerCase()}`, body: short, url: "/app/", tag: "csnote-" + x.id });
    return json({ sent });
  }

  if (body.mode === "cron") {
    const kind = body.kind === "streak" ? "streak" : "today";
    if (kind === "today" ? hour < 8 || hour > 11 : hour < 18 || hour > 21) return json({ error: "Not the right time." }, 400);
    // Run by a daily database job: kind "today" at 9am, kind "streak" at 7pm (Brisbane).
    // No secret needed: each kind only runs in its time window, and each phone gets each message at most once a day.
    const { data: all } = await db.from("push_subs").select("*");
    let sent = 0;
    // once a day per phone per kind
    const fresh = (s: Sub) => (s.prefs as Record<string, unknown>)?.["sent_" + kind] !== day;
    const mark = async (list: Sub[]) => { for (const s of list) await db.from("push_subs").update({ prefs: { ...s.prefs, ["sent_" + kind]: day } }).eq("id", s.id); };
    // 7pm: Duolingo-style nudge if a streak of 2+ days ends at midnight.
    if (kind === "streak") {
      const ss = ((all ?? []) as Sub[]).filter((s) => s.prefs?.streak !== false && fresh(s));
      await mark(ss);
      for (const uid of [...new Set(ss.map((s) => s.user_id))]) {
        const { data: pr } = await db.from("profiles").select("drills").eq("id", uid).maybeSingle();
        const k = await streakOf(uid, (pr?.drills ?? []) as { done: string | null }[]);
        if (k.n >= 2 && !k.doneToday) sent += await send(db, ss.filter((s) => s.user_id === uid), { title: `🔥 Your ${k.n}-day streak ends at midnight`, body: "A 30-second check-in keeps it alive. Don't let it go!", url: "/app/", tag: "streak" });
      }
      return json({ kind, sent });
    }
    const subs = ((all ?? []) as Sub[]).filter((s) => s.prefs?.today !== false && fresh(s));
    if (!subs.length) return json({ kind, sent });
    await mark(subs);
    const users = [...new Set(subs.map((s) => s.user_id))];
    const { data: profs } = await db.from("profiles").select("id,gym_plan,drills,focus").in("id", users);
    for (const p of (profs ?? []) as { id: string; gym_plan: string | null; drills: { name: string; done: string | null }[]; focus: { text: string; day: string; done: boolean }[] }[]) {
      const msg = await todayMsg(p);
      sent += await send(db, subs.filter((s) => s.user_id === p.id), msg);
    }
    return json({ kind, sent });
  }
  return json({ error: "Unknown request." }, 400);
});
