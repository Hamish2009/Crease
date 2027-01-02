// Crease data layer: talks to Supabase when config.js is filled in,
// otherwise runs a demo backed by this browser's localStorage.
window.Crease = (() => {
  const cfg = window.CREASE_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const sb = live ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

  const DEFAULT_CONTENT = {
    launch_text: "Out now · 20% off with FOUNDING20",
    headline: "Keep your young quick on the park.",
    lede: "Check their speed with just a phone. Crease counts every over against Cricket Australia's junior guidelines and tells you when they need a rest.",
    founding_price: 59,
    founding_limit: 500,
    pro_price: 9.99,
    pro_yearly_price: 79,
    monthly_price: 19.99,
    yearly_price: 149,
    family_price: 249,
    club_price: 700,
    contact_email: "hello@creasecricket.app",
    faq: [
      ["When does Crease launch?", "We are starting with clubs in Brisbane. Everyone on the waitlist hears first, with a launch date as soon as it is locked in."],
      ["Do I pay now?", "No. Joining the waitlist is free, and everyone who joins before launch gets 20% off Pro or Premium for their first year as a founding member. The Free plan stays free forever."],
      ["Is it safe for juniors?", "Coaches only see training numbers like overs and load, never sleep, check-ins or diary notes. Coach messages go to the whole squad, never one-to-one. Videos are analysed on the phone and never uploaded."],
      ["Does it work for whole clubs?", "Yes. Coaches bring a whole team in with one code, and club plans are available per season."],
      ["Which phones does it run on?", "Any iPhone or Android. Crease runs in your phone's browser: add it to your Home Screen and it works like an app, with notifications. App Store versions are coming."]
    ]
  };

  // ---------- demo storage ----------
  const LS_W = "crease-demo-waitlist", LS_C = "crease-demo-content", LS_P = "crease-demo-codes";
  const DEMO_CODES = [{ code: "JAKE10", player_name: "Jake (sample)", discount_pct: 10, active: true, created_at: new Date(Date.now() - 20 * 864e5).toISOString() }, { code: "MIA15", player_name: "Mia (sample)", discount_pct: 15, active: true, created_at: new Date(Date.now() - 9 * 864e5).toISOString() }];
  const demoCodes = () => lsGet(LS_P, null) || (lsSet(LS_P, DEMO_CODES), DEMO_CODES);
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  function seed() {
    const roles = ["player", "player", "player", "parent", "parent", "coach", "club"];
    const clubs = ["Valleys", "Norths", "Wests", "Souths", "Redlands", "", "", "Ipswich", "Gold Coast", "Sandgate-Redcliffe"];
    const names = ["sam", "mia", "josh", "ari", "lachie", "ruby", "ollie", "tom", "jack", "ella", "noah", "grace", "will", "zoe", "ben"];
    const out = [], now = Date.now();
    let n = 0;
    for (let d = 29; d >= 0; d--) {
      const perDay = Math.max(0, Math.round(2 + (29 - d) * 0.25 + Math.sin(d) * 2));
      for (let i = 0; i < perDay; i++) {
        n++;
        out.push({
          id: "demo-" + n,
          email: names[n % names.length] + "." + (100 + n) + "@example.com",
          role: roles[(n * 3 + (n % 5)) % roles.length],
          club: clubs[(n * 3) % clubs.length],
          ref_code: n % 6 === 0 ? (d < 9 && n % 12 === 0 ? "MIA15" : "JAKE10") : null,
          created_at: new Date(now - d * 864e5 - i * 3.6e6).toISOString()
        });
      }
    }
    return out;
  }
  function demoList() {
    let w = lsGet(LS_W, null);
    if (!w) { w = seed(); lsSet(LS_W, w); }
    return w;
  }

  // ---------- public API ----------
  async function getContent() {
    if (!live) return { ...DEFAULT_CONTENT, ...lsGet(LS_C, {}) };
    const { data, error } = await sb.from("site_content").select("key,value");
    if (error) throw error;
    const c = { ...DEFAULT_CONTENT };
    for (const r of data || []) c[r.key] = r.value;
    return c;
  }
  async function saveContent(obj) {
    if (!live) { lsSet(LS_C, obj); return; }
    const rows = Object.keys(obj).map((key) => ({ key, value: obj[key], updated_at: new Date().toISOString() }));
    const { error } = await sb.from("site_content").upsert(rows);
    if (error) throw error;
  }
  async function joinWaitlist({ email, role, club, ref_code }) {
    email = String(email || "").trim().toLowerCase();
    ref_code = ref_code ? String(ref_code).toUpperCase() : null;
    if (!live) {
      const w = demoList();
      if (w.some((r) => r.email === email)) return { already: true };
      w.push({ id: "demo-" + Date.now(), email, role, club, ref_code, created_at: new Date().toISOString() });
      lsSet(LS_W, w);
      return { ok: true };
    }
    const row = { email, role, club: club || null };
    if (ref_code) row.ref_code = ref_code;
    let { error } = await sb.from("waitlist").insert(row);
    // code was removed, or codes.sql not run yet: still sign them up
    if (error && ref_code && (error.code === "23503" || error.code === "42703" || error.code === "PGRST204")) {
      delete row.ref_code; ({ error } = await sb.from("waitlist").insert(row));
    }
    if (error && error.code === "23505") return { already: true };
    if (error) throw error;
    return { ok: true };
  }
  async function checkCode(code) {
    code = String(code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return null;
    if (!live) { const c = demoCodes().find((x) => x.code === code && x.active); return c ? { code: c.code, discount_pct: c.discount_pct } : null; }
    const { data, error } = await sb.rpc("check_code", { p_code: code });
    if (error) return null;
    return data && data[0] ? data[0] : null;
  }
  const missingErr = (e) => e && (e.code === "42P01" || e.code === "42703" || e.code === "PGRST205" || e.code === "PGRST204" || /promo_codes|ref_code/.test(e.message || ""));
  async function listCodes() {
    if (!live) return demoCodes();
    let { data, error } = await sb.from("promo_codes").select("code,player_name,discount_pct,active,created_at,commission_pct,email,handle").order("created_at", { ascending: false });
    if (error && error.code === "42703") ({ data, error } = await sb.from("promo_codes").select("code,player_name,discount_pct,active,created_at").order("created_at", { ascending: false })); // ambassador_tracking.sql not run yet
    if (missingErr(error)) return { missing: true };
    if (error) throw error;
    return data || [];
  }
  // ---------- ambassadors ----------
  // Opening creasecricket.app/?code=JAKE10 is remembered on this phone for 30 days, so a sign-up or sale later still counts for them.
  const REF = "crease-ref", REF_DAYS = 30;
  const getRef = () => { const r = lsGet(REF, null); return r && /^[A-Z0-9]{3,20}$/.test(r.code) && Date.now() - r.at < REF_DAYS * 864e5 ? r.code : null; };
  const setRef = (code) => lsSet(REF, { code, at: Date.now() });
  (async () => {
    try {
      const q = new URLSearchParams(location.search).get("code"); if (!q) return;
      const c = await checkCode(q); if (!c) return;
      setRef(c.code); trackStep("code_open", c.code);
    } catch (e) { /* never let tracking break the site */ }
  })();
  document.addEventListener("click", (e) => { // buying on the website: tell Stripe whose link it was
    const a = e.target.closest && e.target.closest('a[href^="https://buy.stripe.com/"]'), code = a && getRef();
    if (code && !/client_reference_id=/.test(a.href)) a.href += (a.href.includes("?") ? "&" : "?") + "client_reference_id=ref-" + code;
  }, true);
  const LS_A = "crease-demo-apps", LS_O = "crease-demo-payouts";
  const DEMO_APPS = [{ id: "a1", name: "Tess (sample)", email: "tess@example.com", handle: "@tessbowls", followers: "4,200", why: "I coach under 14s and post drills every week.", status: "new", created_at: new Date(Date.now() - 864e5).toISOString() }];
  async function ambassadorStats() {
    if (!live) { const po = lsGet(LS_O, []), base = { JAKE10: [214, 18, 3, 27820], MIA15: [96, 7, 1, 5997] };
      return demoCodes().map((c) => { const [opens, joined, sales, rev] = base[c.code] || [0, 0, 0, 0]; return { code: c.code, opens, joined, sales, revenue_cents: rev, earned_cents: Math.round(rev * (c.commission_pct ?? 10) / 100), estimate: c.code === "MIA15", payouts: po.filter((p) => p.code === c.code) }; }); }
    const { data, error } = await sb.rpc("ambassador_stats");
    if (error) { if (error.code === "PGRST202" || error.code === "42883") return { missing: true }; throw error; }
    return data || [];
  }
  async function applications() {
    if (!live) return lsGet(LS_A, DEMO_APPS);
    const { data, error } = await sb.from("ambassador_applications").select("id,name,email,handle,followers,why,status,created_at").order("created_at", { ascending: false });
    if (error) { if (error.code === "42P01" || error.code === "PGRST205") return []; throw error; }
    return data || [];
  }
  async function setApplication(id, status) {
    if (!live) { lsSet(LS_A, lsGet(LS_A, DEMO_APPS).map((a) => a.id === id ? { ...a, status } : a)); return; }
    const { error } = await sb.from("ambassador_applications").update({ status }).eq("id", id); if (error) throw error;
  }
  async function addPayout(code, amount_cents) {
    if (!live) { lsSet(LS_O, [{ id: "p" + Date.now(), code, amount_cents, paid_at: new Date().toISOString() }, ...lsGet(LS_O, [])]); return; }
    const { error } = await sb.from("ambassador_payouts").insert({ code, amount_cents }); if (error) throw error;
  }
  async function deletePayout(id) {
    if (!live) { lsSet(LS_O, lsGet(LS_O, []).filter((p) => p.id !== id)); return; }
    const { error } = await sb.from("ambassador_payouts").delete().eq("id", id); if (error) throw error;
  }
  async function saveCode(c) {
    const row = { code: String(c.code).trim().toUpperCase(), player_name: String(c.player_name).trim(), discount_pct: Number(c.discount_pct), active: c.active !== false };
    if (c.commission_pct !== undefined) Object.assign(row, { commission_pct: Number(c.commission_pct), email: String(c.email || "").trim().toLowerCase() || null, handle: String(c.handle || "").trim() || null });
    if (!live) { const l = demoCodes().filter((x) => x.code !== row.code); l.unshift({ ...row, created_at: c.created_at || new Date().toISOString() }); lsSet(LS_P, l); return; }
    const { error } = await sb.from("promo_codes").upsert(row);
    if (error) throw error;
  }
  async function deleteCode(code) {
    if (!live) { lsSet(LS_P, demoCodes().filter((x) => x.code !== code)); return; }
    const { error } = await sb.from("promo_codes").delete().eq("code", code);
    if (error) throw error;
  }
  async function waitlistCount() {
    if (!live) return demoList().length;
    const { data, error } = await sb.rpc("waitlist_count");
    if (error) throw error;
    return data || 0;
  }
  async function listWaitlist() {
    if (!live) return demoList().slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    const out = [];
    for (let from = 0; ; from += 1000) {
      let { data, error } = await sb.from("waitlist").select("id,email,role,club,ref_code,created_at")
        .order("created_at", { ascending: false }).range(from, from + 999);
      if (missingErr(error)) ({ data, error } = await sb.from("waitlist").select("id,email,role,club,created_at")
        .order("created_at", { ascending: false }).range(from, from + 999));
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }
  async function deleteSignup(id) {
    if (!live) { lsSet(LS_W, demoList().filter((r) => r.id !== id)); return; }
    const { error } = await sb.from("waitlist").delete().eq("id", id);
    if (error) throw error;
  }
  async function resetDemo() { lsSet(LS_W, seed()); lsSet(LS_C, {}); lsSet(LS_P, DEMO_CODES); }

  // ---------- admin sign-in ----------
  async function session() {
    if (!live) return { demo: true };
    const { data } = await sb.auth.getSession();
    return data.session;
  }
  async function signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  async function signOut() { if (live) await sb.auth.signOut(); }
  async function isAdmin() {
    if (!live) return true;
    const { data: u } = await sb.auth.getUser();
    if (!u || !u.user) return false;
    const { data } = await sb.from("admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
    return !!data;
  }

  // ---------- visitor stats ----------
  const NO_TRACK = "crease-no-track", VID = "crease-vid";
  function markAdminBrowser() { try { localStorage.setItem(NO_TRACK, "1"); } catch (e) {} }
  function visitorId() {
    try {
      let v = localStorage.getItem(VID);
      if (!v) {
        v = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
        localStorage.setItem(VID, v);
      }
      return v;
    } catch (e) { return "anon-" + Math.random().toString(36).slice(2, 12); }
  }
  function sourceOf() {
    const q = new URLSearchParams(location.search);
    let s = q.get("ref") || q.get("utm_source") || "";
    if (!s && document.referrer) {
      try { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) s = h.replace(/^www\./, "").replace(/^(l|m)\./, ""); } catch (e) {}
    }
    s = String(s).toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60);
    const map = { "instagram.com": "instagram", "tiktok.com": "tiktok", "facebook.com": "facebook", "t.co": "twitter", "x.com": "twitter", "google.com": "google", "youtube.com": "youtube" };
    return map[s] || s || "direct";
  }
  function deviceOf() {
    const w = Math.min(window.innerWidth || 1200, screen.width || 1200);
    return w < 768 ? "mobile" : w < 1100 ? "tablet" : "desktop";
  }
  async function trackView() {
    try {
      if (!live) return;
      if (localStorage.getItem(NO_TRACK) === "1") return;
      const { data } = await sb.auth.getSession();
      if (data && data.session) return;
      await sb.from("page_views").insert({ visitor: visitorId().slice(0, 64), path: location.pathname.slice(0, 200), source: sourceOf(), device: deviceOf() });
    } catch (e) { /* never let stats break the site */ }
  }
  // One row per step per visitor per page load; the admin funnel counts unique visitors.
  const sentSteps = new Set();
  async function trackStep(step, detail) {
    try {
      const key = step === "product_plan_select" || step === "product_billing_select" ? step + ":" + String(detail || "") : step;
      if (!live || sentSteps.has(key)) return; sentSteps.add(key);
      if (localStorage.getItem(NO_TRACK) === "1") return;
      const { data } = await sb.auth.getSession();
      if (data && data.session) return;
      await sb.from("site_events").insert({ visitor: visitorId().slice(0, 64), step, detail: detail ? String(detail).slice(0, 60) : null, source: sourceOf() });
    } catch (e) { /* never let stats break the site */ }
  }
  // Ad page visitors through to people using the app (totals only, admins only). See supabase/signup_steps.sql.
  async function signupSteps(days = 30) {
    if (!live) return { trial_visitors: 40, trial_taps: 12, accounts: 6, confirmed: 4, setup: 3, logged: 2, demo: true };
    const { data, error } = await sb.rpc("signup_steps", { p_days: days });
    if (error) return { missing: true }; return data;
  }
  async function funnelStats(days = 30) {
    if (!live) return { demo: true, visitors: 15, product_visitors: 6, steps: { features: 11, pricing: 6, faq: 3, plan_click: 2, join: 1, paid: 0, product_features: 5, product_plans: 4, product_compare: 2, product_plan_select: 3, product_billing_select: 1, product_checkout: 1, product_start_free: 1, product_club_enquiry: 0 }, plans: [{ plan: "Premium monthly", visitors: 1 }, { plan: "Pro yearly", visitors: 1 }], product_plans: [{ plan: "premium", visitors: 2 }, { plan: "pro", visitors: 1 }], by_source: [{ source: "facebook", visitors: 12, pricing: 5, plan_click: 2, paid: 0 }, { source: "direct", visitors: 3, pricing: 1, plan_click: 0, paid: 0 }] };
    const { data, error } = await sb.rpc("funnel_stats", { p_days: days });
    if (error) { if (error.code === "PGRST202" || error.code === "42883" || /funnel_stats|site_events/.test(error.message || "")) return { missing: true }; throw error; }
    return data || { visitors: 0, steps: {}, plans: [], by_source: [] };
  }
  function demoStats(days) {
    const signups = demoList(), now = Date.now(), daily = [];
    const srcs = [["instagram", 0.38], ["tiktok", 0.24], ["direct", 0.17], ["facebook", 0.11], ["google", 0.06], ["club newsletter", 0.04]];
    let views = 0, visitors = 0;
    for (let d = days - 1; d >= 0; d--) {
      const day = new Date(now - d * 864e5);
      const k = day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-" + String(day.getDate()).padStart(2, "0");
      const s = signups.filter((r) => { const x = new Date(r.created_at); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") === k; }).length;
      const v = s * 9 + 14 + ((d * 7) % 11);
      daily.push({ day: k, views: Math.round(v * 1.4), visitors: v });
      views += Math.round(v * 1.4); visitors += v;
    }
    return { demo: true, views, visitors, daily,
      pages: [{ path: "/", views: Math.round(views * 0.72), visitors: Math.round(visitors * 0.78) }, { path: "/product/", views: Math.round(views * 0.28), visitors: Math.round(visitors * 0.34) }],
      sources: srcs.map(([source, f]) => ({ source, visitors: Math.round(visitors * f) })),
      devices: [{ device: "mobile", visitors: Math.round(visitors * 0.78) }, { device: "desktop", visitors: Math.round(visitors * 0.17) }, { device: "tablet", visitors: Math.round(visitors * 0.05) }] };
  }
  async function viewStats(days = 30) {
    if (!live) return demoStats(days);
    const { data, error } = await sb.rpc("page_view_stats", { p_days: days });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883" || error.code === "42P01" || /page_view_stats|page_views/.test(error.message || "")) return { missing: true };
      throw error;
    }
    return data || { views: 0, visitors: 0, daily: [], sources: [], devices: [] };
  }

  async function sales() {
    if (!live) { const now = Date.now(); return [{ id: "cs_1", created_at: new Date(now - 864e5).toISOString(), email: "parent@example.com", name: "Sample Parent", plan: "premium", billing: "yearly", amount_cents: 11920, discount_cents: 2980, currency: "aud", status: "paid" }, { id: "cs_2", created_at: new Date(now - 3 * 864e5).toISOString(), email: "coach@example.com", name: "Sample Coach", plan: "pro", billing: "monthly", amount_cents: 999, discount_cents: 0, currency: "aud", status: "paid" }]; }
    const { data, error } = await sb.from("purchases").select("id,created_at,email,name,plan,billing,amount_cents,discount_cents,currency,status").order("created_at", { ascending: false }).limit(1000);
    if (error) { if (error.code === "42P01" || error.code === "PGRST205" || /purchases/.test(error.message || "")) return { missing: true }; throw error; }
    return data || [];
  }
  async function appUsers() {
    if (!live) {
      const now = Date.now(), names = ["Sam", "Mia", "Josh", "Ari", "Lachie", "Ruby"];
      return names.map((n, i) => ({ id: "u" + i, email: n.toLowerCase() + "@example.com", created_at: new Date(now - i * 2.5 * 864e5).toISOString(), last_sign_in_at: new Date(now - i * 864e5).toISOString(), confirmed: i !== 5, name: i === 5 ? null : n, role: i === 2 ? "coach" : "player", club: ["Valleys", "Norths", "", "Wests", "Souths", ""][i], skill: null, sessions: [9, 4, 0, 6, 2, 0][i], sessions7: [3, 1, 0, 2, 0, 0][i], sessions30: [8, 4, 0, 6, 2, 0][i], last_day: i < 5 && i !== 2 ? new Date(now - i * 864e5).toISOString().slice(0, 10) : null, analyses: [2, 0, 0, 1, 3, 0][i], analyses7: [1, 0, 0, 1, 1, 0][i], analyses30: [2, 0, 0, 1, 3, 0][i], is_player: i !== 2, profile_complete: i !== 5, has_session: [true, true, false, true, true, false][i], has_checkin: [true, false, false, true, true, false][i], has_analysis: [true, false, false, true, true, false][i] }));
    }
    const { data, error } = await sb.rpc("app_users_list");
    if (error) { if (error.code === "PGRST202" || error.code === "42883" || /app_users_list/.test(error.message || "")) return { missing: true }; throw error; }
    return data || [];
  }
  return { getRef, setRef, ambassadorStats, applications, setApplication, addPayout, deletePayout, trackStep, signupSteps, funnelStats, sales, appUsers, checkCode, listCodes, saveCode, deleteCode, trackView, viewStats, markAdminBrowser, live, DEFAULT_CONTENT, getContent, saveContent, joinWaitlist, waitlistCount, listWaitlist, deleteSignup, resetDemo, session, signIn, signOut, isAdmin };
})();
