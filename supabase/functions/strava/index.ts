// Strava for Crease: connect (OAuth), sync recent runs/rides/swims into the diary, disconnect.
// Secrets (set by the owner in Supabase, never in code): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET.
import { createClient } from "jsr:@supabase/supabase-js@2";
const clean = (v?: string | null) => (v || "").replace(/["'\s]/g, "");
const CID = clean(Deno.env.get("STRAVA_CLIENT_ID")), SEC = clean(Deno.env.get("STRAVA_CLIENT_SECRET"));
const URL_ = Deno.env.get("SUPABASE_URL")!, SVC = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const REDIRECT = "https://creasecricket.app/app/?strava=1";
const CORS = { "Access-Control-Allow-Origin": "https://creasecricket.app", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
async function sign(s: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SEC + "crease-state"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s)));
  return Array.from(b.slice(0, 16)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const SPORT: Record<string, string> = { Run: "Run", TrailRun: "Trail run", VirtualRun: "Treadmill run", Ride: "Bike ride", VirtualRide: "Indoor bike", EBikeRide: "E-bike ride", Swim: "Swim", Walk: "Walk", Hike: "Hike", WeightTraining: "Gym", Workout: "Workout", Rowing: "Row", Yoga: "Yoga" };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const admin = createClient(URL_, SVC);
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "sign_in" }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "status");
    if (!CID || !SEC) return json({ error: "not_configured" }, 200);
    const link = async () => (await admin.from("strava_links").select("*").eq("user_id", user.id).maybeSingle()).data;
    if (action === "status") { const l = await link(); return json({ connected: !!l, name: l?.athlete_name || null, last_sync: l?.last_sync || null }); }
    if (action === "start") {
      const state = user.id + "." + (await sign(user.id));
      const u = `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(CID)}&response_type=code&redirect_uri=${encodeURIComponent(REDIRECT)}&approval_prompt=auto&scope=activity:read&state=${encodeURIComponent(state)}`;
      return json({ url: u });
    }
    const tokenCall = async (params: Record<string, string>) => {
      const r = await fetch("https://www.strava.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CID, client_secret: SEC, ...params }) });
      const j = await r.json(); if (!r.ok) throw new Error("strava_token " + r.status); return j;
    };
    const sync = async () => {
      let l = await link(); if (!l) return { added: 0 };
      if (l.expires_at < Date.now() / 1000 + 120) {
        const t = await tokenCall({ grant_type: "refresh_token", refresh_token: l.refresh_token });
        await admin.from("strava_links").update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }).eq("user_id", user.id);
        l = { ...l, access_token: t.access_token };
      }
      const since = Math.floor((l.last_sync ? new Date(l.last_sync).getTime() - 3 * 864e5 : Date.now() - 30 * 864e5) / 1000);
      const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${since}&per_page=60`, { headers: { Authorization: "Bearer " + l.access_token } });
      if (!r.ok) throw new Error("strava_activities " + r.status);
      const acts = (await r.json()) as any[];
      const ids = acts.map((a) => String(a.id));
      const { data: have } = await admin.from("sessions").select("extra").eq("user_id", user.id).in("extra->>strava_id", ids.length ? ids : ["-"]);
      const got = new Set((have || []).map((h: any) => h.extra?.strava_id));
      const rows = acts.filter((a) => !got.has(String(a.id))).map((a) => {
        const sport = SPORT[a.sport_type || a.type] || String(a.sport_type || a.type || "Activity"), km = a.distance ? Math.round(a.distance / 100) / 10 : 0;
        const mins = Math.max(1, Math.min(600, Math.round((a.moving_time || 0) / 60)));
        return { user_id: user.id, day: String(a.start_date_local || a.start_date).slice(0, 10), kind: sport === "Gym" ? "gym" : "other", minutes: mins,
          went_well: `${sport}${km ? ` ${km} km` : ""} · ${mins} min (from Strava)`.slice(0, 200),
          extra: { strava_id: String(a.id), src: "strava", sport, km, hr: a.average_heartrate ? Math.round(a.average_heartrate) : undefined } };
      });
      if (rows.length) { const { error } = await admin.from("sessions").insert(rows); if (error) throw new Error("insert " + error.message); }
      await admin.from("strava_links").update({ last_sync: new Date().toISOString() }).eq("user_id", user.id);
      return { added: rows.length };
    };
    if (action === "connect") {
      const [uid, sig] = String(body.state || "").split(".");
      if (uid !== user.id || sig !== (await sign(user.id))) return json({ error: "bad_state" }, 400);
      if (!/activity:read/.test(String(body.scope || "activity:read"))) return json({ error: "need_permission" }, 400);
      const t = await tokenCall({ code: String(body.code || ""), grant_type: "authorization_code" });
      await admin.from("strava_links").upsert({ user_id: user.id, athlete_id: t.athlete?.id || null, athlete_name: [t.athlete?.firstname, t.athlete?.lastname?.[0]].filter(Boolean).join(" ") || null, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at });
      return json({ connected: true, ...(await sync()) });
    }
    if (action === "sync") return json(await sync());
    if (action === "disconnect") {
      const l = await link();
      if (l) { await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { Authorization: "Bearer " + l.access_token } }).catch(() => {}); await admin.from("strava_links").delete().eq("user_id", user.id); }
      return json({ connected: false });
    }
    return json({ error: "unknown" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 120) }, 500); }
});
