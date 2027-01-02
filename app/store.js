// Crease app data layer: Supabase when config.js has keys and the library loads,
// otherwise a demo saved in this browser only.
window.Store = (() => {
  const cfg = window.CREASE_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  // Give up on a stuck request instead of letting it hang (and block the next ones) when the signal is bad.
  const patient = (url, o = {}) => {
    if (o.signal || !/\/(rest|auth)\/v1\//.test(String(url.url || url))) return fetch(url, o);
    const c = new AbortController(), t = setTimeout(() => c.abort(), !o.method || o.method === "GET" ? 9000 : 15000);
    return fetch(url, { ...o, signal: c.signal }).finally(() => clearTimeout(t));
  };
  const sb = live ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { global: { fetch: patient } }) : null;
  const LS = "crease-app-demo";
  const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } };
  const save = (d) => { try { localStorage.setItem(LS, JSON.stringify(d)); } catch (e) {} };
  const localDay = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const demo = () => { const d = load() || { user: null, profile: null, checkins: [], sessions: [] }; d.workouts = d.workouts || []; return d; };
  const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  const fail = (error) => { if (error) throw error; };

  // ---------- auth ----------
  async function user() {
    if (!live) return demo().user;
    const { data } = await sb.auth.getSession();
    return data.session ? data.session.user : null;
  }
  async function signUp(email, password, meta) {
    if (!live) { const d = demo(); d.user = { id: "demo", email, user_metadata: meta || {} }; save(d); return { confirmed: true }; }
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: meta || {} } });
    // Email already has an account: Supabase either errors, or returns a user with no identities.
    if (error && /already (registered|exists)|user_already_exists/i.test(error.message || "")) return { exists: true };
    fail(error);
    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return { exists: true };
    return { confirmed: !!data.session };
  }
  async function verifyCode(email, token) {
    const { error } = await sb.auth.verifyOtp({ email, token, type: "signup" }); fail(error);
  }
  async function resendCode(email) {
    const { error } = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: location.origin + location.pathname } }); fail(error);
  }
  async function signIn(email, password) {
    if (!live) { const d = demo(); d.user = { id: "demo", email }; save(d); return; }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    fail(error);
  }
  async function resetPassword(email) {
    if (!live) return;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + "#reset" });
    fail(error);
  }
  async function setPassword(password) {
    if (!live) return;
    const { error } = await sb.auth.updateUser({ password });
    fail(error);
  }
  async function signOut() {
    if (!live) { const d = demo(); d.user = null; save(d); return; }
    await sb.auth.signOut();
  }
  function onAuth(fn) { if (live) sb.auth.onAuthStateChange((ev) => fn(ev)); }

  // ---------- profile ----------
  async function getProfile(id) {
    if (!live) return demo().profile;
    const { data, error } = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
    fail(error); return data;
  }
  async function saveProfile(id, p) {
    const row = { id, name: p.name, role: p.role === "coach" ? "coach" : "player", club: p.club || null, skill: p.skill || null, weekly_overs_target: p.weekly_overs_target ?? null };
    if (!live) { const d = demo(); d.profile = { ...d.profile, ...row }; save(d); return; }
    const { error } = await sb.from("profiles").upsert(row); fail(error);
  }
  // Terms and privacy consent (with a parent or guardian's OK for under-18s).
  async function saveConsent(id, c) {
    const row = { agreed_at: new Date().toISOString(), agreed_version: c.version, under18: !!c.under18, guardian_ok: c.under18 ? !!c.guardian : null };
    if (!live) { const d = demo(); d.profile = { ...(d.profile || {}), ...row }; save(d); return row; }
    const { error } = await sb.from("profiles").update(row).eq("id", id); fail(error); return row;
  }

  // ---------- check-ins ----------
  async function checkins(since) {
    if (!live) return demo().checkins.filter((c) => c.day >= since).sort((a, b) => b.day.localeCompare(a.day));
    const { data, error } = await sb.from("checkins").select("day,sleep_hours,soreness,energy,mood,readiness").gte("day", since).order("day", { ascending: false });
    fail(error); return data || [];
  }
  async function saveCheckin(id, c) {
    const row = { user_id: id, ...c };
    if (!live) { const d = demo(); d.checkins = d.checkins.filter((x) => x.day !== c.day); d.checkins.push(row); save(d); return; }
    const { error } = await sb.from("checkins").upsert(row); fail(error);
  }

  // ---------- sessions (diary) ----------
  async function sessions(since) {
    if (!live) return demo().sessions.filter((s) => s.day >= since).sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
    const q = (cols) => sb.from("sessions").select(cols).gte("day", since).order("day", { ascending: false }).order("created_at", { ascending: false }).limit(500);
    let { data, error } = await q("id,day,kind,minutes,overs,effort,went_well,work_on,extra,created_at,logged_by");
    if (error && /logged_by/.test(error.message || "")) ({ data, error } = await q("id,day,kind,minutes,overs,effort,went_well,work_on,extra,created_at"));
    if (error && /extra/.test(error.message || "")) ({ data, error } = await q("id,day,kind,minutes,overs,effort,went_well,work_on,created_at"));
    fail(error); return data || [];
  }
  async function addSession(s) {
    if (!live) { const d = demo(); d.sessions.push({ id: uid(), created_at: new Date().toISOString(), ...s }); save(d); return; }
    const { error } = await sb.from("sessions").insert(s); fail(error);
  }
  async function updateSession(id, s) {
    if (!live) { const d = demo(); d.sessions = d.sessions.map((x) => (x.id === id ? { ...x, ...s } : x)); save(d); return; }
    const { error } = await sb.from("sessions").update(s).eq("id", id); fail(error);
  }
  async function deleteSession(id) {
    if (!live) { const d = demo(); d.sessions = d.sessions.filter((s) => s.id !== id); save(d); return; }
    const { error } = await sb.from("sessions").delete().eq("id", id); fail(error);
  }
  // ---------- gym ----------
  async function workouts(since) {
    if (!live) return demo().workouts.filter((w) => w.day >= since).sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
    const { data, error } = await sb.from("workouts").select("id,day,plan,workout,sets,created_at").gte("day", since)
      .order("day", { ascending: false }).order("created_at", { ascending: false }).limit(300);
    if (error && /workouts/.test(error.message || "")) return [];
    fail(error); return data || [];
  }
  async function addWorkout(w) {
    if (!live) { const d = demo(); d.workouts.push({ id: uid(), created_at: new Date().toISOString(), ...w }); save(d); return; }
    const { error } = await sb.from("workouts").insert(w); fail(error);
  }
  async function deleteWorkout(id) {
    if (!live) { const d = demo(); d.workouts = d.workouts.filter((w) => w.id !== id); save(d); return; }
    const { error } = await sb.from("workouts").delete().eq("id", id); fail(error);
  }
  async function setPlan(id, plan) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, gym_plan: plan }; save(d); return; }
    const { error } = await sb.from("profiles").update({ gym_plan: plan }).eq("id", id); fail(error);
  }

  async function saveDrills(id, list) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, drills: list }; save(d); return; }
    const { error } = await sb.from("profiles").update({ drills: list }).eq("id", id); fail(error);
  }
  async function saveGoals(id, list) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, goals: list }; save(d); return; }
    const { error } = await sb.from("profiles").update({ goals: list }).eq("id", id); fail(error);
  }
  async function saveFocus(id, list) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, focus: list }; save(d); return; }
    const { error } = await sb.from("profiles").update({ focus: list }).eq("id", id); fail(error);
  }
  async function leaderboard(scope, metric) {
    if (!live) { const d = demo(); const v = metric === "speed" ? d.profile && d.profile.speed_pb : metric === "speedweek" ? (d.speeds || []).reduce((a, x) => Math.max(a, x.kmh), 0) : metric === "streak" ? 9 : (d.sessions || []).length; return d.profile && d.profile.leaderboard && v ? [{ pos: 1, name: (d.profile.name || "You").split(" ")[0], value: v, me: true }] : []; }
    const { data, error } = await sb.rpc("leaderboard", { p_scope: scope, p_metric: metric }); fail(error); return data || [];
  }
  async function setLeaderboard(id, on) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, leaderboard: on }; save(d); return; }
    const { error } = await sb.from("profiles").update({ leaderboard: on }).eq("id", id); fail(error);
  }
  async function countPitch(id, n) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, pitch_used: n }; save(d); return; }
    const { error } = await sb.from("profiles").update({ pitch_used: n }).eq("id", id); fail(error);
  }
  async function countSpeed(id, n) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, speed_used: n }; save(d); return; }
    const { error } = await sb.from("profiles").update({ speed_used: n }).eq("id", id); fail(error);
  }
  async function saveSpeedPb(id, kmh) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, speed_pb: kmh }; save(d); return; }
    const { error } = await sb.from("profiles").update({ speed_pb: kmh }).eq("id", id); fail(error);
  }
  async function countAnalysis(id, n) {
    if (!live) { const d = demo(); d.profile = { ...d.profile, analyses_used: n }; save(d); return; }
    const { error } = await sb.from("profiles").update({ analyses_used: n }).eq("id", id); fail(error);
  }
  // Family plan: the payer adds up to 4 players by email (see supabase/family.sql).
  async function premiumSource() { if (!live) return null; const { data, error } = await sb.rpc("premium_source"); if (error && /fetch|network|load failed|timeout|abort/i.test(error.message || "")) throw error; if (error) return null; return data; }
  // Throws "They already have N overs…" when that day and type is already logged; again = true adds it anyway.
  async function coachLog(player, day, overs, kind, again) {
    if (!live) { const d = demo(); const have = d.sessions.filter((s) => s.user_id === player && s.day === day && s.kind === kind).reduce((n, s) => n + (Number(s.overs) || 0), 0);
      if (overs > 0 && have > 0 && !again) throw new Error(`They already have ${have} overs logged for that day`);
      d.sessions.push({ id: uid(), created_at: new Date().toISOString(), user_id: player, day, kind, overs, logged_by: "coach" }); save(d); return; }
    const { error } = await sb.rpc("coach_log_overs", { p_player: player, p_day: day, p_overs: overs, p_kind: kind, ...(again ? { p_again: true } : {}) }); fail(error);
  }
  async function claimReferral(code) { if (!live) { const d = demo(); d.ref = code; save(d); return true; } const { data, error } = await sb.rpc("claim_referral", { p_code: code }); fail(error); return !!data; }
  async function myFamily() { if (!live) return null; const { data, error } = await sb.rpc("my_family"); if (error) return null; return data; }
  async function addFamily(email) { const { data, error } = await sb.rpc("add_family_member", { p_email: email }); fail(error); return data; }
  async function removeFamily(email) { const { data, error } = await sb.rpc("remove_family_member", { p_email: email }); fail(error); return data; }
  // Admins and founding members get everything free.
  // Any paid plan, gift or trial. Also notes when the only thing they have is Pro (see supabase/pro_access.sql).
  let proFlag = false;
  const proOnly = () => proFlag;
  async function unlimited() {
    if (!live) { const t = demo().plan || ""; proFlag = t === "pro"; return t === "pro" || t === "premium"; }
    const [{ data, error }, pro] = await Promise.all([sb.rpc("has_premium"), sb.rpc("is_pro_only")]);
    proFlag = !pro.error && pro.data === true;
    if (error && /fetch|network|load failed|timeout|abort/i.test(error.message || "")) throw error;
    if (error) return isAdmin();
    return !!data;
  }
  async function isAdmin() {
    if (!live) return false;
    const { data, error } = await sb.rpc("is_admin"); if (error) return false; return !!data;
  }

  // ---------- squads (coach accounts) ----------
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); fail(error); return data; };
  const dq = () => { const d = demo(); d.squads = d.squads || []; return d; };
  async function coachSquads() {
    if (!live) return dq().squads;
    let { data, error } = await sb.from("squads").select("id,name,code,plan,created_at").order("created_at");
    if (error && /plan/.test(error.message || "")) ({ data, error } = await sb.from("squads").select("id,name,code,created_at").order("created_at"));
    if (error && /squads/.test(error.message || "")) return [];
    fail(error); return data || [];
  }
  async function createSquad(name) {
    if (!live) { const d = dq(); const sq = { id: uid(), name, code: Math.random().toString(36).slice(2, 8).toUpperCase(), created_at: new Date().toISOString() }; d.squads.push(sq); save(d); return sq; }
    return rpc("create_squad", { p_name: name });
  }
  async function saveSquadPlan(id, plan) {
    if (!live) { const d = dq(); d.squads = d.squads.map((q) => (q.id === id ? { ...q, plan } : q)); d.joined = (d.joined || []).map((q) => q); save(d); return; }
    const { error } = await sb.from("squads").update({ plan }).eq("id", id); fail(error);
  }
  // Team sheets (coach picks the team + batting order, then a scorecard). Squad members can read them.
  async function teamMatches(squadId) {
    if (!live) return (dq().tm || []).filter((m) => !squadId || m.squad_id === squadId).sort((a, b) => (a.day < b.day ? 1 : -1));
    let q = sb.from("squad_matches").select("id,squad_id,day,opponent,lineup,card,result,created_at").order("day", { ascending: false }).limit(40);
    if (squadId) q = q.eq("squad_id", squadId);
    const { data, error } = await q; if (error && /squad_matches/.test(error.message || "")) return []; fail(error); return data || [];
  }
  async function saveTeamMatch(row, newId) {
    if (!live) { const d = dq(); d.tm = d.tm || []; if (row.id) d.tm = d.tm.map((m) => (m.id === row.id ? { ...m, ...row } : m)); else d.tm.push({ ...row, id: uid(), created_at: new Date().toISOString() }); save(d); return; }
    const { id, ...rest } = row;
    const { error } = id ? await sb.from("squad_matches").update(rest).eq("id", id) : await sb.from("squad_matches").insert(newId ? { ...rest, id: newId } : rest); fail(error);
  }
  async function deleteTeamMatch(id) {
    if (!live) { const d = dq(); d.tm = (d.tm || []).filter((m) => m.id !== id); save(d); return; }
    const { error } = await sb.from("squad_matches").delete().eq("id", id); fail(error);
  }
  async function deleteSquad(id) {
    if (!live) { const d = dq(); d.squads = d.squads.filter((x) => x.id !== id); save(d); return; }
    const { error } = await sb.from("squads").delete().eq("id", id); fail(error);
  }
  async function squadOverview(id) {
    if (!live) return [{ player_id: "p1", name: "Sample player", skill: "fast bowler", target: 25, overs7: 28, overs28: 60, sessions7: 4, last_day: new Date().toLocaleDateString("en-CA") }];
    return (await rpc("squad_overview", { p_squad: id })) || [];
  }
  async function removeMember(squadId, playerId) {
    if (!live) return;
    const { error } = await sb.from("squad_members").delete().eq("squad_id", squadId).eq("player_id", playerId); fail(error);
  }
  async function squadMessages(ids) {
    if (!live) return dq().messages || [];
    if (!ids.length) return [];
    const { data, error } = await sb.from("squad_messages").select("id,squad_id,body,created_at").in("squad_id", ids).order("created_at", { ascending: false }).limit(30);
    if (error && /squad_messages/.test(error.message || "")) return [];
    fail(error); return data || [];
  }
  async function postMessage(squadId, body) {
    if (!live) { const d = dq(); d.messages = [{ id: uid(), squad_id: squadId, body, created_at: new Date().toISOString() }].concat(d.messages || []); save(d); return; }
    const { data, error } = await sb.from("squad_messages").insert({ squad_id: squadId, body }).select("id").single(); fail(error);
    try { await sb.functions.invoke("push", { body: { mode: "coach", message_id: data.id } }); } catch (e) { /* message is saved even if the notification fails */ }
  }
  async function deleteMessage(id) {
    if (!live) { const d = dq(); d.messages = (d.messages || []).filter((m) => m.id !== id); save(d); return; }
    const { error } = await sb.from("squad_messages").delete().eq("id", id); fail(error);
  }
  // Coach sessions (squad or one-on-one) + player feedback after them.
  async function coachSessions(fromIso) {
    if (!live) return (dq().cs || []).slice().sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1));
    const { data, error } = await sb.from("coach_sessions").select("id,squad_id,coach_id,starts_at,minutes,title,player_ids,coach_note,note_at").gte("starts_at", fromIso).order("starts_at").limit(120);
    if (error && /coach_sessions/.test(error.message || "")) return []; fail(error); return data || [];
  }
  async function saveCoachSession(row) {
    if (!live) { const d = dq(); d.cs = d.cs || []; if (row.id) d.cs = d.cs.map((x) => (x.id === row.id ? { ...x, ...row } : x)); else d.cs.push({ player_ids: [], ...row, id: uid() }); save(d); return; }
    const { id, ...rest } = row;
    const { error } = id ? await sb.from("coach_sessions").update(rest).eq("id", id) : await sb.from("coach_sessions").insert(rest); fail(error);
  }
  // Tell the players in a coach session that the coach wrote a note (best effort).
  async function pushSessionNote(id) {
    if (!live) return;
    try { await sb.functions.invoke("push", { body: { mode: "csnote", session_id: id } }); } catch (e) { /* the note is saved even if the notification fails */ }
  }
  async function deleteCoachSession(id) {
    if (!live) { const d = dq(); d.cs = (d.cs || []).filter((x) => x.id !== id); save(d); return; }
    const { error } = await sb.from("coach_sessions").delete().eq("id", id); fail(error);
  }
  async function sessionFeedback(ids) {
    if (!live) return (dq().sf || []).filter((f) => ids.includes(f.session_id));
    if (!ids.length) return [];
    const { data, error } = await sb.from("session_feedback").select("session_id,player_id,feel,effort,sore,created_at").in("session_id", ids);
    if (error && /session_feedback/.test(error.message || "")) return []; fail(error); return data || [];
  }
  async function saveFeedback(row) {
    if (!live) { const d = dq(); d.sf = (d.sf || []).filter((f) => !(f.session_id === row.session_id && f.player_id === "demo")).concat([{ ...row, player_id: "demo" }]); save(d); return; }
    const { error } = await sb.from("session_feedback").upsert(row, { onConflict: "session_id,player_id" }); fail(error);
  }
  async function mySquads() {
    if (!live) return dq().joined || [];
    const { data, error } = await sb.rpc("my_squads");
    if (error && /my_squads/.test(error.message || "")) return [];
    fail(error); return data || [];
  }
  async function joinSquad(code) {
    if (!live) { const d = dq(); d.joined = (d.joined || []).concat([{ squad_id: uid(), squad: "Demo squad", coach: "Coach", joined_at: new Date().toISOString() }]); save(d); return { squad: "Demo squad", coach: "Coach" }; }
    return rpc("join_squad", { p_code: code });
  }
  async function leaveSquad(squadId, playerId) {
    if (!live) { const d = dq(); d.joined = (d.joined || []).filter((x) => x.squad_id !== squadId); save(d); return; }
    const { error } = await sb.from("squad_members").delete().eq("squad_id", squadId).eq("player_id", playerId); fail(error);
  }

  // Speed log and analysis history (private to the player)
  async function logSpeed(kmh, source, more) {
    if (!live) { const d = demo(); d.speeds = (d.speeds || []).concat({ day: localDay(), kmh, source }); save(d); return; }
    const { error } = await sb.from("speeds").insert({ day: localDay(), kmh, source, ...more }); fail(error);
  }
  async function deleteSpeed(id) {
    if (!live) { const d = demo(); d.speeds = (d.speeds || []).filter((x, i) => (x.id || "d" + i) !== id); save(d); return; }
    const { error } = await sb.from("speeds").delete().eq("id", id); fail(error);
  }
  async function speeds(since) {
    if (!live) return (demo().speeds || []).map((x, i) => ({ id: x.id || "d" + i, ...x })).filter((x) => x.day >= since);
    const { data, error } = await sb.from("speeds").select("id,day,kmh,source").gte("day", since).order("day", { ascending: false }).limit(200); fail(error); return data || [];
  }
  async function logAnalysis(mode, style, data, more) {
    if (!live) { const d = demo(); d.analyses = (d.analyses || []).concat({ day: localDay(), mode, style, data, created_at: new Date().toISOString() }); save(d); return; }
    const { error } = await sb.from("analyses").insert({ day: localDay(), mode, style, data, ...more }); fail(error);
  }
  async function analyses(since) {
    if (!live) return (demo().analyses || []).filter((x) => x.day >= since).reverse();
    const { data, error } = await sb.from("analyses").select("day,mode,style,data,created_at").gte("day", since).order("created_at", { ascending: false }).limit(100); fail(error); return data || [];
  }
  // Push notifications
  async function pushKey() {
    if (!live) throw new Error("Notifications need a real account.");
    const { data, error } = await sb.functions.invoke("push", { method: "GET" }); if (error) throw error; if (!data || !data.publicKey) throw new Error((data && data.error) || "Notifications aren't set up yet."); return data.publicKey;
  }
  async function savePushSub(sub, prefs) {
    const j = sub.toJSON(); const row = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth };
    if (prefs) row.prefs = prefs;
    const { error } = await sb.from("push_subs").upsert(row, { onConflict: "endpoint" }); fail(error);
  }
  async function pushPrefs(endpoint, prefs) { const { error } = await sb.from("push_subs").update({ prefs }).eq("endpoint", endpoint); fail(error); }
  async function getPushSub(endpoint) { const { data, error } = await sb.from("push_subs").select("prefs").eq("endpoint", endpoint).maybeSingle(); fail(error); return data; }
  async function deletePushSub(endpoint) { const { error } = await sb.from("push_subs").delete().eq("endpoint", endpoint); fail(error); }
  // Strava: everything goes through the server function, which holds the tokens.
  async function strava(action, extra = {}) {
    if (!live) return { error: "demo" };
    const { data, error } = await sb.functions.invoke("strava", { body: { action, ...extra } });
    if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (x) {} throw new Error(m || error.message || "strava"); }
    return data || {};
  }
  // Parent view: one private link per player. The link shows workload only (see supabase/parent.sql).
  const newToken = () => { const b = new Uint8Array(24); crypto.getRandomValues(b); return Array.from(b, (x) => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join(""); };
  async function parentLink() {
    if (!live) return demo().parentToken || null;
    const { data, error } = await sb.from("parent_links").select("token").maybeSingle();
    if (error && /parent_links/.test(error.message || "")) return null; fail(error); return data ? data.token : null;
  }
  async function makeParentLink() {
    const token = newToken();
    if (!live) { const d = demo(); d.parentToken = token; save(d); return token; }
    const { error } = await sb.from("parent_links").upsert({ user_id: (await sb.auth.getUser()).data.user.id, token }); fail(error); return token;
  }
  async function deleteParentLink() {
    if (!live) { const d = demo(); delete d.parentToken; save(d); return; }
    const { error } = await sb.from("parent_links").delete().not("user_id", "is", null); fail(error);
  }
  async function parentView(token) {
    if (!live) { const d = demo(); if (!d.parentToken || d.parentToken !== token) return null; const p = d.profile || {};
      const since = new Date(Date.now() - 41 * 864e5).toLocaleDateString("en-CA");
      return { name: String(p.name || "").split(" ")[0], club: p.club, skill: p.skill, target: p.weekly_overs_target, speed_pb: p.speed_pb,
        sessions: (d.sessions || []).filter((s) => s.day >= since).map((s) => ({ day: s.day, kind: s.kind, overs: s.overs, minutes: s.minutes, effort: s.effort, sore: s.extra && s.extra.sore, feel: s.extra && (s.extra.feel || s.extra.mood), sport: s.extra && s.extra.sport, km: s.extra && s.extra.km })),
        gym: (d.workouts || []).map((w) => ({ day: w.day })),
        messages: ((dq().messages) || []).slice(0, 10).map((m) => ({ squad: ((dq().squads || []).find((q) => q.id === m.squad_id) || {}).name || "Your squad", coach: "Coach", body: m.body, at: m.created_at })) }; }
    const { data, error } = await sb.rpc("parent_view", { p_token: token }); fail(error); return data;
  }
  async function testPush(kind) { const { data, error } = await sb.functions.invoke("push", { body: { mode: "test", kind } }); if (error) throw error; return data; }
  async function deleteAll(id) {
    if (!live) { save({ user: demo().user, profile: null, checkins: [], sessions: [] }); return; }
    for (const t of ["sessions", "checkins", "workouts", "speeds", "analyses", "push_subs"]) { const { error } = await sb.from(t).delete().eq("user_id", id); fail(error); }
    { const { error } = await sb.from("parent_links").delete().eq("user_id", id); if (error && !/parent_links/.test(error.message || "")) fail(error); }
    const { error } = await sb.from("profiles").delete().eq("id", id); fail(error);
  }

  return { live, claimReferral, proOnly, coachLog, premiumSource, myFamily, addFamily, removeFamily, saveConsent, parentLink, makeParentLink, deleteParentLink, parentView, user, signUp, verifyCode, resendCode, signIn, resetPassword, setPassword, signOut, onAuth, getProfile, saveProfile, checkins, saveCheckin, sessions, addSession, updateSession, deleteSession, deleteAll, workouts, addWorkout, deleteWorkout, setPlan, unlimited, countAnalysis, saveSpeedPb, countSpeed, countPitch, leaderboard, setLeaderboard, logSpeed, speeds, deleteSpeed, logAnalysis, analyses, pushKey, savePushSub, pushPrefs, getPushSub, deletePushSub, testPush, saveDrills, saveFocus, saveGoals, isAdmin, squadMessages, postMessage, deleteMessage, saveSquadPlan, strava, teamMatches, saveTeamMatch, deleteTeamMatch, coachSquads, createSquad, deleteSquad, squadOverview, removeMember, mySquads, joinSquad, leaveSquad, coachSessions, saveCoachSession, pushSessionNote, deleteCoachSession, sessionFeedback, saveFeedback };
})();
