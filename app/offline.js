// Offline logging. Sits on top of store.js:
//  - keeps a copy of your own data on this phone, so the app opens and shows it with no signal
//  - if a log can't be sent, saves it here and sends it, in order, when the internet is back
// Every new log gets its own id before it's first sent, so sending it twice can never count it twice.
window.Offline = (() => {
  const raw = { ...window.Store }, cfg = window.CREASE_CONFIG || {};
  const broken = !!(cfg.supabaseUrl && !raw.live); // real app, but the sign-in library didn't load
  if (!raw.live) return { broken, down: () => broken, took: () => false, pending: () => 0, problems: () => [], flush: async () => {} };
  const READ_MS = 6000, WRITE_MS = 7000, SEND_MS = 15000, DOWN_MS = 15000;
  const TOKEN = "sb-" + new URL(cfg.supabaseUrl).hostname.split(".")[0] + "-auth-token";
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const newId = () => crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  const day = () => new Date().toLocaleDateString("en-CA");
  const addDay = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
  // The signed-in account as saved on this phone. Supabase removes it on sign-out.
  const savedUser = () => { const t = get(TOKEN, null); return (t && t.user) || null; };
  const me = () => (savedUser() || {}).id || null;

  // ---------- is the internet working? ----------
  let downUntil = 0, justSaved = false, pro = null;
  const down = () => navigator.onLine === false || Date.now() < downUntil;
  const markDown = () => { const was = down(); downUntil = Date.now() + DOWN_MS; if (!was) emit({}); };
  const markUp = () => { if (downUntil) { downUntil = 0; emit({}); } };
  const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(new Error("timeout")), ms)))]).finally(() => clearTimeout(t)); };
  // A real "no" from the database has a code. Anything else (no signal, timeout, server hiccup, expired sign-in) is worth trying again.
  const temporary = (e) => { const c = String((e && e.code) || ""); return !/^(PGRST\d{3}|[0-9A-Z]{5})$/.test(c) || /^(08|53|57|58|XX)/.test(c) || /^PGRST(00\d|30[0-3])$/.test(c); };
  const emit = (detail) => window.dispatchEvent(new CustomEvent("crease-sync", { detail }));

  // ---------- what's stored on this phone ----------
  const CK = (u) => "crease-off-cache-" + u, QK = (u) => "crease-off-queue-" + u, PK = (u) => "crease-off-problems-" + u;
  const queue = () => get(QK(me()), []), problems = () => get(PK(me()), []);
  // Losing a log is the one thing that must never happen quietly: make room, or tell them.
  const keep = (k, v) => { try { put(k, v); } catch (e) { localStorage.removeItem(CK(me())); try { put(k, v); } catch (x) { throw new Error("Your phone's storage is full, so this couldn't be saved. Free up some space and try again."); } } };
  const setQueue = (q) => keep(QK(me()), q), setProblems = (p) => keep(PK(me()), p);
  const cacheGet = (k) => get(CK(me()), {})[k];
  const cachePut = (k, v) => { const u = me(); if (!u) return; const c = get(CK(u), {}); c[k] = { at: Date.now(), ...v }; try { put(CK(u), c); } catch (e) { /* the copy is a bonus */ } };
  const dropCopies = (but) => { for (const k of Object.keys(localStorage)) if (k.startsWith("crease-off-cache-") && k !== but) localStorage.removeItem(k); };

  // ---------- lay unsent logs over what the server last said ----------
  const PROFILE = { setPlan: "gym_plan", saveDrills: "drills", saveGoals: "goals", saveFocus: "focus", countPitch: "pitch_used", countSpeed: "speed_used", saveSpeedPb: "speed_pb", countAnalysis: "analyses_used" };
  const byNew = (a, b) => String(b.day).localeCompare(String(a.day)) || String(b.created_at || "").localeCompare(String(a.created_at || ""));
  const upsert = (rows, row, same) => { const i = rows.findIndex(same); return i < 0 ? [row, ...rows] : rows.map((r, n) => (n === i ? { ...r, ...row } : r)); };
  function lay(key, v, op, mark) {
    const [x, y, z] = op.a, name = key.split(":")[0], tag = mark ? { _off: true } : {};
    if (name === "profile") return PROFILE[op.n] && v ? { ...v, [PROFILE[op.n]]: y } : v;
    if (name === "checkins" && op.n === "saveCheckin") return upsert(v, y, (r) => r.day === y.day);
    if (name === "sessions") return op.n === "addSession" ? upsert(v, { ...x, ...tag }, (r) => r.id === x.id) : op.n === "updateSession" ? v.map((r) => (r.id === x ? { ...r, ...y, ...tag } : r)) : op.n === "deleteSession" ? v.filter((r) => r.id !== x) : v;
    if (name === "workouts") return op.n === "addWorkout" ? upsert(v, x, (r) => r.id === x.id) : op.n === "deleteWorkout" ? v.filter((r) => r.id !== x) : v;
    if (name === "speeds") return op.n === "logSpeed" ? upsert(v, { kmh: x, source: y, ...z }, (r) => r.id === z.id) : op.n === "deleteSpeed" ? v.filter((r) => r.id !== x) : v;
    if (name === "analyses" && op.n === "logAnalysis") { const m = op.a[3]; return upsert(v, { mode: x, style: y, data: z, ...m }, (r) => r.created_at === m.created_at); }
    if (name === "feedback" && op.n === "saveFeedback") return upsert(v, { ...x, player_id: me() }, (r) => r.session_id === x.session_id && r.player_id === me());
    if (name === "team") { const k = key.split(":")[1];
      if (op.n === "saveTeamMatch") { const id = x.id || y; return v.some((r) => r.id === id) ? v.map((r) => (r.id === id ? { ...r, ...x, id } : r)) : x.squad_id && (!k || k === x.squad_id) ? [{ ...x, id, created_at: op.at }, ...v] : v; }
      return op.n === "deleteTeamMatch" ? v.filter((r) => r.id !== x) : v; }
    if (name === "overview" && op.n === "coachLog" && mark) { const [pid, d, overs] = op.a; return v.map((p) => p.player_id !== pid ? p : { ...p,
      overs7: (Number(p.overs7) || 0) + (d > addDay(-7) ? overs : 0), overs28: (Number(p.overs28) || 0) + (d > addDay(-28) ? overs : 0), sessions7: (Number(p.sessions7) || 0) + (d > addDay(-7) ? 1 : 0), last_day: !p.last_day || d > p.last_day ? d : p.last_day }); }
    return v;
  }
  const layAll = (key, v) => { // logs waiting on an answer still show in the diary, but not on a coach's totals
    for (const p of problems()) if (p.op.n === "addSession") v = lay(key, v, p.op, true);
    for (const op of queue()) v = lay(key, v, op, true);
    return v;
  };

  // ---------- reading ----------
  const offlineError = () => new Error("Failed to fetch: you're offline");
  async function read(key, fetcher, { save = (v) => ({ v }), load = (c) => c.v, view = (v) => v } = {}) {
    if (!down()) {
      try { const v = await limit(fetcher(), READ_MS); markUp(); cachePut(key, save(v, cacheGet(key))); return view(layAll(key, v)); }
      catch (e) { if (!temporary(e)) throw e; markDown(); }
    }
    const c = cacheGet(key);
    if (!c) { const mine = key.startsWith("team") ? layAll(key, []) : []; if (mine.length) return view(mine); throw offlineError(); } // never loaded here: at least show what you just made
    return view(layAll(key, load(c)));
  }
  // Day lists: a short fetch only replaces the days it covers, so the longer history stays.
  const dayList = (key, fn) => (since) => read(key, () => fn(since), {
    save: (v, old) => old && old.since < since ? { v: [...v, ...old.v.filter((r) => r.day < since)], since: old.since } : { v, since },
    view: (v) => v.filter((r) => r.day >= since).sort(byNew) });

  // ---------- writing ----------
  const send = (op) => {
    const a = op.a.slice();
    if (op.n === "coachLog" && op.tried && a[4]) a[4] = false; // not sure the first try got through: let the server check for a double
    return raw[op.n](...a).catch((e) => { if (e && e.code === "23505" && /_pkey/.test(e.message || "")) return; throw e; }); // already arrived
  };
  const settle = (op) => { const c = get(CK(me()), {}); for (const k of Object.keys(c)) if (c[k] && c[k].v && k !== "premium" && k !== "unlimited") { try { c[k].v = lay(k, c[k].v, op, k.startsWith("overview")); } catch (e) {} } try { put(CK(me()), c); } catch (e) {} };
  function enqueue(op) {
    let q = queue(); const [x, y] = op.a, mine = (o) => o.n === "addSession" && o.a[0].id === x;
    if (op.n === "updateSession" || op.n === "deleteSession") {
      const stuck = problems().find((p) => mine(p.op));
      if (stuck) { setProblems(problems().filter((p) => p !== stuck && p.op.k !== stuck.op.k)); if (op.n === "deleteSession") return; q.push({ ...stuck.op, tried: false, ok: true, a: [{ ...stuck.op.a[0], ...y }] }); return setQueue(q); }
      const add = q.find((o) => mine(o) && !o.tried);
      if (add) { if (op.n === "deleteSession") q = q.filter((o) => o !== add && !(o.n === "updateSession" && o.a[0] === x)); else add.a[0] = { ...add.a[0], ...y }; return setQueue(q); }
    }
    if (op.n === "deleteWorkout") { const add = q.find((o) => o.n === "addWorkout" && o.a[0].id === x && !o.tried); if (add) return setQueue(q.filter((o) => o !== add)); }
    if (op.n === "deleteSpeed") { const add = q.find((o) => o.n === "logSpeed" && o.a[2].id === x && !o.tried); if (add) return setQueue(q.filter((o) => o !== add)); }
    if (PROFILE[op.n]) q = q.filter((o) => o.n !== op.n || o.tried);
    if (op.n === "saveCheckin") q = q.filter((o) => !(o.n === op.n && o.a[1].day === y.day && !o.tried));
    setQueue([...q, op]);
  }
  const write = (n, prep = (a) => a) => async (...args) => {
    if (!me()) throw new Error("You're signed out. Sign in again to save this.");
    const op = { k: newId(), n, at: new Date().toISOString(), tried: false }; op.a = prep(args, op);
    if (!queue().length && !down()) {
      try { await limit(send(op), WRITE_MS); markUp(); settle(op); return; }
      catch (e) { if (!temporary(e)) throw e; op.tried = true; markDown(); }
    }
    enqueue(op); justSaved = Date.now(); emit({});
    if (!down()) { await limit(flush(), WRITE_MS).catch(() => {}); if (!queue().some((o) => o.k === op.k)) justSaved = false; }
  };
  const withId = (a, op) => [{ id: newId(), created_at: op.at, ...a[0] }, ...a.slice(1)];

  // ---------- sending what's waiting ----------
  const QUIET = ["countPitch", "countSpeed", "countAnalysis", "logAnalysis"];
  let running = null;
  function flush() { return running || (running = (navigator.locks ? navigator.locks.request("crease-off-send", { ifAvailable: true }, (l) => (l ? run() : 0)) : run()).finally(() => { running = null; })); }
  async function run() {
    const u = me(); if (!u || navigator.onLine === false || !queue().length) return 0;
    let sent = 0;
    try {
      const real = await limit(raw.user(), SEND_MS).catch(() => null); // never send as the wrong person, or signed out
      if (!real || real.id !== u) { markDown(); return 0; }
      while (me() === u && queue().length) {
        const op = queue()[0], drop = () => setQueue(queue().filter((o) => o.k !== op.k));
        const stop = (why, had) => { if (!QUIET.includes(op.n)) setProblems([...problems(), { op: { ...op, tried: false }, why, had }]); drop(); };
        try {
          if (op.n === "addSession" && !op.ok && Number(op.a[0].overs) > 0 && ["nets", "match"].includes(op.a[0].kind)) { // did the coach log this one while we were offline?
            const s = op.a[0], there = await limit(raw.sessions(s.day), SEND_MS), had = !there.some((r) => r.id === s.id) && there.find((r) => r.id !== s.id && r.day === s.day && r.kind === s.kind && r.logged_by && r.logged_by !== u && Number(r.overs) > 0);
            if (had) { stop("coach", { id: had.id, overs: Number(had.overs) }); continue; }
          }
          const wasTried = op.tried; setQueue(queue().map((o) => (o.k === op.k ? { ...o, tried: true } : o)));
          await limit(send({ ...op, tried: wasTried }), SEND_MS); settle(op); drop(); sent++; markUp();
        } catch (e) { if (temporary(e)) { markDown(); break; } stop(e.message || "It couldn't be saved."); }
      }
    } finally { emit({ sent, done: !queue().length }); }
    return sent;
  }
  // What to do with a log that needs an answer: "send" it as it is, "merge" it into the coach's entry, or "drop" it.
  async function resolve(k, how) {
    const p = problems().find((x) => x.op.k === k); if (!p) return;
    const op = { ...p.op, ok: true, tried: false };
    if (how === "merge" && p.had) { const { id, created_at, ...row } = op.a[0]; op.n = "updateSession"; op.a = [p.had.id, { ...row, logged_by: null }]; }
    if (how === "send" && op.n === "coachLog") op.a = [...op.a.slice(0, 4), true];
    if (how !== "drop") setQueue([...queue(), op]);
    setProblems(problems().filter((x) => x.op.k !== k)); emit({});
    await flush();
  }

  Object.assign(window.Store, {
    async user() {
      if (!down()) { const u = await limit(raw.user(), READ_MS).catch(() => null); if (u) { dropCopies(CK(u.id)); return u; } if (savedUser()) markDown(); }
      return savedUser(); // still signed in, just can't check in with the server right now
    },
    getProfile: (id) => read("profile", () => raw.getProfile(id)),
    checkins: dayList("checkins", (s) => raw.checkins(s)), sessions: dayList("sessions", (s) => raw.sessions(s)), workouts: dayList("workouts", (s) => raw.workouts(s)),
    speeds: dayList("speeds", (s) => raw.speeds(s)), analyses: dayList("analyses", (s) => raw.analyses(s)),
    coachSquads: () => read("squads", () => raw.coachSquads()), mySquads: () => read("joined", () => raw.mySquads()),
    squadOverview: (id) => read("overview:" + id, () => raw.squadOverview(id)), squadMessages: (ids) => read("messages", () => raw.squadMessages(ids)),
    coachSessions: (from) => read("coachsessions", () => raw.coachSessions(from)), sessionFeedback: (ids) => read("feedback", () => raw.sessionFeedback(ids)),
    teamMatches: (id) => read("team:" + (id || ""), () => raw.teamMatches(id)),
    premiumSource: () => read("premium", () => raw.premiumSource()),
    async unlimited() {
      const fresh = (c) => c && Date.now() - c.at < 7 * 864e5;
      if (!down()) try { const u = await limit(raw.unlimited(), READ_MS); pro = null; cachePut("unlimited", { v: u, pro: raw.proOnly() }); return u; } catch (e) { if (!temporary(e)) throw e; markDown(); }
      const c = cacheGet("unlimited"); if (!fresh(c)) throw offlineError(); pro = c.pro; return c.v;
    },
    proOnly: () => (pro === null ? raw.proOnly() : pro),
    saveCheckin: write("saveCheckin"), addSession: write("addSession", withId), updateSession: write("updateSession"), deleteSession: write("deleteSession"),
    addWorkout: write("addWorkout", withId), deleteWorkout: write("deleteWorkout"),
    logSpeed: write("logSpeed", (a, op) => [a[0], a[1], { id: newId(), day: day(), created_at: op.at }]), deleteSpeed: write("deleteSpeed"),
    logAnalysis: write("logAnalysis", (a, op) => [a[0], a[1], a[2], { id: newId(), day: day(), created_at: op.at }]),
    saveFeedback: write("saveFeedback"), coachLog: write("coachLog"),
    saveTeamMatch: write("saveTeamMatch", (a) => [a[0], a[0].id ? null : newId()]), deleteTeamMatch: write("deleteTeamMatch"),
    ...Object.fromEntries(Object.keys(PROFILE).map((n) => [n, write(n)])),
    async signOut() { if (down()) throw new Error("You need internet to sign out."); await raw.signOut(); if (savedUser()) throw new Error("Couldn't sign out. Check your internet and try again."); dropCopies(); },
    async deleteAll(id) { await raw.deleteAll(id); for (const k of [CK(id), QK(id), PK(id)]) localStorage.removeItem(k); emit({}); },
  });

  const wake = () => { if (document.visibilityState === "visible" && me() && queue().length && navigator.onLine !== false) flush(); };
  window.addEventListener("online", () => { downUntil = 0; emit({ back: true }); flush(); });
  window.addEventListener("offline", () => emit({}));
  document.addEventListener("visibilitychange", wake);
  setInterval(wake, 20000); setTimeout(wake, 2500);
  return { broken: false, down, flush, resolve, problems: () => (me() ? problems() : []), pending: () => (me() ? queue().length : 0), took: () => { const t = justSaved && Date.now() - justSaved < 4000; justSaved = false; return !!t; } };
})();
