// Crease data layer: talks to Supabase when config.js is filled in,
// otherwise runs a demo backed by this browser's localStorage.
window.Crease = (() => {
  const cfg = window.CREASE_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const sb = live ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

  const DEFAULT_CONTENT = {
    launch_text: "Launching soon · Brisbane clubs first",
    headline: "Your whole cricket game. One app.",
    lede: "AI that spots what's wrong in your batting and bowling, tells you how to fix it, and keeps you off the injury list. For players, coaches and parents.",
    founding_price: 59,
    founding_limit: 500,
    monthly_price: 14.99,
    yearly_price: 99,
    family_price: 149,
    club_price: 300,
    contact_email: "hello@crease.app",
    faq: [
      ["When does Crease launch?", "We are starting with clubs in Brisbane. Everyone on the waitlist hears first, with a launch date as soon as it is locked in."],
      ["Do I pay now?", "No. Joining the waitlist is free. Your founding-member price is held for you, and you only pay once the app is live."],
      ["Is it safe for juniors?", "Parents approve every coach, see every coach message and control video and recognition settings. Sleep and health data stay private to the player."],
      ["Does it work for whole clubs?", "Yes. Coaches bring a whole team in with one code, and club plans are available per season."],
      ["Which phones does it run on?", "Crease is being built for iPhone and Android, and syncs with Apple Health, Google Health Connect and Garmin."]
    ]
  };

  // ---------- demo storage ----------
  const LS_W = "crease-demo-waitlist", LS_C = "crease-demo-content";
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
  async function joinWaitlist({ email, role, club }) {
    email = String(email || "").trim().toLowerCase();
    if (!live) {
      const w = demoList();
      if (w.some((r) => r.email === email)) return { already: true };
      w.push({ id: "demo-" + Date.now(), email, role, club, created_at: new Date().toISOString() });
      lsSet(LS_W, w);
      return { ok: true };
    }
    const { error } = await sb.from("waitlist").insert({ email, role, club: club || null });
    if (error && error.code === "23505") return { already: true };
    if (error) throw error;
    return { ok: true };
  }
  async function waitlistCount() {
    if (!live) return demoList().length;
    const { data, error } = await sb.rpc("waitlist_count");
    if (error) throw error;
    return data || 0;
  }
  async function listWaitlist() {
    if (!live) return demoList().slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    const { data, error } = await sb.from("waitlist").select("id,email,role,club,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }
  async function deleteSignup(id) {
    if (!live) { lsSet(LS_W, demoList().filter((r) => r.id !== id)); return; }
    const { error } = await sb.from("waitlist").delete().eq("id", id);
    if (error) throw error;
  }
  async function resetDemo() { lsSet(LS_W, seed()); lsSet(LS_C, {}); }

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

  return { live, DEFAULT_CONTENT, getContent, saveContent, joinWaitlist, waitlistCount, listWaitlist, deleteSignup, resetDemo, session, signIn, signOut, isAdmin };
})();
