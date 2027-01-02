// Crease app v0.1: sign in, set up, daily check-in, log sessions, load ring, diary.
(() => {
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dayStr = (d) => d.toLocaleDateString("en-CA");               // YYYY-MM-DD in the phone's time zone
const today = () => dayStr(new Date());
const addDays = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return dayStr(d); };
const nice = (s) => { const t = today(); if (s === t) return "Today"; if (s === addDays(t, -1)) return "Yesterday"; return new Date(s + "T12:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }); };
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const fmt = (n) => (Math.round(n * 10) / 10).toString();

const MOODS = [["😣", "Rough"], ["😕", "Meh"], ["🙂", "OK"], ["😀", "Good"], ["🔥", "On fire"]];
const KINDS = { nets: ["Nets", "#C8F031"], match: ["Match", "#F5C451"], gym: ["Gym", "#6EA8FF"], fielding: ["Fielding", "#A9C8FF"], other: ["Other", "#9AA59F"] };
const SKILLS = ["batter", "fast bowler", "spin bowler", "all-rounder", "keeper"];
const DEFAULT_TARGET = { "fast bowler": 30, "spin bowler": 35, "all-rounder": 25, batter: 10, keeper: 5 };
const S = { user: null, profile: null, tab: "home", checkins: [], sessions: [], workouts: [], loaded: false, onboardingOpen: false };

// ---------- helpers ----------
function toast(msg) { const t = $("toast");
  if (Offline.took()) msg = msg.replace(/^Sent to/, "Saved for") + " · sends when you're back online";
  else if (Offline.down() && /^(Couldn't|Could not)/.test(msg)) msg = "You need internet for that one.";
  t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600); }
function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.idleText = button.textContent;
    button.textContent = label;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.classList.add("is-busy");
  } else {
    button.textContent = button.dataset.idleText || button.textContent;
    delete button.dataset.idleText;
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.classList.remove("is-busy");
  }
}
function installGuide() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone || pref("installGuideDismissed", "") === "1") return "";
  const ua = navigator.userAgent || "";
  const instruction = /GSA\/|FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Messenger/i.test(ua)
    ? `Open Crease in ${/iPhone|iPad|iPod/.test(ua) ? "Safari" : "Chrome"} first, then add it to your home screen.`
    : /iPhone|iPad|iPod/.test(ua)
    ? "In Safari, tap Share, then Add to Home Screen."
    : /SamsungBrowser/i.test(ua)
      ? "Tap ☰ at the bottom right, then Add page to, then Home screen."
      : /Android/i.test(ua)
        ? "In Chrome, tap ⋮, then Install app or Add to Home screen."
        : "Open your browser menu and choose Install app or Add to Home screen.";
  return `<section class="card install-guide" aria-label="Add Crease to your home screen"><div><b>Get Crease on your home screen</b><p>${esc(instruction)}</p><button type="button" class="link" data-act="howhome" style="padding:0;min-height:32px">Show me how →</button></div><button type="button" class="install-dismiss" data-act="dismiss-install" aria-label="Dismiss home screen instructions">×</button></section>`;
}
function ringSvg(frac, color, inner) {
  const r = 52, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<svg viewBox="0 0 130 130" aria-hidden="true"><circle cx="65" cy="65" r="${r}" stroke="#1C2320" stroke-width="9" fill="none"/>
  <circle class="arc" ${f > 0.005 ? "" : 'visibility="hidden"'} cx="65" cy="65" r="${r}" stroke="${color}" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="${(f * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 65 65)"/>
  <foreignObject x="15" y="32" width="100" height="66"><div xmlns="http://www.w3.org/1999/xhtml" style="text-align:center;height:66px;display:flex;flex-direction:column;justify-content:center;line-height:1.15">${inner}</div></foreignObject></svg>`;
}
function readinessOf(c) {
  const sleep = Math.min(1, (num(c.sleep_hours) || 0) / 9) * 40;
  const energy = ((num(c.energy) || 3) - 1) / 4 * 25;
  const mood = ((num(c.mood) || 3) - 1) / 4 * 15;
  const sore = (5 - (num(c.soreness) || 3)) / 4 * 20;
  return Math.round(sleep + energy + mood + sore);
}
// "How do you feel?" after a session: 1-5 feel + sore spots. Stored in sessions.extra.
const FEELS = [["😫", "Wrecked"], ["😕", "Flat"], ["😐", "OK"], ["🙂", "Good"], ["🔥", "Electric"]];
const SORE = ["Back", "Side", "Shins", "Hamstring", "Knee", "Ankle", "Shoulder", "Groin"];
const BOWL_SORE = ["Back", "Side", "Shins"];
function feelHtml(id) {
  return `<div class="f" style="margin-top:4px"><span>How do you feel now?</span><div class="chips mood" id="${id}f">${FEELS.map(([e, l], i) => `<button type="button" class="chip" aria-pressed="false" data-v="${i + 1}" aria-label="${l}">${e}<span style="font-size:11px;font-weight:700">${l}</span></button>`).join("")}</div></div>
  <div class="f"><span>Anything sore? (tap any)</span><div class="chips" id="${id}s">${SORE.map((s) => `<button type="button" class="chip" aria-pressed="false" data-v="${s}" style="min-height:38px;padding:0 13px;font-size:14px">${s}</button>`).join("")}</div></div>`;
}
function wireFeel(id) {
  const st = { feel: null, sore: [] };
  $(id + "f").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; st.feel = +b.dataset.v; $(id + "f").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); };
  $(id + "s").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); st.sore = on ? [...st.sore, b.dataset.v] : st.sore.filter((x) => x !== b.dataset.v); };
  return () => ({ ...(st.feel ? { feel: st.feel } : {}), ...(st.sore.length ? { sore: st.sore } : {}) });
}
// The latest post-session feel from today or yesterday, and what it means for readiness.
function recentFeel() {
  const t = today(), y = addDays(t, -1);
  const s = S.sessions.filter((x) => (x.day === t || x.day === y) && x.extra && (x.extra.feel || x.extra.mood || (x.extra.sore || []).length)).sort((a, b) => (a.day + (a.created_at || "") < b.day + (b.created_at || "") ? 1 : -1))[0];
  if (!s) return null;
  const f = num(s.extra.feel) || num(s.extra.mood), sore = s.extra.sore || [];
  let adj = f === 1 ? -15 : f === 2 ? -8 : f === 5 ? 3 : 0;
  adj -= Math.min(15, sore.filter((x) => BOWL_SORE.includes(x)).length * 8 + sore.filter((x) => !BOWL_SORE.includes(x)).length * 4);
  return { feel: f, sore, adj, day: s.day };
}
// Recovery: the morning check-in (sleep, energy, mood, soreness), how the last session felt,
// and how hard yesterday was (overs bowled and overall strain).
function recoveryNow(c) {
  if (!c) return null;
  const rf = recentFeel(), y = addDays(today(), -1);
  const oy = S.sessions.filter((x) => x.day === y).reduce((a, x) => a + (num(x.overs) || 0), 0);
  let sy = 0; try { sy = strainOf(y) || 0; } catch (e) {}
  const big = Math.max(oy >= 16 ? 12 : oy >= 10 ? 8 : oy >= 6 ? 4 : 0, sy >= 16 ? 10 : sy >= 12 ? 5 : 0);
  const score = Math.max(0, Math.min(100, (num(c.readiness) ?? readinessOf(c)) + (rf ? rf.adj : 0) - big));
  return { score, rf, big, oy };
}
const readyColor = (r) => (r >= 67 ? "#C8F031" : r >= 34 ? "#F5C451" : "#FF7A59");
function load() {
  const t = today(), w1 = addDays(t, -6), w4 = addDays(t, -27);
  let acute = 0, chronic = 0, mins7 = 0, n7 = 0;
  for (const s of S.sessions) {
    const o = num(s.overs) || 0;
    if (s.day >= w1) { acute += o; mins7 += num(s.minutes) || 0; n7++; }
    if (s.day >= w4) chronic += o;
  }
  const first = S.sessions.reduce((m, s) => (num(s.overs) && s.day < m ? s.day : m), t);
  const enough = first <= addDays(t, -21);                       // need 3+ weeks of bowling before comparing
  const weekly = chronic / 4;
  // Under 19 there's no official weekly overs number, so Crease never makes one up: it checks Cricket Australia's real rules.
  // target is 0 when there isn't one. A limit they, a parent or a coach typed in always counts.
  const age = pref("caAge", ""), g0 = CA_AGES.find((a) => a.k === age), jr = g0 ? { ...g0, ...caMine(g0) } : null;
  const own = num(S.profile?.weekly_overs_target) || 0, target = own || (age === "adult" ? DEFAULT_TARGET[S.profile?.skill] || 25 : 0);
  const ratio = enough && weekly > 0 ? acute / weekly : null;
  const wk = jr ? caWeek(jr) : null, breaks = jr ? caBreaks(jr, g0, wk) : [], over = breaks.length > 0 || (target > 0 && acute > target);
  const ring = target ? { frac: acute / target, val: fmt(acute), unit: `of ${target} overs`, sub: "Last 7 days" }
    : jr ? { frac: wk.nDays / jr.days, val: String(wk.nDays), unit: `of ${jr.days} days`, sub: `${fmt(acute)} over${acute === 1 ? "" : "s"}, 7 days` }
    : { frac: 0, val: fmt(acute), unit: "overs", sub: "Add your age" };
  return { acute, weekly, target, ratio, mins7, n7, jr, wk, breaks, over, ring: { ...ring, color: over ? "#FF7A59" : "#6EA8FF" } };
}
// The last 7 days against the Cricket Australia rules: bowling days, days in a row, and the most overs on a match day.
function caWeek(g) {
  const t = today(), days = [...Array(7)].map((_, i) => addDays(t, -6 + i)), sum = (d, kind) => S.sessions.filter((x) => x.day === d && (!kind || x.kind === kind)).reduce((a, x) => a + (num(x.overs) || 0), 0);
  let run = 0, maxRun = 0, nDays = 0; for (const d of days) { const b = sum(d) > 0; run = b ? run + 1 : 0; maxRun = Math.max(maxRun, run); if (b) nDays++; }
  return { nDays, maxRun, matchMax: Math.max(0, ...days.map((d) => sum(d, "match"))), hasMatch: days.some((d) => S.sessions.some((x) => x.day === d && x.kind === "match")), today: sum(t) > 0 };
}
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
function caBreaks(g, g0, w) {
  const lim = (k) => (g[k] < g0[k] ? "Your limit" : "The guideline"), out = [];
  if (w.nDays > g.days) out.push({ pts: 2, t: `${w.nDays} bowling days this week. ${lim("days")} is ${g.days}` });
  if (w.matchMax > g.match) out.push({ pts: 2, t: `${fmt(w.matchMax)} overs in one match day. ${lim("match")} is ${g.match}` });
  if (w.maxRun > g.row) out.push({ pts: 1, t: `bowled ${w.maxRun} days in a row` });
  return out;
}
function overSixDays() { const t = today(); const out = []; for (let i = 6; i >= 0; i--) out.push(addDays(t, -i)); return out; }

// ---------- data ----------
async function refresh() {
  const since = addDays(today(), -35);
  const [c, s, w] = await Promise.all([Store.checkins(addDays(today(), -120)), Store.sessions(addDays(today(), -120)), Store.workouts(addDays(today(), -180))]);
  S.checkins = c; S.sessions = s; S.workouts = w; S.loaded = true;
  await loadSquads();
  setTimeout(() => { try { checkMilestones(); } catch (e) { /* never block */ } }, 900);
}

// ---------- no internet ----------
function offlineBar() {
  const n = Offline.problems().length, wait = Offline.pending();
  return (n ? `<button class="offb ask" data-act="offask"><b>${n === 1 ? "One log needs" : n + " logs need"} your answer</b><span>Tap to sort it</span></button>` : "")
    + (Offline.down() ? `<div class="offb" role="status"><b>No internet</b><span>${wait ? "Your logs are saved on this phone. They'll send when you're back online." : "You can still log. It'll send when you're back online."}</span></div>`
      : wait ? `<div class="offb" role="status"><b>Sending your logs…</b><span>They're safe on this phone until they've gone.</span></div>` : "");
}
window.addEventListener("crease-sync", (e) => {
  const d = e.detail || {}, bar = $("offbar"); if (bar) bar.innerHTML = offlineBar();
  if (!S.user || !S.profile || !(d.sent || d.back)) return;
  refresh().then(() => { const f = document.activeElement; if ($("sheet").hidden && !(f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName))) render(); }).catch(() => {});
  if (d.sent && d.done) Offline.took(), toast(Offline.problems().length ? "Back online. One of your logs needs an answer." : "Back online. Everything you logged is sent.");
});
function offlineAsk() {
  const p = Offline.problems()[0]; if (!p) { closeSheet(); render(); return; }
  const { op, why, had } = p, r = op.a[0], kind = (k) => (k === "match" ? "match" : "nets");
  const act = (how, done) => async () => { await Offline.resolve(op.k, how); await refresh(); if (Offline.problems().length) return offlineAsk(); closeSheet(); render(); toast(done); };
  if (op.n === "addSession" && why === "coach") return sameSessionSheet(`Your coach already logged ${fmt(had.overs)} ${kind(r.kind)} overs for ${esc(nice(r.day).toLowerCase())}`,
    `You logged ${fmt(Number(r.overs))} while you had no internet. If it's the same session, we'll use your entry so it doesn't count twice.`, `Same session, use my ${fmt(Number(r.overs))}`, act("merge", "Done. Counted once."), "Different session, count both", act("send", "Done. Both count."));
  const twice = op.n === "coachLog" && /already have ([\d.]+) overs/.exec(why);
  if (twice) { const pl = Object.values(S.overview || {}).flat().find((x) => x.player_id === op.a[0]), nm = esc(String((pl && pl.name) || "This player").split(" ")[0]);
    return sameSessionSheet(`${nm} already has ${fmt(Number(twice[1]))} ${kind(op.a[3])} overs for ${esc(nice(op.a[1]).toLowerCase())}`, `You logged ${fmt(Number(op.a[2]))} while you had no internet. If it's the same session, leave it so it doesn't count twice.`, "Same session, leave it", act("drop", "Nothing added. Already counted."), `Different session, add ${fmt(Number(op.a[2]))} more`, act("send", "Added.")); }
  const what = { addSession: "a diary entry", updateSession: "a change to a diary entry", deleteSession: "deleting a diary entry", addWorkout: "a gym workout", saveCheckin: "a check-in", coachLog: "overs for a player", saveTeamMatch: "a team sheet", saveFeedback: "feedback for your coach", logSpeed: "a bowling speed" }[op.n] || "a change";
  sameSessionSheet(`We couldn't save ${what}${r && r.day ? " from " + esc(nice(r.day).toLowerCase()) : ""}`, `You made it with no internet. ${op.n === "coachLog" ? "The reason: " + esc(why) : "It's still safe on this phone."}`, "Try again", act("send", "Sent."), "Remove it", act("drop", "Removed"));
}

// ---------- screens ----------
function render() {
  const root = $("root");
  if (!S.user) return authView(root);
  if (!S.profile) return setupView(root);
  if (!S.profile.agreed_at && pref("agreed", "") !== TERMS_VERSION) return consentView(root);
  const isCoach = S.profile.role === "coach";
  if (isCoach && !["home", "tools", "me"].includes(S.tab)) S.tab = "home";
  if (!isCoach && S.tab === "tools") S.tab = "home";
  const body = { home, diary, load: loadView, gym: gymView, match: matchView, me, tools: coachToolsView }[S.tab]();
  root.innerHTML = `<div class="wrap">${Store.live ? "" : '<div class="demo"><b>Demo mode.</b> Data is saved in this browser only.</div>'}<div id="offbar">${offlineBar()}</div>${installGuide()}${body}</div>
  <nav class="tabs" aria-label="Main"><div class="in">${isCoach ? `
    ${tabBtn("home", "Squads", '<circle class="f" cx="9" cy="8" r="3.5"/><path class="f" d="M3 19.5c.5-3.3 2.8-5 6-5s5.5 1.7 6 5z"/><path d="M15.5 5a3.2 3.2 0 0 1 0 6.2M18 14.8c1.7.7 2.7 2.3 3 4.7"/>')}
    <button class="plus" data-act="coachplus" aria-label="Log overs for a player"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button>
    ${tabBtn("tools", "Tools", '<rect class="f" x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V4.5h6v3"/><path class="k" d="M3.5 13h17"/>')}
    ${tabBtn("me", "Me", '<circle class="f" cx="12" cy="8" r="4"/><path class="f" d="M4.5 20c.6-3.8 3.5-5.8 7.5-5.8s6.9 2 7.5 5.8z"/>')}` : `
    ${tabBtn("home", "Home", '<path class="f" d="M4 10.8 12 4l8 6.8V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path class="k" d="M12 20v-5"/>')}
    ${tabBtn("load", "Stats", '<path d="M3.5 17.5 9 11.5l4 4 7.5-8.5"/><path d="M15.5 7h5v5"/>', S.tab === "diary")}
    <button class="plus" data-act="log" aria-label="Log a session"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button>
    ${tabBtn("match", "Match", '<path d="M6 9v11.5M12 9v11.5M18 9v11.5M5.5 5H11M13 5h5.5"/>')}
    ${tabBtn("gym", "Gym", '<path d="M7 6v12M17 6v12M3.5 9v6M20.5 9v6M7 12h10"/>')}`}
  </div></nav>`;
  maybeShowWelcome();
  if (!S.wnTried) { S.wnTried = true; setTimeout(() => { try { maybeWhatsNew(); } catch (x) {} }, 1500); }
  if (S.tab === "me") { notifCard().catch(() => {}); parentCard().catch(() => {}); familyCard().catch(() => {}); }
  if (S.tab === "home") setTimeout(loadParty, 450);
  if ($("gday")) $("gday").onchange = (ev) => { setPref("gameday", ev.target.value); render(); };
}
// When the week's load reaches its target: a big celebration, once a week.
function loadParty(force) {
  try {
    const L = load(), el = $("loadring");
    if (!el || L.jr || !L.target || L.acute < L.target) return; // never a party for a junior reaching a limit
    const last = pref("loadparty", ""), t = today();
    if (!force && last && last > addDays(t, -7)) return;
    setPref("loadparty", t);
    try { navigator.vibrate && navigator.vibrate([40, 60, 40, 60, 120]); } catch (x) {}
    const rc = el.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height * 0.42;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fx = document.createElement("div"); fx.className = "party"; fx.setAttribute("aria-hidden", "true");
    let h = "";
    if (!still) {
      h += `<i class="wave" style="left:${cx}px;top:${cy}px"></i><i class="wave w2" style="left:${cx}px;top:${cy}px"></i>`;
      const cols = ["#C8F031", "#6EA8FF", "#46D17A", "#F5C451", "#fff"];
      for (let i = 0; i < 34; i++) {
        const ang = (i / 34) * Math.PI * 2 + Math.random() * 0.3, d = 90 + Math.random() * 170, ball = i % 5 === 0;
        h += `<i class="${ball ? "cb" : "bit"}" style="left:${cx}px;top:${cy}px;--x:${(Math.cos(ang) * d).toFixed(0)}px;--y:${(Math.sin(ang) * d - 40).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;--d:${(0.9 + Math.random() * 0.6).toFixed(2)}s;background:${ball ? "" : cols[i % cols.length]}"></i>`;
      }
    }
    h += `<div class="pbanner"><b>🎯 Load target hit!</b><span>${fmt(L.acute)} overs this week. ${L.acute > L.target * 1.1 ? "That's past your target, so anything more this week is extra load. Rest up." : "That's your workload done for the week. Recover well and keep it smart."}</span></div>`;
    fx.innerHTML = h; document.body.appendChild(fx);
    el.classList.add("hit");
    fx.onclick = () => fx.remove();
    setTimeout(() => { el.classList.remove("hit"); fx.classList.add("out"); setTimeout(() => fx.remove(), 500); }, 4200);
  } catch (x) {}
}
const tabBtn = (id, label, path, on) => `<button data-tab="${id}" ${S.tab === id || on ? 'aria-current="page"' : ""}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>${label}</button>`;
const meBtn = () => `<button class="me-av" data-tab="me" aria-label="Me: profile and settings">${esc((S.profile.name || "?").trim()[0].toUpperCase())}</button>`;
const statSeg = () => `<div class="seg" role="tablist"><button data-tab="load" role="tab" ${S.tab === "load" ? 'aria-selected="true"' : ""}>Load</button><button data-tab="diary" role="tab" ${S.tab === "diary" ? 'aria-selected="true"' : ""}>Diary</button></div>`;
const logo = `<span class="logo"><svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" stroke="#1C2320" stroke-width="10" fill="none"/><circle cx="50" cy="50" r="40" stroke="#C8F031" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="188 252" transform="rotate(-90 50 50)"/><rect x="36" y="35" width="6" height="34" rx="3" fill="#F2F5F3"/><rect x="47" y="35" width="6" height="34" rx="3" fill="#F2F5F3"/><rect x="58" y="35" width="6" height="34" rx="3" fill="#F2F5F3"/><rect x="35" y="29" width="14" height="4" rx="2" fill="#C8F031"/><rect x="51" y="29" width="14" height="4" rx="2" fill="#C8F031"/></svg>crease<b>.</b></span>`;

function authView(root) {
  // New to Crease on this phone? Start on Create account. Anyone who has used it here before gets Sign in.
  let used = true; try { used = Object.keys(localStorage).some((k) => /^crease-(agreed|onboardingDone-)/.test(k)); } catch (e) {}
  const mode = authView.mode || (used ? "in" : "up");
  if (location.hash === "#reset" && S.recovering) return resetView(root);
  // Went to their email for the code and the phone reloaded the page? Put them straight back on the code screen.
  if (!authView.mode) { const w = waitingCode(); if (w) return codeView(root, w); }
  const up = mode === "up", forgot = mode === "forgot";
  // Coach or player: picked here, saved with the account, and it decides which set-up they get next.
  const role0 = authView.role || (pref("wantCoach", "") === "1" ? "coach" : /[?&]for=parent\b/.test(location.search) ? "parent" : "player");
  const upLede = (r) => r === "coach" ? "See every bowler's load, add overs and message your squad." : r === "parent" ? "Counts their overs and warns you before they overdo it." : "Counts your overs and warns you before you overdo it.";
  const upHead = (r) => r === "parent" ? "Keep them <span>on the park.</span>" : "Bowl fast. <span>Stay on the park.</span>";
  const upAge = (r) => r === "parent" ? "How old is your child?" : "How old are you?";
  const upOk = (r) => r === "parent" ? "I'm their parent or guardian. I've read the Terms and Privacy Policy and say yes to them using Crease." : "A parent or guardian has read the Terms and Privacy Policy and says yes to using Crease.";
  root.innerHTML = `<div class="auth-bg" aria-hidden="true"></div><form class="auth" id="af" novalidate>
  <div class="auth-top">${logo}</div>
  ${forgot ? "" : `<div class="auth-seg" role="tablist"><button type="button" role="tab" data-mode="in" ${!up ? 'aria-selected="true"' : ""}>Sign in</button><button type="button" role="tab" data-mode="up" ${up ? 'aria-selected="true"' : ""}>Create account</button></div>`}
  <h1 id="ahead" ${up ? 'style="font-size:34px;margin-bottom:6px"' : ""}>${mode === "in" ? "Welcome back<b>.</b>" : up ? upHead(role0) : "Reset your password<b>.</b>"}</h1>
  <p class="lede" id="alede" ${up ? 'style="font-size:15px;margin-bottom:10px;line-height:1.35"' : ""}>${forgot ? "We'll email you a link to choose a new password." : up ? upLede(role0) : "Your overs, your speed and your diary, right where you left them."}</p>
  ${up ? `<div style="display:flex;align-items:center;gap:12px;background:linear-gradient(135deg,rgba(200,240,49,.18),rgba(200,240,49,.06));border:1.5px solid var(--lime);border-radius:18px;padding:12px 14px;margin:0 0 12px"><span style="font-size:28px" aria-hidden="true">🎁</span><span><b style="display:block;font-size:17px;color:var(--lime)">7-day free trial with Premium</b><span style="font-size:14px;color:var(--soft)">No card needed. Takes 30 seconds.</span></span></div>` : ""}
  ${up ? `<fieldset class="auth-age three"><legend>I'm a</legend>
    <label class="pill"><input type="radio" name="role" value="player" ${role0 === "player" ? "checked" : ""}><span>Player</span></label>
    <label class="pill"><input type="radio" name="role" value="parent" ${role0 === "parent" ? "checked" : ""}><span>Parent</span></label>
    <label class="pill"><input type="radio" name="role" value="coach" ${role0 === "coach" ? "checked" : ""}><span>Coach</span></label></fieldset>
  <p class="note" id="aparnote" style="margin:-4px 0 12px" ${role0 === "parent" ? "" : "hidden"}>You make the account and can log for them, or sign in on their phone too.</p>` : ""}
  <label class="f">Email<input id="ae" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(authView.email || "")}" required></label>
  ${forgot ? "" : `<label class="f">Password<span class="pw"><input id="ap" type="password" autocomplete="${up ? "new-password" : "current-password"}" minlength="8" placeholder="${up ? "At least 8 characters" : "Your password"}" required><button type="button" class="pw-eye" id="aeye" aria-label="Show password">Show</button></span></label>`}
  ${up ? `<fieldset class="auth-age"><legend id="aagel">${upAge(role0)}</legend>
    <label class="pill"><input type="radio" name="age" value="adult"><span>18 or over</span></label>
    <label class="pill"><input type="radio" name="age" value="u18"><span>Under 18</span></label></fieldset>
  <label class="tick" id="pwrap" hidden><input type="checkbox" id="apar"><span id="apart">${upOk(role0)}</span></label>
  <label class="tick"><input type="checkbox" id="aterms"><span>I agree to the <a href="../terms.html" target="_blank" rel="noopener">Terms</a> and <a href="../privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>` : ""}
  <p class="err" id="aerr" role="alert"></p>
  <button class="btn" type="submit">${mode === "in" ? "Sign in" : up ? "Start 7-day free trial with Premium" : "Send reset link"}</button>
  <div class="auth-links">
    ${forgot ? '<button type="button" class="link" data-mode="in">Back to sign in</button>' : mode === "in" ? '<button type="button" class="link" data-mode="forgot">Forgot password?</button>' : ""}
  </div>
  ${up ? '<p class="note">Your sleep, check-ins and diary notes stay private to you. Coaches never see them.</p>' : ""}
  </form>`;
  if ($("aeye")) $("aeye").onclick = () => { const p = $("ap"), show = p.type === "password"; p.type = show ? "text" : "password"; $("aeye").textContent = show ? "Hide" : "Show"; $("aeye").setAttribute("aria-label", show ? "Hide password" : "Show password"); };
  root.querySelectorAll("input[name=role]").forEach((r) => (r.onchange = () => { if (!r.checked) return; const was = authView.role || role0; authView.role = r.value; $("aerr").textContent = ""; $("alede").textContent = upLede(r.value); $("ahead").innerHTML = upHead(r.value); $("aagel").textContent = upAge(r.value); $("apart").textContent = upOk(r.value); $("aparnote").hidden = r.value !== "parent";
    // "I'm their parent" and "my parent said yes" are different promises, so a tick for one never counts for the other.
    if ((was === "parent") !== (r.value === "parent")) $("apar").checked = false; }));
  root.querySelectorAll("input[name=age]").forEach((r) => (r.onchange = () => { $("aerr").textContent = ""; $("pwrap").hidden = r.value !== "u18" || !r.checked; }));
  $("af").onsubmit = async (e) => {
    e.preventDefault();
    const em = $("ae").value.trim(), pw = $("ap") ? $("ap").value : "", er = $("aerr"), b = e.target.querySelector("button[type=submit]");
    er.style.color = "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return (er.textContent = "Enter a valid email.");
    if (!forgot && pw.length < 8) return (er.textContent = "Password needs at least 8 characters.");
    let meta = null;
    if (up) {
      const who = (root.querySelector("input[name=role]:checked") || {}).value, parent = who === "parent", role = parent ? "player" : who;
      if (!role) return (er.textContent = "Tell us if you're a player, parent or coach.");
      const bad = emailProblem(em); if (bad) return (er.textContent = bad);
      const age = (root.querySelector("input[name=age]:checked") || {}).value;
      if (!age) return (er.textContent = parent ? "Tell us if your child is 18 or over, or under 18." : "Tell us if you're 18 or over, or under 18.");
      if (age === "u18" && !$("apar").checked) return (er.textContent = parent ? "Tick the box to say you're their parent or guardian." : "Under 18? Ask a parent or guardian first, then tick the box.");
      if (!$("aterms").checked) return (er.textContent = "Tick the box to agree to the Terms and Privacy Policy.");
      setPref("wantCoach", role === "coach" ? "1" : "");
      meta = { role, terms_version: TERMS_V, terms_at: new Date().toISOString(), under18: age === "u18", parent_ok: age === "u18" ? true : null, consent_full: true, ...(parent ? { parent: true } : {}) };
    }
    b.disabled = true; er.textContent = "";
    try {
      if (mode === "in") {
        try { await Store.signIn(em, pw); }
        catch (x) { if (/not confirmed/i.test(x.message || "")) { await Store.resendCode(em).catch(() => {}); return codeView(root, em, pw); } throw x; }
        await boot();
      }
      else if (up) {
        const r = await Store.signUp(em, pw, meta);
        if (r.exists) { b.disabled = false; return existingAccount(em); }
        setPref("signupOnboarding", em.toLowerCase()); if (r.confirmed) await boot(); else return codeView(root, em, pw);
      }
      else { await Store.resetPassword(em); er.style.color = "var(--lime)"; er.textContent = "If that email has an account, a reset link is on its way."; }
    } catch (x) {
      if (up && /Database error saving|already/i.test(x.message || "")) { b.disabled = false; return existingAccount(em); }
      if (/Invalid login/i.test(x.message || "")) {
        er.innerHTML = `Wrong email or password. Not sure which email you signed up with? Try your other one, or <button type="button" class="link" id="aforgot" style="display:inline;padding:0;min-height:0">reset your password</button>.`;
        $("aforgot").onclick = () => { authView.mode = "forgot"; authView.email = em; render(); };
      } else er.textContent = x.message || "Something went wrong. Try again.";
    }
    b.disabled = false;
  };
  root.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { authView.mode = b.dataset.mode; authView.email = ($("ae") || {}).value || authView.email; render(); }));
  // Already has an account with this email: offer sign in or a password reset instead of a confusing error.
  function existingAccount(em) {
    const box = $("aexist") || document.createElement("div"); box.id = "aexist";
    box.innerHTML = `<div class="card" style="border:2px solid var(--lime);margin:12px 0 0"><b style="font-size:17px">You've already got a Crease account 👋</b>
      <p class="soft" style="margin:6px 0 12px">There's an account with <b>${esc(em)}</b>. Sign in instead, and your overs and diary will be right where you left them.</p>
      <button type="button" class="btn" id="aexin">Sign in</button>
      <button type="button" class="link" id="aexreset" style="margin-top:8px">Forgot your password?</button></div>`;
    $("aerr").textContent = ""; $("aerr").after(box); box.scrollIntoView({ behavior: "smooth", block: "center" });
    $("aexin").onclick = () => { authView.mode = "in"; authView.email = em; render(); setTimeout(() => $("ap") && $("ap").focus(), 50); };
    $("aexreset").onclick = () => { authView.mode = "forgot"; authView.email = em; render(); };
  }
}
const TERMS_V = "2026-12-22";
// One account per person: no "+" tricks, no throwaway inboxes. The database checks this too.
const THROWAWAY = /@(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|maildrop|dispostable|throwawaymail|fakeinbox|mailnesia|mintemail|emailondeck|moakt|tempr|discard)\./i;
function emailProblem(em) {
  if (/\+/.test(em.split("@")[0])) return "Use your normal email address, without a + in it.";
  if (THROWAWAY.test(em)) return "Use a real email address. Throwaway inboxes can't be used.";
  return "";
}
const waitingCode = () => { try { const w = JSON.parse(pref("codeWait", "null")); return w && Date.now() - w.at < 36e5 ? w.em : ""; } catch (x) { return ""; } };
function codeView(root, em, pw) {
  if (waitingCode() !== em) setPref("codeWait", JSON.stringify({ em, at: Date.now() }));
  root.innerHTML = `<form class="auth" id="cf">${logo}<h1>Check your email.</h1>
  <p class="lede">We sent a code to <b>${esc(em)}</b>. Type it in to finish making your account.</p>
  <div style="background:rgba(200,240,49,.12);border:1px solid var(--lime);border-radius:14px;padding:12px 14px;margin:0 0 14px;font-weight:700">📥 Not there? Check your <b>junk or spam</b> folder. Hotmail, Outlook and school emails often put it there.</div>
  <label class="f">Code<input id="cc" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}" required style="font-size:28px;letter-spacing:.4em;text-align:center;font-weight:800"></label>
  <p class="err" id="cerr" role="alert"></p><button class="btn" type="submit">Confirm</button>
  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;margin-top:8px"><button type="button" class="link" id="cres">Send a new code</button><button type="button" class="link" id="cback" style="color:var(--mut)">Back</button></div>
  <p class="note">You can also just tap the link in the email.</p></form>`;
  $("cc").focus();
  $("cf").onsubmit = async (e) => {
    e.preventDefault(); const code = $("cc").value.replace(/\D/g, ""), er = $("cerr"), b = e.target.querySelector("button[type=submit]");
    if (code.length < 6 || code.length > 8) return (er.textContent = "Type the code from the email (just the numbers).");
    b.disabled = true; er.textContent = "";
    try { await Store.verifyCode(em, code); setPref("codeWait", ""); await boot(); }
    catch (x) { er.textContent = /expired|invalid/i.test(x.message || "") ? "That code didn't work or has expired. Send a new one, or if you already tapped the link in the email, go back and sign in." : (x.message || "Something went wrong. Try again."); b.disabled = false; }
  };
  $("cres").onclick = async () => { try { await Store.resendCode(em); $("cerr").style.color = "var(--lime)"; $("cerr").textContent = "New code sent."; } catch (x) { $("cerr").style.color = ""; $("cerr").textContent = /seconds|rate/i.test(x.message || "") ? "Wait a minute, then try again." : (x.message || "Could not send. Try again."); } };
  $("cback").onclick = () => { setPref("codeWait", ""); authView.mode = "in"; render(); };
}
function resetView(root) {
  root.innerHTML = `<form class="auth" id="rf">${logo}<h1>Choose a new password.</h1>
  <label class="f">New password<input id="rp" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="err" id="rerr" role="alert"></p><button class="btn" type="submit">Save password</button></form>`;
  $("rf").onsubmit = async (e) => {
    e.preventDefault(); const pw = $("rp").value;
    if (pw.length < 8) return ($("rerr").textContent = "Password needs at least 8 characters.");
    try { await Store.setPassword(pw); S.recovering = false; history.replaceState(null, "", location.pathname); toast("Password saved"); await boot(); }
    catch (x) { $("rerr").textContent = x.message || "Could not save. Try again."; }
  };
}

// ---------- Terms and privacy consent ----------
const TERMS_VERSION = "2026-12-15";
function consentHtml() {
  return `<div class="card" style="background:var(--s1);margin:4px 0 14px" id="cblock">
    <div class="f" style="display:block;margin-bottom:10px"><span style="font-size:14px;color:var(--mut);font-weight:600">How old are you?</span>
    <div class="chips" id="cage" style="margin-top:8px"><button type="button" class="chip" data-v="adult" aria-pressed="false">18 or over</button><button type="button" class="chip" data-v="u18" aria-pressed="false">Under 18</button></div></div>
    <label id="cgrow" hidden style="display:flex;gap:10px;align-items:flex-start;margin:0 0 10px;font-size:15px;line-height:1.4"><input type="checkbox" id="cguard" style="width:22px;height:22px;flex:none;margin-top:1px;accent-color:#C8F031"><span>A parent or guardian has read the terms and privacy policy and says I can use Crease.</span></label>
    <label style="display:flex;gap:10px;align-items:flex-start;margin:0;font-size:15px;line-height:1.4"><input type="checkbox" id="cagree" style="width:22px;height:22px;flex:none;margin-top:1px;accent-color:#C8F031"><span>I agree to the <a href="../terms.html" target="_blank" rel="noopener" style="color:var(--lime)">Terms of use</a> and <a href="../privacy.html" target="_blank" rel="noopener" style="color:var(--lime)">Privacy policy</a>.</span></label>
    <p class="note" style="margin:10px 0 0">Short version: your videos stay on your phone, coaches never see your diary or check-ins, and you can delete everything any time.</p></div>`;
}
function wireConsent() {
  let age = null;
  $("cage").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; age = b.dataset.v; $("cage").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); $("cgrow").hidden = age !== "u18"; $("cgrow").style.display = age === "u18" ? "flex" : "none"; };
  $("cgrow").style.display = "none";
  return () => {
    if (!age) return { err: "Choose whether you're 18 or over, or under 18." };
    if (age === "u18" && !$("cguard").checked) return { err: "Under 18? A parent or guardian needs to say yes first. Show them the terms, then tick the box." };
    if (!$("cagree").checked) return { err: "Tick the box to agree to the terms and privacy policy." };
    return { ok: { version: TERMS_VERSION, under18: age === "u18", guardian: age === "u18" } };
  };
}
async function recordConsent(c) {
  try { const row = await Store.saveConsent(S.user.id, c); S.profile = { ...S.profile, ...row }; }
  catch (x) { S.profile = { ...S.profile, agreed_at: new Date().toISOString() }; } // database not updated yet: don't lock them out
  setPref("agreed", TERMS_VERSION);
}
function consentView(root) {
  root.innerHTML = `<form class="auth" id="cf" novalidate>${logo}
  <h1>Quick one.</h1><p class="lede">Crease now has a privacy policy and terms of use. Have a quick read, then agree to keep going.</p>
  ${consentHtml()}<p class="err" id="cerr" role="alert"></p><button class="btn" type="submit">Agree and continue</button>
  <p class="note" style="text-align:center;margin-top:16px"><button type="button" class="link" data-act="out" style="display:inline;padding:0;min-height:0">Sign out</button></p></form>`;
  const check = wireConsent();
  $("cf").onsubmit = async (e) => { e.preventDefault(); const r = check(); if (r.err) return ($("cerr").textContent = r.err); await recordConsent(r.ok); render(); };
}
// Tells Meta "one sign-up" (a Lead) when an adult who accepted ad cookies on our website makes a new account.
// Just one small image request, once per account: no Meta code runs in the app, and no name, email or role is sent.
function adSignup() {
  try {
    const u = S.user, um = (u && u.user_metadata) || {};
    if (!u || um.under18 !== false || localStorage.getItem("crease-ad-choice") !== "yes") return;
    if (u.created_at && Date.now() - Date.parse(u.created_at) > 7 * 864e5) return; // old account, not a new sign-up
    const key = "crease-ad-signup-" + u.id; if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    const ck = (n) => (document.cookie.match("(?:^|; )" + n + "=([^;]*)") || [])[1] || "";
    const q = new URLSearchParams({ id: "4491733517637799", ev: "Lead", dl: location.origin + "/app/", ts: String(Date.now()), noscript: "1" });
    ["_fbp", "_fbc"].forEach((n) => { if (ck(n)) q.set(n.slice(1), decodeURIComponent(ck(n))); });
    const im = new Image(); im.referrerPolicy = "origin"; im.src = "https://www.facebook.com/tr/?" + q;
  } catch (x) { /* never block sign-up */ }
}
function setupView(root, editing) {
  if (!editing && Store.live) adSignup();
  const p = S.profile || {}, um = (S.user && S.user.user_metadata) || {};
  // Agreed on the create account screen (same questions, same wording)? Save that instead of asking again.
  const agreed = !editing && um.consent_full && um.terms_version === TERMS_V && (um.under18 === false || (um.under18 === true && um.parent_ok === true)) ? { version: um.terms_version, under18: um.under18, guardian: um.under18 } : null;
  // Already picked on the create account screen? Then go straight to that set-up, with a way to switch.
  const metaRole = !editing && !p.role && ((S.user && S.user.user_metadata) || {}).role, picked = metaRole === "coach" || metaRole === "player" ? metaRole : "", par = !editing && !!um.parent && picked === "player";
  root.innerHTML = `<form class="${editing ? "" : "auth"}" id="pf" novalidate>${editing ? "" : logo}
  <h1 style="${editing ? "font-size:22px;margin-bottom:16px" : ""}">${editing ? "Edit profile" : picked === "coach" ? "Set up your coach account." : par ? "Set up your child." : "Quick set-up."}</h1>
  ${editing ? "" : '<p class="lede">A few quick questions and you are in.</p>'}
  ${picked && !par ? `<p class="note" id="pswitch" style="margin:-6px 0 14px">Not a ${picked}? <button type="button" class="link" id="pswb" style="display:inline;padding:0;min-height:0">Switch to ${picked === "coach" ? "player" : "coach"}</button></p>` : ""}
  <div class="f" id="prolebox" ${picked ? "hidden" : ""} style="${picked ? "display:none" : "display:block"};margin-bottom:14px"><span style="font-size:14px;color:var(--mut);font-weight:600">I'm a</span>
  <div class="chips" id="prole" style="margin-top:8px"><button type="button" class="chip" data-v="player" aria-pressed="${p.role !== "coach"}">Player</button><button type="button" class="chip" data-v="coach" aria-pressed="${p.role === "coach"}">Coach</button></div></div>
  <label class="f">${par ? "Your child's first name" : "First name"}<input id="pn" maxlength="60" autocomplete="${par ? "off" : "given-name"}" value="${esc(p.name || "")}" required></label>
  ${editing ? "" : `<details class="more" style="margin:0 0 14px"><summary style="min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--lime);font-weight:600">+ Add a club${picked === "coach" ? "" : " or overs limit"} (optional)</summary>`}
  <label class="f">Club (optional)<input id="pc" maxlength="80" list="clublist" autocomplete="off" placeholder="Start typing, e.g. Holland Park" value="${esc(p.club || "")}"></label>
  <datalist id="clublist">${CLUBS.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
  <p class="note" style="margin:-6px 0 12px">Pick your club from the list so you line up with your clubmates on the club leaderboard.</p>
  <div id="plimit" ${p.role === "coach" ? "hidden" : ""}><label class="f">Weekly overs limit (ask your coach)<input id="pt" type="number" inputmode="numeric" min="0" max="200" value="${esc(p.weekly_overs_target ?? "")}" placeholder="Leave blank if you don't have one"></label></div>
  ${editing ? "" : "</details>"}
  <div id="pplayer" ${p.role === "coach" ? "hidden" : ""}>
  <div class="f" style="display:block;margin-bottom:14px"><span style="font-size:14px;color:var(--mut);font-weight:600">${par ? "What do they mainly do?" : "What do you mainly do?"}</span>
  <div class="chips" id="psk" style="margin-top:8px">${SKILLS.map((s) => `<button type="button" class="chip" data-v="${s}" aria-pressed="${p.skill === s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join("")}</div></div>
  </div>
  ${editing || agreed ? "" : consentHtml()}
  <p class="err" id="perr" role="alert"></p>
  <button class="btn" type="submit">${editing ? "Save" : "Let's go"}</button>
  ${editing ? '<button type="button" class="btn ghost" style="margin-top:8px" data-close>Cancel</button>' : `<p class="note" style="text-align:center;margin-top:16px">Signed in as <b>${esc((S.user && S.user.email) || "")}</b>. Already set up on a different email? <button type="button" class="link" data-act="out" style="display:inline;padding:0;min-height:0">Sign out</button></p>`}
  </form>`;
  let skill = p.skill || "", role = p.role === "coach" || (!p.role && (picked ? picked === "coach" : pref("wantCoach", "") === "1")) ? "coach" : "player";
  if (role === "coach" && !p.role) { root.querySelectorAll("#prole .chip").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "coach"))); $("pplayer").hidden = $("plimit").hidden = true; }
  root.querySelectorAll("#prole .chip").forEach((b) => (b.onclick = () => { role = b.dataset.v; root.querySelectorAll("#prole .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $("pplayer").hidden = $("plimit").hidden = role === "coach"; }));
  if ($("pswb")) $("pswb").onclick = () => { $("pswitch").remove(); $("prolebox").hidden = false; $("prolebox").style.display = "block"; root.querySelector(`#prole [data-v="${picked === "coach" ? "player" : "coach"}"]`).click(); if (picked === "coach") root.querySelector("h1").textContent = "Quick set-up."; };
  root.querySelectorAll("#psk .chip").forEach((b) => (b.onclick = () => { skill = b.dataset.v; root.querySelectorAll("#psk .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
  const checkConsent = editing ? null : agreed ? () => ({ ok: agreed }) : wireConsent();
  $("pf").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("pn").value.trim(); if (!name) return ($("perr").textContent = par ? "Add their first name." : "Add your first name.");
    const cons = checkConsent ? checkConsent() : null; if (cons && cons.err) return ($("perr").textContent = cons.err);
    const t = role === "coach" || $("pt").value === "" ? null : Math.max(0, Math.min(200, Math.round(Number($("pt").value))));
    if (role === "coach") skill = "";
    try { await Store.saveProfile(S.user.id, { name, role, club: clubName($("pc").value), skill: skill || null, weekly_overs_target: t }); S.profile = await Store.getProfile(S.user.id); if (cons) await recordConsent(cons.ok); claimRef(); if (role !== "coach") setTimeout(autoJoin, 800); closeSheet(); if (!S.loaded) await refresh(); render(); if (editing) toast("Profile saved"); }
    catch (x) { $("perr").textContent = x.message || "Could not save. Try again."; }
  };
}


// ---------- Team sheet: coach picks the team, sets the batting order, then fills in the scorecard ----------
const fmtDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
const shortName = (n) => { const p = String(n || "Player").trim().split(/\s+/); return p[0] + (p[1] ? " " + p[1][0] + "." : ""); };
async function teamSheet(squadId, openId) {
  const q = (S.squads || []).find((x) => x.id === squadId); if (!q) return;
  const players = ((S.overview && S.overview[squadId]) || []).map((r) => ({ pid: r.player_id, name: shortName(r.name) }));
  let list = []; try { list = await Store.teamMatches(squadId); } catch (x) { list = []; }
  const today0 = today();
  const listView = () => {
    openSheet(`<div class="sheet-head"><h2 id="sheet-title">📋 ${esc(q.name)}: team sheets</h2><button class="close" data-close aria-label="Close">×</button></div>
    <button class="btn" id="tmnew">+ New match</button>
    ${list.length ? list.map((m) => `<div class="card" style="background:var(--s1);margin-top:10px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><div><b>${esc(fmtDay(m.day))}${m.opponent ? " vs " + esc(m.opponent) : ""}</b><div class="muted" style="font-size:13px">${(m.lineup || []).length} picked${m.card ? " · scorecard done" : m.day <= today0 ? " · scorecard to fill in" : ""}${m.result ? " · " + esc(m.result) : ""}</div></div></div>
      <div class="row2" style="margin-top:8px"><button class="btn ghost" style="min-height:42px" data-tme="${esc(m.id)}">Team &amp; order</button><button class="btn ghost" style="min-height:42px" data-tms="${esc(m.id)}">Scorecard</button></div></div>`).join("")
      : `<p class="soft" style="margin-top:12px">No matches yet. Add your next game, pick the team and set the batting order. Your squad sees it in the app.</p>`}`);
    $("tmnew").onclick = () => editView({ squad_id: squadId, day: today0, opponent: "", lineup: [] });
    $("sheet-body").querySelectorAll("[data-tme]").forEach((b) => (b.onclick = () => editView(list.find((m) => m.id === b.dataset.tme))));
    $("sheet-body").querySelectorAll("[data-tms]").forEach((b) => (b.onclick = () => cardView(list.find((m) => m.id === b.dataset.tms))));
  };
  const editView = (m0) => {
    const m = { ...m0, lineup: (m0.lineup || []).map((x) => ({ ...x })) };
    const draw = () => {
      const inIds = new Set(m.lineup.map((x) => x.pid));
      openSheet(`<div class="sheet-head"><h2 id="sheet-title">Team &amp; batting order</h2><button class="close" data-close aria-label="Close">×</button></div>
      <div class="row2"><label class="f">Date<input id="tmday" type="date" value="${esc(m.day)}"></label><label class="f">Opponent<input id="tmopp" maxlength="80" placeholder="e.g. Wests U14" value="${esc(m.opponent || "")}"></label></div>
      <div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin:6px 0">BATTING ORDER (${m.lineup.length})</div>
      ${m.lineup.length ? m.lineup.map((x, i) => `<div class="entry" style="padding:6px 0"><b style="width:26px;text-align:center">${i + 1}</b><div style="flex:1">${esc(x.name)}${x.role ? ` <span class="muted" style="font-size:12px">${esc(x.role)}</span>` : ""}</div>
        <button class="x" data-up="${i}" aria-label="Move ${esc(x.name)} up" ${i === 0 ? "disabled" : ""}>▲</button><button class="x" data-dn="${i}" aria-label="Move ${esc(x.name)} down" ${i === m.lineup.length - 1 ? "disabled" : ""}>▼</button>
        <button class="x" data-role="${i}" aria-label="Set captain or keeper for ${esc(x.name)}" style="font-size:12px;width:auto;padding:0 8px">C/WK</button><button class="x" data-rm="${i}" aria-label="Take ${esc(x.name)} out">×</button></div>`).join("") : `<p class="soft">Tap players below to pick them. The order you tap is the batting order, and you can move them after.</p>`}
      <div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin:12px 0 6px">SQUAD</div>
      <div class="chips">${players.filter((p) => !inIds.has(p.pid)).map((p) => `<button type="button" class="chip" data-add="${esc(p.pid)}">+ ${esc(p.name)}</button>`).join("") || '<span class="muted">Everyone is picked.</span>'}</div>
      ${players.length ? "" : `<p class="soft">Nobody has joined this squad yet. Share the join code first.</p>`}
      <p class="err" id="tmerr"></p>
      <div class="row2" style="margin-top:10px"><button class="btn ghost" id="tmback">Back</button><button class="btn" id="tmsave">Save team</button></div>
      ${m.id ? `<button class="btn ghost" id="tmshare" style="margin-top:8px">📤 Share team sheet to the group chat</button><button class="btn ghost" id="tmdel" style="margin-top:8px;color:var(--coral)">Delete this match</button>` : ""}`);
      const keepForm = () => { m.day = $("tmday").value || m.day; m.opponent = $("tmopp").value.trim().slice(0, 80); };
      const body = $("sheet-body");
      body.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => { keepForm(); if (m.lineup.length >= 15) return toast("15 players max"); const p = players.find((x) => x.pid === b.dataset.add); m.lineup.push({ pid: p.pid, name: p.name }); draw(); }));
      body.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { keepForm(); m.lineup.splice(+b.dataset.rm, 1); draw(); }));
      body.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => { keepForm(); const i = +b.dataset.up; [m.lineup[i - 1], m.lineup[i]] = [m.lineup[i], m.lineup[i - 1]]; draw(); }));
      body.querySelectorAll("[data-dn]").forEach((b) => (b.onclick = () => { keepForm(); const i = +b.dataset.dn; [m.lineup[i + 1], m.lineup[i]] = [m.lineup[i], m.lineup[i + 1]]; draw(); }));
      body.querySelectorAll("[data-role]").forEach((b) => (b.onclick = () => { keepForm(); const x = m.lineup[+b.dataset.role], order = ["", "C", "WK", "C, WK"]; x.role = order[(order.indexOf(x.role || "") + 1) % order.length] || undefined; draw(); }));
      $("tmback").onclick = () => listView();
      $("tmsave").onclick = async () => {
        keepForm(); if (!/^\d{4}-\d{2}-\d{2}$/.test(m.day)) return ($("tmerr").textContent = "Pick a date.");
        if (!m.lineup.length) return ($("tmerr").textContent = "Pick at least one player.");
        $("tmsave").disabled = true;
        try { await Store.saveTeamMatch({ id: m.id, squad_id: squadId, day: m.day, opponent: m.opponent || null, lineup: m.lineup }); list = await Store.teamMatches(squadId); toast("Team saved. Your squad can see it."); listView(); }
        catch (x) { $("tmerr").textContent = /squad_matches|relation/.test(x.message || "") ? "Team sheets are still being switched on." : "Couldn't save. Try again."; $("tmsave").disabled = false; }
      };
      if ($("tmshare")) $("tmshare").onclick = () => shareText(`📋 ${q.name} team${m.opponent ? " vs " + m.opponent : ""}, ${fmtDay(m.day)}\n\n${m.lineup.map((x, i) => `${i + 1}. ${x.name}${x.role ? " (" + x.role + ")" : ""}`).join("\n")}\n\nvia Crease · creasecricket.app`);
      if ($("tmdel")) $("tmdel").onclick = async () => { if (!confirmDel.armed) { confirmDel.armed = true; $("tmdel").textContent = "Tap again to delete"; return; } confirmDel.armed = false; try { await Store.deleteTeamMatch(m.id); list = await Store.teamMatches(squadId); listView(); } catch (x) { toast("Couldn't delete."); } };
    };
    const confirmDel = { armed: false };
    draw();
  };
  const cardView = (m) => {
    const c = { ...(m.card || {}) };
    const n = (v) => (v === undefined || v === null ? "" : v);
    const inp = (pid, k, max, w = "") => `<input type="number" inputmode="numeric" min="0" max="${max}" data-c="${esc(pid)}" data-k="${k}" value="${esc(n((c[pid] || {})[k]))}" style="width:100%;min-height:40px;padding:4px;text-align:center;${w}" aria-label="${k}">`;
    openSheet(`<div class="sheet-head"><h2 id="sheet-title">Scorecard</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="muted" style="margin:0 0 8px">${esc(fmtDay(m.day))}${m.opponent ? " vs " + esc(m.opponent) : ""}. Leave anything blank that didn't happen.</p>
    <div style="overflow-x:auto"><table class="sc"><thead><tr><th style="text-align:left">Player</th><th>R</th><th>B</th><th>Out</th><th>Ov</th><th>W</th><th>Runs off</th><th>Ct</th></tr></thead><tbody>
    ${(m.lineup || []).map((x, i) => `<tr><td style="text-align:left;white-space:nowrap">${i + 1}. ${esc(x.name)}</td><td>${inp(x.pid, "runs", 400)}</td><td>${inp(x.pid, "balls", 500)}</td>
      <td><select data-c="${esc(x.pid)}" data-k="out" style="min-height:40px" aria-label="Out?"><option value="">–</option><option value="out" ${(c[x.pid] || {}).out === true ? "selected" : ""}>Out</option><option value="no" ${(c[x.pid] || {}).out === false ? "selected" : ""}>Not out</option><option value="dnb" ${(c[x.pid] || {}).dnb ? "selected" : ""}>DNB</option></select></td>
      <td>${inp(x.pid, "overs", 50)}</td><td>${inp(x.pid, "wkts", 10)}</td><td>${inp(x.pid, "conceded", 300)}</td><td>${inp(x.pid, "catches", 10)}</td></tr>`).join("")}
    </tbody></table></div>
    <label class="f" style="margin-top:10px">Result<input id="tmres" maxlength="120" placeholder="e.g. Won by 23 runs" value="${esc(m.result || "")}"></label>
    <p class="err" id="tmerr"></p>
    <div class="row2"><button class="btn ghost" id="tmback">Back</button><button class="btn" id="tmsave">Save scorecard</button></div>
    <button class="btn ghost" id="tmshare" style="margin-top:8px">📤 Share scorecard to the group chat</button>
    <p class="note">Players get a card in their app to add their own score to their diary with one tap.</p>`);
    const read = () => {
      const out = {};
      $("sheet-body").querySelectorAll("[data-c]").forEach((el) => {
        const pid = el.dataset.c, k = el.dataset.k, r = (out[pid] = out[pid] || {});
        if (k === "out") { if (el.value === "out") r.out = true; else if (el.value === "no") r.out = false; else if (el.value === "dnb") r.dnb = true; return; }
        if (el.value === "") return; const v = Math.round(Number(el.value)); if (v >= 0 && v <= Number(el.max)) r[k] = v;
      });
      for (const k of Object.keys(out)) if (!Object.keys(out[k]).length) delete out[k];
      return out;
    };
    $("tmback").onclick = () => listView();
    $("tmsave").onclick = async () => {
      $("tmsave").disabled = true;
      try { await Store.saveTeamMatch({ id: m.id, card: read(), result: $("tmres").value.trim().slice(0, 120) || null }); list = await Store.teamMatches(squadId); toast("Scorecard saved"); listView(); }
      catch (x) { $("tmerr").textContent = "Couldn't save. Try again."; $("tmsave").disabled = false; }
    };
    $("tmshare").onclick = () => { const cc = read(); shareText(`🏏 ${q.name}${m.opponent ? " vs " + m.opponent : ""}, ${fmtDay(m.day)}${$("tmres").value.trim() ? "\n" + $("tmres").value.trim() : ""}\n\nBATTING\n${(m.lineup || []).filter((x) => cc[x.pid] && cc[x.pid].runs !== undefined).map((x) => `${x.name} ${cc[x.pid].runs}${cc[x.pid].out === false ? "*" : ""}${cc[x.pid].balls !== undefined ? " (" + cc[x.pid].balls + ")" : ""}`).join("\n") || "–"}\n\nBOWLING\n${(m.lineup || []).filter((x) => cc[x.pid] && cc[x.pid].overs !== undefined).map((x) => `${x.name} ${cc[x.pid].overs}-${cc[x.pid].conceded ?? "?"}-${cc[x.pid].wkts ?? 0}`).join("\n") || "–"}\n\nvia Crease · creasecricket.app`); };
  };
  if (openId) { const m = list.find((x) => x.id === openId); if (m) return cardView(m); }
  listView();
}
async function shareText(text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (x) { if (x && x.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast("Copied. Paste it in the group chat."); } catch (x) { toast("Couldn't share"); }
}
// Player side: picked for a game, or the coach filled in your score.
function teamCards() {
  const me = S.user && S.user.id, done = new Set(pref("tmdone", "").split(",")), t = today(), out = [];
  for (const m of S.tm || []) {
    const i = (m.lineup || []).findIndex((x) => x.pid === me); if (i < 0 || done.has(m.id)) continue;
    const sq = ((S.joined || []).find((j) => j.squad_id === m.squad_id) || {}).squad || "your team", mine = (m.card || {})[me];
    if (m.day >= t && !m.card) out.push(`<div class="card" style="border:2px solid var(--lime)"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.1em">📋 YOU'RE PICKED</div><h2 style="margin:4px 0">${esc(fmtDay(m.day))}${m.opponent ? " vs " + esc(m.opponent) : ""}</h2>
      <p class="soft" style="margin:0">${esc(sq)} · batting <b>#${i + 1}</b>${m.lineup[i].role ? " · " + esc(m.lineup[i].role) : ""}</p>
      <details style="margin-top:8px"><summary class="muted" style="cursor:pointer">Full team</summary><ol style="margin:6px 0 0;padding-left:22px">${m.lineup.map((x) => `<li${x.pid === me ? ' style="color:var(--lime);font-weight:800"' : ""}>${esc(x.name)}${x.role ? " (" + esc(x.role) + ")" : ""}</li>`).join("")}</ol></details></div>`);
    else if (mine && !mine.dnb && Object.keys(mine).length) out.push(`<div class="card" style="border:1px solid #F5C45166"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.1em">🏏 YOUR COACH ADDED YOUR SCORE</div>
      <h2 style="margin:4px 0">${mine.runs !== undefined ? `${mine.runs}${mine.out === false ? "*" : ""}${mine.balls !== undefined ? ` (${mine.balls})` : ""}` : ""}${mine.runs !== undefined && mine.wkts !== undefined ? " · " : ""}${mine.wkts !== undefined ? `${mine.wkts}/${mine.conceded ?? "?"}` : ""}</h2>
      <p class="soft" style="margin:0">${esc(fmtDay(m.day))}${m.opponent ? " vs " + esc(m.opponent) : ""}${m.result ? " · " + esc(m.result) : ""}</p>
      <div class="row2" style="margin-top:10px"><button class="btn" data-act="tmadd" data-v="${esc(m.id)}">Add to my diary</button><button class="btn ghost" data-act="tmhide" data-v="${esc(m.id)}">Hide</button></div></div>`);
  }
  return out.slice(0, 2).join("");
}
function addTmToDiary(id) {
  const m = (S.tm || []).find((x) => x.id === id); if (!m) return;
  const mine = (m.card || {})[S.user.id] || {}, extra = {};
  for (const k of ["runs", "balls", "out", "wkts", "conceded", "catches"]) if (mine[k] !== undefined) extra[k] = mine[k];
  setPref("tmdone", (pref("tmdone", "") + "," + id).slice(-2000));
  logSheet(null, { kind: "match", day: m.day, overs: mine.overs, extra });
}
// Daily strain, 0 to 21: how hard today was, from minutes x effort, overs, gym and cardio.
function strainOf(day) {
  const dflt = { nets: 60, match: 180, gym: 45, fielding: 45, other: 40 };
  let load = 0;
  for (const s of S.sessions.filter((x) => x.day === day)) { const f = s.extra ? num(s.extra.feel) : null; load += ((num(s.minutes) || dflt[s.kind] || 40) * (num(s.effort) || 5) + (num(s.overs) || 0) * 20) * (f === 1 ? 1.25 : f === 2 ? 1.12 : 1); }
  load += S.workouts.filter((w) => w.day === day && !S.sessions.some((s) => s.day === day && s.kind === "gym")).length * 45 * 6;
  return Math.round(21 * (1 - Math.exp(-load / 900)) * 10) / 10;
}
const strainColor = (v) => (v >= 14 ? "#FF7A59" : v >= 10 ? "#F5C451" : "#B48CFF");
// After game day: ask how it went (until PlayHQ fills it in by itself).
function gameCard() {
  const t = today(), dow = (new Date().getDay() + 6) % 7, g = gameDay(), hr = new Date().getHours();
  if (!gamesOn()) return "";
  const gameToday = dow === g && hr >= 15, gameYday = (g + 1) % 7 === dow;
  if (!gameToday && !gameYday) return "";
  const gd = gameToday ? t : addDays(t, -1);
  if (S.sessions.some((s) => s.kind === "match" && s.day === gd) || pref("gameasked", "") === gd) return "";
  return `<div class="card" style="background:linear-gradient(135deg,#2e2608,#141a10);border:1px solid #F5C45166"><div style="display:flex;gap:12px;align-items:center"><span style="font-size:30px" aria-hidden="true">🏏</span><div style="flex:1"><h2 style="margin:0">How was your game${gameToday ? " today" : " yesterday"}?</h2><p class="soft" style="margin:2px 0 0;font-size:14px">Log your runs, wickets and how you felt. It's how Crease learns when you play your best.</p></div></div>
    <div class="row2" style="margin-top:12px"><button class="btn" data-act="logmatch" data-v="${gd}">Log my game</button><button class="btn ghost" data-act="nogame" data-v="${gd}">Didn't play</button></div></div>`;
}
// Primer day: a nudge on the home screen.
function primerCard() {
  if (S.isAdmin === false || !gamesOn()) return "";
  const dow = (new Date().getDay() + 6) % 7; if ((gameDay() + 6) % 7 !== dow) return "";
  if (S.workouts.some((w) => w.plan === "primer" && w.day === today())) return `<div class="alert"><span class="dot" style="background:#FFD23F"></span><div><b>Primed.</b> Big sleep tonight, pack your bag, and go get 'em tomorrow.</div></div>`;
  return `<button class="cta" data-act="workout" data-v="primer:P" style="background:linear-gradient(135deg,#FFD23F,#F5C451)"><span>⚡ Primer day: game tomorrow<small>20 minutes to feel sharp, not sore</small></span><span aria-hidden="true" style="font-size:24px">→</span></button>`;
}
// What your best games have in common, from the matches you log.
function bestWhen() {
  const ms = S.sessions.filter((s) => s.kind === "match" && s.extra && (s.extra.runs !== undefined || s.extra.wkts !== undefined));
  if (ms.length < 3) return `<div class="card" style="background:var(--s1)"><h2>🔍 When you play your best</h2><p class="soft" style="margin:0">Log ${3 - ms.length} more match${3 - ms.length === 1 ? "" : "es"} with your runs or wickets and Crease starts spotting what your best games have in common: sleep, rest, recovery, the primer and your workload.</p></div>`;
  const bat = ms.filter((s) => s.extra.runs !== undefined).length >= ms.filter((s) => s.extra.wkts !== undefined).length;
  const score = (s) => bat ? s.extra.runs : s.extra.wkts, unit = bat ? "runs" : "wickets";
  const use = ms.filter((s) => (bat ? s.extra.runs : s.extra.wkts) !== undefined);
  const ck = (d) => S.checkins.find((c) => c.day === d);
  const did = (d) => S.sessions.some((s) => s.day === d) || S.workouts.some((w) => w.day === d);
  const overs7 = (d) => S.sessions.filter((s) => s.day < d && s.day >= addDays(d, -7)).reduce((x, s) => x + (num(s.overs) || 0), 0);
  const L = load();
  const tests = [
    ["you slept 8+ hours the night before", (s) => { const c = ck(s.day); return c ? num(c.sleep_hours) >= 8 : null; }],
    ["your recovery was 67% or higher", (s) => { const c = ck(s.day); if (!c) return null; const r = num(c.readiness) ?? readinessOf(c); return r >= 67; }],
    ["you did the primer the day before", (s) => S.workouts.some((w) => w.plan === "primer" && w.day === addDays(s.day, -1))],
    ["you rested the day before", (s) => !did(addDays(s.day, -1))],
    ["your overs that week stayed under your limit", (s) => (L.target ? overs7(s.day) <= L.target : null)],
    ["you were in a good mood going in", (s) => { const c = ck(s.day); return c && c.mood ? num(c.mood) >= 4 : null; }]
  ];
  const avg = (xs) => xs.reduce((x, s) => x + score(s), 0) / xs.length;
  const found = [];
  for (const [txt, f] of tests) {
    const yes = use.filter((s) => f(s) === true), no = use.filter((s) => f(s) === false);
    if (yes.length < 2 || no.length < 1) continue;
    const ay = avg(yes), an = avg(no), diff = ay - an;
    if (Math.abs(diff) < (bat ? 5 : 0.5)) continue;
    found.push({ txt, ay, an, diff });
  }
  found.sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
  const f1 = (n) => (bat ? Math.round(n) : Math.round(n * 10) / 10);
  const lines = found.slice(0, 3).map((x) => `<li style="margin-bottom:6px">${x.diff > 0 ? "✅" : "⚠️"} When ${x.txt}, you average <b>${f1(x.ay)} ${unit}</b> vs ${f1(x.an)} when you don't.</li>`);
  return `<div class="card" style="background:var(--s1)"><h2>🔍 When you play your best</h2>
    ${lines.length ? `<ul style="padding-left:6px;list-style:none;margin:8px 0 0">${lines.join("")}</ul><p class="note" style="margin:6px 0 0">From your last ${use.length} matches. The more games you log (with check-ins), the more Crease can tell you.</p>` : `<p class="soft" style="margin:0">No clear pattern yet from ${use.length} matches. Keep logging games and daily check-ins, and it'll show up.</p>`}</div>`;
}
// One line under the greeting, in cricket's own words. Changes each day.
function homeLine() {
  const sk = S.profile.skill || "", day = Math.floor(Date.parse(today() + "T12:00:00Z") / 864e5), dow = (new Date().getDay() + 6) % 7;
  if (gamesOn() && gameDay() === dow) return "Game day. Watch the ball, back yourself.";
  const L = ["New day, new ball.", "What's on today?", "One ball at a time.", ...(/bowler|all-rounder/.test(sk) ? ["Top of off. Every time.", "Hit the seam, trust the work.", "Wickets start with days like today."] : sk === "keeper" ? ["Soft hands, loud voice.", "Stay low. Stay ready."] : ["Head still. Watch it late.", "Take guard. Start again.", "Bat time first. Runs follow."])];
  return L[day % L.length];
}
// One clear message for the day, from today's check-in. Stays quiet if a warning is already showing.
function todayCall(r, sore) {
  const k = injuryRisk();
  if (r === null || (!k.noData && k.level !== "Low")) return "";
  const game = gamesOn() && gameDay() === (new Date().getDay() + 6) % 7;
  const [h, p] = sore && r >= 34 ? ["Look after yourself", `You said you're sore: ${esc(sore)}. Keep it light there, and tell a parent or coach if it hurts.`] : r >= 67 ? (game ? ["Ready to play", "You've recovered well. Warm up properly and enjoy it."] : ["Good to go", "You've recovered well. A good day for your main session."])
    : r >= 34 ? (game ? ["Take your time today", "You're not fully fresh. Do a longer warm-up."] : ["Train smart", "You're not fully fresh. Quality over quantity today."])
    : ["Take it easy", "Your body needs a lighter day."];
  return `<div class="call" style="--c:${readyColor(r)}"><span>TODAY</span><b>${h}</b><p>${p}</p></div>`;
}
function home() {
  if (S.profile.role === "coach") return coachHome();
  const t = today(), c = S.checkins.find((x) => x.day === t), L = load();
  const rec = recoveryNow(c), rf = rec ? rec.rf : recentFeel(), r = rec ? rec.score : null;
  const first = esc(S.profile.name.split(" ")[0]);
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  let alert = "";
  if (L.ratio !== null && L.ratio > 1.5 && L.acute >= 10) alert = `<div class="alert bad"><span class="dot" style="background:var(--coral)"></span><div><b>Big jump in overs.</b> You've bowled ${fmt(L.acute)} this week, about ${fmt(L.ratio)}× your usual. Sudden spikes are when bowlers get hurt, so ease back and talk to your coach.</div></div>`;
  else if (L.breaks.length) alert = `<div class="alert warn"><span class="dot" style="background:var(--gold)"></span><div><b>Over the bowling guideline.</b> ${esc(L.breaks.map((b) => cap(b.t)).join(". "))}. Take a day or two off bowling.</div></div>`;
  else if (L.target && L.acute > L.target) alert = `<div class="alert warn"><span class="dot" style="background:var(--gold)"></span><div><b>Over your weekly limit.</b> ${fmt(L.acute)} of ${L.target} overs in the last 7 days. Take a lighter few days.</div></div>`;
  else if (r !== null && r < 34) alert = `<div class="alert warn"><span class="dot" style="background:var(--gold)"></span><div><b>Low recovery today.</b> Keep it light: skills, fielding or recovery. If something hurts, tell a parent or coach.</div></div>`;
  const lastS = S.sessions[0];
  return `<div class="top">${logo}<span class="tr">${meBtn()}</span></div>
  <div class="greet" style="margin:2px 0 14px"><h1 style="font-size:26px;line-height:1.15;margin:0">${greet}, ${first} 👋</h1><p style="margin:4px 0 0;color:var(--mute,#9aa59f);font-size:15px">${esc(homeLine())}</p></div>
  <div class="rings${bats() && showLoad() ? " four" : ""}">
    <button class="ring" data-act="checkin" aria-label="Recovery ${r ?? "not checked in"}">${ringSvg(r === null ? 0 : r / 100, r === null ? "#2C3631" : readyColor(r), `<div class="v">${r === null ? "–" : r}<span class="u">${r === null ? "" : "%"}</span></div>`)}
      <div class="l" style="color:${r === null ? "var(--mut)" : readyColor(r)}">RECOVERY</div><div class="s">${r === null ? "Check in to see it" : rf && rf.sore.length ? `Sore ${esc(rf.sore[0].toLowerCase())}` : rf && rf.feel <= 2 ? "Felt flat" : rec.big >= 8 ? "Big day yesterday" : r >= 67 ? "Good to push" : r >= 34 ? "Train smart" : "Go easy"}</div></button>
    ${showLoad() ? `<button class="ring${!L.jr && L.target && L.acute >= L.target ? " full" : ""}" id="loadring" data-tab="load" aria-label="Load ${L.ring.val} ${L.ring.unit}">${ringSvg(L.ring.frac, L.ring.color, `<div class="v">${L.ring.val}</div><div class="u">${L.ring.unit}</div>`)}
      <div class="l" style="color:var(--sky)">LOAD</div><div class="s">${L.ring.sub}</div></button>` : ""}
    ${bats() ? batRing() : ""}
    ${(() => { const sv = strainOf(today()), y = strainOf(addDays(today(), -1)); return `<button class="ring" data-tab="load" aria-label="Strain today ${sv} out of 21">${ringSvg(sv / 21, strainColor(sv), `<div class="v">${sv}</div><div class="u">of 21</div>`)}
      <div class="l" style="color:${strainColor(sv)}">STRAIN</div><div class="s">${sv === 0 ? (y ? `Yesterday ${y}` : "Nothing yet today") : sv >= 14 ? "Big day" : sv >= 10 ? "Solid work" : "Light"}</div></button>`; })()}
  </div>
  ${!S.sessions.length ? `<button class="cta" data-act="log"><span>Log your last net or game<small>About 20 seconds · starts your count</small></span><span aria-hidden="true" style="font-size:24px">→</span></button>` : c ? "" : `<button class="cta" data-act="checkin"><span>Daily check-in<small>30 seconds · how did you sleep and feel?</small></span><span aria-hidden="true" style="font-size:24px">→</span></button>`}
  ${alert}
  ${(() => { const r = injuryRisk(); return r.noData || r.level === "Low" ? "" : `<button class="alert${r.level === "High" ? " bad" : ""}" data-tab="load" style="width:100%;text-align:left;border:0;color:inherit"><span class="dot" style="background:${r.color}"></span><div><b>Injury risk: ${r.level}.</b> ${esc(r.why[0] ? r.why[0][0].toUpperCase() + r.why[0].slice(1) : "")}. Tap for more.</div></button>`; })()}
  ${alert ? "" : todayCall(r, rf && rf.sore.length ? rf.sore[0].toLowerCase() : "")}
  <div style="display:flex;justify-content:center;gap:6px;margin:0 0 12px">${S.sessions.some((s) => s.day >= addDays(today(), -6)) || S.workouts.some((w) => w.day >= addDays(today(), -6)) ? `<button class="link" data-act="shareday" style="min-height:32px;padding:0 10px;font-size:13px;font-weight:700;color:var(--lime)">Share my training</button>` : ""}<button class="link" data-act="sharerings" style="min-height:32px;padding:0 10px;font-size:13px;font-weight:700;color:var(--soft)">Share my rings</button></div>
  ${coachMsgCard()}
  ${playerSessionsCard()}
  ${teamCards()}
  ${gameCard()}
  ${primerCard()}
  ${streakStrip()}
  ${remindCard()}
  ${trialBanner()}
  ${roadCard()}
  ${focusCard()}
  ${homeTiles()}
  <div class="card"><h2>This week</h2><div class="stats">
    <div class="stat"><b>${L.n7}</b><span>sessions</span></div><div class="stat"><b>${showLoad() ? fmt(L.acute) : batWeek()}</b><span>${showLoad() ? "overs" : "balls faced"}</span></div><div class="stat"><b>${Math.round(L.mins7 / 6) / 10}</b><span>hours</span></div></div></div>
  <div class="card"><h2>Last entry</h2>${lastS ? entryHtml(lastS, false) : `<p class="empty" style="padding:8px">Nothing logged yet. Tap <b style="color:var(--lime)">+</b> after your next session.</p>`}</div>`;
}

// ---------- streak (Duolingo style) ----------
// A day counts if you checked in, logged a session, did a gym workout or ticked a drill.
// Today not done yet doesn't break it: the streak runs up to yesterday until midnight.
function streak() {
  const t = today(), days = new Set();
  for (const x of S.checkins) days.add(x.day);
  for (const x of S.sessions) days.add(x.day);
  for (const x of S.workouts) days.add(x.day);
  if ((S.profile.drills || []).some((d) => d.done === t)) days.add(t);
  const doneToday = days.has(t);
  let n = 0, d = doneToday ? t : addDays(t, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  const best = Math.max(n, Number(pref("streakBest", "0")) || 0);
  if (best > (Number(pref("streakBest", "0")) || 0)) setPref("streakBest", String(best));
  const week = []; for (let i = 6; i >= 0; i--) { const dd = addDays(t, -i); week.push({ d: dd, on: days.has(dd), today: i === 0 }); }
  return { n, doneToday, best, week };
}
const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
function streakStrip() {
  const k = streak(), at = k.n > 0 && !k.doneToday;
  const msg = k.doneToday ? (k.n === 1 ? "Day 1 done. Come back tomorrow to make it 2." : "Streak safe for today. See you tomorrow.")
    : k.n ? "Keep it alive today: check in, train or tick a drill."
    : "Start a streak today. Check in, log a session or do a workout.";
  const next = STREAK_MILESTONES.find((m) => m > k.n);
  const L = ["S", "M", "T", "W", "T", "F", "S"];
  // celebrate milestones once
  if (k.n > (Number(pref("streakBest", 0)) || 0)) setTimeout(checkMilestones, 400);
  return `<button class="streak${at ? " risk" : k.doneToday ? " safe" : ""}" data-act="streakinfo" aria-label="${k.n} day streak">
    <span class="flame${k.doneToday ? " lit" : ""}" aria-hidden="true">🔥</span>
    <span class="sk-main"><b>${k.n} day${k.n === 1 ? "" : "s"}</b><span class="sk-msg">${esc(msg)}</span></span>
    <span class="sk-week" aria-hidden="true">${k.week.map((w) => `<i class="${w.on ? "on" : ""}${w.today ? " td" : ""}"><em>${L[new Date(w.d + "T12:00:00").getDay()]}</em></i>`).join("")}</span>
  </button>
  ${next && k.n ? `<div class="sk-next">${next - k.n} more day${next - k.n === 1 ? "" : "s"} to a ${next}-day streak · best ${k.best}</div>` : ""}`;
}

// Home tiles: each one looks different so the screen isn't five copies of the same row.
function homeTiles() {
  const pb = num(S.profile.speed_pb), wkend = [0, 5, 6].includes(new Date().getDay());
  let wg = {}; try { wg = JSON.parse(pref("weekGoal", "{}")); } catch (x) {}
  const goals = (S.profile.goals || []).filter((g) => !g.done);
  const goalLine = wg.text && !wg.result ? wg.text : goals[0] ? goals[0].text : "";
  const dots = [[38, 30], [44, 44], [52, 38], [47, 58], [40, 52], [56, 50]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${i < 4 ? "#46D17A" : "#FF7A59"}"/>`).join("");
  return `
  <button class="hero" data-act="analyse">
    <span class="hero-k">AI COACH</span>
    <b>Film a ball.<br>Get coached.</b>
    <span class="hero-s">Pace, spin or batting. Speed, technique and drills to fix it.</span>
    <span class="hero-go">Start analysis <span aria-hidden="true">→</span></span>
    <svg class="hero-art" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="10"/><circle cx="60" cy="60" r="34" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="8"/><path d="M60 4a56 56 0 0 1 56 56" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="10" stroke-linecap="round"/></svg>
  </button>
  <div class="tile2">
    <button class="tile speed" data-act="speed"><span class="tk">MY SPEED</span>
      ${pb ? `<b class="big">${Math.round(pb)}</b><span class="unit">km/h PB</span>` : `<b class="big dim">?</b><span class="unit">Tap to find out</span>`}
      <svg class="gauge" viewBox="0 0 100 56" aria-hidden="true"><path d="M8 50a42 42 0 0 1 84 0" fill="none" stroke="#2C3631" stroke-width="8" stroke-linecap="round"/><path d="M8 50a42 42 0 0 1 84 0" fill="none" stroke="#FF7A59" stroke-width="8" stroke-linecap="round" stroke-dasharray="132" stroke-dashoffset="${132 - Math.min(1, (pb || 0) / 150) * 132}"/></svg></button>
    <button class="tile lead" data-act="leader"><span class="tk">LEADERBOARD</span>
      <div class="podium" aria-hidden="true"><i style="height:26px"></i><i style="height:40px"><em>1</em></i><i style="height:18px"></i></div>
      <span class="unit">Who's fastest this week?</span></button>
  </div>
  <button class="week${wkend ? " hot" : ""}" data-act="week">
    <span class="wk-l"><span class="tk" style="color:#B08CFF">WEEKLY CHECK-IN${wkend ? " · WEEKEND" : ""}</span>
    <b>${goalLine ? "Goal: " + esc(goalLine) : "How did you go this week?"}</b>
    <span class="muted">${wkend ? "See what improved and set next week's goal." : "This week vs last week, and your goal."}</span></span>
    <svg viewBox="0 0 60 36" width="64" height="38" aria-hidden="true"><path d="M2 32 L16 22 L28 26 L42 12 L58 4" fill="none" stroke="#B08CFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="58" cy="4" r="3.5" fill="#B08CFF"/></svg>
  </button>
  <div class="tile2">
    <button class="tile pitch" data-act="hawk"><svg viewBox="0 0 96 96" class="pitchart" aria-hidden="true"><path d="M30 6h36l10 86H20z" fill="#1E3A2A" stroke="#46D17A" stroke-opacity=".5"/><path d="M27 30h42" stroke="#fff" stroke-opacity=".35"/>${dots}</svg>
      <span class="tk" style="color:#46D17A">PITCH MAP</span><span class="unit">Where every ball landed</span></button>
    <button class="tile mind" data-act="mindset"><span class="breath" aria-hidden="true"></span>
      <span class="tk" style="color:var(--sky)">MINDSET</span><span class="unit">Breathe, routines, match prep</span></button>
  </div>`;
}

// ---------- balls faced: the batting version of overs ----------
// Nets and games both keep balls faced in extra.balls. It's a training count, not an injury warning.
const BAT_COL = "#FF9F43", BAT_GOAL = { batter: 200, keeper: 150, "all-rounder": 120 };
const bats = () => !!BAT_GOAL[S.profile && S.profile.skill];
const showLoad = () => !["batter", "keeper"].includes(S.profile && S.profile.skill) || S.sessions.some((s) => num(s.overs) > 0 && s.day >= addDays(today(), -27)); // a batter who bowls still gets the bowling ring
const facedOf = (s) => (["nets", "match"].includes(s.kind) && s.extra && num(s.extra.balls)) || 0;
const facedIn = (from, to) => S.sessions.filter((s) => s.day >= from && s.day <= to).reduce((a, s) => a + facedOf(s), 0);
const batGoal = () => num(pref("batGoal", "")) || BAT_GOAL[S.profile && S.profile.skill] || 120;
const batWeek = () => facedIn(addDays(today(), -6), today());
function batRing() {
  const n = batWeek(), g = batGoal();
  return `<button class="ring" data-act="batting" aria-label="Batting: ${n} balls faced of ${g} in the last 7 days">${ringSvg(n / g, BAT_COL, `<div class="v">${n}</div><div class="u">of ${g} balls</div>`)}
      <div class="l" style="color:${BAT_COL}">BATTING</div><div class="s">${n >= g ? "Goal hit" : "Last 7 days"}</div></button>`;
}
function batCard() {
  const t = today(), days = [6, 5, 4, 3, 2, 1, 0].map((i) => addDays(t, -i)), per = days.map((d) => facedIn(d, d)), mx = Math.max(1, ...per);
  return `<div class="card"><h2>Balls faced, last 7 days</h2><div class="bars">${per.map((n, i) => `<div class="b"><span>${n || ""}</span><i style="height:${(n / mx) * 100}%;background:${BAT_COL}"></i><span>${esc(new Date(days[i] + "T12:00:00").toLocaleDateString("en-AU", { weekday: "narrow" }))}</span></div>`).join("")}</div></div>`;
}
function battingSheet() {
  const t = today(), week = batWeek(), w = S.sessions.filter((s) => s.day >= addDays(t, -6)), nets = w.filter((s) => s.kind === "nets").reduce((a, s) => a + facedOf(s), 0);
  const weeks = [3, 2, 1, 0].map((i) => facedIn(addDays(t, -7 * i - 6), addDays(t, -7 * i))), wmx = Math.max(1, ...weeks);
  let g = batGoal();
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Balls faced</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div style="display:flex;align-items:baseline;gap:10px;margin:0 0 2px"><b style="font-size:52px;line-height:1;letter-spacing:-.04em">${week}</b><span class="soft" style="font-weight:700">in the last 7 days</span></div>
  <p class="muted" style="margin:0 0 14px">${week ? `${nets} in the nets · ${week - nets} in games` : "Log a net and add the balls you faced."}</p>
  <button class="btn" id="bflog" style="margin-bottom:12px">Log a net</button>
  ${batCard()}
  <div class="card"><h2>Week by week</h2><div class="bars">${weeks.map((n, i) => `<div class="b"><span>${n}</span><i style="height:${(n / wmx) * 100}%;background:${BAT_COL}"></i><span>${i === 3 ? "This wk" : 3 - i + " ago"}</span></div>`).join("")}</div></div>
  <div class="card"><div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2 style="margin:0">Weekly goal</h2><span class="muted" style="font-size:14px">Balls faced</span></div>
    <button type="button" class="chip" id="bgm" aria-label="Lower goal" style="min-width:44px">−</button><b id="bgv" aria-live="polite" style="min-width:48px;text-align:center;font-size:22px">${g}</b><button type="button" class="chip" id="bgp" aria-label="Raise goal" style="min-width:44px">+</button></div></div>
  <p class="note">Not sure of the number? One over is 6 balls, so 5 overs of throwdowns is 30.</p>`);
  const set = (d) => { g = Math.max(30, Math.min(2000, g + d)); $("bgv").textContent = g; setPref("batGoal", String(g)); render(); };
  $("bgm").onclick = () => set(-30); $("bgp").onclick = () => set(30);
  $("bflog").onclick = () => logSheet(null, { kind: "nets" });
}

function entryHtml(s, del) {
  const [label, col] = KINDS[s.kind] || KINDS.other;
  const bits = [s.minutes ? s.minutes + " min" : "", num(s.overs) ? fmt(num(s.overs)) + " overs" : "", s.kind === "nets" && facedOf(s) ? facedOf(s) + (facedOf(s) === 1 ? " ball" : " balls") + " faced" : "", s.effort ? "effort " + s.effort + "/10" : ""].filter(Boolean).join(" · ");
  const x = s.extra || {}, mood = x.mood ? MOODS[x.mood - 1] : null;
  const bat = x.runs !== undefined ? `${x.runs}${x.out === false ? "*" : ""}${x.balls ? ` (${x.balls})` : ""}` : "", bowl = x.wkts !== undefined || x.conceded !== undefined ? `${x.wkts ?? 0}/${x.conceded ?? "-"}` : "";
  const feats = [x.runs >= 100 ? "💯 Century. Raise the bat!" : x.runs >= 50 ? "🏏 Half-century. Raise the bat!" : "", x.wkts >= 5 ? "☝️ Five-for. Keep the ball!" : "", x.runs === 111 ? "🦵 Nelson. One leg up!" : ""].filter(Boolean);
  const scorecard = [bat && "🏏 " + bat, bowl && "🎯 " + bowl, x.catches ? "🧤 " + x.catches + (x.catches === 1 ? " catch" : " catches") : ""].filter(Boolean).join("  ·  ");
  return `<div class="entry"><div class="tag" style="background:${col}">${esc(label.slice(0, 3).toUpperCase())}</div><div style="flex:1">
  <div class="t">${esc(label)} <span class="m">· ${esc(nice(s.day))}</span>${mood ? ` <span title="${esc(mood[1])}">${mood[0]}</span>` : ""}</div><div class="m">${esc(bits || "No details")}${s._off ? ' <span class="offm">· not sent yet</span>' : ""}</div>
  ${scorecard ? `<div class="scoreline">${esc(scorecard)}</div>` : ""}${s.kind === "match" && feats.length ? `<div style="font-size:14px;font-weight:800;color:var(--gold);margin-top:4px">${feats.map(esc).join("<br>")}</div>` : ""}${x.best ? `<p><b style="color:#FF9F43">⭐ Best moment:</b> ${esc(x.best)}</p>` : ""}
  ${s.went_well ? `<p><b style="color:var(--lime)">Went well:</b> ${esc(s.went_well)}</p>` : ""}${s.work_on ? `<p><b style="color:var(--gold)">Work on:</b> ${esc(s.work_on)}</p><button class="link" data-act="planfocus" data-v="${esc(s.id)}" style="padding:4px 0;min-height:36px;font-size:14px">📅 Plan when to work on this</button>` : ""}</div>
  <div style="display:flex;flex-direction:column;align-items:flex-end"><button class="x" data-edit="${esc(s.id)}" aria-label="Edit this entry" style="font-size:14px;font-weight:700;color:var(--lime)">Edit</button>
  <button class="x" data-del="${esc(s.id)}" aria-label="Delete this entry">×</button></div></div>`;
}

// Diary summary: this month in numbers, match stats for the season, and a 4-week activity strip.
// Start of season vs now: two bowling clips side by side, lined up at release, in slow motion, with the numbers that changed.
async function compareSheet() {
  if (S.isAdmin === false || onPro()) return premiumSheet("Season compare is Premium: put your action from the start of the season next to today's, lined up at release, and see exactly what changed.");
  const pick = (id, l, sub) => `<label class="card" style="display:block;background:var(--s1);cursor:pointer"><b>${l}</b><br><span class="muted" style="font-size:14px" id="${id}-n">${sub}</span><input id="${id}" type="file" accept="video/*" hidden></label>`;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Then vs now</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Pick a bowling clip from the start of the season (or pre-season) and one from now. Crease lines them up at release, plays them side by side in slow motion, and shows what changed.</p>
  ${pick("cpa", "1. Then", "Start of season or pre-season clip")}${pick("cpb", "2. Now", "Your latest clip")}
  <p class="note">Best if both are filmed from the same side and distance. Videos stay on your phone.</p>
  <p class="err" id="cperr"></p><button class="btn" id="cpgo" disabled>Compare</button><div id="cpout"></div>`);
  const files = {};
  for (const id of ["cpa", "cpb"]) $(id).onchange = (e) => { const f = e.target.files[0]; if (!f) return; files[id] = f; $(id + "-n").textContent = "✅ " + f.name; $("cpgo").disabled = !(files.cpa && files.cpb); };
  $("cpgo").onclick = async () => {
    $("cpgo").disabled = true; $("cperr").textContent = ""; const res = {};
    for (const [id, nm] of [["cpa", "then"], ["cpb", "now"]]) {
      $("cpout").innerHTML = `<p class="soft" style="text-align:center">Finding your release in the "${nm}" clip…</p>`;
      try { res[id] = await window.Analyse.analyse(files[id], { mode: "bowl", style: pref("style", "pace"), arm: pref("arm", "right"), heightCm: Number(pref("height", "")) || null }, () => {}); } catch (x) { res[id] = null; }
    }
    const ua = URL.createObjectURL(files.cpa), ub = URL.createObjectURL(files.cpb), ta = res.cpa && res.cpa.tRelease, tb = res.cpb && res.cpb.tRelease;
    const rows = Object.keys(LABEL).filter((k) => res.cpa && res.cpb && res.cpa.raw && res.cpb.raw && res.cpa.raw[k] != null && res.cpb.raw[k] != null).map((k) => {
      const [l, f] = LABEL[k], a = res.cpa.raw[k], b = res.cpb.raw[k]; return `<div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid var(--s2)"><b>${esc(l)}</b><span>${esc(f(a))} <span class="muted">→</span> <b style="color:var(--lime)">${esc(f(b))}</b></span></div>`; });
    $("cpout").innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px">
      <div><div class="note" style="margin:0 0 4px;text-align:center;font-weight:800">THEN</div><video id="cva" src="${ua}" playsinline muted preload="auto" style="width:100%;border-radius:12px;background:#111;aspect-ratio:9/16;object-fit:cover"></video></div>
      <div><div class="note" style="margin:0 0 4px;text-align:center;font-weight:800;color:var(--lime)">NOW</div><video id="cvb" src="${ub}" playsinline muted preload="auto" style="width:100%;border-radius:12px;background:#111;aspect-ratio:9/16;object-fit:cover"></video></div></div>
      ${ta == null || tb == null ? `<p class="note">Couldn't find the release in ${ta == null && tb == null ? "either clip" : ta == null ? "the \"then\" clip" : "the \"now\" clip"}, so they start from the beginning.</p>` : ""}
      <div class="row2" style="margin:10px 0"><button class="btn" id="cvplay">▶ Play together (slow-mo)</button><button class="btn ghost" id="cvrel">Freeze at release</button></div>
      ${rows.length ? `<div class="card" style="background:var(--s1)"><h2>What changed</h2>${rows.join("")}</div>` : ""}`;
    const va = $("cva"), vb = $("cvb"), sa = Math.max(0, (ta ?? 1.2) - 1.2), sb = Math.max(0, (tb ?? 1.2) - 1.2);
    const ready = (v) => new Promise((r) => (v.readyState >= 1 ? r() : v.addEventListener("loadedmetadata", r, { once: true })));
    $("cvplay").onclick = async () => { await Promise.all([ready(va), ready(vb)]); va.pause(); vb.pause(); va.currentTime = sa; vb.currentTime = sb; va.playbackRate = vb.playbackRate = 0.25; await Promise.all([va.play().catch(() => {}), vb.play().catch(() => {})]); setTimeout(() => { va.pause(); vb.pause(); }, 10000); };
    $("cvrel").onclick = async () => { await Promise.all([ready(va), ready(vb)]); va.pause(); vb.pause(); va.currentTime = ta ?? 0; vb.currentTime = tb ?? 0; };
    $("cpgo").disabled = false;
  };
}
function wrappedBtn() {
  return `<button class="card" data-act="compare" style="display:flex;align-items:center;gap:14px;width:100%;text-align:left"><span style="font-size:30px" aria-hidden="true">🎞️</span><span style="flex:1"><b style="font-size:18px">Then vs now</b><br><span class="muted" style="font-size:14px">Your action from the start of the season next to today's, lined up at release.</span></span><span aria-hidden="true" style="font-size:22px">→</span></button>` + `<button class="card" data-act="wrapped" style="display:flex;align-items:center;gap:14px;width:100%;text-align:left;background:#000;border:1px solid #2BFF8855;color:#fff">
    <span style="width:54px;height:54px;border-radius:50%;border:6px solid #2BFF88;box-shadow:0 0 18px #2BFF8888;flex:none" aria-hidden="true"></span>
    <span style="flex:1"><b style="font-size:18px">Your season Wrapped</b><br><span style="color:#8A8F98;font-size:14px">Strain, recovery, fastest ball, best game, streak. Made to share.</span></span><span aria-hidden="true" style="font-size:22px">→</span></button>`;
}
// Story-sized image (1080 x 1920) of today's recovery, load and strain rings, to share.
// ---------- Share my day: everything logged today on one picture, for Instagram and TikTok ----------
// Numbers only. Notes, mood and sore spots never go on the picture.
const SPORT_E = { Run: "🏃", Ride: "🚴", Swim: "🏊", Walk: "🚶", Hike: "🥾" };
const CRICKET = ["match", "nets", "fielding"];
// 4.3 overs is 4 overs and 3 balls.
const ballsIn = (o) => { const w = Math.floor(o), d = Math.round((o - w) * 10); return d <= 5 ? w * 6 + d : Math.round(o * 6); };
const ballsStat = (l) => { const n = l.reduce((a, x) => a + ballsIn(num(x.overs) || 0), 0); return [String(n), n === 1 ? "BALL" : "BALLS"]; };
// A line only cricketers get. Picked to suit what they did; they can swap it or take it off.
function dayLines(items, week) {
  const sk = (S.profile && S.profile.skill) || "", bowler = /bowler|all-rounder/.test(sk), has = (k) => items.some((x) => x.k === k), bowled = items.some((x) => x.k === "nets" && x.ov), out = [];
  if (week && bowler) out.push("All this for six good balls.");
  if (has("match")) out.push("Left it all out in the middle.", "Whites need a wash.");
  if (bowled) out.push(...(sk === "spin bowler" ? ["Toss it up. Trust the drift.", "Slow is the new quick."] : sk === "fast bowler" ? ["Top of off. Again. And again.", "Somewhere, an opener just got nervous."] : ["Top of off. Again. And again."]));
  else if (has("nets")) out.push("Just one more throwdown. It's never one more.", "Watch the ball. That's the whole secret.");
  if (has("fielding")) out.push("Catches win matches.", "Soft hands. Hard work.");
  if (has("run")) out.push(...(sk === "fast bowler" ? ["Basically one long run-up."] : bowler ? [] : ["Quick singles don't run themselves."]));
  if (has("gym")) out.push(...(bowler ? ["Built in the gym. Bowled at the top of off."] : sk === "keeper" ? ["300 squats a day. They're called overs."] : ["Strong base. Long boundaries."]));
  out.push("Cricket's a summer sport. Training isn't.");
  return [...new Set(out)];
}
function dayItems() {
  const t = today(), clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const wos = S.workouts.filter((w) => w.day === t).slice(), out = [];
  const lift = (w) => { const sets = (w && w.sets) || [], n = sets.reduce((a, e) => a + (e.reps || []).length, 0), kg = Math.round(sets.reduce((a, e) => a + (Number(e.kg) || 0) * (e.reps || []).reduce((b, r) => b + (Number(r) || 0), 0), 0)); return [n ? [String(n), n === 1 ? "SET" : "SETS"] : null, kg ? (kg >= 1000 ? [fmt(kg / 1000) + "t", "LIFTED"] : [kg + "kg", "LIFTED"]) : null]; };
  for (const s of S.sessions.filter((x) => x.day === t)) {
    const x = s.extra || {}, mins = num(s.minutes) ? [String(num(s.minutes)), "MIN"] : null, eff = num(s.effort) ? [`${s.effort}/10`, "EFFORT"] : null, ov = num(s.overs) ? [fmt(num(s.overs)), num(s.overs) === 1 ? "OVER" : "OVERS"] : null;
    let e = (KIND_TILE[s.kind] || ["⚡"])[0], name = (KINDS[s.kind] || KINDS.other)[0], col = (KINDS[s.kind] || KINDS.other)[1], st;
    if (s.kind === "gym") {
      const m = /Session \w+: (.+?) \(\d+ exercises?\)/.exec(s.went_well || ""), w = m ? wos.shift() : null;
      if (m) name = m[1]; st = [mins, ...lift(w), eff];
    } else if (x.sport && s.kind === "other") {
      const km = num(x.km), secs = num(x.secs) || (num(s.minutes) || 0) * 60, sp = x.sport;
      e = SPORT_E[sp] || "⚡"; name = sp === "Other" ? "Cardio" : sp; col = "#FF9F43";
      st = [km ? [fmt2(km), "KM"] : null, secs ? [clock(secs), "TIME"] : null, km && secs ? (sp === "Ride" ? [fmt(km / (secs / 3600)), "KM/H"] : sp === "Swim" ? null : [clock(Math.round(secs / km)), "PER KM"]) : null, eff];
    } else if (s.kind === "match") {
      st = [x.runs !== undefined ? [`${x.runs}${x.out === false ? "*" : ""}`, x.runs === 1 ? "RUN" : "RUNS"] : null, x.wkts !== undefined && x.conceded !== undefined ? [`${x.wkts}/${x.conceded}`, "BOWLING"] : x.wkts !== undefined ? [String(x.wkts), x.wkts === 1 ? "WICKET" : "WICKETS"] : null, ov, x.catches ? [String(x.catches), x.catches === 1 ? "CATCH" : "CATCHES"] : null, mins, eff];
    } else { const f = s.kind === "nets" && facedOf(s); st = [ov, f ? [String(f), "FACED"] : ov ? ballsStat([s]) : null, mins, eff]; }
    out.push({ e, name, col, k: s.kind === "other" && x.sport ? (x.sport === "Run" ? "run" : "cardio") : s.kind, ov: num(s.overs) || 0, st: st.filter(Boolean).slice(0, 3) });
  }
  out.reverse(); // the order they did it in
  // A workout saved without its diary entry still counts.
  if (!S.sessions.some((x) => x.day === t && x.kind === "gym")) for (const w of wos) out.push({ e: "🏋️", name: "Gym", col: KINDS.gym[1], k: "gym", ov: 0, st: lift(w).filter(Boolean) });
  return out;
}
// The last 7 days added up by type, most time first.
const weekTo = () => S.weekTo || today(); // the share picture can also be for a week that has just finished
const weekFrom = () => addDays(weekTo(), -6);
function weekItems() {
  const from = weekFrom(), t = weekTo(), ses = S.sessions.filter((x) => x.day >= from && x.day <= t), wos = S.workouts.filter((w) => w.day >= from && w.day <= t), g = {};
  const hrs = (m) => (m < 60 ? [String(m), "MIN"] : [`${Math.floor(m / 60)}h${m % 60 ? " " + (m % 60) : ""}`, "TIME"]), pl = (n, w) => [String(n), n === 1 ? w : w + "S"], sum = (l, k) => l.reduce((a, x) => a + (num(k(x)) || 0), 0);
  for (const x of ses) { const k = x.kind === "other" && x.extra && x.extra.sport ? "s:" + x.extra.sport : x.kind; (g[k] = g[k] || []).push(x); }
  const gymDays = new Set(ses.filter((x) => x.kind === "gym").map((x) => x.day)), extraGym = wos.filter((w) => !gymDays.has(w.day)).length;
  if (extraGym && !g.gym) g.gym = [];
  return Object.entries(g).map(([k, l]) => {
    const mins = sum(l, (x) => x.minutes), tm = mins ? hrs(Math.round(mins)) : null, ov = sum(l, (x) => x.overs), nb = l.reduce((a, x) => a + ballsIn(num(x.overs) || 0), 0), ovs = ov ? [`${Math.floor(nb / 6)}${nb % 6 ? "." + (nb % 6) : ""}`, nb === 6 ? "OVER" : "OVERS"] : null, n = l.length;
    let e = (KIND_TILE[k] || ["⚡"])[0], [name, col] = KINDS[k] || KINDS.other, st;
    if (k === "gym") { const kg = Math.round(wos.reduce((a, w) => a + (w.sets || []).reduce((b, z) => b + (Number(z.kg) || 0) * (z.reps || []).reduce((c, q) => c + (Number(q) || 0), 0), 0), 0)); st = [pl(n + extraGym, "SESSION"), tm, kg ? [kg >= 1000 ? fmt(kg / 1000) + "t" : kg + "kg", "LIFTED"] : null]; }
    else if (k.startsWith("s:")) { const sp = k.slice(2), km = sum(l, (x) => x.extra.km); e = SPORT_E[sp] || "⚡"; name = sp === "Other" ? "Cardio" : sp; col = "#FF9F43"; st = [pl(n, sp === "Run" ? "RUN" : sp === "Ride" ? "RIDE" : sp === "Swim" ? "SWIM" : sp === "Walk" ? "WALK" : "SESSION"), km ? [fmt(km), "KM"] : null, tm]; }
    else if (k === "match") { const has = (q) => l.some((x) => x.extra && x.extra[q] !== undefined), tot = (q) => sum(l, (x) => x.extra && x.extra[q]); st = [[String(n), n === 1 ? "GAME" : "GAMES"], has("runs") ? pl(tot("runs"), "RUN") : null, has("wkts") ? pl(tot("wkts"), "WICKET") : null, ovs, tm]; }
    else { const f = k === "nets" ? l.reduce((a, x) => a + facedOf(x), 0) : 0, fs = f ? [String(f), "FACED"] : null; st = ovs ? [ovs, fs || ballsStat(l), tm] : [pl(n, "SESSION"), fs, tm]; }
    return { e, name, col, mins, k: k === "s:Run" ? "run" : k.startsWith("s:") ? "cardio" : k, ov, st: st.filter(Boolean).slice(0, 3) };
  }).sort((a, b) => (CRICKET.includes(b.k) - CRICKET.includes(a.k)) || b.mins - a.mins); // cricket first
}
const fmt2 = (n) => (Math.round(n * 100) / 100).toString();
const DAY_MAX = 4;
// The Crease mark: an open ring with three stumps and the bails.
function drawMark(x, cx, cy, r) {
  x.save(); x.lineCap = "round"; x.lineWidth = r * .2; x.strokeStyle = "rgba(255,255,255,.1)"; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = "#C8F031"; x.beginPath(); x.arc(cx, cy, r, -Math.PI / 2, Math.PI); x.stroke();
  x.fillStyle = "#F2F5F3"; const w = r * .13; [-.3, 0, .3].forEach((k) => { x.beginPath(); x.roundRect(cx + k * r - w / 2, cy - r * .34, w, r * .84, w / 2); x.fill(); });
  x.fillStyle = "#C8F031"; [-.17, .17].forEach((k) => { x.beginPath(); x.roundRect(cx + k * r - r * .14, cy - r * .5, r * .28, r * .09, r * .045); x.fill(); }); x.restore();
}
function drawDay(items, sticker, week, line) {
  const F = (w, s, it) => `${it ? "italic " : ""}${w} ${s}px system-ui, -apple-system, "Segoe UI", sans-serif`, n = items.length, sv = strainOf(today());
  const days = week ? [6, 5, 4, 3, 2, 1, 0].map((i) => addDays(weekTo(), -i)) : [], did = days.map((d) => S.sessions.some((s) => s.day === d) || S.workouts.some((w) => w.day === d)), nd = did.filter(Boolean).length;
  const rowH = sticker ? 232 : n === 1 ? 380 : n === 2 ? 340 : n === 3 ? 290 : 232, gap = 22, head = sticker ? 120 : 0;
  const c = document.createElement("canvas"); c.width = 1080; c.height = sticker ? head + n * rowH + (n - 1) * gap + 110 : 1920; const x = c.getContext("2d");
  const fit = (txt, w, s, max, it) => { do x.font = F(w, s, it); while (x.measureText(txt).width > max && (s -= 2) > 20); return s; };
  const who = ((S.profile && S.profile.skill) || "cricketer").toUpperCase(), intro = `${week ? "WEEK" : "DAY"} IN THE LIFE OF ${/^[AEIOU]/.test(who) ? "AN" : "A"}`;
  let y = head;
  if (!sticker) {
    x.fillStyle = "#070A08"; x.fillRect(0, 0, 1080, 1920);
    const g = x.createRadialGradient(900, 60, 20, 900, 60, 1150); g.addColorStop(0, "rgba(200,240,49,.22)"); g.addColorStop(1, "rgba(200,240,49,0)"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    // The pitch in hairlines: both edges and the popping crease.
    x.strokeStyle = "rgba(255,255,255,.1)"; x.lineWidth = 2; x.beginPath(); x.moveTo(430, 0); x.lineTo(110, 1920); x.moveTo(650, 0); x.lineTo(970, 1920); x.stroke();
    const cr = x.createLinearGradient(50, 0, 1030, 0); cr.addColorStop(0, "rgba(200,240,49,0)"); cr.addColorStop(.5, "rgba(200,240,49,.7)"); cr.addColorStop(1, "rgba(200,240,49,0)"); x.fillStyle = cr; x.fillRect(50, 1726, 980, 2);
    drawMark(x, 930, 246, 76);
    x.textAlign = "left"; x.fillStyle = "#C8F031"; x.font = F(800, 36); x.fillText(intro, 56, 196);
    x.fillStyle = "#fff"; fit(who, 900, 112, 660); x.fillText(who, 52, 300);
    x.fillStyle = "#AEB8B2"; x.font = F(600, 36); x.fillText(week ? [weekFrom(), weekTo()].map((d) => new Date(d + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })).join(" to ") : new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" }), 56, 356);
    y = 410 + (1400 - 410 - (n * rowH + (n - 1) * gap)) / 2;
  } else {
    x.shadowColor = "rgba(0,0,0,.75)"; x.shadowBlur = 14; x.textAlign = "left"; x.fillStyle = "#C8F031"; x.font = F(800, 30); x.fillText(intro, 64, 40); x.fillStyle = "#fff"; fit(who, 900, 60, 800); x.fillText(who, 62, 98); x.shadowBlur = 0; drawMark(x, 968, 58, 40);
  }
  for (const it of items) {
    x.fillStyle = sticker ? "rgba(8,11,10,.74)" : "rgba(15,20,17,.92)"; x.beginPath(); x.roundRect(50, y, 980, rowH, 30); x.fill(); x.strokeStyle = "rgba(255,255,255,.1)"; x.lineWidth = 2; x.stroke();
    // Small stumps in the colour of the session.
    x.fillStyle = it.col; [92, 102, 112].forEach((sx) => { x.beginPath(); x.roundRect(sx, y + 42, 4, 32, 2); x.fill(); }); x.beginPath(); x.roundRect(92, y + 36, 11, 3, 1.5); x.roundRect(105, y + 36, 11, 3, 1.5); x.fill();
    const k = it.st.length, ty = y + (k ? 72 : rowH / 2 + 18);
    x.textAlign = "left"; x.fillStyle = "#fff"; fit(it.name, 700, 40, 840); x.fillText(it.name, 138, ty);
    x.textAlign = "center"; const cw = 900 / Math.max(1, k), vs = rowH > 320 ? 124 : rowH > 250 ? 104 : 84, vy = y + rowH - (rowH > 320 ? 96 : rowH > 250 ? 82 : 68);
    const sz = Math.min(vs, ...it.st.map(([v]) => fit(v, 900, vs, cw - 30)));
    it.st.forEach(([v, l], i) => { const cx = 90 + cw * (i + .5); x.fillStyle = "#fff"; x.font = F(900, sz); x.fillText(v, cx, vy); x.fillStyle = it.col; x.font = F(800, 28); x.fillText(l, cx, vy + 42); });
    y += rowH + gap;
  }
  if (sticker) { x.shadowColor = "rgba(0,0,0,.7)"; x.shadowBlur = 14; x.textAlign = "left"; x.fillStyle = "#fff"; x.font = F(900, 44); x.fillText("crease.", 64, c.height - 34); if (week || sv) { x.textAlign = "right"; x.fillStyle = week ? "#C8F031" : strainColor(sv); x.fillText(week ? `${nd} of 7 days` : `Strain ${sv}`, 1016, c.height - 34); } return c; }
  x.textAlign = "center";
  if (line) { x.fillStyle = "#F0F4F1"; fit(line, 600, 42, 940, true); x.fillText(line, 540, 1486); }
  if (week) { // the week as a scorer writes an over: filled for a day trained, a dot for a day off
    days.forEach((d, i) => { const cx = 540 + (i - 3) * 104; if (did[i]) { x.fillStyle = "#C8F031"; x.beginPath(); x.arc(cx, 1584, 24, 0, Math.PI * 2); x.fill(); } else { x.fillStyle = "rgba(255,255,255,.09)"; x.beginPath(); x.arc(cx, 1584, 24, 0, Math.PI * 2); x.fill(); x.fillStyle = "#fff"; x.beginPath(); x.arc(cx, 1584, 5, 0, Math.PI * 2); x.fill(); } x.fillStyle = "#AEB8B2"; x.font = F(700, 26); x.fillText("SMTWTFS"[new Date(d + "T12:00:00").getDay()], cx, 1652); });
    x.font = F(700, 30); x.fillStyle = "#AEB8B2"; x.fillText(`${nd} ${nd === 1 ? "day" : "days"} on${nd < 7 ? `, ${7 - nd} dot ${nd === 6 ? "ball" : "balls"}` : ". No dot balls."}`, 540, 1698);
  } else if (sv) { x.fillStyle = "#AEB8B2"; x.font = F(700, 30); x.fillText("DAY STRAIN", 540, 1562); x.fillStyle = strainColor(sv); x.font = F(900, 84); const w = x.measureText(String(sv)).width; x.fillText(String(sv), 540, 1644); x.textAlign = "left"; x.fillStyle = "#AEB8B2"; x.font = F(700, 32); x.fillText("/21", 540 + w / 2 + 10, 1644); }
  x.textAlign = "left"; x.fillStyle = "#fff"; x.font = F(900, 56); x.fillText("crease.", 200, 1800);
  x.fillStyle = "#C8F031"; x.beginPath(); x.roundRect(470, 1752, 410, 72, 36); x.fill(); x.textAlign = "center"; x.fillStyle = "#000"; x.font = F(800, 36); x.fillText("creasecricket.app", 675, 1800);
  return c;
}
function shareDaySheet(end) {
  S.weekTo = end || null;
  const d0 = end ? [] : dayItems(), w0 = weekItems(); if (!d0.length && !w0.length) return toast("Log something first, then share it");
  let week = !d0.length, all, on, sticker = false, file = null, turn = 0, ln = 0;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">📤 Share my training</h2><button class="close" data-close aria-label="Close">×</button></div>
  ${d0.length ? `<div class="chips" id="sdw" style="margin-bottom:10px"><button type="button" class="chip" data-v="day" aria-pressed="true">Today</button><button type="button" class="chip" data-v="week" aria-pressed="false">This week</button></div>` : ""}
  <div class="chips" id="sdk" style="margin-bottom:10px"><button type="button" class="chip" data-v="full" aria-pressed="true">🖼️ Full picture</button><button type="button" class="chip" data-v="sticker" aria-pressed="false">🏷️ Sticker</button></div>
  <div id="sdib"></div>
  <div style="display:flex;justify-content:center;align-items:center;background:linear-gradient(135deg,#4b5d52,#26302b);border-radius:18px;padding:12px;min-height:120px"><img id="sdimg" alt="Preview of your picture" style="max-width:100%;max-height:44vh;border-radius:10px;display:block"></div>
  <div class="row2" id="sdln" style="margin-top:10px"><button type="button" class="btn ghost" id="sdnew" style="min-height:44px">🎲 New line</button><button type="button" class="btn ghost" id="sdno" style="min-height:44px">No line</button></div>
  <p class="note" id="sdtip" style="margin:10px 0"></p>
  <button class="btn" id="sdgo">Share</button>
  <p class="note" style="margin:8px 0 0">Only your numbers go on it. Your notes and how you felt stay private.</p>`);
  const pick = () => {
    if (ln > 0) ln = 0; all = week ? w0 : d0; on = all.map((_, i) => i < DAY_MAX);
    $("sdib").innerHTML = all.length > 1 ? `<p class="note" style="margin:0 0 6px">Tap to leave something out.</p><div class="chips" id="sdi" style="margin-bottom:10px">${all.map((it, i) => `<button type="button" class="chip" data-i="${i}" aria-pressed="${on[i]}">${it.e} ${esc(it.name)}</button>`).join("")}</div>` : "";
    draw();
  };
  const draw = async () => {
    const me = ++turn; file = null; $("sdgo").disabled = true;
    const its = all.filter((_, i) => on[i]), lines = dayLines(its, week); $("sdln").hidden = sticker; $("sdln").style.display = sticker ? "none" : "";
    const c = drawDay(its, sticker, week, ln < 0 ? "" : lines[ln % lines.length]), blob = await new Promise((r) => c.toBlob(r, "image/png"));
    if (me !== turn || !$("sdimg")) return;
    $("sdimg").src = c.toDataURL("image/png"); file = new File([blob], `crease-my-${week ? "week" : "day"}${sticker ? "-sticker" : ""}.png`, { type: "image/png" }); $("sdgo").disabled = false;
    $("sdtip").innerHTML = sticker ? "Best for <b>Instagram stories</b>. Save the image, then add it over your own photo with the photo sticker." : "Works on <b>TikTok</b> and <b>Instagram</b>. Tap Share and pick the app. Not in the list? Save the image and post it from your photos.";
  };
  $("sdnew").onclick = () => { ln = ln < 0 ? 0 : ln + 1; draw(); }; $("sdno").onclick = () => { ln = -1; draw(); };
  $("sdk").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; sticker = b.dataset.v === "sticker"; $("sdk").querySelectorAll(".chip").forEach((z) => z.setAttribute("aria-pressed", String(z === b))); draw(); };
  if ($("sdw")) $("sdw").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; week = b.dataset.v === "week"; $("sdw").querySelectorAll(".chip").forEach((z) => z.setAttribute("aria-pressed", String(z === b))); pick(); };
  $("sdib").onclick = (e) => { const b = e.target.closest("[data-i]"); if (!b) return; const i = +b.dataset.i, k = on.filter(Boolean).length; if (on[i] && k === 1) return toast("Keep at least one"); if (!on[i] && k >= DAY_MAX) return toast(`${DAY_MAX} fit on one picture. Take one off first.`); on[i] = !on[i]; b.setAttribute("aria-pressed", String(on[i])); draw(); };
  $("sdgo").onclick = async () => {
    if (!file) return;
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a"), u = URL.createObjectURL(file); a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast("Saved the picture. Post it from your photos.");
  };
  pick();
}
function shareRingsSheet() {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">📤 Share my rings</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Your recovery, load and strain today.</p>
  <button class="btn" id="shs" style="margin-bottom:10px">🏷️ Sticker for your photo</button>
  <p class="note" style="margin:-4px 0 14px">Best for Instagram stories. Tap Save Image, then in your story tap the sticker button, pick the photo sticker and drop your rings on your nets or gym pic.</p>
  <button class="btn ghost" id="shf">🖼️ Full picture (for TikTok)</button>
  <p class="note" style="margin:6px 0 0">TikTok doesn't take see-through stickers, so post the full picture there as a photo.</p>`);
  $("shs").onclick = () => shareRings(true); $("shf").onclick = () => shareRings(false);
}
async function stickerRings() {
  const ck = S.checkins.find((x) => x.day === today()), rec = (() => { try { return recoveryNow(ck); } catch (x) { return null; } })();
  const r = rec ? rec.score : null, L = load(), sv = strainOf(today());
  const c = document.createElement("canvas"); c.width = 1080; c.height = 520; const x = c.getContext("2d"); x.textAlign = "center";
  const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const ring = (cx, frac, col, val, unit, label) => {
    const cy = 210, rad = 130; x.lineCap = "round";
    x.lineWidth = 30; x.strokeStyle = "rgba(0,0,0,.35)"; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 26; x.strokeStyle = "rgba(255,255,255,.18)"; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.stroke();
    if (frac > 0) { x.strokeStyle = col; x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 12; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); x.stroke(); }
    x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 14; x.fillStyle = "#fff"; x.font = F(900, 96); x.fillText(val, cx, cy + 30); x.font = F(700, 28); x.fillText(unit, cx, cy + 72);
    x.fillStyle = col; x.font = F(900, 38); x.fillText(label, cx, cy + rad + 70); x.shadowBlur = 0;
  };
  ring(190, r === null ? 0 : r / 100, r === null ? "#8a948f" : readyColor(r), r === null ? "–" : String(r), r === null ? "" : "%", "RECOVERY");
  if (!showLoad() && bats()) ring(540, batWeek() / batGoal(), BAT_COL, String(batWeek()), `of ${batGoal()} balls`, "BATTING");
  else ring(540, L.ring.frac, L.ring.color, L.ring.val, L.ring.unit, "LOAD");
  ring(890, sv / 21, strainColor(sv), String(sv), "of 21", "STRAIN");
  x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 12; x.fillStyle = "#fff"; x.font = F(900, 34); x.fillText("crease.", 540, 505); x.shadowBlur = 0;
  return c;
}
async function shareRings(sticker) {
  if (sticker) {
    const c = await stickerRings(), file = new File([await new Promise((res) => c.toBlob(res, "image/png"))], "crease-rings-sticker.png", { type: "image/png" });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "crease-rings-sticker.png"; a.click(); toast("Sticker saved to your photos. Add it to your story."); return;
  }
  const ck = S.checkins.find((x) => x.day === today()), rec = (() => { try { return recoveryNow(ck); } catch (x) { return null; } })();
  const r = rec ? rec.score : null, L = load(), sv = strainOf(today());
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const x = c.getContext("2d");
  const g = x.createRadialGradient(180, 120, 40, 180, 120, 1100); g.addColorStop(0, "#26381a"); g.addColorStop(1, "#0b0e0d"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  x.textAlign = "center"; x.fillStyle = "#F0F4F1"; x.font = F(900, 92); x.fillText("My day", 540, 250);
  x.fillStyle = "#96A09B"; x.font = F(600, 40); x.fillText(new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" }), 540, 320);
  const ring = (cx, cy, rad, frac, col, val, unit, label, sub) => {
    x.lineWidth = 34; x.lineCap = "round"; x.strokeStyle = "#1f2824"; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.stroke();
    if (frac > 0) { x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = 30; x.beginPath(); x.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); x.stroke(); x.shadowBlur = 0; }
    x.fillStyle = "#fff"; x.font = F(900, 120); x.fillText(val, cx, cy + 30); x.fillStyle = "#96A09B"; x.font = F(700, 34); x.fillText(unit, cx, cy + 80);
    x.fillStyle = col; x.font = F(900, 44); x.fillText(label, cx, cy + rad + 90); x.fillStyle = "#C9D1CC"; x.font = F(600, 36); x.fillText(sub, cx, cy + rad + 140);
  };
  ring(540, 610, 190, r === null ? 0 : r / 100, r === null ? "#2C3631" : readyColor(r), r === null ? "–" : String(r), r === null ? "no check-in" : "%", "RECOVERY", r === null ? "" : r >= 67 ? "Good to push" : r >= 34 ? "Train smart" : "Go easy");
  if (!showLoad() && bats()) ring(290, 1240, 170, batWeek() / batGoal(), BAT_COL, String(batWeek()), `of ${batGoal()} balls`, "BATTING", "Last 7 days");
  else ring(290, 1240, 170, L.ring.frac, L.ring.color, L.ring.val, L.ring.unit, "LOAD", L.jr && !L.target ? L.ring.sub : "Last 7 days");
  ring(790, 1240, 170, sv / 21, strainColor(sv), String(sv), "of 21", "STRAIN", sv >= 14 ? "Big day" : sv >= 10 ? "Solid work" : sv ? "Light" : "Rest day");
  x.fillStyle = "#C8F031"; x.beginPath(); x.roundRect(300, 1740, 480, 100, 50); x.fill(); x.fillStyle = "#000"; x.font = F(800, 46); x.fillText("creasecricket.app", 540, 1806);
  x.fillStyle = "#F0F4F1"; x.font = F(900, 56); x.fillText("crease.", 540, 1690);
  const file = new File([await new Promise((res) => c.toBlob(res, "image/png"))], "crease-my-day.png", { type: "image/png" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file], text: "My day on Crease 🏏 creasecricket.app" }); } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "crease-my-day.png"; a.click(); toast("Saved the picture. Post it from your photos.");
}
async function wrappedSheet() {
  let speeds = []; try { speeds = await Store.speeds("2000-01-01"); } catch (x) {}
  const d = Wrapped.data(S, { num, readinessOf, addDays, pref, speeds }), slides = Wrapped.build(d);
  let i = 0; const imgs = slides.map((s, k) => Wrapped.render(s, k, slides.length));
  const ov = document.createElement("div"); ov.className = "wrapov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Your season Wrapped");
  ov.innerHTML = `<img id="wrimg" alt=""><div class="wrbar"><button id="wrclose" aria-label="Close">×</button><button id="wrshare">Share this</button><button id="wrall">Share all</button></div><button class="wrprev" aria-label="Previous"></button><button class="wrnext" aria-label="Next"></button>`;
  document.body.appendChild(ov);
  const show = () => { const im = ov.querySelector("#wrimg"); im.src = imgs[i].toDataURL("image/png"); im.alt = `Wrapped slide ${i + 1} of ${imgs.length}`; };
  const blob = (c) => new Promise((r) => c.toBlob(r, "image/png"));
  const share = async (list) => {
    const files = await Promise.all(list.map(async (c, k) => new File([await blob(c)], `crease-wrapped-${k + 1}.png`, { type: "image/png" })));
    try { if (navigator.canShare && navigator.canShare({ files })) return await navigator.share({ files, text: "My Crease season Wrapped 🏏 creasecricket.app" }); } catch (x) { if (x && x.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = list[0].toDataURL("image/png"); a.download = "crease-wrapped.png"; a.click();
  };
  ov.querySelector(".wrnext").onclick = () => { if (i < imgs.length - 1) { i++; show(); } };
  ov.querySelector(".wrprev").onclick = () => { if (i > 0) { i--; show(); } };
  ov.querySelector("#wrclose").onclick = () => ov.remove();
  ov.querySelector("#wrshare").onclick = () => share([imgs[i]]);
  ov.querySelector("#wrall").onclick = () => share(imgs);
  show();
}
function diaryStats() {
  const t = today(), m0 = t.slice(0, 8) + "01";
  const month = S.sessions.filter((s) => s.day >= m0);
  const mins = month.reduce((a, s) => a + (num(s.minutes) || 0), 0), overs = month.reduce((a, s) => a + (num(s.overs) || 0), 0);
  const eff = month.filter((s) => s.effort), avgE = eff.length ? (eff.reduce((a, s) => a + s.effort, 0) / eff.length).toFixed(1) : "-";
  const matches = S.sessions.filter((s) => s.kind === "match" && s.extra);
  const inns = matches.filter((s) => s.extra.runs !== undefined), runs = inns.reduce((a, s) => a + s.extra.runs, 0), outs = inns.filter((s) => s.extra.out !== false).length;
  const top = inns.reduce((b, s) => (s.extra.runs > (b ? b.extra.runs : -1) ? s : b), null);
  const bowl = matches.filter((s) => s.extra.wkts !== undefined), wk = bowl.reduce((a, s) => a + s.extra.wkts, 0);
  const bestB = bowl.reduce((b, s) => (!b || s.extra.wkts > b.extra.wkts || (s.extra.wkts === b.extra.wkts && (s.extra.conceded ?? 999) < (b.extra.conceded ?? 999)) ? s : b), null);
  const days = new Set(S.sessions.map((s) => s.day)); for (const c of S.checkins) days.add(c.day); for (const w of S.workouts) days.add(w.day);
  const strip = []; for (let i = 27; i >= 0; i--) { const d = addDays(t, -i), k = S.sessions.filter((s) => s.day === d).map((s) => s.kind)[0]; strip.push({ d, on: days.has(d), col: k ? (KINDS[k] || KINDS.other)[1] : days.has(d) ? "#3D4A42" : null, td: i === 0 }); }
  const moods = month.filter((s) => s.extra && s.extra.mood), mAvg = moods.length ? Math.round(moods.reduce((a, s) => a + s.extra.mood, 0) / moods.length) : 0;
  return `<div class="card dstats"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0">${new Date(t + "T12:00:00").toLocaleDateString("en-AU", { month: "long" })} so far</h2>${mAvg ? `<span class="muted" style="font-size:13px">Usually feeling ${MOODS[mAvg - 1][0]}</span>` : ""}</div>
    <div class="dgrid"><div><b>${month.length}</b><span>sessions</span></div><div><b>${mins >= 60 ? (mins / 60).toFixed(mins % 60 ? 1 : 0) : mins}</b><span>${mins >= 60 ? "hours" : "minutes"}</span></div><div><b>${fmt(overs)}</b><span>overs</span></div><div><b>${avgE}</b><span>avg effort</span></div></div>
    <div class="dstrip" aria-label="Last 4 weeks of training">${strip.map((s) => `<i style="${s.col ? "background:" + s.col : ""}" class="${s.td ? "td" : ""}" title="${esc(nice(s.d))}"></i>`).join("")}</div>
    <div class="dlegend">${Object.entries(KINDS).map(([, [l, c]]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}<span><i style="background:#3D4A42"></i>Check-in/gym</span></div>
    ${inns.length || bowl.length ? `<div class="season"><div class="mb-h" style="margin-top:12px">This season (from your match entries)</div><div class="dgrid">
      ${inns.length ? `<div><b>${runs}</b><span>runs</span></div><div><b>${outs ? (runs / outs).toFixed(1) : runs + "*"}</b><span>average</span></div><div><b>${top ? top.extra.runs + (top.extra.out === false ? "*" : "") : "-"}</b><span>top score</span></div>` : ""}
      ${bowl.length ? `<div><b>${wk}</b><span>wickets</span></div><div><b>${bestB ? bestB.extra.wkts + "/" + (bestB.extra.conceded ?? "-") : "-"}</b><span>best bowling</span></div>` : ""}</div></div>` : `<p class="muted" style="font-size:13px;margin:12px 0 0">Log a match with your runs and wickets to see your season stats here.</p>`}
  </div>`;
}

// Goals live at the top of the diary. Saved on the profile as [{text, when, made, done, doneDay}].
const GOAL_WHEN = [["week", "This week"], ["month", "This month"], ["season", "This season"]];
function goalsCard() {
  const list = (S.profile.goals || []).map((g, i) => ({ ...g, i }));
  const open = list.filter((g) => !g.done), done = list.filter((g) => g.done).slice(-3).reverse();
  const tag = (w) => (GOAL_WHEN.find((x) => x[0] === w) || GOAL_WHEN[2])[1];
  return `<div class="card goals"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">🎯 My goals</h2><span class="muted" style="font-size:13px">${done.length ? (S.profile.goals || []).filter((g) => g.done).length + " smashed" : ""}</span></div>
  ${open.length ? open.map((g) => `<div class="goal"><button class="gtick" data-act="goaldone" data-v="${g.i}" aria-label="Tick off: ${esc(g.text)}"></button><div style="flex:1"><div class="t">${esc(g.text)}</div><div class="m">${esc(tag(g.when))}</div></div><button class="x" data-act="goaldel" data-v="${g.i}" aria-label="Delete goal">×</button></div>`).join("") : '<p class="muted" style="margin:10px 0 4px">No goals yet. Something like "Bowl 120 km/h", "Make the A team" or "50 in a game".</p>'}
  ${done.length ? `<div style="margin-top:6px">${done.map((g) => `<div class="goal done"><span class="gtick on" aria-hidden="true">✓</span><div style="flex:1"><div class="t">${esc(g.text)}</div><div class="m">Done ${esc(nice(g.doneDay || today()))}</div></div><button class="x" data-act="goaldel" data-v="${g.i}" aria-label="Delete goal">×</button></div>`).join("")}</div>` : ""}
  <div class="goaladd"><input id="gtext" maxlength="80" placeholder="Add a goal" aria-label="New goal"><div class="chips" id="gwhen" style="margin:8px 0">${GOAL_WHEN.map(([k, l], i) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${i === 2}">${l}</button>`).join("")}</div><button class="btn" data-act="goaladd">Add goal</button></div></div>`;
}

function diary() {
  if (!S.sessions.length) return `<div class="top"><h1 style="font-size:28px">Diary</h1></div>${statSeg()}${wrappedBtn()}${diaryStats()}${goalsCard()}
  <div class="card"><h2>Your first entry</h2><p class="soft" style="margin:0 0 10px">Log nets, a match, gym or fielding. For matches you can add your runs, wickets and catches, and they build your season stats above.</p><button class="btn" data-act="log">Log a session</button></div>`;
  const by = {}; for (const s of S.sessions) (by[s.day] = by[s.day] || []).push(s);
  const seen = new Set(), workOn = S.sessions.filter((s) => { const k = (s.work_on || "").trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  return `<div class="top"><h1 style="font-size:28px">Diary</h1><span class="hello">${S.sessions.length} entries</span></div>
  ${statSeg()}
  ${wrappedBtn()}
  ${diaryStats()}
  ${goalsCard()}
  ${workOn.length ? `<div class="card"><h2>Things you said to work on</h2>${workOn.map((s) => `<p class="soft" style="margin:6px 0">• ${esc(s.work_on)} <span class="muted">(${esc(nice(s.day))})</span></p>`).join("")}</div>` : ""}
  ${Object.keys(by).map((d) => `<div class="daytitle">${esc(nice(d))}</div><div class="card">${by[d].map((s) => entryHtml(s, true)).join("")}</div>`).join("")}`;
}

// Injury risk: overs vs your limit, sudden jumps vs your usual, soreness and sleep from the check-in.
function injuryRisk() {
  const L = load(), c = S.checkins.find((x) => x.day === today()) || S.checkins.find((x) => x.day === addDays(today(), -1));
  const why = []; let pts = 0;
  for (const b of L.breaks) { pts += b.pts; why.push(b.t.replace(". The", " (the").replace(". Your", " (your") + (b.pts > 1 ? ")" : "")); }
  if (!L.target) { /* no weekly overs limit to check */ } else if (L.acute > L.target * 1.1) { pts += 2; why.push(`${fmt(L.acute)} overs this week, over your limit of ${L.target}`); } else if (L.acute > L.target) { pts += 1; why.push(`just over your weekly limit (${fmt(L.acute)} of ${L.target} overs)`); }
  if (L.ratio !== null && L.acute >= 10) { if (L.ratio > 1.5) { pts += 2; why.push(`a big jump: ${fmt(L.ratio)}× your usual week`); } else if (L.ratio > 1.3) { pts += 1; why.push(`more than usual: ${fmt(L.ratio)}× your usual week`); } }
  if (c && num(c.soreness) >= 4) { pts += 2; why.push("you're feeling very sore"); } else if (c && num(c.soreness) === 3) { pts += 1; why.push("some soreness"); }
  if (c && num(c.sleep_hours) < 7) { pts += 1; why.push(`only ${fmt(num(c.sleep_hours))} hours' sleep`); }
  const recent = S.sessions.filter((s) => s.day >= addDays(today(), -2) && s.extra), sore = [...new Set(recent.flatMap((s) => s.extra.sore || []))];
  const bs = sore.filter((x) => BOWL_SORE.includes(x));
  if (bs.length) { pts += 2; why.push(`sore ${bs.map((x) => x.toLowerCase()).join(" and ")} after training (common bowling injury spots)`); } else if (sore.length) { pts += 1; why.push(`sore ${sore.map((x) => x.toLowerCase()).join(", ")} after training`); }
  if (recent.filter((s) => (num(s.extra.feel) || num(s.extra.mood)) && (num(s.extra.feel) || num(s.extra.mood)) <= 2).length >= 2) { pts += 1; why.push("you've felt flat after your last few sessions"); }
  const lvl = pts >= 3 ? ["High", "var(--coral)", "Take a lighter day or two: fewer overs, no hard sprints or jumps. If anything hurts, tell your coach or a parent."] : pts >= 1 ? ["Moderate", "var(--gold)", "Keep an eye on it. Don't add extra overs this week, and get a big sleep."] : ["Low", "var(--lime)", !L.target && !L.jr && L.acute > 0 ? "Nothing stands out yet, but Crease can't check your overs until you pick your age group below." : "You're in a good spot. Keep building slowly."];
  return { level: lvl[0], color: lvl[1], advice: lvl[2], why, noData: !S.sessions.length && !c };
}
function riskCard() {
  const r = injuryRisk();
  if (r.noData) return `<div class="card"><h2>🩹 Injury risk</h2><p class="soft" style="margin:0">Log your sessions and do your daily check-in, and Crease will rate your injury risk every day.</p></div>`;
  return `<div class="card" style="border:2px solid ${r.color}"><div style="display:flex;align-items:center;gap:12px"><div style="flex:1"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.1em">🩹 INJURY RISK TODAY</div><div style="font-size:32px;font-weight:900;letter-spacing:-.02em;color:${r.color}">${r.level}</div></div>
    <div style="display:flex;gap:4px" aria-hidden="true">${["Low", "Moderate", "High"].map((x, i) => `<i style="width:14px;height:${22 + i * 10}px;border-radius:4px;align-self:flex-end;background:${["Low", "Moderate", "High"].indexOf(r.level) >= i ? r.color : "var(--s2)"}"></i>`).join("")}</div></div>
    ${r.why.length ? `<p class="soft" style="margin:8px 0 4px"><b>Why:</b> ${esc(r.why.join(", "))}.</p>` : ""}<p class="soft" style="margin:4px 0 0">${esc(r.advice)}</p>
    <p class="note" style="margin:8px 0 0">A guide only, not medical advice.</p></div>`;
}
// Cricket Australia Junior Pace Bowling Workload Guidelines (play.cricket.com.au). Shown as recommended guidance.
const CA_URL = "https://play.cricket.com.au/community/resources/player-safety/junior-bowling-guidelines/guidelines";
const CA_AGES = [
  { k: "u11", label: "Under 11", spell: 2, match: 4, days: 3, row: 1, pre: 2 },
  { k: "11-13", label: "11–13", spell: 4, match: 8, days: 3, row: 1, pre: 2 },
  { k: "13-15", label: "13–15", spell: 5, match: 12, days: 3, row: 1, pre: 4 },
  { k: "15-17", label: "15–17", spell: 5, match: 16, days: 3, row: 1, pre: 6 },
  { k: "17-19", label: "17–19", spell: 6, match: 18, days: 4, row: 2, pre: 8 },
];
const AGE_PICKS = [...CA_AGES, { k: "adult", label: "19+" }];
// Over 19 there's no official limit, so Crease watches for spikes: this week vs your usual week.
function adultLoadCard(picker) {
  const t = today(), ov = (a, b) => S.sessions.filter((x) => x.day >= a && x.day <= b).reduce((n, x) => n + (num(x.overs) || 0), 0);
  const wk = ov(addDays(t, -6), t), prev = ov(addDays(t, -27), addDays(t, -7)) / 3, ratio = prev > 0 ? wk / prev : null;
  const bowl = [...Array(7)].map((_, i) => S.sessions.some((x) => x.day === addDays(t, -6 + i) && num(x.overs) > 0));
  let run = 0, maxRun = 0; bowl.forEach((b) => { run = b ? run + 1 : 0; maxRun = Math.max(maxRun, run); });
  const spike = ratio !== null && ratio > 1.5 && wk >= 10, low = ratio !== null && ratio < 0.5 && prev >= 10;
  const col = spike ? "var(--coral)" : low ? "var(--gold)" : "var(--lime)";
  const msg = ratio === null ? "Log a few weeks of bowling and Crease will learn your usual week."
    : spike ? `That's ${Math.round(ratio * 100)}% of your usual week. Big jumps like this are when quicks get hurt, so take a lighter few days.`
    : low ? "Well down on your usual week. Build back up over a couple of weeks rather than jumping straight back in."
    : "In line with your usual week. Keep building slowly.";
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><h2 style="margin:0">🏏 Bowling load</h2><span class="muted" style="font-size:14px;font-weight:700">19+</span></div>
  <p class="soft" style="margin:6px 0 10px;font-size:14px">There are no official limits over 19, so Crease warns you when your overs jump on your usual week.</p>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px"><div style="background:var(--s1);border-radius:14px;padding:12px;text-align:center"><b style="font-size:28px;color:${col}">${fmt(wk)}</b><div class="muted" style="font-size:12px;font-weight:700">OVERS THIS WEEK</div></div>
  <div style="background:var(--s1);border-radius:14px;padding:12px;text-align:center"><b style="font-size:28px">${prev > 0 ? fmt(Math.round(prev * 10) / 10) : "–"}</b><div class="muted" style="font-size:12px;font-weight:700">YOUR USUAL WEEK</div></div></div>
  <p style="margin:0;font-weight:600;color:${col}">${spike ? "⚠️ " : low ? "↘️ " : ratio === null ? "" : "✅ "}${esc(msg)}</p>
  ${maxRun >= 3 ? `<p class="note" style="margin:8px 0 0">You bowled ${maxRun} days in a row. A day off between big bowling days helps your body recover.</p>` : ""}
  <details style="margin-top:8px"><summary class="muted" style="font-size:14px">Change age group</summary>${picker}</details>
  <p class="note" style="margin:10px 0 0">General guidance, not medical advice. Follow your coach's and club's limits.</p></div>`;
}
function caCard() {
  const isBowler = /bowler|all-rounder/.test(S.profile.skill || "") || S.sessions.some((x) => num(x.overs) > 0);
  if (!isBowler) return "";
  const g0 = CA_AGES.find((a) => a.k === pref("caAge", ""));
  const mine = caMine(g0), g = g0 && { ...g0, ...mine };
  const picker = `<div class="chips" id="caage" style="margin:8px 0 4px">${AGE_PICKS.map((a) => `<button type="button" class="chip" data-act="caage" data-v="${a.k}" aria-pressed="${pref("caAge", "") === a.k}" style="min-height:38px;padding:0 12px;font-size:14px">${a.label}</button>`).join("")}</div>`;
  if (pref("caAge", "") === "adult") return adultLoadCard(picker);
  const src = `<p class="note" style="margin:12px 0 0">Recommended guidance from Cricket Australia's <a href="${CA_URL}" target="_blank" rel="noopener" style="color:var(--lime)">Junior Pace Bowling Workload Guidelines</a> (reviewed July 2023). General guidance, not medical advice. Always follow your coach's and club's limits.</p>`;
  if (!g) return `<div class="card"><h2>🏏 Cricket Australia guidelines</h2><p class="soft" style="margin:0">Pick your age group to see the recommended bowling limits for you.</p>${picker}${src}</div>`;
  const { nDays, maxRun, matchMax, hasMatch } = caWeek(g);
  const row = (ok, rule, now) => `<div class="entry"><span aria-hidden="true" style="flex:none;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:14px;background:${ok === null ? "var(--s2)" : ok ? "rgba(200,240,49,.15)" : "rgba(255,122,89,.18)"};color:${ok === null ? "var(--mut)" : ok ? "var(--lime)" : "var(--coral)"}">${ok === null ? "–" : ok ? "✓" : "✕"}</span><div style="flex:1"><div class="t">${rule}</div><div class="m">${now}</div></div><span style="position:absolute;left:-9999px">${ok === null ? "Not tracked" : ok ? "On track" : (Object.keys(mine).length ? "Over your limit" : "Over the guideline")}</span></div>`;
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><h2 style="margin:0">🏏 Cricket Australia guidelines</h2><span class="muted" style="font-size:14px;font-weight:700">${g.label}</span></div>
  <p class="soft" style="margin:6px 0 4px;font-size:14px">${g.row === 1 ? "Under 17: the 1, 3, 5 rule." : "17 to 19: the 2, 4, 6 rule."} Last 7 days:</p>
  ${row(nDays <= g.days, `Max ${g.days} bowling days a week`, `You bowled on ${nDays} day${nDays === 1 ? "" : "s"}`)}
  ${row(maxRun <= g.row, g.row === 1 ? "A day off bowling after every bowling day" : "No more than 2 bowling days in a row", maxRun ? `Most days in a row: ${maxRun}` : "No bowling days logged")}
  ${row(hasMatch ? matchMax <= g.match : null, `Max ${g.match} overs on a match day`, hasMatch ? `Most in a match: ${fmt(matchMax)} overs` : "No matches logged this week")}
  ${row(null, `Max ${g.spell} overs in a spell`, "Crease doesn't track spells yet, so keep count and rest between spells")}
  <p class="note" style="margin:10px 0 0">Pre-season: build up gradually for ${g.pre} weeks before the season or a tournament.</p>
  ${Object.keys(mine).length ? `<p class="soft" style="margin:10px 0 0;font-size:14px">⚙️ Using your own limits (lower than the guideline). <span class="muted">Guideline: ${g0.days} days, ${g0.match} overs a match, ${g0.spell} a spell.</span></p>` : ""}
  <button class="btn ghost" data-act="calimits" style="margin-top:10px">Set my own limits</button>
  <details style="margin-top:8px"><summary class="muted" style="font-size:14px">Change age group</summary>${picker}</details>${src}</div>`;
}
// Your own bowling limits. They can only be the same as or lower than the Cricket Australia guideline for your age.
function caMine(g) {
  if (!g) return {};
  let m = {}; try { m = JSON.parse(pref("caMine", "{}")) || {}; } catch (e) {}
  const out = {};
  for (const k of ["days", "match", "spell"]) { const v = Math.round(num(m[k])); if (v >= 1 && v < g[k]) out[k] = v; }
  return out;
}
function caLimitsSheet() {
  const g = CA_AGES.find((a) => a.k === pref("caAge", "")); if (!g) return;
  const m = { days: g.days, match: g.match, spell: g.spell, ...caMine(g) };
  const step = (k, label, unit) => `<div class="entry" style="align-items:center"><div style="flex:1"><div class="t">${label}</div><div class="m">Guideline for ${esc(g.label)}: ${g[k]} ${unit}</div></div>
    <button type="button" class="chip" data-step="${k}" data-d="-1" aria-label="Lower ${label}" style="min-width:44px">−</button><b id="cl-${k}" style="min-width:34px;text-align:center;font-size:20px">${m[k]}</b><button type="button" class="chip" data-step="${k}" data-d="1" aria-label="Raise ${label}" style="min-width:44px">+</button></div>`;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">My bowling limits</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 10px">Set limits lower than the Cricket Australia guideline, for example if your coach, club or physio wants you to bowl less. You can't go above the guideline here.</p>
  ${step("days", "Bowling days a week", "days")}${step("match", "Overs on a match day", "overs")}${step("spell", "Overs in a spell", "overs")}
  <p class="note" style="margin:10px 0 12px">Your weekly overs limit is in Me → Edit profile.</p>
  <button class="btn" id="clsave">Save my limits</button><button class="btn ghost" id="clreset" style="margin-top:8px">Use the guideline</button>`);
  document.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => {
    const k = b.dataset.step; m[k] = Math.max(1, Math.min(g[k], m[k] + num(b.dataset.d))); $("cl-" + k).textContent = m[k];
  });
  $("clsave").onclick = () => { setPref("caMine", JSON.stringify(m)); closeSheet(); render(); toast("Limits saved"); };
  $("clreset").onclick = () => { setPref("caMine", "{}"); closeSheet(); render(); toast("Back to the guideline"); };
}
function loadView() {
  const L = load(), t = today(), days = overSixDays();
  const per = days.map((d) => S.sessions.filter((s) => s.day === d).reduce((a, s) => a + (num(s.overs) || 0), 0));
  const mx = Math.max(1, ...per);
  const weeks = [3, 2, 1, 0].map((w) => { const end = addDays(t, -7 * w), start = addDays(end, -6); return S.sessions.filter((s) => s.day >= start && s.day <= end).reduce((a, s) => a + (num(s.overs) || 0), 0); });
  const wmx = Math.max(1, ...weeks, L.target || 0);
  const ratioTxt = L.ratio === null ? "Log 3 weeks of bowling and Crease will compare each week with your usual, to spot risky spikes." : L.ratio > 1.5 ? "Spike: well above your usual. Ease back." : L.ratio > 1.3 ? "More than your usual week. Keep the next few days lighter." : L.ratio < 0.8 ? "Lighter than usual. Build back up gradually." : "Steady. This is the sweet spot.";
  return `<div class="top"><h1 style="font-size:28px">${showLoad() ? (bats() ? "Your load" : "Bowling load") : "Your training"}</h1></div>
  ${statSeg()}
  <button class="btn ghost" data-act="sharerings" style="min-height:44px;margin:0 0 12px">📤 Share my rings (sticker or story)</button>
  ${bats() ? batCard() + `<button class="btn ghost" data-act="batting" style="margin:0 0 12px">Balls faced and weekly goal</button>` : ""}
  ${riskCard()}
  ${!showLoad() ? "" : `${caCard()}
  <div class="card"><h2>Overs, last 7 days</h2><div class="bars">${per.map((o, i) => `<div class="b"><span>${o ? fmt(o) : ""}</span><i style="height:${(o / mx) * 100}%"></i><span>${esc(new Date(days[i] + "T12:00:00").toLocaleDateString("en-AU", { weekday: "narrow" }))}</span></div>`).join("")}</div></div>
  <div class="card"><h2>Week by week</h2><div class="bars">${weeks.map((o, i) => `<div class="b"><span>${fmt(o)}</span><i style="height:${(o / wmx) * 100}%;background:${L.target && o > L.target ? "var(--coral)" : "var(--sky)"}"></i><span>${i === 3 ? "This wk" : 3 - i + " ago"}</span></div>`).join("")}</div>
  <p class="note" style="margin:10px 0 0">${L.target ? `Your weekly limit is ${L.target} overs. Change it in Me.` : L.jr ? "Cricket Australia doesn't set a weekly overs number for juniors, so Crease checks your bowling days, days in a row and match overs instead. Got a limit from your coach? Add it in Me." : "Pick your age group above and Crease will check your bowling against the right rules."}</p></div>
  <div class="card"><h2>This week vs your usual</h2><div style="display:flex;align-items:baseline;gap:10px"><b style="font-size:36px;letter-spacing:-.03em">${L.ratio === null ? "–" : fmt(L.ratio) + "×"}</b><span class="muted">${fmt(L.acute)} overs vs ${fmt(L.weekly)} a week on average</span></div>
  <p class="soft" style="margin:8px 0 0">${ratioTxt}</p><p class="note" style="margin:10px 0 0">A guide only, not medical advice. Always follow your coach's and club's bowling limits, and tell an adult if anything hurts.</p></div>`}`;
}

function me() {
  const p = S.profile;
  return `<div class="top"><h1 style="font-size:28px">Me</h1></div>
  <div class="card"><h2>${esc(p.name)}</h2><p class="soft" style="margin:0">${esc([p.role === "coach" ? "Coach" : p.skill ? p.skill[0].toUpperCase() + p.skill.slice(1) : "", p.club].filter(Boolean).join(" · ") || "No club yet")}</p>
  <p class="muted" style="margin:6px 0 14px;font-size:14px">${esc(S.user.email || "")}</p><button class="btn ghost" data-act="profile">Edit profile</button>${S.profile.role === "coach" ? "" : `<button class="btn ghost" style="margin-top:8px" data-act="season">My season: ${esc((SEASON.find((x) => x[0] === pref("phase", "")) || [0, 0, "not set"])[2])}</button>`}</div>
  ${p.role === "coach" ? "" : squadCard()}
  <div class="card"><h2>Add Crease to your home screen</h2><p class="soft" style="margin:0">iPhone: tap Share, then <b>Add to Home Screen</b>. Android: tap the ⋮ menu, then <b>Add to Home screen</b> or <b>Install app</b>.</p></div>
  ${onPro() ? `<div class="card"><h2>Crease Pro</h2><p class="soft" style="margin:0 0 12px">You've got the gym plans, season phases, game-day primer and meal plan. Premium adds AI analysis, speed checks, pitch maps, bowling plans, DRS reviews and the skills coach.</p><button class="btn ghost" data-act="goprem">See Premium</button></div>` : ""}
  ${hasFull() ? `<div class="card" style="border:2px solid var(--lime)"><h2 style="color:var(--lime)">⭐ Founding member</h2><p class="soft" style="margin:0">You joined early, so everything in Crease is free for you: AI analysis, speed checks, pitch maps and whatever comes next. Thanks for being one of the first.</p></div>` : ""}
  <div class="card" id="notifcard"><h2>Reminders</h2><p class="muted" style="margin:0">Loading…</p></div>
  <div id="familycard"></div>
  <div id="parentcard"></div>
  <div class="card" style="display:flex;align-items:center;gap:12px"><div style="flex:1"><b>Runs, rides and swims</b><div class="muted" style="font-size:13px">They count towards your strain, not your overs.</div></div><button class="btn" data-act="cardio" style="width:auto;min-height:44px;padding:0 18px">Log one</button></div>
  <div class="card"><h2>Your privacy</h2><p class="soft" style="margin:0 0 14px">Your check-ins, sleep and diary are private to you. Nobody else can see them.</p>
  <button class="btn danger" data-act="wipe">Delete all my Crease data</button>
  <p class="note" style="margin:12px 0 0;text-align:center"><a href="../privacy.html" target="_blank" rel="noopener">Privacy policy</a> · <a href="../terms.html" target="_blank" rel="noopener">Terms of use</a></p></div>
  <button class="btn ghost" data-act="milestones" style="margin-bottom:8px">🏆 My milestones</button>
  ${S.prem && S.prem.kind === "full" && !(S.profile && S.profile.role === "coach") ? `<a class="btn ghost" href="https://billing.stripe.com/p/login/00weVces552p0PHdzT57W00" target="_blank" rel="noopener" style="margin-bottom:8px;display:flex;justify-content:center;text-decoration:none">💳 Manage or cancel my plan</a>` : ""}
  <button class="btn ghost" data-act="tour" style="margin-bottom:8px">👋 How Crease works</button>
  <button class="btn ghost" data-act="out">Sign out</button>
  <p class="note" style="text-align:center;margin-top:16px">Crease v0.1 · early access</p>`;
}

// ---------- gym ----------
// Players can pick more than one plan (e.g. Bowl faster + Fitness). Saved as "faster,fitness".
const planKeys = () => String(S.profile.gym_plan || "").split(",").filter((k) => GYM.PLANS[k]);
const P = (k) => GYM.PLANS[k || planKeys()[0]];
// Mixed sessions: when 2+ plans are picked, the player can have them merged into one session instead of taking turns.
const mixOn = () => planKeys().filter((k) => !GYM.PLANS[k].hidden).length > 1;
const isMine = (w) => planKeys().includes(w.plan) || w.plan === "mix";
const MIX_NAME = "Crease Mix";
// 2+ plans are always blended into one plan: every exercise from every plan, spread over the week's days so each day is different.
function buildMix() {
  const m = myPlan(); let ks = planKeys().filter((k) => !GYM.PLANS[k].hidden);
  if (m && ks.includes(m.top)) ks = [m.top, ...ks.filter((k) => k !== m.top)];
  const isEasy = (e) => /^Flexibility|stretch|breath/i.test(e[5] + " " + e[0]);
  // Upper and lower days, the way pro strength coaches split a week. Core work goes on every day.
  const LOWER = /squat|deadlift|lunge|bridge|calf|nordic|copenhagen|hip thrust|step-up|jump|hop|bound|landing|leg|adductor|glute|sprint|split|acceleration|shuttle|run|stride|skip|pogo|ankle/i;
  const UPPER = /push-up|row|press|pull|chin|band|shoulder|hang|chest|slam|throw|rotation|pull-apart|farmer|carry|dip|bench|wrist|plate/i;
  const CORE = /plank|dead bug|bird dog|pallof|chop|crawl|climber|v-sit|russian|anti/i;
  const seen = new Set(), lists = ks.map(() => ({ lo: [], up: [], co: [] })), easy = [];
  ks.forEach((k, pi) => { for (const L of ["A", "B", "C"]) { const w = GYM.PLANS[k].workouts[L]; if (!w) continue; for (const e of w[1]) {
    if (seen.has(e[0])) continue; seen.add(e[0]);
    if (isEasy(e)) easy.push(e); else if (CORE.test(e[0])) lists[pi].co.push(e); else if (UPPER.test(e[0]) && !LOWER.test(e[0])) lists[pi].up.push(e); else lists[pi].lo.push(e);
  } } });
  const take = (key) => { const out = []; for (let r = 0; lists.some((l) => l[key][r]); r++) lists.forEach((l) => l[key][r] && out.push(l[key][r])); return out; };
  const lo = take("lo"), up = take("up"), co = take("co");
  const n = Math.max(weekTarget(), 2, Math.ceil((lo.length + up.length) / 7));
  const kinds = Array.from({ length: n }, (_, i) => (i % 2 ? "Upper" : "Lower")); // Lower, Upper, Lower, Upper...
  const loDays = kinds.map((k, i) => (k === "Lower" ? i : -1)).filter((i) => i >= 0), upDays = kinds.map((k, i) => (k === "Upper" ? i : -1)).filter((i) => i >= 0);
  const days = kinds.map(() => []);
  lo.forEach((e, i) => days[loDays[i % loDays.length]].push(e));
  up.forEach((e, i) => days[upDays[i % upDays.length]].push(e));
  co.forEach((e, i) => days[i % n].push(e)); easy.forEach((e, i) => days[i % n].push(e));
  const out = {}, parts = {};
  days.forEach((d, i) => { out["D" + (i + 1)] = [`${MIX_NAME} · Day ${i + 1} · ${kinds[i]} body`, d]; parts["D" + (i + 1)] = kinds[i]; });
  GYM.PLANS.mix = { name: MIX_NAME, color: "#C8F031", hidden: true, blurb: ks.map((k) => GYM.PLANS[k].name).join(" + ") + ", split into upper and lower body days.", workouts: out, parts };
}
const noGym = () => pref("gymWhere", "gym") === "home";
// Personalised plan (Premium): the player's quiz answers, saved on this phone only. {goals, top, days, sore, made}
const MP_GOALS = [["faster", "⚡ Bowl faster"], ["durable", "🛡️ Stay on the park"], ["sixes", "💥 Hit sixes"], ["fitness", "🏃 Fitness"], ["aero", "🫁 Running engine"], ["ana", "🔁 Repeat sprints"], ["power", "🚀 Explosive power"]];
function myPlan() {
  let m = null; try { m = JSON.parse(pref("myplan", "null")); } catch (x) {}
  if (!m || !Array.isArray(m.goals) || !m.goals.length) return null;
  const ks = planKeys(); // only counts while the picked plans still match the quiz
  if (ks.length !== m.goals.length || m.goals.some((g) => !ks.includes(g))) return null;
  return m;
}
const soreAreas = () => { const m = myPlan(); return m && Array.isArray(m.sore) ? m.sore.filter((a) => GYM.SORE[a]) : []; };
const placeExs = (exs) => { const sa = soreAreas(), out = sa.length && GYM.easeSore ? exs.map((e) => GYM.easeSore(e, sa)) : exs; return noGym() && GYM.atHome ? out.map(GYM.atHome) : out; };
const whereChips = () => `<div class="chips" role="group" aria-label="Where are you training?" style="margin:0 0 12px"><button type="button" class="chip" data-act="gymwhere" data-v="gym" aria-pressed="${!noGym()}">🏋️ At the gym</button><button type="button" class="chip" data-act="gymwhere" data-v="home" aria-pressed="${noGym()}">🏠 No gym</button></div>`;
async function savePlans(keys) {
  const v = keys.join(",");
  try { await Store.setPlan(S.user.id, v); S.profile = { ...S.profile, gym_plan: v }; S.pickPlan = false; S.planDraft = null; render(); toast(keys.length > 1 ? `${keys.length} plans blended into your ${MIX_NAME}` : GYM.PLANS[keys[0]].name + " plan picked"); }
  catch (x) { toast(/gym_plan/.test(x.message || "") ? "Gym plans are still being switched on. Try again soon." : "Could not save. Try again."); }
}
function lastFor(name) {
  for (const w of S.workouts) { const e = (w.sets || []).find((x) => x.ex === name); if (e) return e; }
  return null;
}
// One rotation across all your plans: faster A, fitness A, faster B, fitness B, ...
function rotation() {
  const ks = planKeys(), out = [], m = myPlan();
  if (m && ks.length > 1 && ks.includes(m.top)) { // personalised: the top goal comes up more often
    const others = []; for (const w of ["A", "B", "C"]) for (const k of ks) if (k !== m.top) others.push([k, w]);
    const per = ks.length === 2 ? 2 : 1; let ti = 0;
    for (const o of others) { for (let j = 0; j < per; j++) out.push([m.top, "ABC"[ti++ % 3]]); out.push(o); }
    return out;
  }
  for (const w of ["A", "B", "C"]) for (const k of ks) out.push([k, w]); return out;
}
// Days done in the current cycle of the Crease Mix (clears once every day has been done).
function mixDone() {
  buildMix(); const ds = Object.keys(GYM.PLANS.mix.workouts), done = new Set();
  for (const w of [...S.workouts].reverse()) { if (w.plan !== "mix" || !ds.includes(w.workout)) continue; if (done.size === ds.length) done.clear(); done.add(w.workout); }
  if (done.size === ds.length) done.clear();
  return done;
}
function nextUp() {
  if (mixOn()) {
    // Work through the cycle in order, but if a day was done out of order (upper instead of lower), the missed day comes up next
    // and the one already done isn't repeated. When every day is done, a new cycle starts.
    // Lower and upper body alternate: after a lower day, the next undone upper day comes up (and the other way round).
    buildMix(); const ds = Object.keys(GYM.PLANS.mix.workouts), parts = GYM.PLANS.mix.parts || {}, done = mixDone();
    const last = S.workouts.find((w) => w.plan === "mix" && ds.includes(w.workout));
    const todo = ds.filter((d) => !done.has(d));
    if (last) { const li = ds.indexOf(last.workout), after = [...ds.slice(li + 1), ...ds.slice(0, li + 1)].filter((d) => !done.has(d) || done.size === ds.length);
      const pool = done.size === ds.length ? after : after.filter((d) => todo.includes(d));
      const alt = pool.find((d) => parts[d] && parts[d] !== parts[last.workout]); if (alt) return ["mix", alt]; if (pool.length) return ["mix", pool[0]]; }
    return ["mix", todo[0] || ds[0]];
  }
  const rot = rotation(), ks = planKeys(), m = myPlan();
  if (m && ks.length > 1) { const n = S.workouts.filter((w) => ks.includes(w.plan) && w.day >= (m.start || m.made)).length; return rot[n % rot.length]; }
  const last = S.workouts.find((w) => ks.includes(w.plan));
  if (!last) return rot[0];
  const i = rot.findIndex(([k, w]) => k === last.plan && w === last.workout);
  return rot[(i + 1) % rot.length];
}
const phase = () => (S.isAdmin !== false && GYM.PHASES[pref("phase", "")] ? pref("phase", "") : "prep");
const trainDays = () => String(pref("traindays", "")).split(",").filter((x) => x !== "").map(Number).filter((n) => n >= 0 && n <= 6);
const gameDay = () => { const v = Number(pref("gameday", "5")); return v >= 0 && v <= 6 ? v : 5; };
// Where they are in their season, asked at sign-up. It picks the gym phase and decides if Crease asks about games.
const SEASON = [
  ["comp", "🏏", "I'm playing now", "Shorter gym sessions, so you're fresh for games"],
  ["pre", "⚡", "Getting ready for the season", "Starts in the next 2 months. Fast, powerful gym work"],
  ["prep", "💪", "Off-season", "3 months or more to go. Build your strength"],
  ["trans", "😴", "Season just finished", "A few easy weeks to rest and recover"],
];
// Games are on in season, and in pre-season once they've picked a game day. Never in the off-season or the break.
const gamesOn = () => { const p = pref("phase", ""); return p === "comp" || (p === "pre" && pref("gameday", "5") !== "none"); };
function saveSeason(v, day) {
  setPref("phase", v); setPref("seasonAt", today());
  if (day !== undefined) setPref("gameday", String(day));
  else if (v === "pre") setPref("gameday", "none");
  else if (v === "comp" && pref("gameday", "5") === "none") setPref("gameday", "5");
}
const seasonTiles = () => SEASON.map(([k, e, t, d]) => `<button type="button" class="chip" data-season="${k}" aria-pressed="${pref("phase", "") === k}" style="display:flex;align-items:center;gap:12px;text-align:left;min-height:64px;width:100%;margin:0 0 8px;padding:10px 14px"><span style="font-size:28px" aria-hidden="true">${e}</span><span><b style="display:block;font-size:17px">${t}</b><span class="td" style="font-size:13px;color:var(--soft);font-weight:500">${d}</span></span></button>${k === "comp" ? seasonDays() : ""}`).join("");
const seasonDays = () => `<style>.chip[aria-pressed="true"] .td{color:rgba(0,0,0,.68)!important}</style><div id="sgday" ${pref("phase", "") === "comp" ? "" : "hidden"}><p style="margin:4px 0 8px;font-weight:700">What day do you usually play?</p><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:14px">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((n, i) => `<button type="button" class="chip" data-sgday="${i}" aria-pressed="${i === gameDay()}" style="min-height:48px;padding:0;justify-content:center;text-align:center;font-size:13px">${n}</button>`).join("")}</div></div>`;
// Picking "playing now" opens the game day row. Anything else is done in one tap.
function wireSeason(done) {
  const press = (sel, b) => document.querySelectorAll(sel).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  document.querySelectorAll("[data-season]").forEach((b) => (b.onclick = () => { const v = b.dataset.season; saveSeason(v); press("[data-season]", b); $("sgday").hidden = v !== "comp"; if (v === "comp") { press("[data-sgday]", document.querySelector(`[data-sgday="${gameDay()}"]`)); } done(v); }));
  document.querySelectorAll("[data-sgday]").forEach((b) => (b.onclick = () => { saveSeason("comp", b.dataset.sgday); press("[data-sgday]", b); }));
}
function seasonSheet(after) {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Are you playing at the moment?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Your gym plan changes to suit, and Crease only asks about games when you're playing.</p>${seasonTiles()}
  <button class="btn" id="sgsave" style="margin-top:14px" ${pref("phase", "") === "comp" ? "" : "hidden"}>Save</button>`);
  const fin = () => { closeSheet(); render(); toast("Season saved"); if (after) setTimeout(after, 500); };
  wireSeason((v) => { $("sgsave").hidden = v !== "comp"; if (v !== "comp") setTimeout(fin, 250); else $("sgsave").scrollIntoView({ block: "nearest" }); });
  $("sgsave").onclick = fin;
}
// Never told us, or said "not playing" a while ago? Ask, so overs from real games don't get missed.
function seasonDue() {
  const p = pref("phase", ""), at = pref("seasonAt", "");
  if (p && !at) { setPref("seasonAt", today()); return false; }
  if (pref("seasonAsked", "") > addDays(today(), -7)) return false;
  return !p || (!gamesOn() && at <= addDays(today(), p === "trans" ? -28 : -56));
}
// Running or off-feet conditioning for today's phase.
// Skills day: its own day for bowling or batting, away from heavy leg days.
const DRILLS = {
  swing: ["🌪️", "Improve your swing", "bowl", [
    ["Grip check (2 minutes)", "Outswing: seam upright, pointing at first slip, shiny side on the leg side. Inswing: seam pointing at fine leg, shiny side on the off side. Wrist straight behind the ball."],
    ["Swing it full (3 × 6 balls)", "Put a cone on a full length, about 4 metres in front of the stumps. Swing needs the ball pitched up. Count how many move."],
    ["Same action, both ways (2 × 6 balls)", "Alternate out and in swing without changing your run-up or arm speed, so the batter can't read it."],
    ["Keep it shiny", "Keep one side of the ball dry and polished. Dry side faces where you want it to go away from."]]],
  seam: ["🎯", "Hit the seam", "bowl", [
    ["Upright seam (3 × 6 balls)", "Bowl with the seam bolt upright, wrist behind it. Aim for a top-of-off length."],
    ["Wobble seam (2 × 6 balls)", "Spread your fingers a little so the seam wobbles. It nips off the pitch either way."],
    ["Corridor target", "Towels just outside off stump on a good length. Score a point every time you land in the corridor."]]],
  spin: ["🌀", "Improve your spin", "bowl", [
    ["Rev it up (20 flicks)", "Flick the ball to a partner 8 to 10 metres away, focusing on fast revolutions. You should hear the seam fizz."],
    ["Loop over the rope (2 × 6 balls)", "Tie a rope or towel about 2 metres high halfway down. Bowl over it to get drift and dip."],
    ["Good length target (2 × 6 balls)", "A cone on a good length. Land it there with full spin, not just a dart."],
    ["One variation an over", "Off-spin: an arm ball or carrom. Leg-spin: a wrong'un or top-spinner. Same action every time."]]],
  yorkers: ["👟", "Nail your yorkers", "bowl", [
    ["Towel at the base (3 × 6 balls)", "Lay a towel at the base of the stumps. Hit it on the full. Count your hits."],
    ["Death over (6 balls)", "Pretend it's the last over and they need 10. Every ball is a yorker or a slower ball."],
    ["Eyes on the target", "Pick your spot at the base of the stump before you start your run-up, and keep your eyes on it through release."]]],
  pace: ["⚡", "Bowl faster", "bowl", [
    ["Run-up rhythm (6 runs, no ball)", "Smooth build-up, fastest in your last few steps. Same stride pattern every time."],
    ["Short run, big arm (6 balls)", "Bowl off 5 steps at 90%. Focus on a fast arm and a braced front leg."],
    ["Full speed (6 balls)", "Full run-up, full effort. Use a speed check in Crease to track it. Quality, not volume: stop if you slow down."]]],
  batting: ["🏏", "Batting", "bat", [
    ["Front-foot drive (3 × 6 balls)", "Throwdowns on a full length. Head over the ball, full face, finish high."],
    ["Short ball (2 × 6 balls)", "Throwdowns at the body. Pull or duck, decide early, eyes on the ball."],
    ["Leave well (6 balls)", "Anything wide of off stump: leave it. Bat up, watch it into the keeper."],
    ["Game scenario (10 balls)", "You need 8 off the last over. Find gaps, run hard."]]],
  fielding: ["🧤", "Fielding", "field", [
    ["Catches (10 high, 10 flat)", "Soft hands, fingers up for high balls and down for low ones."],
    ["Pick up and throw (10)", "Attack the ball, pick up on the run, throw at one stump."],
    ["Diving and sliding (6)", "Only on soft grass. Get up and throw in one movement."]]],
};
const LEVELS = [["school", "🏫", "School cricket", ""], ["club", "🏏", "Club juniors", ""], ["rep", "⭐", "Rep cricket", "District, regional or state teams"], ["seconds", "🥈", "Second XI", "Senior grade or premier cricket"], ["firsts", "🥇", "First XI", "Senior grade or premier cricket"], ["fun", "😎", "Just for fun", ""]];
const hardMode = () => ["rep", "senior", "seconds", "firsts"].includes(pref("cricketLevel", ""));
// Rep and senior players: one more set on every drill, plus a pressure test scored ball by ball.
const HARD_EXTRA = {
  bowl: ["Pressure test (12 balls)", "Rep standard: score every ball against your target. Aim for 8 out of 12. Write your score down and beat it next time."],
  bat: ["Pressure test (12 balls)", "Rep standard: a partner calls the shot before each ball. Middle it or it doesn't count. Aim for 8 out of 12."],
  field: ["Pressure test (12 throws)", "Rep standard: one stump, 20 metres, on the run. Aim for 4 direct hits out of 12."],
};
const hardDrills = (kind, drills) => !hardMode() ? drills : drills.map(([t, d]) => [t.replace(/\((\d+) × (\d+)/, (m, a, b) => `(${+a + 1} × ${b}`), d]).concat([HARD_EXTRA[kind]]);
const DRILL_SHORT = { swing: "Swing", seam: "Seam", spin: "Spin", yorkers: "Yorkers", pace: "Pace", batting: "Batting", fielding: "Fielding" };
// The skill for today's skills day: their pick, or "all of them", which works through every skill a week at a time.
function currentSkill() {
  const p = pref("skillFocus", ""), keys = Object.keys(DRILLS);
  if (p === "all") { const wk = Math.floor((Date.now() / 864e5 + 3) / 7); return keys[wk % keys.length]; }
  return DRILLS[p] ? p : "";
}
// Skills-day reminder: put the skills session into the plan for that day, so the morning notification
// says what to work on ("Work on: Skills session: Improve your swing").
async function syncSkillsPush() {
  try {
    if (!S.user || !S.profile || S.profile.role === "coach" || S.isAdmin === false || !planKeys().length) return;
    const days = weekDays(), mon = weekMoves().mon, t = today(), want = [];
    days.forEach((d, i) => { const day = addDays(mon, i); if (d.kind === "skills" && day >= t) { const k = currentSkill() || "swing"; want.push({ day, text: `🎯 Skills session: ${DRILLS[k][1]}. Tap for your drills`, done: false, auto: "skills" }); } });
    const list = S.profile.focus || [], keep = list.filter((f) => !(f.auto === "skills" && f.day >= t && !f.done));
    const cur = list.filter((f) => f.auto === "skills" && f.day >= t && !f.done);
    if (JSON.stringify(cur.map((f) => f.day + f.text)) === JSON.stringify(want.map((f) => f.day + f.text))) return;
    const next = keep.concat(want).slice(-30); await Store.saveFocus(S.user.id, next); S.profile.focus = next;
  } catch (x) {}
}
// After onboarding: ask once which skill they want to get better at; on a skills day, open their drills once.
// After their game: ask how many overs they bowled, so the game counts toward their load without a full log.
// Shows from 3pm on game day, or the next day, until they answer or say they didn't play.
function gameOversPrompt() {
  if (!S.user || !S.profile || S.profile.role === "coach" || S.onboardingOpen || $("sheet").hidden === false) return false;
  if (["batter", "keeper"].includes(S.profile.skill)) return false; // only bowlers get asked
  if (seasonDue()) { if (pref("onboardingDone-" + S.user.id, "") !== "1") return false; setPref("seasonAsked", today()); seasonSheet(gameOversPrompt); return true; }
  if (!gamesOn()) return false; // not playing at the moment: don't ask about a game
  const gd = gameDay(), td = (new Date().getDay() + 6) % 7, h = new Date().getHours();
  let day = null;
  if (td === gd && h >= 15) day = today(); else if ((gd + 1) % 7 === td) day = addDays(today(), -1);
  if (!day || pref("gameAsked", "") === day) return false;
  if (S.sessions.some((x) => x.day === day && x.kind === "match")) return false;
  let ov = 0;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">🏏 How was the game?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 14px">How many overs did you bowl ${day === today() ? "today" : "yesterday"}? It goes straight into your bowling load.</p>
  <div style="display:flex;align-items:center;justify-content:center;gap:18px;margin:6px 0 18px">
    <button type="button" class="chip" id="gom" aria-label="One less over" style="width:64px;height:64px;font-size:30px;justify-content:center">−</button>
    <div style="text-align:center;min-width:110px"><b id="gov" style="font-size:64px;line-height:1">0</b><div class="soft">overs</div></div>
    <button type="button" class="chip" id="gop" aria-label="One more over" style="width:64px;height:64px;font-size:30px;justify-content:center">+</button></div>
  <button class="btn" id="gosave">Save</button>
  <div style="display:flex;justify-content:center;gap:14px;margin-top:10px"><button type="button" class="link" id="gobat" style="min-height:44px">I didn't bowl</button><button type="button" class="link" id="gonone" style="min-height:44px;color:var(--soft)">No game this week</button></div>`);
  const show = () => { $("gov").textContent = ov; };
  $("gom").onclick = () => { ov = Math.max(0, ov - 1); show(); }; $("gop").onclick = () => { ov = Math.min(30, ov + 1); show(); };
  const done = async (overs) => {
    setPref("gameAsked", day);
    if (overs !== null) { try { const row = { day, kind: "match", minutes: null, overs, effort: null, went_well: overs ? `Game: ${overs} overs` : "Game: didn't bowl" }, had = overs > 0 ? await coachEntry(day, "match") : null; if (had) await Store.updateSession(had.id, { ...row, logged_by: null }); else await Store.addSession(row); S.sessions = await Store.sessions(addDays(today(), -120)); } catch (x) { toast("Couldn't save. Try again."); return; } }
    closeSheet(); render(); toast(overs ? `Saved: ${overs} overs from the game` : overs === 0 ? "Saved. Nice work today" : "No worries");
    setTimeout(() => { try { weekPopup(); } catch (x) {} }, 1200);
  };
  $("gosave").onclick = () => done(ov); $("gobat").onclick = () => done(0); $("gonone").onclick = () => done(null);
  return true;
}
function skillsHooks() {
  if (gameOversPrompt()) return;
  if (weekPopup()) return;
  if (weeklyUpsell()) return;
  if (!S.user || !S.profile || S.profile.role === "coach" || needsPremium() || S.onboardingOpen || $("sheet").hidden === false) return;
  if (pref("onboardingDone-" + S.user.id, "") !== "1") return;
  const td = (new Date().getDay() + 6) % 7, isSkills = planKeys().length && (weekDays()[td] || {}).kind === "skills";
  if (!pref("skillAsked", "") && !pref("skillFocus", "")) { setPref("skillAsked", "1"); return skillPickSheet(); }
  if (isSkills && pref("skillShown", "") !== today()) { setPref("skillShown", today()); skillsSheet(currentSkill()); }
}
// Free players: once a week, the first time they open the app, show their week and what Premium would add.
// 7-day free Premium trial for new accounts: a banner on Home with the days left.
function trialBanner() {
  if (S.prem === undefined && S.user && Store.live) { S.prem = null; Store.premiumSource().then((v) => { S.prem = v; if (v && v.kind === "trial" && S.tab === "home") render(); }).catch(() => {}); }
  if (!S.prem || S.prem.kind !== "trial" || !S.prem.ends) return "";
  const left = Math.max(1, Math.ceil((Date.parse(S.prem.ends) - Date.now()) / 864e5));
  return `<button class="card" data-act="trialup" style="display:flex;gap:12px;align-items:center;width:100%;text-align:left;border:2px solid var(--gold)"><span style="font-size:28px" aria-hidden="true">⭐</span><span style="flex:1"><b>Premium free trial · ${left} day${left === 1 ? "" : "s"} left</b><br><span class="soft" style="font-size:14px">Everything's unlocked. Tap to keep it after your free week.</span></span></button>`;
}
function weeklyUpsell() {
  if (!S.user || !S.profile || S.profile.role === "coach" || S.isAdmin !== false || S.onboardingOpen || $("sheet").hidden === false) return false;
  if (pref("onboardingDone-" + S.user.id, "") !== "1") return false;
  // Free trial just finished: say so once, with the offer.
  const age = S.user.created_at ? (Date.now() - Date.parse(S.user.created_at)) / 864e5 : 0;
  if (age >= 7 && age < 30 && !pref("trialEndShown", "")) { setPref("trialEndShown", "1"); setPref("upsellLast", String(Date.now()));
    premiumSheet("Your 7 days of free Premium have finished. Everything you logged is still here. Keep your gym plans, AI analysis and speed checks with Premium."); return true; }
  const now = Date.now(), first = Number(pref("upsellFirst", 0)) || 0;
  if (!first) { setPref("upsellFirst", String(now)); return false; }
  const last = Number(pref("upsellLast", 0)) || first;
  if (now - last < 7 * 864e5) return false;
  setPref("upsellLast", String(now));
  const t = new Date(), wk = []; for (let i = 0; i < 7; i++) { const d = new Date(t); d.setDate(t.getDate() - i); wk.push(d.toLocaleDateString("en-CA")); }
  const ss = S.sessions.filter((x) => wk.includes(x.day)), ov = ss.reduce((n, x) => n + (Number(x.overs) || 0), 0);
  const recap = ss.length ? `Your week: ${ss.length} session${ss.length === 1 ? "" : "s"}${ov ? ` and ${fmt(ov)} overs` : ""}. Nice work.` : "New week, fresh start.";
  premiumSheet(`${recap} Want to get more out of it? Upgrade to Premium for your full gym plan, the Match tab, AI bowling analysis and speed checks.`);
  return true;
}
// ---------- Road to my goal: the player's own goal, an 8-week plan built from it, and a ready meter ----------
const ROAD_PICKS = ["Take my first 5-for", "Score my first 100", "Make the next team up", "Bowl my fastest ever"];
const NEXT_LEVEL = { school: "club", club: "rep", rep: "seconds", seconds: "firsts" };
function roadKind(t) {
  t = String(t || "").toLowerCase();
  if (/5.?for|five.?for|fifer|wicket|hat.?trick|bowl(ing)? (out|figures)/.test(t)) return "wickets";
  if (/\b(100|50|hundred|fifty|ton|century|runs?|score|bat)/.test(t)) return "runs";
  if (/fast|speed|km|quick|pace/.test(t)) return "pace";
  if (/catch|field|keep/.test(t)) return "field";
  if (/team|xi|11|rep|select|pick|grade|squad|district|state/.test(t)) return "team";
  return "team";
}
const ROAD = {
  wickets: { aims: ["Built to bowl longer spells without fading", "Stronger legs and core for your run-up", "Fresh on game day, inside your limit"], skill: "yorkers", e: "🎯", focus: ["Hit your length 4 balls in 6 at nets (lengths drill)", "One wicket ball you trust: yorker or the one that moves", "Build overs safely so you're fresh to bowl long spells"] },
  runs: { aims: ["Fitter to bat longer innings", "Quicker running between wickets", "More power from stronger legs and core"], skill: "batting", e: "🏏", focus: ["Bat time: survive the first 20 balls in every net", "Know your scoring areas and rotate the strike", "Fitness to bat long: legs and running between wickets"] },
  pace: { aims: ["More power through the crease", "A stronger front-leg brace", "Your speed tracked every 2 weeks"], skill: "pace", e: "⚡", focus: ["Power in the gym: jumps and strength, twice a week", "Run-up rhythm and a strong front-leg brace", "Speed check every 2 weeks to track it"] },
  field: { aims: ["Safer hands, both sides", "Faster across the ground", "Sharp from the first over to the last"], skill: "fielding", e: "🧤", focus: ["Catching every session: 30 catches, both hands", "Quick feet and a flat, hard throw", "Fitness so you stay sharp all day"] },
  team: { aims: ["Fitter and stronger than when you started", "Training coaches notice", "Fresh and on the park when selection comes"], skill: "all", e: "⭐", focus: ["Be the most consistent at training: never miss a session", "One clear strength coaches notice (your stock ball or shot)", "Fit and fresh: build your overs and gym steadily"] },
};
// Road to your first game: a countdown, and what the plan is doing at each stage.
function firstMatch() { const d = pref("firstMatch", ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today() ? d : ""; }
function matchStage(d) {
  const n = Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
  if (n <= 0) return { n, e: "🏏", t: "Game day! Do your primer and enjoy it." };
  if (n <= 3) return { n, e: "🧊", t: "Freshen up: light sessions and good sleep, so you're sharp on the day." };
  if (n <= 14) return { n, e: "🎯", t: "Sharpen up: match-like nets and skills, gym kept short and fast." };
  return { n, e: "📈", t: "Build: overs and gym going up steadily, inside your limit." };
}
function firstMatchLine() { const d = firstMatch(); if (!d) return ""; const m = matchStage(d);
  return `<div style="margin-top:12px;padding:10px 12px;border-radius:14px;background:var(--s2)"><b>${m.e} ${m.n <= 0 ? "First game today" : `First game in ${m.n} day${m.n === 1 ? "" : "s"}`}</b> · ${esc(nice(d))}<br><span class="soft" style="font-size:14px">${esc(m.t)}</span></div>`; }
function road() { try { const r = JSON.parse(pref("roadGoal", "null")); return r && r.text ? r : null; } catch (e) { return null; } }
function roadPlan(text, lvl) {
  const kind = roadKind(text), R = ROAD[kind];
  let days = 2; try { const m = JSON.parse(pref("myplan", "null")); if (m && m.days) days = m.days; } catch (e) {}
  const lv = LEVELS.find((l) => l[0] === lvl), up = LEVELS.find((l) => l[0] === NEXT_LEVEL[lvl]);
  return { kind, e: R.e, skill: R.skill, focus: R.focus, aims: R.aims, days, gym: days * 8, skills: 8, checkins: 40, lvl: lv ? lv[2] : "", up: up ? up[2] : "" };
}
function roadPlanHTML(text, lvl) {
  const P = roadPlan(text, lvl), pb = num(S.profile && S.profile.speed_pb);
  const li = (e, t) => `<div style="display:flex;gap:12px;align-items:flex-start;padding:8px 0"><span style="font-size:22px;flex:none">${e}</span><span>${t}</span></div>`;
  return `<div class="card" style="margin:0;border:2px solid var(--lime)"><p class="mpk" style="margin:0 0 4px">YOUR ROAD TO</p><h2 style="margin:0 0 8px;font-size:24px">${P.e} ${esc(text)}</h2>
  ${P.up ? `<p class="soft" style="margin:0 0 6px">Now: <b>${esc(P.lvl)}</b> · Aim for the end of the season: <b>${esc(P.up)}</b></p>` : ""}
  <p class="mpk" style="margin:12px 0 0">YOUR NEXT 8 WEEKS</p>
  ${li("🏋️", `<b>${P.gym} gym sessions</b> (${P.days} a week)`)}${li("🎯", `<b>${P.skills} skills sessions</b> on what gets you there`)}${li("📈", "Your overs built up safely, inside your limit")}${li("✅", `<b>${P.checkins} check-ins</b>, so Crease knows when to push and when to rest`)}
  ${pb ? li("⚡", `Speed now: <b>${Math.round(pb)} km/h</b>. Target: <b>${Math.round(pb) + 3} km/h</b>`) : P.kind === "pace" ? li("⚡", "Do a speed check in week 1 to set your number") : ""}
  <p class="mpk" style="margin:12px 0 0">WHAT TO WORK ON</p>${P.focus.map((f) => li("•", esc(f))).join("")}
  <p class="mpk" style="margin:12px 0 0">WHERE YOU'RE AIMING IN 8 WEEKS</p>${P.aims.map((f) => li("🏁", esc(f))).join("")}${firstMatchLine()}
  <p class="muted" style="margin:10px 0 0;font-size:13px">Your ready meter fills as you stick to the plan. It's a target, not a promise: the work is up to you.</p></div>`;
}
async function saveRoad(text, lvl) {
  text = String(text || "").trim().slice(0, 80); if (!text) return;
  const P = roadPlan(text, lvl);
  setPref("roadGoal", JSON.stringify({ text, kind: P.kind, lvl: lvl || "", start: today(), weeks: 8 }));
  if (!pref("skillFocus", "")) setPref("skillFocus", P.skill);
  const list = (S.profile.goals || []).slice();
  if (!list.some((g) => !g.done && g.text.toLowerCase() === text.toLowerCase())) { list.push({ text, when: "season", made: today(), done: false }); try { await Store.saveGoals(S.user.id, list); S.profile.goals = list; } catch (e) { /* goals table not ready: the road still works */ } }
}
// How well they've stuck to the plan so far (0 to 100): gym, skills and check-ins against what the plan asked for.
function roadMeter(r) {
  const P = roadPlan(r.text, r.lvl), days = Math.max(1, Math.min(56, Math.round((Date.parse(today()) - Date.parse(r.start)) / 864e5) + 1));
  const since = (x) => x.day >= r.start;
  const gym = Math.max(S.sessions.filter((x) => since(x) && x.kind === "gym").length, (S.workouts || []).filter((w) => w.day >= r.start && w.plan !== "primer").length);
  const skills = S.sessions.filter((x) => since(x) && (x.kind === "nets" || x.kind === "field" || x.kind === "match")).length;
  const ck = S.checkins.filter(since).length;
  const want = (n) => Math.max(1, n * days / 56);
  const part = (got, n) => Math.min(1, got / want(n));
  const score = Math.round(100 * (0.4 * part(gym, P.gym) + 0.35 * part(skills, P.skills) + 0.25 * part(ck, P.checkins)));
  return { score, week: Math.min(8, Math.ceil(days / 7)), gym, skills, ck, P };
}
function roadCard() {
  if (!S.profile || S.profile.role === "coach") return "";
  const r = road();
  if (!r) return `<button class="card" data-act="road" style="display:block;width:100%;text-align:left;border:2px dashed var(--s2)"><h2 style="margin:0 0 4px">🎯 What's your big goal?</h2><p class="soft" style="margin:0;font-size:14px">A 5-for, your first 100, the next team up… Tell Crease and get an 8-week plan to chase it.</p></button>`;
  const m = roadMeter(r), col = m.score >= 70 ? "var(--lime)" : m.score >= 40 ? "#FFC857" : "#FF7A59";
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><p class="mpk" style="margin:0">ROAD TO · WEEK ${m.week} OF 8</p><button class="link" data-act="road" style="min-height:32px;padding:0;font-size:13px">Change</button></div>
  <h2 style="margin:4px 0 10px">${m.P.e} ${esc(r.text)}</h2>
  <div style="height:14px;border-radius:7px;background:var(--s2);overflow:hidden"><div style="height:100%;width:${m.score}%;background:${col};border-radius:7px"></div></div>
  <p class="soft" style="margin:8px 0 0;font-size:14px"><b style="color:${col}">${m.score}% ready</b> · ${m.gym} gym · ${m.skills} cricket sessions · ${m.ck} check-ins so far</p>
  <p style="margin:10px 0 0;font-size:14px">This week: ${esc(m.P.focus[(m.week - 1) % m.P.focus.length])}</p>
  ${firstMatchLine()}
  <div style="display:flex;gap:8px;margin-top:12px"><button class="btn ghost" data-act="roadplan" style="min-height:44px">See my plan</button><button class="btn ghost" data-act="roadshare" style="min-height:44px">📤 Share</button></div></div>`;
}
function roadSheet() {
  const r = road(), lvl = pref("cricketLevel", "");
  openSheet(`<div class="sheet-head"><h2>🎯 My big goal</h2><button class="x" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 10px">What do you want to do this season? Write it your way.</p>
  <input id="rdtext" maxlength="80" placeholder="e.g. Take my first 5-for" value="${esc(r ? r.text : "")}" style="width:100%">
  <div class="chips" style="margin:10px 0">${ROAD_PICKS.map((g) => `<button type="button" class="chip" data-rdpick="${esc(g)}">${esc(g)}</button>`).join("")}</div>
  <label class="f" style="margin:6px 0 10px">When's your first game? (optional)<input id="rdmatch" type="date" min="${today()}" value="${esc(firstMatch())}"></label>
  <div id="rdplan"></div><button class="btn" id="rdsave" style="margin-top:14px">Start my 8 weeks</button>`);
  const upd = () => { const t = $("rdtext").value.trim(); $("rdplan").innerHTML = t ? roadPlanHTML(t, lvl) : ""; };
  document.querySelectorAll("[data-rdpick]").forEach((b) => (b.onclick = () => { $("rdtext").value = b.dataset.rdpick; upd(); }));
  $("rdtext").oninput = upd; $("rdmatch").onchange = () => { setPref("firstMatch", $("rdmatch").value || ""); upd(); }; upd();
  $("rdsave").onclick = async () => { const t = $("rdtext").value.trim(); if (!t) return toast("Write your goal first"); setPref("firstMatch", $("rdmatch").value || ""); await saveRoad(t, lvl); closeSheet(); render(); toast("Your 8 weeks start today. Let's go."); };
}
function roadPlanSheet() { const r = road(); if (!r) return roadSheet(); openSheet(`<div class="sheet-head"><h2>My plan</h2><button class="x" data-close aria-label="Close">×</button></div>${roadPlanHTML(r.text, r.lvl)}`); }
function roadShare() { const r = road(); if (!r) return; const m = roadMeter(r); shareMilestone({ e: m.P.e, t: `Road to: ${r.text}`, d: `Week ${m.week} of 8 · ${m.score}% ready` }); }
// ---------- Milestones: every one gets a shareable picture ----------
function milestones() {
  const out = [], ss = S.sessions || [], gym = ss.filter((x) => x.kind === "gym").length;
  const overs = ss.reduce((n, x) => n + (Number(x.overs) || 0), 0);
  const best = Math.max(Number(pref("streakBest", 0)) || 0, (typeof streak === "function" ? streak().n : 0));
  for (const n of [1, 10, 25, 50, 100]) if (ss.length >= n) out.push({ k: "s" + n, e: n === 1 ? "🏏" : "📈", t: n === 1 ? "First session logged" : `${n} sessions logged`, d: n === 1 ? "The start of something." : "Putting in the work." });
  for (const n of [1, 10, 25, 50, 100]) if (gym >= n) out.push({ k: "g" + n, e: "🏋️", t: n === 1 ? "First gym session" : `${n} gym sessions`, d: "Built in the gym." });
  for (const n of [100, 250, 500, 1000, 2000]) if (overs >= n) out.push({ k: "o" + n, e: "🎯", t: `${n} overs bowled`, d: "Tracked and bowled safely." });
  for (const n of STREAK_MILESTONES) if (best >= n) out.push({ k: "k" + n, e: "🔥", t: `${n}-day streak`, d: "Showed up, day after day." });
  const pb = num(S.profile && S.profile.speed_pb); if (pb) out.push({ k: "pb" + Math.round(pb), e: "⚡", t: `${Math.round(pb)} km/h PB`, d: "My fastest ball yet." });
  (S.profile && S.profile.goals || []).filter((g) => g.done).forEach((g, i) => out.push({ k: "goal" + i + "-" + (g.doneDay || ""), e: "✅", t: "Goal smashed", d: g.text }));
  return out;
}
async function milestonePic(m) {
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const x = c.getContext("2d");
  const g = x.createRadialGradient(540, 700, 60, 540, 700, 1200); g.addColorStop(0, "#2c4419"); g.addColorStop(1, "#0b0e0d"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  const F = (w, z) => `${w} ${z}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const wrap = (t, y, z, col, max = 900) => { x.font = F(800, z); x.fillStyle = col; const words = String(t).split(" "); let line = "", lines = [];
    for (const w of words) { const tt = line ? line + " " + w : w; if (x.measureText(tt).width > max && line) { lines.push(line); line = w; } else line = tt; } lines.push(line);
    lines.slice(0, 4).forEach((l, i) => x.fillText(l, 540, y + i * z * 1.2)); return y + lines.slice(0, 4).length * z * 1.2; };
  x.textAlign = "center"; x.fillStyle = "#C8F031"; x.font = F(800, 44); x.fillText("MILESTONE UNLOCKED", 540, 330);
  x.strokeStyle = "#C8F031"; x.lineWidth = 14; x.shadowColor = "#C8F031"; x.shadowBlur = 40; x.beginPath(); x.arc(540, 720, 230, 0, Math.PI * 2); x.stroke(); x.shadowBlur = 0;
  x.font = F(400, 220); x.fillText(m.e, 540, 800);
  let y = wrap(m.t, 1100, 104, "#F0F4F1");
  wrap(m.d, y + 30, 50, "#C9D1CC");
  const name = ((S.profile && S.profile.name) || "").split(" ")[0]; if (name) { x.fillStyle = "#96A09B"; x.font = F(600, 40); x.fillText(name + " · " + new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }), 540, 1590); }
  x.fillStyle = "#F0F4F1"; x.font = F(900, 56); x.fillText("crease.", 540, 1690);
  x.fillStyle = "#C8F031"; x.beginPath(); x.roundRect(300, 1740, 480, 100, 50); x.fill(); x.fillStyle = "#000"; x.font = F(800, 46); x.fillText("creasecricket.app", 540, 1806);
  return c;
}
async function shareMilestone(m) {
  const c = await milestonePic(m), name = "crease-milestone.png";
  const file = new File([await new Promise((res) => c.toBlob(res, "image/png"))], name, { type: "image/png" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file], text: `${m.e} ${m.t} on Crease 🏏 creasecricket.app` }); } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = name; a.click(); toast("Saved the picture. Post it from your photos.");
}
function milestoneSheet(m) {
  openSheet(`<div class="sheet-head"><h2>🎉 Milestone!</h2><button class="x" data-close aria-label="Close">×</button></div>
  <div style="text-align:center;padding:8px 0 4px"><div style="font-size:64px;line-height:1">${m.e}</div><h2 style="margin:10px 0 4px;font-size:26px">${esc(m.t)}</h2><p class="soft" style="margin:0">${esc(m.d)}</p></div>
  <button class="btn" id="msshare" style="margin-top:16px">📤 Share it</button><button class="btn ghost" data-close style="margin-top:8px">Nice</button>`);
  $("msshare").onclick = () => shareMilestone(m);
}
// Celebrate each new milestone once, as soon as it's reached. The first time we look, existing ones are just remembered.
function checkMilestones() {
  if (!S.user || !S.profile || S.profile.role === "coach") return;
  const k = typeof streak === "function" ? streak().n : 0; if (k > (Number(pref("streakBest", 0)) || 0)) setPref("streakBest", String(k));
  let seen; try { seen = JSON.parse(pref("msSeen", "null")); } catch (e) { seen = null; }
  const all = milestones();
  keepMilestones(all);
  if (!Array.isArray(seen)) { setPref("msSeen", JSON.stringify(all.map((m) => m.k))); return; }
  const fresh = all.filter((m) => !seen.includes(m.k)); if (!fresh.length) return;
  setPref("msSeen", JSON.stringify([...seen, ...fresh.map((m) => m.k)].slice(-300)));
  keepMilestones(all);
  const m = fresh[fresh.length - 1];
  if ($("sheet").hidden === false || S.onboardingOpen) { toast(`${m.e} ${m.t}! Share it from Me → Milestones`); return; }
  milestoneSheet(m);
}
// Remember every milestone reached, so old ones stay in the list after their sessions drop out of the 120-day window.
function keptMilestones() { try { const v = JSON.parse(pref("msList", "[]")); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function keepMilestones(now) { const kept = keptMilestones(), have = new Set(kept.map((m) => m.k)); const add = now.filter((m) => !have.has(m.k)); if (add.length) setPref("msList", JSON.stringify([...kept, ...add].slice(-200))); }
function milestonesListSheet() {
  keepMilestones(milestones());
  const all = keptMilestones().reverse();
  openSheet(`<div class="sheet-head"><h2>🏆 My milestones</h2><button class="x" data-close aria-label="Close">×</button></div>
  ${all.length ? all.map((m, i) => `<button class="row" data-ms="${i}" style="display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:12px;margin:0 0 8px;border-radius:14px;background:var(--card2,#161c19);border:0;color:inherit"><span style="font-size:28px">${m.e}</span><span style="flex:1"><b>${esc(m.t)}</b><br><span class="soft" style="font-size:13px">${esc(m.d)}</span></span><span aria-hidden="true">📤</span></button>`).join("")
    : `<p class="soft">Log your first session to unlock your first milestone.</p>`}`);
  document.querySelectorAll("[data-ms]").forEach((b) => (b.onclick = () => shareMilestone(all[+b.dataset.ms])));
}
function skillPickSheet() {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">🎯 What skill do you want to improve?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Crease gives you a drill session for it on your skills day, and sends you a reminder that morning. Change it any time.</p>
  <div class="chips" style="margin:0 0 10px">${Object.entries(DRILLS).map(([k, v]) => `<button type="button" class="chip" data-skp="${k}" style="min-height:48px">${v[0]} ${DRILL_SHORT[k]}</button>`).join("")}
  <button type="button" class="chip" data-skp="all" style="min-height:48px">🔄 All of them, a week each</button></div>`);
  document.querySelectorAll("[data-skp]").forEach((b) => (b.onclick = () => { setPref("skillFocus", b.dataset.skp); closeSheet(); syncSkillsPush(); toast(b.dataset.skp === "all" ? "You'll work through every skill, a week each" : `Locked in: ${DRILLS[b.dataset.skp][1].toLowerCase()}`); }));
}
// Home card: pick a skill to get better at and get a drill session for it (Premium).
function skillCard() {
  return `<div class="card" style="background:linear-gradient(135deg,#1d1730,#111613);border:1px solid #B48CFF44"><div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:#B48CFF">🎯 SKILLS COACH</div>
  <h2 style="margin:6px 0 4px">What do you want to get better at?</h2><p class="soft" style="margin:0 0 12px;font-size:14px">Tap one for a drill session you can do at the nets.</p>
  <div class="chips" style="margin:0">${Object.entries(DRILLS).map(([k, v]) => `<button type="button" class="chip" data-act="skill" data-v="${k}" style="min-height:44px">${v[0]} ${DRILL_SHORT[k]}</button>`).join("")}</div></div>`;
}
// Skills day: its own day for bowling or batting skills, away from heavy leg days. Pick what you want to get better at.
function skillsSheet(focus) {
  const L = load(), noDays = !!L.jr && !L.wk.today && L.wk.nDays >= L.jr.days, over = L.over || noDays || (L.target > 0 && L.acute >= L.target), room = Math.max(0, Math.round(L.target - L.acute)), left = L.jr ? Math.max(0, L.jr.days - L.wk.nDays) : 0;
  const f = DRILLS[focus] ? focus : currentSkill() || "swing", [e, name, kind, drills0] = DRILLS[f], drills = hardDrills(kind, drills0), all = pref("skillFocus", "") === "all";
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">🎯 Skills session</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 10px">What do you want to get better at?</p>
  <div class="chips" role="group" aria-label="Skill to work on" style="margin:0 0 14px">${Object.entries(DRILLS).map(([k, v]) => `<button type="button" class="chip" data-skf="${k}" aria-pressed="${k === f && !all}" style="min-height:42px">${v[0]} ${esc(DRILL_SHORT[k])}</button>`).join("")}<button type="button" class="chip" data-skf="all" aria-pressed="${all}" style="min-height:42px">🔄 All, a week each</button></div>
  ${hardMode() ? `<p class="note" style="margin:-4px 0 12px;color:#B48CFF"><b>⭐ ${esc((LEVELS.find((l) => l[0] === pref("cricketLevel", "")) || [0, 0, "Rep"])[2])} level:</b> one more set on every drill, plus a pressure test.</p>` : ""}
  ${all ? `<p class="note" style="margin:-4px 0 12px">Working through every skill, a week each. This week: ${esc(DRILLS[f][1].toLowerCase())}.</p>` : ""}
  <div class="card" style="background:var(--s1)"><h2 style="margin:0 0 10px">${e} ${esc(name)}</h2>
  ${drills.map(([t, d], i) => `<div style="padding:10px 0;${i ? "border-top:1px solid var(--s2)" : ""}"><b>${i + 1}. ${esc(t)}</b><p class="soft" style="margin:4px 0 0;font-size:14px;line-height:1.5">${esc(d)}</p></div>`).join("")}</div>
  ${kind === "bowl" ? (over ? `<p class="note" style="color:var(--coral)"><b>${noDays ? `You've had your ${L.jr.days} bowling days this week.` : "You're at your bowling limit this week."}</b> Skip the bowling drills today and do batting or fielding instead.</p>` : `<p class="note">${(() => { const balls = drills.reduce((n, d) => { const m = d[0].match(/(\d+) × (\d+) balls/), k = d[0].match(/\((\d+) balls\)/); return n + (m ? m[1] * m[2] : k ? +k[1] : 0); }, 0), ov = Math.ceil(balls / 6); return `These drills are about ${ov} over${ov === 1 ? "" : "s"}.${L.target ? ` You've got about <b>${room} overs</b> left this week under your limit.${ov > room ? " Cut the sets down so you stay under it." : ""}` : ""}${L.jr ? ` ${L.wk.today ? "Today already counts as a bowling day." : `You've got <b>${left} bowling day${left === 1 ? "" : "s"}</b> left this week.`} Keep each spell to ${L.jr.spell} overs or fewer.` : ""}`; })()}</p>`) : ""}
  <p class="soft" style="font-size:14px">Quality over quantity: stop when your skills start to drop.</p>
  <button class="btn" id="sklog">Done it, log it</button>`);
  document.querySelectorAll("[data-skf]").forEach((b) => (b.onclick = () => { setPref("skillFocus", b.dataset.skf); syncSkillsPush(); skillsSheet(b.dataset.skf === "all" ? currentSkill() : b.dataset.skf); }));
  $("sklog").onclick = () => logSheet(null, { kind: kind === "field" ? "field" : "nets" });
}
function condSheet(kind) {
  const ph = phase(), [title, steps] = GYM.COND[kind][ph] || GYM.COND[kind].prep, run = kind === "run";
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${run ? "🏃" : "🚴"} ${esc(title)}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">${run ? "Bowlers need running to stay match-fit: long spells, chasing the ball, running between the wickets." : "Off-feet conditioning (bike, swim, rower) builds your engine without the pounding that hurts backs and shins. Great for fast bowlers."}</p>
  <div class="card" style="background:var(--s1)"><ol style="margin:0;padding-left:20px;line-height:1.7">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>
  ${run && load().over ? `<p class="soft" style="color:var(--coral)">You're over your bowling limit this week, so swap this for the bike or pool today.</p>` : ""}
  ${(() => { const likes = cardioLikes().filter((k) => k !== "run" && CARDIO_SESSIONS[k]); if (!likes.length) return ""; return `<div class="daytitle">Or do it your way</div>` + likes.map((k) => { const c = CARDIO.find((x) => x[0] === k), st2 = CARDIO_SESSIONS[k][ph] || CARDIO_SESSIONS[k].prep; return `<div class="card" style="background:var(--s1)"><h2 style="margin:0 0 6px">${c[1]} ${esc(c[2])}</h2><ol style="margin:0;padding-left:20px;line-height:1.7">${st2.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>`; }).join(""); })()}
  <button class="btn ghost" id="condtimer" style="margin-bottom:10px">⏱ Start the timer</button>
  <button class="btn" id="condlog">Done it, log it</button>`);
  $("condtimer").onclick = () => timerSheet(run ? null : { sport: "Ride" });
  $("condlog").onclick = () => cardioSheet(run ? null : { sport: "Ride" });
}
// Stopwatch and interval timer for runs, sprints and conditioning. Beeps and buzzes on each change, then logs the session.
let beepCtx = null;
function beep(hi, long) {
  try { beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)(); const o = beepCtx.createOscillator(), g = beepCtx.createGain(); o.frequency.value = hi ? 1320 : 880; o.connect(g); g.connect(beepCtx.destination);
    const t = beepCtx.currentTime, d = long ? 0.45 : 0.14; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.start(t); o.stop(t + d + 0.02); } catch (x) {}
  try { navigator.vibrate && navigator.vibrate(long ? 400 : 120); } catch (x) {}
}
function timerSheet(pre) {
  const mmss = (ms, tenth) => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60), r = s - m * 60; return `${m}:${String(Math.floor(r)).padStart(2, "0")}${tenth ? "." + Math.floor((r % 1) * 10) : ""}`; };
  const presets = [["Sprint 10 × 20s", 20, 40, 10], ["Tempo 6 × 90s", 90, 90, 6], ["Bike 8 × 30s", 30, 30, 8], ["Shuttles 6 × 45s", 45, 75, 6]];
  let mode = "sw", tick = null, lock = null;
  const sw = { start: 0, acc: 0, run: false, laps: [] };
  const iv = { work: 30, rest: 30, rounds: 8, start: 0, acc: 0, run: false, last: "", done: false };
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">⏱ Timer</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div class="chips" id="tmode" style="margin-bottom:14px"><button type="button" class="chip" data-v="sw" aria-pressed="true">Stopwatch</button><button type="button" class="chip" data-v="iv" aria-pressed="false">Intervals</button></div>
  <div id="tbody"></div>`);
  const wake = async () => { try { if (navigator.wakeLock && !lock) lock = await navigator.wakeLock.request("screen"); } catch (x) {} };
  const unwake = () => { try { lock && lock.release(); } catch (x) {} lock = null; };
  const ivPlan = () => { const out = []; for (let r = 1; r <= iv.rounds; r++) { out.push(["WORK", iv.work, r]); if (r < iv.rounds && iv.rest) out.push(["REST", iv.rest, r]); } return out; };
  const ivTotal = () => ivPlan().reduce((a, p) => a + p[1], 0) * 1000;
  const ivAt = (ms) => { let t = ms / 1000; for (const p of ivPlan()) { if (t < p[1]) return { ph: p[0], left: p[1] - t, round: p[2] }; t -= p[1]; } return null; };
  const logIt = (secs, note) => { stop(); cardioSheet({ secs: Math.round(secs), note, sport: (pre && pre.sport) || "Run" }); };
  function stop() { clearInterval(tick); tick = null; unwake(); }
  function ivBeeps(at, started) {
    if (!at && started && !iv.done) { iv.done = true; iv.run = false; iv.acc = ivTotal(); stop(); beep(true, true); }
    if (at && iv.run) { const key = at.ph + at.round; if (key !== iv.last) { if (iv.last) beep(at.ph === "WORK", true); iv.last = key; } const sec = Math.ceil(at.left); if (sec <= 3 && sec >= 1 && iv.lastCount !== key + sec) { iv.lastCount = key + sec; beep(false); } }
  }
  // Fast tick: only touch the big number so buttons stay tappable; redraw when the phase changes.
  function step() {
    if (!$("tbody")) return stop();
    if (mode === "sw") { if ($("tdisp")) $("tdisp").textContent = mmss(sw.acc + (sw.run ? Date.now() - sw.start : 0), true); return; }
    const ms = iv.acc + (iv.run ? Date.now() - iv.start : 0), at = ivAt(ms);
    if (!at || at.ph + at.round !== iv.shown || !$("tdisp")) return draw();
    ivBeeps(at, true); $("tdisp").textContent = Math.ceil(at.left);
  }
  function draw() {
    if (!$("tbody")) return stop();
    if (mode === "sw") {
      const ms = sw.acc + (sw.run ? Date.now() - sw.start : 0);
      $("tbody").innerHTML = `<div id="tdisp" style="text-align:center;font-size:64px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:10px 0 16px">${mmss(ms, true)}</div>
      <div class="row2"><button class="btn${sw.run ? " ghost" : ""}" id="tgo">${sw.run ? "Pause" : ms ? "Resume" : "Start"}</button><button class="btn ghost" id="tlap" ${ms ? "" : "disabled"}>${sw.run ? "Lap" : "Reset"}</button></div>
      ${sw.laps.length ? `<div class="card" style="background:var(--s1);margin-top:12px">${sw.laps.map((l, i) => `<div style="display:flex;justify-content:space-between;padding:4px 0;font-variant-numeric:tabular-nums"><span class="muted">Lap ${i + 1}</span><b>${mmss(l - (sw.laps[i - 1] || 0), true)}</b></div>`).reverse().join("")}</div>` : ""}
      ${ms && !sw.run ? `<button class="btn" id="tlog" style="margin-top:12px">Log this (${mmss(ms)})</button>` : ""}`;
      $("tgo").onclick = () => { if (sw.run) { sw.acc += Date.now() - sw.start; sw.run = false; stop(); } else { sw.start = Date.now(); sw.run = true; wake(); tick = setInterval(step, 100); } draw(); };
      $("tlap").onclick = () => { if (sw.run) { sw.laps.push(sw.acc + Date.now() - sw.start); beep(true); } else { sw.acc = 0; sw.laps = []; } draw(); };
      if ($("tlog")) $("tlog").onclick = () => logIt(sw.acc / 1000, sw.laps.length ? `${sw.laps.length} laps` : "");
      return;
    }
    const ms = iv.acc + (iv.run ? Date.now() - iv.start : 0), at = ivAt(ms), started = ms > 0;
    ivBeeps(at, started); iv.shown = at ? at.ph + at.round : "done";
    const col = !at ? "var(--lime)" : at.ph === "WORK" ? "#FF7A59" : "#6EA8FF";
    $("tbody").innerHTML = !started ? `<div class="chips" id="tpre" style="margin-bottom:12px">${presets.map(([n, w, r, k], i) => `<button type="button" class="chip" data-i="${i}" style="min-height:38px;padding:0 13px;font-size:14px">${n}</button>`).join("")}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px"><label class="f" style="margin:0">Work (sec)<input id="tw" type="number" inputmode="numeric" min="5" max="900" value="${iv.work}"></label><label class="f" style="margin:0">Rest (sec)<input id="tr" type="number" inputmode="numeric" min="0" max="900" value="${iv.rest}"></label><label class="f" style="margin:0">Rounds<input id="tn" type="number" inputmode="numeric" min="1" max="50" value="${iv.rounds}"></label></div>
      <p class="muted" style="margin:10px 0">Total <span id="ttot">${mmss(ivTotal())}</span>. It beeps 3, 2, 1 and buzzes when you switch.</p><button class="btn" id="tgo">Start intervals</button>`
      : `<div style="text-align:center;border-radius:24px;padding:18px 10px;background:${col}22;border:2px solid ${col}">
        <div style="font-weight:800;letter-spacing:.14em;color:${col}">${at ? at.ph : "DONE 🔥"}</div>
        <div id="tdisp" style="font-size:76px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.1">${at ? Math.ceil(at.left) : mmss(ivTotal())}</div>
        <div class="muted" style="font-weight:700">${at ? `Round ${at.round} of ${iv.rounds}` : `${iv.rounds} rounds done`}</div></div>
      <div class="row2" style="margin-top:12px">${at ? `<button class="btn${iv.run ? " ghost" : ""}" id="tgo">${iv.run ? "Pause" : "Resume"}</button>` : `<button class="btn" id="tlog">Log it</button>`}<button class="btn ghost" id="treset">${at ? "Stop" : "New set"}</button></div>`;
    if ($("tpre")) $("tpre").onclick = (e) => { const b = e.target.closest("[data-i]"); if (!b) return; const p = presets[+b.dataset.i]; [iv.work, iv.rest, iv.rounds] = [p[1], p[2], p[3]]; draw(); };
    ["tw", "tr", "tn"].forEach((id) => $(id) && ($(id).oninput = () => { iv.work = Math.max(5, Math.min(900, +$("tw").value || 30)); iv.rest = Math.max(0, Math.min(900, +$("tr").value || 0)); iv.rounds = Math.max(1, Math.min(50, +$("tn").value || 1)); $("ttot").textContent = mmss(ivTotal()); }));
    if ($("tgo")) $("tgo").onclick = () => { if (iv.run) { iv.acc += Date.now() - iv.start; iv.run = false; stop(); } else { if (!started) { beep(true, true); iv.last = "WORK1"; } iv.start = Date.now(); iv.run = true; wake(); clearInterval(tick); tick = setInterval(step, 100); } draw(); };
    if ($("treset")) $("treset").onclick = () => { const done = iv.acc; stop(); if (at && done > 0) return logIt(done / 1000, `Intervals (stopped early): ${iv.work}s on / ${iv.rest}s off`); Object.assign(iv, { acc: 0, run: false, last: "", done: false }); draw(); };
    if ($("tlog")) $("tlog").onclick = () => logIt(ivTotal() / 1000, `Intervals: ${iv.rounds} × ${iv.work}s on / ${iv.rest}s off`);
  }
  $("tmode").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b || sw.run || iv.run) return; mode = b.dataset.v; $("tmode").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); draw(); };
  draw();
}
// Quick log for conditioning done outside the app (or instead of the plan). Ticks run / bike days in the week plan.
function cardioSheet(pre) {
  const sports = [["Run", "🏃"], ["Ride", "🚴"], ["Swim", "🏊"], ["Walk", "🚶"], ["Other", "⚡"]];
  let sport = (pre && pre.sport) || "Run", effort = null;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Log a run, bike or swim</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div class="chips" id="cdsport" style="margin-bottom:12px">${sports.map(([s, e]) => `<button type="button" class="chip" aria-pressed="${s === sport}" data-v="${s}">${e} ${s}</button>`).join("")}</div>
  <div class="row2"><label class="f">Distance in km<input id="cdkm" type="number" inputmode="decimal" min="0" max="300" step="0.1" placeholder="4"></label><div class="f"><span>Time</span><div style="display:flex;gap:6px;align-items:center"><input id="cdmin" type="number" inputmode="numeric" min="0" max="600" placeholder="min" aria-label="Minutes" style="min-width:0"><b>:</b><input id="cdsec" type="number" inputmode="numeric" min="0" max="59" placeholder="sec" aria-label="Seconds" style="min-width:0"></div></div></div>
  <button type="button" class="link" id="cdtimer" style="margin:-6px 0 6px;padding:0;min-height:36px;font-size:14px">⏱ Use the stopwatch or interval timer</button>
  <p class="muted" id="cdpace" style="margin:-4px 0 10px;font-size:14px;min-height:18px"></p>
  <div class="f"><span>How hard was it? (1 easy, 10 flat out)</span>${scale("cdf", 10, null)}</div>
  ${feelHtml("cdfe")}
  <label class="f">Notes (optional)<input id="cdnote" maxlength="200" placeholder="e.g. Easy 4k around the oval"></label>
  <p class="err" id="cderr" role="alert"></p><button class="btn" id="cdsave">Save</button>`);
  wireScale("cdf", (n) => (effort = n)); const getFeel = wireFeel("cdfe");
  if (pre && pre.secs) { $("cdmin").value = Math.floor(pre.secs / 60); $("cdsec").value = pre.secs % 60; }
  if (pre && pre.note) $("cdnote").value = pre.note;
  $("cdtimer").onclick = () => timerSheet();
  $("cdsport").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; sport = b.dataset.v; $("cdsport").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); };
  const secsIn = () => { const m = $("cdmin").value, s = $("cdsec").value; if (m === "" && s === "") return null; return Math.round(Math.max(0, Math.min(600, Number(m) || 0)) * 60 + Math.max(0, Math.min(59, Number(s) || 0))); };
  const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  const kmIn = () => ($("cdkm").value === "" ? null : Math.round(Math.max(0, Math.min(300, Number($("cdkm").value))) * 100) / 100);
  const showPace = () => { const t = secsIn(), km = kmIn(); $("cdpace").textContent = t && km ? (sport === "Ride" ? `${fmt(Math.round((km / (t / 3600)) * 10) / 10)} km/h average` : `${mmss(Math.round(t / km))} per km`) : ""; };
  ["cdkm", "cdmin", "cdsec"].forEach((id) => $(id).addEventListener("input", showPace)); $("cdsport").addEventListener("click", showPace);
  $("cdsave").onclick = async () => {
    const km = kmIn(), secs = secsIn(), mins = secs === null ? null : Math.max(1, Math.round(secs / 60));
    if (!km && !secs) return ($("cderr").textContent = "Add the distance or the time.");
    const note = $("cdnote").value.trim();
    const b = $("cdsave"); b.disabled = true;
    try {
      await Store.addSession({ day: today(), kind: "other", minutes: mins, overs: null, effort, went_well: `${sport}${km ? ` ${km} km` : ""}${secs ? ` in ${mmss(secs)}` : ""}${secs && km && sport !== "Ride" ? ` (${mmss(Math.round(secs / km))}/km)` : ""}${note ? `. ${note}` : ""}`.slice(0, 300), work_on: null, extra: { src: "manual", sport, km, secs, ...getFeel() } });
      await refresh(); closeSheet(); render(); toast(`${sport} saved. Nice work!`);
    } catch (x) { $("cderr").textContent = x.message || "Could not save. Try again."; b.disabled = false; }
  };
}
// Game-week meal plan: food ideas for each part of the week. Real food, no calorie counting.
function mealSheet() {
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], g = gameDay(), games = gamesOn();
  const day = (o) => names[(g + o + 7) % 7];
  const sec = (em, title, when, items, tip) => `<div class="card" style="background:var(--s1)"><div style="display:flex;gap:10px;align-items:center"><span style="font-size:26px" aria-hidden="true">${em}</span><div><h2 style="margin:0">${title}</h2><div class="note" style="margin:0">${when}</div></div></div>
    <ul style="margin:10px 0 0;padding-left:20px;line-height:1.6">${items.map((i) => `<li>${i}</li>`).join("")}</ul>${tip ? `<p class="note" style="margin:8px 0 0">💡 ${tip}</p>` : ""}</div>`;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${games ? "Game-week meal plan" : "Meal plan"}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Eat like an athlete: plenty of real food, built around ${games ? `your game on <b>${names[g]}</b>` : "your training"}. Growing bodies that train hard need more food, not less.</p>
  ${sec("🍽️", "Every day", "The base", ["<b>Three proper meals and two or three snacks.</b> Don't skip breakfast.", "Every plate: <b>a carb</b> (rice, pasta, bread, potato, oats), <b>a protein</b> (chicken, beef, fish, eggs, yoghurt, beans) and <b>colour</b> (fruit or veg).", "Snacks: banana, yoghurt, toast with peanut butter, a cheese sandwich, milk, muesli bar.", "Water bottle with you all day. Pale yellow wee means you're on track."])}
  ${sec("🏋️", "Gym and training days", "Fuel the work, then rebuild", ["A snack 1 to 2 hours before: toast and honey, a banana, or yoghurt.", "Within an hour after: <b>protein + carbs</b>, like a chocolate milk, a ham and cheese wrap, or dinner if it's close."])}
  ${games ? sec("🍝", "Primer day", day(-1) + ", the day before", ["Make <b>carbs the star</b> of lunch and dinner: pasta, rice, potatoes or wraps.", "Keep it familiar. Nothing new, nothing super spicy or greasy the night before.", "Sip water all day and have a drink with every meal.", "Pack your game bag and snacks tonight."], "Eat your normal amount, with a bit more of the carbs. You're topping up the tank, not stuffing it.") : ""}
  ${games ? sec("🌅", "Game morning", day(0) + ", 2 to 3 hours before", ["Breakfast you know sits well: <b>oats or cereal with milk and fruit</b>, toast with eggs, or pancakes with banana.", "A glass of water or milk with it.", "Running late? Banana and a muesli bar on the way."]) : ""}
  ${games ? sec("🏏", "At the ground", "Breaks and between innings", ["Small and easy: orange slices, a banana, a sandwich, a muesli bar, lollies for a quick hit late in the day.", "<b>Drink at every break</b>, even if you're not thirsty. On a hot Brisbane day, add a sports drink.", "Bowlers: a few sips after each spell."], "Eat little and often. A big lunch then bowling straight after feels terrible.") : ""}
  ${games ? sec("🔋", "After the game", "Within an hour", ["Chocolate milk, a smoothie, or a sandwich straight away.", "A proper dinner: protein, carbs and veg. Spag bol, a burrito bowl or a roast are perfect.", "Keep drinking water through the evening."]) : ""}
  ${games ? sec("🧊", "Recovery day", day(1), ["Normal meals with plenty of protein and colour to repair muscles.", "Keep drinking water and get a big sleep."]) : ""}
  <p class="note" style="margin:4px 0 0">General guidance for healthy young athletes, not a medical plan. If you have allergies, a health condition or want a personal plan, see a sports dietitian.</p>`);
}
function weekCard() {
  if (S.isAdmin === false) return `<button class="card" data-act="gympremium2" style="display:block;width:100%;text-align:left"><div class="muted" style="font-size:13px;font-weight:700;letter-spacing:.06em">YOUR WEEK <span style="color:var(--gold)">★ PREMIUM</span></div><p class="soft" style="margin:6px 0 0">Season phases, a week planned around your game, an elite primer the day before you play, and a game-week meal plan.</p></button>`;
  const ph = phase(), names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const td = (new Date().getDay() + 6) % 7, days = weekDays(), rot = rotation(); let ri = Math.max(0, rot.findIndex(([k, w]) => { const [nk, nw] = nextUp(); return k === nk && w === nw; }));
  const look = { moved: ["↪", "Moved", "var(--mut)"], skipped: ["–", "Skipped", "var(--mut)"], run: ["🏃", "Run", "#FF9F43"], offfeet: ["🚴", "Bike", "#4FD1C5"], train: ["🏏", "Team", "#C8F031"], game: ["🏆", "Game", "#FFFFFF"], primer: ["⚡", "Primer", "#FFD23F"], recover: ["🧊", "Recover", "#6EA8FF"], skills: ["🎯", "Skills", "#B48CFF"], rest: ["·", "Rest", "var(--mut)"] };
  // Gym days from today onward get the sessions in the order they're up next.
  const order = [...Array(7).keys()].map((i) => (td + i) % 7), label = {};
  const mixDs = mixOn() ? (buildMix(), Object.keys(GYM.PLANS.mix.workouts)) : null; let mi = mixDs ? Math.max(0, mixDs.indexOf(nextUp()[1])) : 0;
  const doneToday = S.workouts.find((w) => w.day === today() && w.plan === "mix");
  let alt = null; const parts = mixDs ? GYM.PLANS.mix.parts || {} : {};
  for (const i of order) if (days[i].kind === "gym" || days[i].kind === "double") { if (mixDs) { if (i === td && doneToday) { label[i] = ["mix", doneToday.workout]; continue; }
      // Alternate lower and upper from the next day up.
      const nx = alt ? mixDs.find((d) => parts[d] && parts[d] !== parts[alt]) || mixDs[mi % mixDs.length] : nextUp()[1]; label[i] = ["mix", nx]; alt = nx; mi++; continue; } const [k, w] = rot[ri % rot.length] || []; label[i] = [k, w]; ri++; }
  const monday = addDays(today(), -td);
  const doneOn = (i, kind) => { const dd = addDays(monday, i); if (dd > today()) return false;
    const ses = S.sessions.filter((s) => s.day === dd), sport = (s) => String((s.extra && s.extra.sport) || "");
    if (kind === "gym" || kind === "double") return S.workouts.some((w) => w.day === dd) || ses.some((s) => s.kind === "gym");
    if (kind === "run") return ses.some((s) => /run|walk|hike/i.test(sport(s)));
    if (kind === "offfeet") return ses.some((s) => /ride|bike|swim|row/i.test(sport(s)));
    if (kind === "primer") return S.workouts.some((w) => w.day === dd && w.plan === "primer");
    if (kind === "game") return ses.some((s) => s.kind === "match");
    if (kind === "train") return ses.some((s) => s.kind === "nets" || s.kind === "fielding");
    return false; };
  // What you actually did wins: a gym session done on a run/rest/etc day replaces it (or shows as extra if you picked that),
  // and a gym day shows the session you really did.
  const extraGym = {}; let wx = {}; try { wx = JSON.parse(pref("wkExtra", "{}")) || {}; } catch (x) {}
  for (let i = 0; i <= td; i++) { const dd = addDays(monday, i), gw = S.workouts.find((w) => w.day === dd && w.plan && w.plan !== "primer" && GYM.PLANS[w.plan]);
    if (!gw) continue;
    if (days[i].kind === "gym" || days[i].kind === "double") label[i] = [gw.plan, gw.workout];
    else if (wx[dd] === "extra") extraGym[i] = gw;
    else if (wx[dd] === "instead" || !["game", "train"].includes(days[i].kind)) { days[i] = { ...days[i], kind: "gym" }; label[i] = [gw.plan, gw.workout]; }
    else extraGym[i] = gw; }
  const gymLbl = (w) => w.plan === "mix" ? (GYM.PLANS.mix.parts || {})[w.workout] || "Gym" : w.workout;
  const tiles = days.map((d, i) => {
    const gym = d.kind === "gym" || d.kind === "double", [em, txt, col] = d.kind === "double" ? ["🏏🏋️", "Train + " + ((label[i] || [])[1] || "Gym"), "#FF7A59"] : gym ? ["🏋️", (label[i] || [])[0] === "mix" ? (GYM.PLANS.mix.parts || {})[label[i][1]] || "Gym" : (label[i] || [])[1] || "Gym", P((label[i] || [])[0]).color] : look[d.kind];
    const missed = i < td && ["gym", "double", "run", "offfeet", "primer"].includes(d.kind) && !doneOn(i, d.kind);
    const act = missed || d.kind === "moved" || d.kind === "skipped" ? `data-act="wkmove" data-v="${i}"` : d.kind === "run" || d.kind === "offfeet" ? `data-act="cond" data-v="${d.kind}"` : d.kind === "primer" ? 'data-act="workout" data-v="primer:P"' : d.kind === "skills" ? 'data-act="skillsday"' : gym && label[i] ? `data-act="workout" data-v="${label[i][0]}:${label[i][1]}"` : "";
    return `<${act ? "button" : "div"} ${act} style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 0;border-radius:12px;background:${i === td ? "var(--s2)" : "transparent"};border:2px solid ${i === td ? "var(--lime)" : "transparent"};color:inherit;min-height:72px">
      <span style="font-size:11px;font-weight:800;color:var(--soft)">${names[i]}</span><span style="font-size:18px;position:relative" aria-hidden="true">${em}${doneOn(i, d.kind) ? '<b style="position:absolute;right:-12px;top:-6px;width:18px;height:18px;border-radius:50%;background:var(--lime);color:#000;font-size:12px;line-height:18px">✓</b>' : missed ? '<b style="position:absolute;right:-12px;top:-6px;width:18px;height:18px;border-radius:50%;background:var(--coral);color:#000;font-size:12px;line-height:18px">!</b>' : ""}</span><span style="font-size:11px;font-weight:800;color:${col}">${esc(d.kind === "moved" ? "→ " + names[d.to] : txt)}</span>${extraGym[i] ? `<span style="font-size:10px;font-weight:800;color:var(--lime)">+ ${esc(gymLbl(extraGym[i]))}</span>` : ""}</${act ? "button" : "div"}>`;
  }).join("");
  const games = gamesOn();
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div class="muted" style="font-size:13px;font-weight:700;letter-spacing:.06em">YOUR WEEK</div>
    ${ph === "pre" || ph === "comp" ? `<label style="font-size:13px;color:var(--soft)">Game day <select id="gday" style="background:var(--s2);color:var(--ink);border:0;border-radius:8px;padding:6px;font-weight:700">${ph === "pre" ? `<option value="none" ${games ? "" : "selected"}>No games yet</option>` : ""}${names.map((n, i) => `<option value="${i}" ${games && i === gameDay() ? "selected" : ""}>${n}</option>`).join("")}</select></label>` : ""}</div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px">${tiles}</div>
    <div class="note" style="margin:10px 0 4px;font-weight:700">Team training nights (tap to set):</div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${names.map((n, i) => { const on = trainDays().includes(i); return `<button data-act="trainday" data-v="${i}" aria-pressed="${on}" style="min-height:36px;border-radius:10px;font-size:12px;font-weight:800;border:2px solid ${on ? "var(--lime)" : "transparent"};background:${on ? "rgba(200,240,49,.15)" : "var(--s2)"};color:${on ? "var(--lime)" : "var(--soft)"}">${n}</button>`; }).join("")}</div>
    ${days.some((d) => d.kind === "double") ? `<p class="note" style="margin:8px 0 0;color:#FF7A59">🏏🏋️ Double day: do team training first, then a <b>short</b> gym session after (or the next morning). Eat and drink well in between, and skip the jumps if your legs are cooked.</p>` : ""}
    ${days.some((d, i) => i < td && ["gym", "double", "run", "offfeet", "primer"].includes(d.kind) && !doneOn(i, d.kind)) ? `<p class="note" style="margin:8px 0 0;color:var(--coral)"><b>Missed a session?</b> Tap the day with the <b>!</b> to move it to another day.</p>` : ""}
    <button class="btn ghost" style="margin-top:10px;min-height:44px" data-act="wkmove">↪ Move a session to another day</button>
    <div class="row2" style="margin-top:10px"><button class="btn ghost" style="min-height:44px" data-act="cardio">🏃 Log a run</button><button class="btn ghost" style="min-height:44px" data-act="timer">⏱ Timer</button></div>
    <button class="btn ghost" style="margin-top:10px;min-height:44px" data-act="meals">🍝 ${games ? "Game-week meal plan" : "Meal plan"}</button>
    ${onPro() ? "" : `<button class="btn ghost" style="margin-top:10px;min-height:44px" data-act="skillstoggle">${pref("skillsDay", "1") === "1" ? "🎯 Skills day is on · turn off" : "🎯 Add a skills day (bowling or batting)"}</button>`}
    <p class="note" style="margin:8px 0 0">${games ? "⚡ Elite primer the day before your game: flexibility, then fast and sharp, so you play electric, not sore. Tap a day to start it." : "Gym, running and bike/swim days are spread out so you recover between them. Days tick off by themselves when you log them."}</p></div>`;
}
// The week plan with any sessions the player has moved or skipped this week (saved on this phone).
const MOVABLE = ["gym", "double", "run", "offfeet", "primer", "skills"];
const WK_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function weekMoves() { const mon = addDays(today(), -((new Date().getDay() + 6) % 7)); let m = {}; try { m = JSON.parse(pref("wkmoves", "{}")); } catch (x) {} return { mon, list: Array.isArray(m[mon]) ? m[mon] : [] }; }
function saveMoves(list) { const { mon } = weekMoves(); setPref("wkmoves", JSON.stringify({ [mon]: list })); }
function weekDays() {
  if (mixOn()) buildMix();
  const cl = cardioLikes(), days = GYM.weekPlan(weekTarget(), phase(), gamesOn() ? gameDay() : null, trainDays(), pref("skillsDay", "1") === "1" && !onPro() ? 1 : 0).map((d) => (cl.length && !cl.includes("run") && d.kind === "run" ? { ...d, kind: "offfeet" } : { ...d }));
  for (const [from, to] of weekMoves().list) {
    const src = days[from]; if (!src || !MOVABLE.includes(src.kind)) continue;
    if (to < 0) { days[from] = { kind: "skipped" }; continue; }
    const tgt = days[to]; if (!tgt) continue;
    days[to] = tgt.kind === "train" && (src.kind === "gym" || src.kind === "double") ? { kind: "double" } : { ...src };
    days[from] = { kind: "moved", to };
  }
  return days;
}
const kindName = (k) => ({ gym: "gym session", double: "gym session", run: "run", offfeet: "bike or swim", primer: "primer", train: "team training", game: "game", recover: "recovery day", skills: "skills session", rest: "rest day", moved: "moved session", skipped: "skipped session" })[k] || k;
function moveSheet(v) {
  const td = (new Date().getDay() + 6) % 7, days = weekDays(), gd = gameDay(), list = weekMoves().list;
  const names = WK_NAMES;
  // Step 0: a moved or skipped day: offer undo.
  if (v !== undefined && v !== "" && (days[+v].kind === "moved" || days[+v].kind === "skipped")) {
    const from = +v;
    openSheet(`<div class="sheet-head"><h2 id="sheet-title">${days[from].kind === "moved" ? `Moved to ${names[days[from].to]}` : "Skipped this week"}</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft">Want to put this session back on ${names[from]}?</p><button class="btn" id="mvundo">Undo</button>`);
    $("mvundo").onclick = () => { saveMoves(list.filter(([f]) => f !== from)); closeSheet(); render(); toast("Put back"); };
    return;
  }
  // Step 1: pick the session to move.
  if (v === undefined || v === "") {
    const opts = days.map((d, i) => [d, i]).filter(([d, i]) => { if (!MOVABLE.includes(d.kind)) return false; if (i >= td) return true; const dd = addDays(today(), i - td); return !S.workouts.some((w) => w.day === dd) && !S.sessions.some((s) => s.day === dd && (s.kind === "gym" || (s.extra && s.extra.sport))); });
    if (!opts.length) return toast("Nothing to move this week");
    openSheet(`<div class="sheet-head"><h2 id="sheet-title">Move which session?</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div style="display:grid;gap:8px">${opts.map(([d, i]) => `<button class="btn ghost" data-mvpick="${i}" style="justify-content:flex-start;text-align:left">${names[i]}: ${kindName(d.kind)}${i < td ? " (missed)" : i === td ? " (today)" : ""}</button>`).join("")}</div>`);
    document.querySelectorAll("[data-mvpick]").forEach((b) => (b.onclick = () => moveSheet(b.dataset.mvpick)));
    return;
  }
  // Step 2: pick the new day.
  const from = +v, src = days[from], isGym = src.kind === "gym" || src.kind === "double";
  const targets = days.map((d, i) => [d, i]).filter(([d, i]) => i >= td && i !== from && !["game", "primer", "moved", "skipped"].includes(d.kind) && !(isGym && (d.kind === "gym" || d.kind === "double")) && !(isGym && gamesOn() && i === (gd + 6) % 7));
  const note = (d) => d.kind === "train" ? (isGym ? "short gym after team training" : "on top of team training") : d.kind === "rest" ? "instead of a rest day" : d.kind === "recover" ? "instead of recovery" : `instead of the ${kindName(d.kind)}`;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Move ${names[from]}'s ${kindName(src.kind)}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin-top:0">${from < td ? "No stress, it happens. " : ""}Pick a day this week.${gamesOn() ? " Gym won't go on game day or the day before, so you're fresh for the game." : ""}</p>
  ${targets.length ? `<div style="display:grid;gap:8px">${targets.map(([d, i]) => `<button class="btn ghost" data-mvto="${i}" style="flex-direction:column;align-items:flex-start;text-align:left;min-height:56px"><b style="display:block">${names[i]}${i === td ? " (today)" : ""}</b><span class="muted" style="display:block;font-size:13px;font-weight:600">${note(d)}</span></button>`).join("")}</div>`
  : `<p class="note">No good day left this week. Skip it and start fresh next week. One missed session won't undo your work.</p>`}
  <button class="link" id="mvskip" style="margin-top:12px;width:100%">Skip it this week</button>`);
  document.querySelectorAll("[data-mvto]").forEach((b) => (b.onclick = () => { const to = +b.dataset.mvto; saveMoves([...list.filter(([f, t]) => f !== from && t !== from), [from, to]]); closeSheet(); render(); toast(`Moved to ${names[to]}`); }));
  $("mvskip").onclick = () => { saveMoves([...list.filter(([f]) => f !== from), [from, -1]]); closeSheet(); render(); toast("Skipped. Fresh start next week."); };
}
function weekTarget() { const ph = GYM.PHASES[phase()], m = myPlan(); if (m && m.days) return ph.perWeek === 3 ? m.days : Math.min(ph.perWeek, m.days); return ph.perWeek === 3 ? Math.min(5, planKeys().length > 1 ? 4 : 3) : ph.perWeek; }
function phaseCard() {
  const cur = phase(), ph = GYM.PHASES[cur];
  return `<div class="card"><div class="muted" style="font-size:13px;font-weight:700;letter-spacing:.06em">SEASON PHASE</div>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0 10px">${Object.entries(GYM.PHASES).map(([k, p]) => `<button data-act="phase" data-v="${k}" aria-pressed="${k === cur}" style="min-height:48px;border-radius:12px;font-weight:800;font-size:12.5px;border:2px solid ${k === cur ? p.color : "transparent"};background:${k === cur ? p.color + "22" : "var(--s2)"};color:${k === cur ? p.color : "var(--soft)"}">${esc(p.short)}</button>`).join("")}</div>
  <h2 style="margin:0 0 2px;color:${ph.color}">${esc(ph.name)}</h2><p class="note" style="margin:0 0 6px">${esc(ph.when)}</p>
  <p class="soft" style="margin:0">${esc(ph.blurb)} <b>${ph.perWeek === 3 ? weekTarget() : ph.perWeek} session${weekTarget() === 1 ? "" : "s"} a week.</b></p></div>`;
}
let mdone = new Set();
function gymView() {
  if (S.isAdmin === undefined) { Store.unlimited().catch(() => false).then((u) => { S.isAdmin = u; if (S.tab === "gym") render(); }); return `<div class="top"><h1 style="font-size:28px">Gym</h1></div><p class="muted" style="text-align:center">Loading…</p>`; }
  if (S.isAdmin === false) return `<div class="top"><h1 style="font-size:28px">Gym</h1></div>
  <div class="card" style="text-align:center;border:2px solid var(--gold)"><div style="font-size:44px" aria-hidden="true">🏋️</div>
    <div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--gold);margin-top:6px">★ PREMIUM</div>
    <h2 style="margin:6px 0 8px">Train like a pro, off the pitch too</h2>
    <p class="soft" style="margin:0 0 14px">Gym plans built for cricketers, and they change with your season.</p>
    <div style="text-align:left;line-height:1.9;margin:0 auto 14px;max-width:320px">
      ✅ Plans: bowl faster, hit sixes, fitness, explosive power and more<br>
      ✅ Pick a few and they blend into your Crease Mix<br>
      ✅ Season phases: off-season, pre-season, in season and season break<br>
      ✅ Your week planned around games and training nights<br>
      ✅ Elite primer the day before you play<br>
      ✅ Game-week meal plan<br>
      ✅ Exactly what to beat every session</div>
    <button class="btn" data-act="gympremium3">Unlock Premium</button></div>`;
  const ks = planKeys();
  if (!ks.length || S.pickPlan) {
    const draft = S.planDraft || ks.slice();
    S.planDraft = draft;
    return `<div class="top"><h1 style="font-size:28px">Gym plans</h1>${ks.length ? '<button class="link" data-act="cancelplan">Cancel</button>' : ""}</div>
    ${ks.length ? "" : drillsCard()}
    ${S.isAdmin === false ? "" : myPlanPromo()}
    <style>.ptiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ptile{position:relative;text-align:left;background:var(--s1);border:2px solid var(--line);border-radius:20px;padding:14px;min-height:118px;color:var(--ink);display:flex;flex-direction:column;gap:3px;transition:transform .1s}.ptile:active{transform:scale(.97)}
    .ptile .pe{font-size:30px;line-height:1}.ptile b{font-size:16px;margin-top:4px}.ptile small{color:var(--mut);font-size:13px;line-height:1.3}.ptile i{font-style:normal;font-size:11px;font-weight:800;color:var(--gold);margin-top:2px}
    .ptile[aria-pressed=true]{border-color:var(--pc);background:color-mix(in srgb,var(--pc) 12%,var(--s1))}.ptile[aria-pressed=true] b{color:var(--pc)}
    .ptile .pn{position:absolute;top:10px;right:10px;width:26px;height:26px;border-radius:50%;background:var(--pc);color:#000;font-weight:800;font-size:14px;display:grid;place-items:center}
    .psave{position:sticky;bottom:calc(78px + max(10px,var(--safe-b) - 10px));z-index:5;padding:12px 0 4px;background:linear-gradient(transparent,var(--bg) 35%)}</style>
    <p class="soft" style="margin:0 0 14px">${S.isAdmin === false ? 'Pick one goal. <button class="link" data-act="gympremium" style="display:inline;padding:0;min-height:0">Premium</button> lets you put a few together (like Bowl faster + Fitness) and shows exactly what to beat each time.' : "Tap what you want to get better at. Pick a few and Crease blends them into one plan, with different exercises each day."}</p>
    <div class="ptiles">${Object.entries(GYM.PLANS).filter(([, p]) => !p.hidden).map(([k, p]) => { const on = draft.includes(k), n = draft.indexOf(k) + 1, em = (MP_GOALS.find(([g]) => g === k) || [k, "🏋️ "])[1].split(" ")[0];
      return `<button class="ptile" data-act="plan" data-v="${k}" aria-pressed="${on}" style="--pc:${p.color}">${on ? `<span class="pn">${draft.length > 1 ? n : "✓"}</span>` : ""}<span class="pe" aria-hidden="true">${em}</span><b>${esc(p.name)}</b><small>${esc(MP_SUB[k] || "")}</small>${p.premium ? '<i>★ ' + (onPro() ? "PRO" : "PREMIUM") + '</i>' : ""}</button>`; }).join("")}</div>
    ${draft.length ? `<div class="card" style="margin-top:12px;background:var(--s1)">${draft.map((k) => `<p style="margin:0 0 8px"><b style="color:${GYM.PLANS[k].color}">${esc(GYM.PLANS[k].name)}:</b> <span class="soft">${esc(GYM.PLANS[k].blurb)}</span></p>`).join("")}</div>` : ""}
    ${draft.length > 2 ? `<p class="note" style="color:var(--gold)">That's a lot on top of cricket. Two plans is plenty for most players.</p>` : ""}
    <div class="psave"><button class="btn" data-act="saveplans" ${draft.length ? "" : "disabled"}>${draft.length > 1 ? `Use these ${draft.length} plans` : draft.length ? `Use ${esc(GYM.PLANS[draft[0]].name)}` : "Tap a goal to pick it"}</button></div>
    <p class="note">Learn each exercise from a coach or trained adult first. Under 16? Keep the weights light and make every rep perfect.</p>`;
  }
  const [nk, nw] = nextUp();
  const mine = S.workouts.filter(isMine);
  const dr = drillsCard();
  const wk = addDays(today(), -6), thisWeek = mine.filter((w) => w.day >= wk).length, tgt = weekTarget();
  return `<div class="top"><h1 style="font-size:28px">Gym</h1><button class="link" data-act="changeplan">Change plans</button></div>
  ${dr}
  ${phaseCard()}
  <div class="card"><h2 style="margin:0 0 4px">Where are you training?</h2><p class="soft" style="margin:0 0 10px;font-size:14px">No gym? Every session switches to a home or park version, same sets and reps.</p>${whereChips().replace('margin:0 0 12px', 'margin:0')}</div>
  ${myPlanCard()}
  ${weekCard()}
  <div class="card" style="border:2px solid ${P(nk).color}"><div class="muted" style="font-size:13px;font-weight:700;letter-spacing:.06em">${ks.length > 1 ? "YOUR " + MIX_NAME.toUpperCase() : "YOUR PLAN"}</div>
  <h2 style="font-size:22px;margin:4px 0 6px">${ks.map((k) => `<span style="color:${GYM.PLANS[k].color}">${esc(GYM.PLANS[k].name)}</span>`).join(' <span class="muted">+</span> ')}</h2>
  <p class="soft" style="margin:0">${thisWeek} of ${tgt} sessions done this week${(() => { const m = S.sessions.filter((x) => x.kind === "gym" && x.day >= wk).reduce((a, x) => a + (Number(x.minutes) || 0), 0); return m ? ` · <b style="color:var(--ink)">${m >= 60 ? Math.floor(m / 60) + "h " + (m % 60 ? (m % 60) + "m" : "") : m + " min"}</b> in the gym` : ""; })()}.${ks.length > 1 ? " Blended into your " + MIX_NAME + ": every exercise from each plan, split into lower body and upper body days." : ""}</p>
  <button class="btn" style="margin-top:12px" data-act="workout" data-v="${nk}:${nw}">Start up next: ${esc(P(nk).workouts[nw][0])}</button>
  <button class="btn ghost" style="margin-top:8px;min-height:44px" data-act="calendar">📅 Add gym days to my calendar</button></div>
  ${mixOn() ? `<p class="note" style="margin:0 0 8px">Want a different day? Tap \"Do this one\" on any day below. Crease ticks it off, keeps lower and upper body days swapping, and won't repeat a day you've done.</p>` : ""}
  ${(() => { mdone = mixOn() ? mixDone() : new Set(); return ""; })()}
  ${(mixOn() ? ["mix"] : ks).map((k) => { const p = GYM.PLANS[k]; return `${ks.length > 1 && k !== "mix" ? `<div class="daytitle" style="color:${p.color}">${esc(p.name)}</div>` : ""}
  ${Object.entries(p.workouts).map(([w, [title, exs]]) => { const up = k === nk && w === nw; return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
    <div><div class="muted" style="font-size:13px;font-weight:700">${k === "mix" ? `DAY ${w.slice(1)} · ${((p.parts || {})[w] || "").toUpperCase()} BODY` : `SESSION ${w}`}${up ? ' · <span style="color:var(--lime)">UP NEXT</span>' : k === "mix" && mdone.has(w) ? ' · <span style="color:var(--lime)">✓ DONE</span>' : ""}</div><h2 style="margin:2px 0 0">${esc(title)}</h2></div>
    <button class="btn" style="width:auto;white-space:nowrap;${up ? "" : "background:var(--s2);color:var(--ink)"}" data-act="workout" data-v="${k}:${w}">${up ? "Start" : k === "mix" && mdone.has(w) ? "Do again" : "Do this one"}</button></div>
    <p class="muted" style="margin:10px 0 0;font-size:14px">${placeExs(exs).map((e) => esc(e[0])).join(" · ")}</p></div>`; }).join("")}`; }).join("")}
  <div class="daytitle">Recent workouts</div>
  <div class="card">${mine.length ? mine.slice(0, 8).map((w) => { const p = GYM.PLANS[w.plan] || { name: MIX_NAME, color: "#C8F031", workouts: {} }, wo = p.workouts[w.workout]; return `<div class="entry"><div class="tag" style="background:${p.color}">${esc(w.workout)}</div><div style="flex:1"><div class="t">${esc(wo ? wo[0] : w.workout)}</div><div class="m">${ks.length > 1 ? esc(p.name) + " · " : ""}${esc(nice(w.day))} · ${(w.sets || []).length} exercises${(w.sets || []).some((e) => e.was || e.added) ? ` · <span style="color:var(--lime)">changed: ${esc((w.sets || []).filter((e) => e.was || e.added).map((e) => e.was ? `${e.was} → ${e.ex}` : `+ ${e.ex}`).join(", "))}</span>` : ""}</div></div><button class="x" data-act="delworkout" data-v="${esc(w.id)}" aria-label="Delete this workout">×</button></div>`; }).join("") : '<p class="empty" style="padding:8px">No workouts yet. Start what\'s up next.</p>'}</div>
  <p class="note">Learn each exercise from a coach or trained adult first. Stop if anything hurts sharply, and tell an adult.</p>`;
}
// ---------- personalised plan (Premium) ----------
const goalName = (k) => (MP_GOALS.find(([g]) => g === k) || [k, GYM.PLANS[k] ? GYM.PLANS[k].name : k])[1];
// Asked on Home after the first log, not during sign-up.
const canRemind = () => Store.live && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission === "default";
function remindCard() {
  if (!S.sessions.length || !canRemind() || pref("remindAsked", "") === "1") return "";
  return `<div class="card"><h2 style="margin:0 0 4px">🔔 Want a daily reminder?</h2><p class="soft" style="margin:0 0 12px;font-size:14px">One a day: what's on today, and a nudge before your streak ends.</p>
  <div style="display:flex;gap:10px"><button class="btn" data-act="remindon" style="min-height:48px;margin:0">Turn on</button><button class="btn ghost" data-act="remindno" style="min-height:48px;margin:0">No thanks</button></div></div>`;
}
function myPlanPromo() {
  return `<button class="card" data-act="myplan" style="display:block;width:100%;text-align:left;border:2px solid var(--gold)">
    <div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--gold)">★ ${onPro() ? "PRO" : "PREMIUM"} · MADE FOR YOU</div>
    <h2 style="margin:6px 0 4px">✨ Build my plan</h2>
    <p class="soft" style="margin:0">Answer a few quick questions: what you want to get better at, how many days you've got, gym or home, and anything sore. Crease builds the plan around you.</p></button>`;
}
function myPlanCard() {
  if (S.isAdmin === false) return "";
  const m = myPlan();
  if (!m) return `<div class="card"><h2 style="margin:0 0 4px">✨ Make it yours</h2><p class="soft" style="margin:0 0 10px;font-size:14px">A few quick questions and Crease builds your plan around your goals, your week and anything sore.</p><button class="btn ghost" style="min-height:44px" data-act="myplan">Build my plan</button></div>`;
  const age = Math.round((new Date(today()) - new Date(m.made)) / 864e5), due = age >= 28, sa = soreAreas();
  return `<div class="card" style="border:2px solid ${due ? "var(--lime)" : "var(--line)"}">
    <div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--gold)">★ BUILT FOR YOU</div>
    <h2 style="margin:6px 0 4px">Main goal: ${esc(goalName(m.top))}</h2>
    <p class="soft" style="margin:0;font-size:14px">${m.goals.length > 1 ? `Also working on ${esc(m.goals.filter((g) => g !== m.top).map(goalName).join(" and "))}. Your main goal comes up most. ` : ""}${m.days} gym day${m.days === 1 ? "" : "s"} a week.${sa.length ? ` Going easy on: ${esc(sa.map((a) => GYM.SORE[a].name.toLowerCase()).join(", "))}.` : ""}</p>
    ${sa.length ? '<p class="note" style="margin:8px 0 0">Moves that load a sore area are swapped for gentler ones. This isn\'t medical advice: if it hurts, stop and see a physio.</p>' : ""}
    ${due ? `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)"><b>4-week check-in.</b> How's the plan going?
      <div style="display:grid;gap:8px;margin-top:8px"><button class="btn" style="min-height:44px" data-act="mpcheck" data-v="good">💪 Going well, keep it</button>
      <button class="btn ghost" style="min-height:44px" data-act="mpcheck" data-v="less">😮‍💨 Too much, ease it back</button>
      <button class="btn ghost" style="min-height:44px" data-act="mpcheck" data-v="more">🔥 Too easy, add a day</button>
      <button class="btn ghost" style="min-height:44px" data-act="myplan">🎯 New goals</button></div></div>`
    : `<button class="link" data-act="myplan" style="margin-top:8px;padding:0;min-height:32px">Redo my plan · check-in in ${Math.max(1, 28 - age)} day${28 - age === 1 ? "" : "s"}</button>`}</div>`;
}
const MP_SUB = { faster: "More pace off the same run-up", durable: "Strong body, fewer niggles", sixes: "Clear the rope more often", fitness: "Last the whole day", aero: "Run all day in the field", ana: "Sprint, recover, go again", power: "Jumps, throws and sprints" };
const MP_DAYS = { 1: ["Ticking over", "Busy week, keep it going"], 2: ["Solid", "Good with lots of cricket"], 3: ["Serious", "Most players' sweet spot"], 4: ["All in", "Only with light cricket weeks"] };
const MP_SORE = { back: "🦴", shoulder: "💪", knee: "🦵", ankle: "🦶", hammy: "🏃" };
function myPlanSheet() {
  if (S.isAdmin === false) return premiumSheet("Personalised plans are Premium: tell Crease what you want to get better at, and it builds your gym plan around you.");
  const old = myPlan() || {};
  const st = { step: 0, exp: pref("gymExp", ""), cardio: cardioLikes(), goals: (old.goals || []).slice(), days: old.days || 3, where: pref("gymWhere", "gym"), sore: (old.sore || []).slice() };
  const css = `<style>
    .mpw{display:flex;flex-direction:column;min-height:min(78vh,640px)}
    .mpbar{display:flex;gap:6px;margin:2px 0 18px}.mpbar i{flex:1;height:5px;border-radius:9px;background:var(--s2)}.mpbar i.on{background:var(--lime)}
    .mpk{font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--lime);margin:0 0 6px}
    .mpq{font-size:26px;line-height:1.15;margin:0 0 6px}.mps{color:var(--mut);margin:0 0 18px;font-size:15px}
    .mpg{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mpg.one{grid-template-columns:1fr}
    .mpt{position:relative;text-align:left;background:var(--s1);border:2px solid var(--line);border-radius:18px;padding:14px;color:var(--ink);min-height:96px;display:flex;flex-direction:column;gap:4px;transition:transform .12s,border-color .12s,background .12s}
    .mpt:active{transform:scale(.97)}.mpt .e{font-size:28px;line-height:1}.mpt b{font-size:16px}.mpt small{color:var(--mut);font-size:13px;line-height:1.3}
    .mpt[aria-pressed=true]{border-color:var(--lime);background:rgba(200,240,49,.08)}
    .mpt .n{position:absolute;top:10px;right:10px;min-width:24px;height:24px;padding:0 7px;border-radius:12px;background:var(--lime);color:#000;font-weight:800;font-size:12px;display:grid;place-items:center}
    .mpt.row{flex-direction:row;align-items:center;gap:14px;min-height:72px}.mpt.row .big{font-size:30px;font-weight:800;width:44px;text-align:center;color:var(--lime)}
    .mpnav{display:flex;gap:10px;margin-top:auto;padding-top:18px;position:sticky;bottom:0;background:linear-gradient(transparent,var(--bg) 30%)}
    .mpnav .btn{flex:1}.mpnav .ghost{flex:0 0 auto;width:auto;padding:0 20px}
    .mpsum{background:var(--s1);border:1px solid var(--line);border-radius:18px;padding:4px 16px}.mpsum div{display:flex;justify-content:space-between;gap:12px;padding:13px 0;border-bottom:1px solid var(--line)}.mpsum div:last-child{border:0}.mpsum span{color:var(--mut)}.mpsum b{text-align:right}
  </style>`;
  const steps = ["goals", ...(st.goals.length > 1 ? ["top"] : []), "exp", "days", "where", "cardio", "sore", "sum"];
  const draw = () => {
    const steps = ["goals", ...(st.goals.length > 1 ? ["top"] : []), "exp", "days", "where", "cardio", "sore", "sum"];
    if (st.step >= steps.length) st.step = steps.length - 1;
    const k = steps[st.step], qn = steps.length - 1;
    let body = "", can = true;
    if (k === "goals") {
      can = st.goals.length > 0;
      body = `<p class="mpk">STEP 1 OF ${qn}</p><h2 class="mpq">What do you want to get better at?</h2><p class="mps">Pick up to 3. The first one you pick is your main goal.</p>
      <div class="mpg">${MP_GOALS.map(([g, l]) => { const i = st.goals.indexOf(g), [e, ...w] = l.split(" "); return `<button type="button" class="mpt" data-mpg="${g}" aria-pressed="${i >= 0}">${i >= 0 ? `<span class="n">${i === 0 ? "MAIN" : i + 1}</span>` : ""}<span class="e" aria-hidden="true">${e}</span><b>${esc(w.join(" "))}</b><small>${esc(MP_SUB[g])}</small></button>`; }).join("")}</div>`;
    } else if (k === "top") {
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">Which one matters most?</h2><p class="mps">Your main goal comes up most often in your week.</p>
      <div class="mpg one">${st.goals.map((g, i) => { const [e, ...w] = goalName(g).split(" "); return `<button type="button" class="mpt row" data-mpt="${g}" aria-pressed="${i === 0}"><span class="e" aria-hidden="true">${e}</span><span style="flex:1"><b>${esc(w.join(" "))}</b><br><small>${esc(MP_SUB[g])}</small></span>${i === 0 ? '<span class="n" style="position:static">MAIN</span>' : ""}</button>`; }).join("")}</div>`;
    } else if (k === "exp") {
      can = !!st.exp;
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">Been to the gym before?</h2><p class="mps">So your plan starts with the right number of days.</p>
      <div class="mpg one">${[["new", "🌱", "Never, or hardly", "Start with 2 days a week"], ["some", "🙂", "A few times", "I know the basics"], ["reg", "💪", "I train regularly", "Squats, deadlifts, the lot"]].map(([v, e, t, d]) => `<button type="button" class="mpt row" data-mpx="${v}" aria-pressed="${st.exp === v}"><span class="e" aria-hidden="true">${e}</span><span><b>${t}</b><br><small>${d}</small></span></button>`).join("")}</div>`;
    } else if (k === "cardio") {
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">What cardio do you enjoy?</h2><p class="mps">Pick any, or none. Your fitness days use what you like.</p>
      <div class="mpg">${CARDIO.map(([v, e, t, d]) => `<button type="button" class="mpt" data-mpc="${v}" aria-pressed="${st.cardio.includes(v)}"><span class="e" aria-hidden="true">${e}</span><b>${t}</b>${d ? `<small>${d}</small>` : ""}</button>`).join("")}</div>`;
    } else if (k === "days") {
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">How many gym days a week?</h2><p class="mps">On top of cricket. Be honest, you can change it at your check-in.</p>
      <div class="mpg one">${[1, 2, 3, 4].map((n) => `<button type="button" class="mpt row" data-mpd="${n}" aria-pressed="${st.days === n}"><span class="big">${n}</span><span><b>${MP_DAYS[n][0]}</b><br><small>${MP_DAYS[n][1]}</small></span></button>`).join("")}</div>`;
    } else if (k === "where") {
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">Where will you train?</h2><p class="mps">No gym is fine. Every move gets a home or park version.</p>
      <div class="mpg">${[["gym", "🏋️", "At a gym", "Weights and kit"], ["home", "🏠", "Home or park", "Bodyweight and a backpack"]].map(([v, e, t, d]) => `<button type="button" class="mpt" data-mpw="${v}" aria-pressed="${(st.where === "home") === (v === "home")}" style="min-height:130px"><span class="e" aria-hidden="true" style="font-size:36px">${e}</span><b>${t}</b><small>${d}</small></button>`).join("")}</div>`;
    } else if (k === "sore") {
      body = `<p class="mpk">STEP ${st.step + 1} OF ${qn}</p><h2 class="mpq">Anything sore right now?</h2><p class="mps">Crease swaps out moves that load that area. Tap all that apply.</p>
      <div class="mpg">${Object.entries(GYM.SORE).map(([a, o]) => `<button type="button" class="mpt" data-mps="${a}" aria-pressed="${st.sore.includes(a)}" style="min-height:76px"><span class="e" aria-hidden="true">${MP_SORE[a] || "•"}</span><b>${esc(o.name)}</b></button>`).join("")}
      <button type="button" class="mpt" data-mps="none" aria-pressed="${!st.sore.length}" style="min-height:76px"><span class="e" aria-hidden="true">👍</span><b>All good</b></button></div>
      ${st.sore.length ? '<p class="note" style="margin:14px 0 0">Sore for more than a few days, or sharp pain? See a physio or doctor first. This isn\'t medical advice.</p>' : ""}`;
    } else {
      const main = st.goals[0], also = st.goals.slice(1);
      body = `<p class="mpk">YOUR PLAN</p><h2 class="mpq">Built around ${esc(goalName(main).replace(/^\S+\s/, "").toLowerCase())}.</h2><p class="mps">Here's what Crease will do. Check-in in 4 weeks.</p>
      <div class="mpsum"><div><span>Main goal</span><b>${esc(goalName(main))}</b></div>${also.length ? `<div><span>Also</span><b>${esc(also.map(goalName).join(", "))}</b></div>` : ""}
      <div><span>Gym days</span><b>${st.days} a week</b></div><div><span>Where</span><b>${st.where === "home" ? "🏠 Home or park" : "🏋️ Gym"}</b></div>
      <div><span>Going easy on</span><b>${st.sore.length ? esc(st.sore.map((a) => GYM.SORE[a].name).join(", ")) : "Nothing"}</b></div></div>
      ${st.goals.length === 3 && st.days < 3 ? `<p class="note" style="margin:12px 0 0;color:var(--gold)">Three goals on ${st.days} day${st.days === 1 ? "" : "s"} is a lot. Your main goal still comes up most.</p>` : ""}`;
    }
    openSheet(`${css}<div class="mpw"><div class="sheet-head" style="margin-bottom:8px"><h2 id="sheet-title" style="font-size:17px;color:var(--mut)">Build my plan</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div class="mpbar" aria-hidden="true">${steps.map((_, i) => `<i class="${i <= st.step ? "on" : ""}"></i>`).join("")}</div>
    ${body}
    <div class="mpnav">${st.step ? '<button class="btn ghost" id="mpback">Back</button>' : ""}<button class="btn" id="mpnext" ${can ? "" : "disabled"}>${k === "sum" ? "✨ Build my plan" : k === "goals" && !can ? "Pick a goal" : k === "exp" && !can ? "Pick one" : "Next"}</button></div></div>`);
    const sb = $("sheet-body");
    sb.querySelectorAll("[data-mpg]").forEach((b) => (b.onclick = () => { const g = b.dataset.mpg; if (st.goals.includes(g)) st.goals = st.goals.filter((x) => x !== g); else if (st.goals.length < 3) st.goals.push(g); else return toast("Up to 3. Untick one first."); draw(); }));
    sb.querySelectorAll("[data-mpt]").forEach((b) => (b.onclick = () => { const g = b.dataset.mpt; st.goals = [g].concat(st.goals.filter((x) => x !== g)); draw(); }));
    sb.querySelectorAll("[data-mpx]").forEach((b) => (b.onclick = () => { st.exp = b.dataset.mpx; if (!old.days) st.days = st.exp === "new" ? 2 : 3; draw(); }));
    sb.querySelectorAll("[data-mpc]").forEach((b) => (b.onclick = () => { const c = b.dataset.mpc; st.cardio = st.cardio.includes(c) ? st.cardio.filter((x) => x !== c) : st.cardio.concat(c); draw(); }));
    sb.querySelectorAll("[data-mpd]").forEach((b) => (b.onclick = () => { st.days = +b.dataset.mpd; draw(); }));
    sb.querySelectorAll("[data-mpw]").forEach((b) => (b.onclick = () => { st.where = b.dataset.mpw; draw(); }));
    sb.querySelectorAll("[data-mps]").forEach((b) => (b.onclick = () => { const a = b.dataset.mps; st.sore = a === "none" ? [] : st.sore.includes(a) ? st.sore.filter((x) => x !== a) : st.sore.concat(a); draw(); }));
    if ($("mpback")) $("mpback").onclick = () => { st.step--; draw(); };
    $("mpnext").onclick = async () => {
      if (k !== "sum") { st.step++; draw(); return; }
      const goals = st.goals.slice(), top = goals[0];
      setPref("gymWhere", st.where); setPref("gymExp", st.exp); setPref("cardioLikes", st.cardio.join(","));
      setPref("myplan", JSON.stringify({ goals, top, days: st.days, sore: st.sore, made: today(), start: today() }));
      closeSheet(); await savePlans(goals); toast("Your plan's ready. " + goalName(top).replace(/^\S+\s/, "") + " comes up most.");
    };
  };
  draw();
}
function myPlanCheck(v) {
  const m = myPlan(); if (!m) return;
  if (v === "less") m.days = Math.max(1, m.days - 1);
  if (v === "more") m.days = Math.min(4, m.days + 1);
  m.made = today(); setPref("myplan", JSON.stringify(m)); render();
  toast(v === "less" ? `Eased back to ${m.days} day${m.days === 1 ? "" : "s"} a week` : v === "more" ? `Bumped up to ${m.days} days a week` : "Nice. Next check-in in 4 weeks.");
}
// ---------- add training to Apple Calendar (or any calendar) ----------
// Makes a standard .ics file with a weekly repeating event. iPhone opens it in Calendar with "Add".
function calendarSheet() {
  const DOW = [["MO", "Mon"], ["TU", "Tue"], ["WE", "Wed"], ["TH", "Thu"], ["FR", "Fri"], ["SA", "Sat"], ["SU", "Sun"]];
  let days = new Set((pref("calDays", "MO,WE,FR") || "").split(",").filter(Boolean));
  const hours = []; for (let h = 5; h <= 20; h++) for (const m of [0, 30]) hours.push(String(h).padStart(2, "0") + ":" + (m ? "30" : "00"));
  const lbl = (hm) => { const [h, m] = hm.split(":").map(Number); return ((h + 11) % 12 + 1) + (m ? ":30" : "") + (h < 12 ? "am" : "pm"); };
  const plans = planKeys().map((k) => GYM.PLANS[k].name).join(" + ") || "Training";
  const draw = () => {
    openSheet(`<div class="sheet-head"><h2 id="sheet-title">Add to calendar</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft" style="margin:0 0 12px">Puts your gym sessions in Apple Calendar (or Google), every week, with a reminder 30 minutes before.</p>
    <div class="f"><span>Which days?</span><div class="chips" id="cald">${DOW.map(([k, l]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${days.has(k)}">${l}</button>`).join("")}</div></div>
    <label class="f">What time?<select id="calt">${hours.map((h) => `<option value="${h}" ${h === pref("calTime", "16:00") ? "selected" : ""}>${lbl(h)}</option>`).join("")}</select></label>
    <label class="f">How long?<select id="call">${[30, 45, 60, 75, 90].map((m) => `<option value="${m}" ${String(m) === pref("calLen", "45") ? "selected" : ""}>${m} minutes</option>`).join("")}</select></label>
    <p class="err" id="calerr" role="alert"></p>
    <button class="btn" id="calgo">Add to calendar</button>
    <p class="note">You'll see a calendar screen next. Tap <b>Add</b> (or <b>Add All</b>) to save it. Change or delete it any time in your Calendar app.</p>`);
    $("cald").querySelectorAll(".chip").forEach((b) => (b.onclick = () => { const k = b.dataset.v; days.has(k) ? days.delete(k) : days.add(k); b.setAttribute("aria-pressed", String(days.has(k))); }));
    $("calgo").onclick = async () => {
      if (!days.size) return ($("calerr").textContent = "Pick at least one day.");
      const time = $("calt").value, len = Number($("call").value);
      setPref("calDays", [...days].join(",")); setPref("calTime", time); setPref("calLen", String(len));
      const order = DOW.map((d) => d[0]), jsDay = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
      // first matching day from today
      let start = today(); for (let i = 0; i < 7; i++) { const d = addDays(today(), i); if (days.has(Object.keys(jsDay).find((k) => jsDay[k] === new Date(d + "T12:00:00").getDay()))) { start = d; break; } }
      const [h, m] = time.split(":").map(Number), endMin = h * 60 + m + len;
      const dt = (d, mins) => d.replace(/-/g, "") + "T" + String(Math.floor(mins / 60)).padStart(2, "0") + String(mins % 60).padStart(2, "0") + "00";
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
      const esc2 = (s) => String(s).replace(/[\\,;]/g, (c) => "\\" + c);
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Crease//Training//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
        "BEGIN:VEVENT", "UID:crease-gym-" + Date.now() + "@creasecricket.app", "DTSTAMP:" + stamp,
        "DTSTART;TZID=Australia/Brisbane:" + dt(start, h * 60 + m), "DTEND;TZID=Australia/Brisbane:" + dt(start, endMin),
        "RRULE:FREQ=WEEKLY;BYDAY=" + order.filter((k) => days.has(k)).join(","),
        "SUMMARY:" + esc2("🏋️ Gym: " + plans), "DESCRIPTION:" + esc2("Open Crease to see today's session and what to beat: https://creasecricket.app/app/"),
        "URL:https://creasecricket.app/app/",
        "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:" + esc2("Gym in 30 minutes"), "END:VALARM",
        "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      try {
        if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) { closeSheet(); location.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics); return; } // iPhone opens Calendar's "Add" screen
        const u = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })), el = document.createElement("a"); el.href = u; el.download = "Crease gym.ics"; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
        closeSheet(); toast("Open the downloaded file to add it to your calendar");
      } catch (x) { $("calerr").textContent = "Couldn't make the calendar file. Try again."; }
    };
  };
  draw();
}

function drillsCard() {
  const list = S.profile.drills || [];
  if (!list.length) return "";
  const t = today();
  return `<div class="card" style="border:1px solid #3C4F1A"><h2>My drills <span class="muted" style="font-size:14px;font-weight:600">tick one off to add it to your diary</span></h2>
  ${list.map((d, i) => `<div class="entry"><div class="tag" style="background:${d.type === "gym" ? "var(--sky)" : "var(--lime)"};font-size:10px">${d.type === "gym" ? "GYM" : "NETS"}</div>
    <div style="flex:1"><div class="t">${esc(d.name)} <span style="color:var(--gold);font-weight:700;font-size:14px">${esc(d.dose)}</span></div><div class="m">${esc(d.how)}</div><div class="m" style="font-size:12px">For: ${esc(d.fix)}</div></div>
    <div style="display:flex;flex-direction:column;align-items:flex-end"><button class="x" data-act="drilldone" data-v="${i}" style="font-size:13px;font-weight:700;color:${d.done === t ? "var(--lime)" : "var(--mut)"}" aria-label="Mark ${esc(d.name)} done today">${d.done === t ? "✓ Done" : "Done?"}</button>
    <button class="x" data-act="drilldel" data-v="${i}" aria-label="Remove ${esc(d.name)}">×</button></div></div>`).join("")}</div>`;
}
// Every 4th week is an easier week (one less set), the way pro strength coaches plan blocks, so the body catches up.
function deloadWeek() {
  const ws = S.workouts.filter((w) => w.plan && w.plan !== "primer"); if (ws.length < 6) return false;
  const first = Math.min(...ws.map((w) => +new Date(w.date || w.created_at || Date.now())));
  const wk = Math.floor((Date.now() - first) / 6048e5);
  return wk > 0 && wk % 4 === 3 && phase() !== "trans";
}
// Swapping an exercise: alternatives that train the same thing, from every Crease plan. A swap is remembered.
function exKind(n) {
  if (/stretch|breath|^Flexibility/i.test(n)) return "easy";
  if (/\b(throw|slam)/i.test(n)) return "power";
  if (/\b(jump|hops?|bound|landing|pogo|broad)/i.test(n)) return "plyo";
  if (/\b(sprint|start|acceleration|skips?|strides?|shuttle)/i.test(n)) return "speed";
  if (/plank|dead bug|bird dog|pallof|chop|crawl|climber|v-sit|russian|anti|side bridge/i.test(n)) return "core";
  if (/push-up|row|press|pull|chin|band|shoulder|hang|chest|carry|dip|bench|wrist|plate|external rotation|y-t-w/i.test(n)) return "upper";
  return "lower";
}
function exPool() {
  const seen = new Map();
  for (const [k, P] of Object.entries(GYM.PLANS)) { if (P.hidden || k === "mix") continue; for (const w of Object.values(P.workouts)) for (const e of w[1]) if (!seen.has(e[0])) seen.set(e[0], e); }
  return seen;
}
function altsFor(ex, inSession) {
  const kind = exKind(ex[0]), timed = GYM.isTime(ex[4]), pool = exPool(), out = [];
  for (const e of pool.values()) {
    if (e[0] === ex[0] || inSession.includes(e[0]) || exKind(e[0]) !== kind || GYM.isTime(e[4]) !== timed || GYM.isDist(e[4]) !== GYM.isDist(ex[4])) continue;
    if (noGym() && GYM.needsGym(e[0])) continue;
    out.push(e[0]); if (out.length >= 6) break;
  }
  return out;
}
const swapMap = () => { try { return JSON.parse(pref("exSwaps", "{}")) || {}; } catch (e) { return {}; } };
function applySwaps(exs) {
  const m = swapMap(), pool = exPool();
  return exs.map((e) => { const alt = m[e[0]] && pool.get(m[e[0]]); return alt ? [alt[0], e[1], alt[2], alt[3], alt[4], alt[5], e[0]] : e; });
}
// Confetti burst from a point (reuses the load-party styles).
function confetti(cx, cy, n = 40) {
  try { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const fx = document.createElement("div"); fx.className = "party"; fx.setAttribute("aria-hidden", "true"); fx.style.pointerEvents = "none";
    const cols = ["#C8F031", "#6EA8FF", "#46D17A", "#F5C451", "#fff", "#FF7A59"]; let h = "";
    for (let i = 0; i < n; i++) { const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = 100 + Math.random() * 190, ball = i % 6 === 0;
      h += `<i class="${ball ? "cb" : "bit"}" style="left:${cx}px;top:${cy}px;--x:${(Math.cos(ang) * d).toFixed(0)}px;--y:${(Math.sin(ang) * d - 60).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;--d:${(0.9 + Math.random() * 0.7).toFixed(2)}s${ball ? "" : `;background:${cols[i % cols.length]}`}"></i>`; }
    fx.innerHTML = h; document.body.appendChild(fx); setTimeout(() => fx.remove(), 2000);
    try { navigator.vibrate && navigator.vibrate([30, 40, 60]); } catch (x) {} } catch (x) {}
}
// After a workout: a proper "done" screen with time, sets, volume, new bests and the week so far.
function workoutDoneSheet({ title, mins, sets, prs, effort }) {
  const totalSets = sets.reduce((a, e) => a + (e.reps || []).length, 0), vol = Math.round(sets.reduce((a, e) => a + (Number(e.kg) || 0) * (e.reps || []).reduce((b, r) => b + (Number(r) || 0), 0), 0));
  const wk = addDays(today(), -6), done = S.workouts.filter(isMine).filter((w) => w.day >= wk).length, tgt = weekTarget(), gm = S.sessions.filter((x) => x.kind === "gym" && x.day >= wk).reduce((a, x) => a + (Number(x.minutes) || 0), 0);
  const stat = (v, l) => `<div style="background:var(--s2);border-radius:16px;padding:12px 6px;text-align:center"><b style="display:block;font-size:26px;line-height:1.1">${v}</b><span class="muted" style="font-size:12px;font-weight:700">${l}</span></div>`;
  const pct = Math.min(1, done / Math.max(1, tgt)), R = 34, C = 2 * Math.PI * R;
  openSheet(`<div class="sheet-head"><h2>💪 Workout done</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:-6px 0 14px">${esc(String(title).replace(/^.*· /, ""))}</p>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${stat(mins ? mins + "<small style='font-size:14px'> min</small>" : "–", "time")}${stat(totalSets, "sets")}${stat(vol ? (vol >= 1000 ? (vol / 1000).toFixed(1) + "<small style='font-size:14px'>t</small>" : vol + "<small style='font-size:14px'>kg</small>") : sets.length, vol ? "lifted" : "exercises")}</div>
  ${prs.length ? `<div style="margin:14px 0 0;border:2px solid var(--gold);border-radius:18px;padding:12px 14px;background:color-mix(in srgb,var(--gold) 10%,transparent)"><b style="color:var(--gold)">🏆 New best${prs.length > 1 ? "s" : ""}!</b>${prs.map((p) => `<div style="margin-top:6px;font-weight:700">${esc(p.ex)}: ${esc(p.txt)}${p.was ? ` <span class="muted" style="font-weight:600">(was ${esc(p.was)})</span>` : ""}</div>`).join("")}</div>` : ""}
  <div style="display:flex;align-items:center;gap:14px;margin:16px 0 4px"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${R}" stroke="#1C2320" stroke-width="9" fill="none"/><circle cx="42" cy="42" r="${R}" stroke="#C8F031" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 42 42)" style="transition:stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1) .2s" id="wdring" data-off="${(C * (1 - pct)).toFixed(1)}"/><text x="42" y="48" text-anchor="middle" fill="#fff" font-size="18" font-weight="800">${done}/${tgt}</text></svg>
    <div><b style="font-size:17px">${done >= tgt ? "Week's gym done 🎉" : `${tgt - done} more this week`}</b><div class="soft" style="font-size:14px">${gm ? `${gm >= 60 ? Math.floor(gm / 60) + "h " + (gm % 60 ? (gm % 60) + "m" : "") : gm + " min"} in the gym this week` : "Keep it rolling"}</div></div></div>
  ${effort && effort >= 9 ? '<p class="note" style="margin:8px 0 0">That was a big one. Eat well, sleep well, and keep tomorrow light.</p>' : ""}
  <div class="row2" style="margin-top:14px"><button class="btn" data-close>Nice</button><button class="btn ghost" data-act="shareday">📤 Share my day</button></div>`);
  requestAnimationFrame(() => { const r = $("wdring"); if (r) r.style.strokeDashoffset = r.dataset.off; });
  const h = document.querySelector("#sheet .sheet-head"); if (h) { const rc = h.getBoundingClientRect(); confetti(rc.left + 60, rc.top + 20, prs.length ? 60 : 36); }
}
function workoutSheet(v) {
  S.openWorkout = v;
  // Session timer: starts when the workout opens, survives closing and reopening the same workout for 4 hours.
  let wt = null; try { wt = JSON.parse(pref("wTimer", "null")); } catch (x) {}
  if (!wt || wt.v !== v || Date.now() - wt.t > 4 * 3600e3) { wt = { v, t: Date.now() }; setPref("wTimer", JSON.stringify(wt)); }
  clearInterval(S.wClock); S.wClock = setInterval(() => { const el = $("wclockt"); if (!el) return clearInterval(S.wClock); const sec = Math.floor((Date.now() - wt.t) / 1000), h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; el.textContent = (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(sec % 60).padStart(2, "0"); }, 1000);
  const [pk, key] = String(v).includes(":") ? String(v).split(":") : [planKeys()[0], v];
  if (pk === "mix") buildMix();
  const p = GYM.PLANS[pk]; if (!p || !p.workouts[key]) return;
  const [title, rawExs0] = p.workouts[key], rawExs = applySwaps(placeExs(rawExs0)), ph = GYM.PHASES[phase()], dl = pk !== "primer" && deloadWeek(), exs = pk === "primer" ? rawExs : rawExs.map((ex) => { const a = GYM.adjust(ex, phase()); if (ex[6]) a[6] = ex[6]; return a; }).map((ex) => (dl ? [ex[0], Math.max(2, ex[1] - 1), ...ex.slice(2)] : ex));
  const newbie = S.workouts.filter((w) => w.plan && w.plan !== "primer").length < 6;
  const rows = exs.map((ex, i) => {
    const [name, sets, lo, hi, unit, cue] = ex, last = lastFor(name), sg = GYM.suggest(ex, last);
    const weighted = !GYM.isTime(unit) && !GYM.isDist(unit) && !/^Flexibility/.test(cue) && !/jump|sprint|hop|bound|shuttle|skip|stride|crawl|burpee|climber|run|plank|stretch|push-up|bird dog|dead bug|swing|rock|breath|start/i.test(name);
    const unitLbl = unit.startsWith("mins") ? "mins" : GYM.isTime(unit) ? "secs" : GYM.isDist(unit) ? "metres" : "reps";
    return `<div class="card wex" data-wex="${i}" data-rest="${GYM.restFor(ex, phase())}" data-lo="${lo}" data-hi="${hi}" data-tgt="${S.isAdmin === false ? lo : sg.target}" data-w="${weighted ? 1 : 0}" style="background:var(--s1)"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><h2 style="margin-bottom:4px"><span class="wtick" aria-hidden="true"></span>${esc(name)}</h2><button class="link" data-swap="${i}" style="font-size:14px;padding:0 4px;min-height:32px;white-space:nowrap">⇄ Swap</button></div>
    <div data-swapbox="${i}" hidden style="margin:0 0 10px"><p class="soft" style="margin:0 0 6px;font-size:14px">Swap for something that trains the same thing. Sets, rest, weights and tips all carry over, and Crease remembers it next time.</p>
      <div class="chips" style="margin:0 0 8px">${ex[6] ? `<button type="button" class="chip" data-unswap="${esc(ex[6])}" style="min-height:40px">↩ Back to ${esc(ex[6])}</button>` : ""}${altsFor(ex, exs.map((x) => x[0])).map((a) => `<button type="button" class="chip" data-alt="${esc(a)}" data-orig="${esc(ex[6] || name)}" style="min-height:40px">${esc(a)}</button>`).join("")}</div>
      <label class="f" style="margin:0">Or type what you did instead<input data-swapname="${i}" maxlength="60" placeholder="e.g. Goblet squat"></label></div>
    <p class="muted" style="margin:0 0 6px;font-size:14px">${sets} sets × ${lo}–${hi} ${esc(GYM.unitShort(unit))}${GYM.restFor(ex, phase()) ? ` · <b style="color:var(--ink)">Rest ${GYM.restLabel(GYM.restFor(ex, phase()))}</b>` : ""} · ${esc(cue)}</p>
    ${(() => { const h = GYM.howTo && GYM.howTo(name); return h ? `<details class="howto"><summary>❓ How do I do this?</summary><ol>${h.map((c) => `<li>${esc(c)}</li>`).join("")}</ol></details>` : ""; })()}
    ${S.isAdmin === false ? `<button class="link" data-act="gympremium" style="margin:0 0 10px;font-size:14px;padding:0;min-height:32px;color:var(--gold)">🔒 What to beat this time (Premium)</button>` : `<p style="margin:0 0 10px;font-size:14px;color:${sg.up ? "var(--lime)" : "var(--soft)"}">${sg.up ? "▲ " : "→ "}${esc(sg.text)}</p>`}
    <div style="display:grid;grid-template-columns:${weighted ? "1fr 1fr 1fr" : "1fr 1fr 1fr"};gap:8px">
    ${Array.from({ length: sets }, (_, j) => `<div><label class="f" style="margin:0">Set ${j + 1} ${unitLbl}<input inputmode="numeric" type="number" min="0" max="999" data-ex="${i}" data-set="${j}" placeholder="${S.isAdmin === false ? lo : sg.target}"></label>${weighted ? `<label class="f setkg" style="margin:6px 0 0">kg<input inputmode="decimal" type="number" min="0" max="300" step="0.5" data-setkg="${i}" data-set="${j}" value="${esc(last && (last.kgs ? last.kgs[j] ?? last.kg : last.kg) ? (last.kgs ? last.kgs[j] ?? last.kg : last.kg) : "")}" placeholder="kg"></label>` : ""}</div>`).join("")}</div>
    ${weighted ? `<p class="muted" style="margin:6px 0 0;font-size:13px">Type the weight under each set. Change it between sets if you need to.</p>` : ""}
    <p class="wfb" data-wfb="${i}"></p>
    <button type="button" class="btn ghost wall" data-wall="${i}">✓ Did all sets</button></div>`;
  }).join("");
  openSheet(`<style>.wex{border:2px solid transparent;transition:border-color .2s,background .2s}.wex.done{border-color:var(--lime);background:color-mix(in srgb,var(--lime) 9%,var(--s1))!important}
  .wex .wtick{display:none}.wex.done .wtick{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--lime);color:#000;font-size:14px;margin-right:8px;vertical-align:2px}.wex.done .wtick::before{content:"✓"}
  .wex input.on{border-color:var(--lime);color:var(--lime);font-weight:700}
  .kgrow{display:grid;grid-template-columns:64px 1fr 64px;gap:8px}.kgrow button{min-height:48px;border:0;border-radius:14px;background:var(--s2);color:var(--ink);font-weight:800;font-size:15px}.kgrow input{text-align:center;font-size:18px;font-weight:700}
  .wfb{margin:10px 0 0;font-size:14px;font-weight:600;min-height:0}.wfb:empty{display:none}.wfb.up{color:var(--lime)}.wfb.down{color:var(--gold)}.wall{margin-top:10px;min-height:46px}
  .howto{margin:0 0 10px;background:var(--s2);border-radius:14px;padding:0 12px}.howto summary{cursor:pointer;font-weight:700;font-size:14px;color:var(--lime);min-height:42px;display:flex;align-items:center;list-style:none}.howto summary::-webkit-details-marker{display:none}.howto ol{margin:0 0 12px;padding-left:20px;font-size:15px;line-height:1.45}.howto li{margin:0 0 6px}</style>
  <div class="sheet-head"><h2 id="sheet-title">${esc(title)}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div id="wclock" style="display:inline-flex;align-items:center;gap:6px;background:var(--s2);border-radius:999px;padding:6px 12px;font-weight:800;font-variant-numeric:tabular-nums;margin:-4px 0 12px">⏱ <span id="wclockt">0:00</span> <span class="muted" style="font-weight:600;font-size:13px">in the gym</span></div>
  ${pk === "primer" ? `<div class="card" style="background:linear-gradient(135deg,#2b2408,#121a10);border:1px solid #FFD23F55;margin-bottom:12px"><div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:#FFD23F">⚡ ${["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"][(gameDay() + 6) % 7]} · PRIMER DAY · GAME TOMORROW (${["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"][gameDay()]})</div>
    <h2 style="margin:6px 0 4px">Prime like a pro.</h2><p class="soft" style="margin:0">Elite athletes don't rest the day before a game. They prime: loosen up, switch the fast muscles on, then stop while they feel electric. About 20 to 25 minutes. Pro-style mobility first, then fast and sharp. Low reps, full rest, never tired.</p></div>`
  : `${whereChips()}${noGym() ? `<p class="note" style="margin:0 0 10px">🏠 No-gym version: anything that needs gym gear is swapped for a home or park version. Same sets and reps.</p>` : ""}<p class="muted" style="margin:0 0 8px">${esc(p.name)} · ${/^D\d/.test(key) ? "Day " + key.slice(1) : "Session " + key}. Type what you actually did.</p>
  ${dl ? `<p class="note" style="margin:0 0 10px;color:var(--lime)"><b>🔋 Easy week.</b> Every 4th week is one set less. Pros plan it this way so the body catches up and comes back stronger.</p>` : ""}
  <details class="howto" style="margin:0 0 10px"><summary>🔥 5-minute warm-up first</summary><ol>${GYM.WARMUP.map((c) => `<li>${esc(c)}</li>`).join("")}</ol></details>
  <p class="note" style="margin:0 0 10px">⏱️ Rest times are on each exercise. When you finish a set, a rest timer starts. Fast stuff gets full rest so every rep stays fast.</p>
  ${newbie ? `<p class="note" style="margin:0 0 10px">🦵 First few weeks: legs can stay heavy for a day or two after the gym. Don't plan a big bowling session the day after.</p>` : ""}
  <p class="note" style="margin:0 0 12px;color:${ph.color}"><b>${esc(ph.name)} phase:</b> ${esc(ph.tip)}</p>`}
  <p class="note" style="margin:0 0 12px">New to an exercise? Tap "How do I do this?", start light, and get a coach or trained adult to check your form. Can't do one? Tap ⇄ Swap.</p>${rows}
  <div id="wextra"></div>
  <button class="btn ghost" id="wadd" style="margin-bottom:12px">+ Add an exercise you did</button>
  <label class="f">Changed anything? (optional)<textarea id="wnote" maxlength="300" rows="2" placeholder="e.g. Skipped box jumps, sore ankle. Added 10 min bike."></textarea></label>
  ${feelHtml("wfe")}
  <div class="row2"><label class="f">Minutes<input id="wm" type="number" inputmode="numeric" min="0" max="300" placeholder="Timed for you"></label><div></div></div>
  <div class="f"><span>How hard was it? (1 easy, 10 flat out)</span>${scale("wf", 10, null)}</div>
  <p class="err" id="werr" role="alert"></p><button class="btn" id="wsave">Finish workout</button>`);
  let effort = null; wireScale("wf", (n) => (effort = n)); const getFeel = wireFeel("wfe");
  // Green when every set is filled in, plus advice on the weight for next time.
  const check = (i) => {
    const card = document.querySelector(`[data-wex="${i}"]`); if (!card) return;
    const ins = [...card.querySelectorAll(`[data-ex="${i}"]`)], vals = ins.map((x) => (x.value === "" ? null : Number(x.value))), done = vals.every((v) => v !== null);
    ins.forEach((x) => x.classList.toggle("on", x.value !== ""));
    card.classList.toggle("done", done);
    const setKgs = [...card.querySelectorAll(`[data-setkg="${i}"]`)].map((x) => (x.value === "" ? null : Number(x.value)));
    const lo = +card.dataset.lo, hi = +card.dataset.hi, fb = card.querySelector(`[data-wfb="${i}"]`);
    const ks = setKgs.filter((v) => v !== null), kg = ks.length ? Math.max(...ks) : null, kmin = ks.length ? Math.min(...ks) : null;
    card.querySelector(`[data-wall="${i}"]`).hidden = done;
    if (!done || card.dataset.w !== "1") { fb.textContent = done ? "✅ Done. Nice work." : ""; fb.className = "wfb"; return; }
    const filled = vals.filter((v) => v !== null);
    // Progressive overload: find the heaviest weight they hit the rep range with.
    if (kg !== null && kmin !== kg) {
      const ok = vals.map((v, j) => (v >= lo && setKgs[j] !== null ? setKgs[j] : null)).filter((v) => v !== null), best = ok.length ? Math.max(...ok) : kmin;
      const allTop = vals.every((v, j) => setKgs[j] !== best || v >= hi);
      fb.textContent = allTop ? `💪 You hit ${hi} reps at ${best} kg. Start at ${best + 2.5} kg next time.` : `👍 ${best} kg is your working weight. Do every set at ${best} kg next time, then build up.`; fb.className = allTop ? "wfb up" : "wfb"; return;
    }
    if (filled.every((v) => v >= hi)) { fb.textContent = kg ? `💪 Too easy at ${kg} kg. Go up to ${kg + 2.5} kg next time.` : "💪 Too easy. Add some weight next time."; fb.className = "wfb up"; }
    else if (filled.some((v) => v < lo)) { fb.textContent = kg ? `😮‍💨 A bit heavy. Try ${Math.max(0, kg - 2.5)} kg next time and hit ${lo}+ every set.` : `😮‍💨 Tough one. Aim for ${lo}+ reps every set next time.`; fb.className = "wfb down"; }
    else { fb.textContent = kg ? `✅ Right weight. Stay at ${kg} kg until you hit ${hi} on every set.` : `✅ Good. Get to ${hi} on every set, then add weight.`; fb.className = "wfb"; }
  };
  document.querySelectorAll("[data-ex]").forEach((x) => (x.oninput = () => check(x.dataset.ex)));
  // Rest timer between sets.
  let rt = null;
  const restBar = document.createElement("div"); restBar.id = "wrest"; restBar.hidden = true;
  restBar.innerHTML = `<style>#wrest{position:sticky;bottom:10px;z-index:5;margin:10px 0;background:#0d120b;border:2px solid var(--lime);border-radius:18px;padding:12px 14px;display:flex;align-items:center;gap:12px;box-shadow:0 10px 40px #0009}#wrest b{font-size:28px;font-variant-numeric:tabular-nums;color:var(--lime);min-width:72px}#wrest span{flex:1;font-size:14px;color:var(--soft)}#wrest button{min-height:44px;border:0;border-radius:12px;background:var(--s2);color:var(--ink);font-weight:800;padding:0 14px}#wrest.go{background:var(--lime)}#wrest.go b,#wrest.go span{color:#000}</style><b id="wrt">1:30</b><span id="wrl">Rest</span><button type="button" id="wrskip">Skip</button>`;
  $("wsave").before(restBar);
  const stopRest = () => { clearInterval(rt); rt = null; restBar.hidden = true; restBar.classList.remove("go"); if ($("sheet-body")) $("sheet-body").style.paddingBottom = ""; };
  $("wrskip").onclick = stopRest;
  const startRest = (secs, label) => {
    if (!secs) return; clearInterval(rt); const end = Date.now() + secs * 1000; restBar.hidden = false; if ($("sheet-body")) $("sheet-body").style.paddingBottom = "130px"; restBar.classList.remove("go"); $("wrl").textContent = label;
    const tick = () => { if (!$("wrt")) { clearInterval(rt); return; } const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); $("wrt").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      if (!left) { clearInterval(rt); restBar.classList.add("go"); $("wrl").textContent = "Go. Next set."; if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) {} rt = setTimeout(stopRest, 6000); } };
    tick(); rt = setInterval(tick, 250);
  };
  document.querySelectorAll("[data-ex]").forEach((x) => x.addEventListener("change", () => {
    if (x.value === "") return; const i = x.dataset.ex, card = document.querySelector(`[data-wex="${i}"]`), ins = [...card.querySelectorAll(`[data-ex="${i}"]`)];
    const left = ins.filter((y) => y.value === "").length, j = +x.dataset.set;
    // Beat the top of the rep range? Bump the next set by 2.5 kg straight away.
    let bump = "";
    if (card.dataset.w === "1" && Number(x.value) > +card.dataset.hi && j + 1 < ins.length) {
      const kIn = card.querySelector(`[data-setkg="${i}"][data-set="${j}"]`), kNow = kIn ? Number(kIn.value) : 0;
      if (kNow > 0) {
        const up = kNow + 2.5;
        card.querySelectorAll(`[data-setkg="${i}"]`).forEach((y) => { if (+y.dataset.set > j && (y.value === "" || y.dataset.auto === "1" || Number(y.value) <= kNow)) { y.value = up; y.dataset.auto = "1"; } });
        bump = `💪 ${x.value} reps! Set ${j + 2}: go up to ${up} kg`; check(i);
      }
    }
    if (left > 0) startRest(+card.dataset.rest, bump || `Rest, then set ${j + 2}`);
    else { const nextCard = document.querySelector(`[data-wex="${+i + 1}"]`); if (nextCard) startRest(Math.min(+card.dataset.rest || 60, 90), "Rest, then the next exercise"); else stopRest(); }
  }));
  // Typing a weight fills the empty sets after it, so they only change what's different.
  document.querySelectorAll("[data-setkg]").forEach((x) => (x.oninput = () => { const i = x.dataset.setkg, j = +x.dataset.set; document.querySelectorAll(`[data-setkg="${i}"]`).forEach((y) => { if (+y.dataset.set > j && (y.value === "" || y.dataset.auto === "1")) { y.value = x.value; y.dataset.auto = "1"; } }); x.dataset.auto = ""; check(i); }));
  document.querySelectorAll("[data-wall]").forEach((b) => (b.onclick = () => { const i = b.dataset.wall, card = document.querySelector(`[data-wex="${i}"]`); card.querySelectorAll(`[data-ex="${i}"]`).forEach((x) => { if (x.value === "") x.value = card.dataset.tgt; }); check(i); if (navigator.vibrate) try { navigator.vibrate(20); } catch (e) {} }));
  document.querySelectorAll("[data-swap]").forEach((b) => (b.onclick = () => { const box = document.querySelector(`[data-swapbox="${b.dataset.swap}"]`); box.hidden = !box.hidden; b.textContent = box.hidden ? "⇄ Swap" : "Close"; if (box.hidden) box.querySelector("input").value = ""; }));
  // Picking an alternative rebuilds the session with it, keeping whatever was already typed in.
  const reopenKeeping = () => { saveDraft(); const keep = [...document.querySelectorAll(".sheet input")].map((x) => [x.dataset.ex !== undefined ? `ex${x.dataset.ex}s${x.dataset.set}` : x.dataset.setkg !== undefined ? `kg${x.dataset.setkg}_${[...document.querySelectorAll(`[data-setkg="${x.dataset.setkg}"]`)].indexOf(x)}` : "", x.value]).filter((k) => k[0] && k[1] !== ""); workoutSheet(S.openWorkout);
    for (const [k, val] of keep) { const m = k.match(/^ex(\d+)s(\d+)$/), el = m ? document.querySelector(`[data-ex="${m[1]}"][data-set="${m[2]}"]`) : (() => { const [ei, pos] = k.slice(2).split("_"); return document.querySelectorAll(`[data-setkg="${ei}"]`)[+pos]; })(); if (el) { el.value = val; el.dispatchEvent(new Event("input", { bubbles: true })); } } };
  document.querySelectorAll("[data-alt]").forEach((b) => (b.onclick = () => { const m = swapMap(); m[b.dataset.orig] = b.dataset.alt; setPref("exSwaps", JSON.stringify(m)); toast(`Swapped to ${b.dataset.alt}`); reopenKeeping(); }));
  document.querySelectorAll("[data-unswap]").forEach((b) => (b.onclick = () => { const m = swapMap(); delete m[b.dataset.unswap]; setPref("exSwaps", JSON.stringify(m)); toast(`Back to ${b.dataset.unswap}`); reopenKeeping(); }));
  let nx = 0;
  // Added exercises: remembered for this workout next time, and the whole workout is saved as you go so nothing is lost if the phone locks or the app closes.
  const addsKey = `${pk}:${key}`, addsMap = () => { try { return JSON.parse(pref("exAdds", "{}")) || {}; } catch (x) { return {}; } };
  const saveDraft = () => { try {
    const vals = {};
    document.querySelectorAll(".sheet [data-ex]").forEach((x) => { if (x.value !== "") vals[`ex${x.dataset.ex}s${x.dataset.set}`] = x.value; });
    document.querySelectorAll(".sheet [data-setkg]").forEach((x) => { if (x.value !== "") vals[`kg${x.dataset.setkg}_${[...document.querySelectorAll(`[data-setkg="${x.dataset.setkg}"]`)].indexOf(x)}`] = x.value; });
    document.querySelectorAll(".sheet [data-swapname]").forEach((x) => { if (x.value !== "") vals[`sw${x.dataset.swapname}`] = x.value; });
    ["wnote", "wm"].forEach((id) => { if ($(id) && $(id).value !== "") vals[id] = $(id).value; });
    const adds = [...document.querySelectorAll("[data-xrow]")].map((d) => ({ n: d.querySelector("[data-xname]").value, s: [...d.querySelectorAll("[data-xset]")].map((x) => x.value), kg: d.querySelector("[data-xkg]").value }));
    setPref("wDraft", JSON.stringify({ v: S.openWorkout, day: today(), vals, adds }));
  } catch (x) {} };
  const addRow = (a) => { const j = nx++, d = document.createElement("div"); d.className = "card"; d.style.background = "var(--s1)"; d.dataset.xrow = j;
    d.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="color:var(--lime);font-size:13px;letter-spacing:.06em">ADDED</b><button class="x" data-xdel aria-label="Remove this exercise">×</button></div>
    <label class="f" style="margin:4px 0 8px">Exercise<input data-xname maxlength="60" placeholder="e.g. Med ball slams"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">${[0, 1, 2].map((k) => `<label class="f" style="margin:0">Set ${k + 1} reps<input inputmode="numeric" type="number" min="0" max="999" data-xset></label>`).join("")}</div>
    <label class="f" style="margin:8px 0 0">Weight in kg (optional)<input inputmode="decimal" type="number" min="0" max="300" step="0.5" data-xkg placeholder="Bodyweight"></label>`;
    if (a) { d.querySelector("[data-xname]").value = a.n || ""; [...d.querySelectorAll("[data-xset]")].forEach((x, k) => (x.value = (a.s || [])[k] || "")); d.querySelector("[data-xkg]").value = a.kg || ""; }
    d.querySelector("[data-xdel]").onclick = () => { const nm = d.querySelector("[data-xname]").value.trim(); d.remove();
      if (nm) { const m = addsMap(); m[addsKey] = (m[addsKey] || []).filter((x) => x.toLowerCase() !== nm.toLowerCase()); setPref("exAdds", JSON.stringify(m)); } saveDraft(); };
    $("wextra").appendChild(d); return d; };
  $("wadd").onclick = () => { addRow().querySelector("[data-xname]").focus(); saveDraft(); };
  { let dr = null; try { dr = JSON.parse(pref("wDraft", "null")); } catch (x) {}
    if (dr && dr.v === S.openWorkout && dr.day === today()) {
      for (const [k, val] of Object.entries(dr.vals || {})) {
        const m = k.match(/^ex(\d+)s(\d+)$/), kg = k.match(/^kg(\d+)_(\d+)$/), sw = k.match(/^sw(\d+)$/);
        const el = m ? document.querySelector(`[data-ex="${m[1]}"][data-set="${m[2]}"]`) : kg ? document.querySelectorAll(`[data-setkg="${kg[1]}"]`)[+kg[2]] : sw ? document.querySelector(`[data-swapname="${sw[1]}"]`) : $(k);
        if (el && el.value === "") { el.value = val; if (m || kg) el.dispatchEvent(new Event("input", { bubbles: true })); if (sw) { const box = el.closest("[data-swapbox]"); if (box) box.hidden = false; } }
      }
      (dr.adds || []).forEach((a) => addRow(a));
    } else (addsMap()[addsKey] || []).forEach((n) => addRow({ n }));
  }
  const sheetEl = document.querySelector(".sheet"); if (sheetEl) { sheetEl.addEventListener("input", saveDraft); sheetEl.addEventListener("change", saveDraft); }
  $("wsave").onclick = async () => {
    const clamp = (v, hi) => Math.max(0, Math.min(hi, Number(v)));
    const sets = exs.map((ex, i) => {
      const reps = [...document.querySelectorAll(`[data-ex="${i}"]`)].map((x) => (x.value === "" ? null : Math.round(clamp(x.value, 999)))).filter((n) => n !== null);
      const kgsAll = [...document.querySelectorAll(`[data-setkg="${i}"]`)].map((x, j) => (document.querySelector(`[data-ex="${i}"][data-set="${j}"]`).value === "" ? undefined : x.value === "" ? null : clamp(x.value, 300))).filter((v) => v !== undefined);
      const kn = kgsAll.filter((v) => v !== null), kg = kn.length ? Math.max(...kn) : null, each = kn.length > 0;
      const sw = document.querySelector(`[data-swapname="${i}"]`), swName = sw && !sw.closest("[hidden]") ? sw.value.trim() : "";
      const extra = each && kgsAll && new Set(kgsAll).size > 1 ? { kgs: kgsAll } : {};
      return swName && swName.toLowerCase() !== ex[0].toLowerCase() ? { ex: swName, was: ex[0], reps, kg, ...extra } : { ex: ex[0], reps, kg, ...(ex[6] ? { was: ex[6] } : {}), ...extra };
    }).filter((e) => e.reps.length);
    for (const d of document.querySelectorAll("[data-xrow]")) {
      const name = d.querySelector("[data-xname]").value.trim(), reps = [...d.querySelectorAll("[data-xset]")].filter((x) => x.value !== "").map((x) => Math.round(clamp(x.value, 999))), kgv = d.querySelector("[data-xkg]").value;
      if (name && reps.length) sets.push({ ex: name, reps, kg: kgv === "" ? null : clamp(kgv, 300), added: true });
      else if (name || reps.length) return ($("werr").textContent = "Give each added exercise a name and at least one set.");
    }
    if (!sets.length) return ($("werr").textContent = "Fill in at least one set.");
    const note = $("wnote").value.trim().slice(0, 300), swaps = sets.filter((e) => e.was), adds = sets.filter((e) => e.added);
    const changes = [...swaps.map((e) => `${e.was} → ${e.ex}`), ...adds.map((e) => `+ ${e.ex}`)].join(", ");
    let wt0 = null; try { wt0 = JSON.parse(pref("wTimer", "null")); } catch (x) {}
    const timed = wt0 && wt0.v === S.openWorkout ? Math.max(1, Math.min(300, Math.round((Date.now() - wt0.t) / 60000))) : null;
    const mins = $("wm").value === "" ? timed : Math.max(0, Math.min(300, Math.round(Number($("wm").value))));
    const b = $("wsave"); b.disabled = true;
    try {
      const prs = sets.map((e) => { let bestKg = 0, bestReps = 0, seen = false;
          for (const w of S.workouts) for (const x of (w.sets || [])) if (x.ex === e.ex) { seen = true; bestKg = Math.max(bestKg, Number(x.kg) || 0); bestReps = Math.max(bestReps, ...(x.reps || [0]).map(Number)); }
          const kg = Number(e.kg) || 0, reps = Math.max(0, ...(e.reps || []).map(Number));
          if (!seen) return null; if (kg && kg > bestKg) return { ex: e.ex, txt: `${kg} kg`, was: bestKg ? `${bestKg} kg` : "" }; if (!kg && !bestKg && reps > bestReps) return { ex: e.ex, txt: `${reps} reps`, was: `${bestReps}` }; return null; }).filter(Boolean);
      await Store.addWorkout({ day: today(), plan: pk, workout: key, sets });
      await Store.addSession({ day: today(), kind: "gym", minutes: mins, overs: null, effort, went_well: `${p.name} · Session ${key}: ${title} (${sets.length} exercises)${changes ? `. Changed: ${changes}` : ""}${note ? `. ${note}` : ""}`.slice(0, 500), work_on: null, ...(Object.keys(getFeel()).length ? { extra: getFeel() } : {}) });
      setPref("wTimer", "null"); clearInterval(S.wClock); setPref("wDraft", "null");
      { const m = addsMap(), names = sets.filter((e) => e.added).map((e) => e.ex); if (names.length) m[addsKey] = [...new Set(names)]; else delete m[addsKey]; setPref("exAdds", JSON.stringify(m)); }
      await refresh(); closeSheet(); render();
      setTimeout(() => workoutDoneSheet({ title, mins, sets, prs, effort }), 200);
    } catch (x) { $("werr").textContent = /workouts/.test(x.message || "") ? "Gym plans are still being switched on. Try again soon." : (x.message || "Could not save. Try again."); b.disabled = false; }
  };
}

// ---------- bowling analysis ----------
const pref = (k, d) => { try { return localStorage.getItem("crease-" + k) || d; } catch (e) { return d; } };
// Pitch map tilt: 0 = flat (looking at the ground), 1 = 3D from behind the bowler. Remembered on this phone.
const mapTilt = () => { const v = Number(pref("maptilt", "0")); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; };
function tiltDrag(el, draw) {
  if (!el) return;
  noScroll(el);
  let y0 = null, t0 = 0, t = mapTilt(), raf = 0;
  el.addEventListener("pointerdown", (ev) => { t = mapTilt(); y0 = ev.clientY; t0 = t; try { el.setPointerCapture(ev.pointerId); } catch (x) {} });
  el.addEventListener("pointermove", (ev) => {
    if (y0 == null) return;
    t = Math.max(0, Math.min(1, t0 + (ev.clientY - y0) / 90)); // drag down = tilt into 3D, drag up = flat again
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; el.innerHTML = draw(t); });
  });
  const end = () => { if (y0 == null) return; y0 = null; setPref("maptilt", t.toFixed(2)); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}
const setPref = (k, v) => { try { localStorage.setItem("crease-" + k, v); } catch (e) {} };
// Pro is the fitness side: gym plans, season phases, game-day primer, meal plan and the timer.
// Match tools (pitch map, chase, plans, DRS), skills coach, AI analysis, speed checks, 3D replay and season compare need Premium.
const onPro = () => S.isAdmin === true && Store.proOnly();
const hasFull = () => !!S.isAdmin && !onPro();
const needsPremium = () => S.isAdmin === false || onPro();
const FREE_ANALYSES = 0; // Free is the bare minimum: logging, check-ins, load and injury warnings, parent link
// Free goes are also counted on this phone, so a second account on the same phone doesn't get more.
const devUsed = (k) => Number(pref("used-" + k, "0")) || 0;
const devUse = (k) => setPref("used-" + k, String(devUsed(k) + 1));
async function analyseSheet() {
  let arm = pref("arm", "right");
  if (window.Analyse) window.Analyse.preload();   // start downloading body tracking straight away
  const used = Math.max(num(S.profile.analyses_used) || 0, devUsed("analysis"));
  if (S.isAdmin === undefined) S.isAdmin = await Store.unlimited().catch(() => false);
  if (!hasFull() && used >= FREE_ANALYSES) return premiumSheet();
  const left = hasFull() ? null : FREE_ANALYSES - used;
  let mode = pref("mode", "bowl"), style = pref("style", S.profile.skill === "spin bowler" ? "spin" : "pace");
  const chip = (grp, v, cur, label) => `<button type="button" class="chip" data-g="${grp}" data-v="${v}" aria-pressed="${cur === v}">${label}</button>`;
  const tipsFor = () => mode === "bat"
    ? ["Film side-on from the off side (the side you face), about 6 to 8 m away at hip height.", "Your whole body and bat in shot, from your stance to the follow-through.", "Use slo-mo or 60 fps if your phone has it. Good light helps.", "One shot per clip, under 20 seconds. Throwdowns work great."]
    : ["Phone on a tripod or held still, side-on to the crease, about 8 to 10 m away at hip height.", "Your whole body in the shot from the last few strides to follow-through.", "Use slo-mo or 60 fps if your phone has it. Good light helps.", "Hold the phone sideways (landscape) so the ball stays in shot after release. That's how it measures your ball speed.", "One ball per clip, under 20 seconds."];
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">AI analysis</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div id="an-body">
  <div class="f"><span>What are we looking at?</span><div class="chips" id="anmode">${chip("mode", "bowl", mode, "Bowling")}${chip("mode", "bat", mode, "Batting")}</div></div>
  <div class="f" id="anstyle-w" ${mode === "bat" ? "hidden" : ""}><span>What do you bowl?</span><div class="chips" id="anstyle">${chip("style", "pace", style, "Pace")}${chip("style", "spin", style, "Spin")}</div></div>
  <div class="f"><span id="anarm-l">${mode === "bat" ? "You bat" : "Bowling arm"}</span><div class="chips" id="anarm">${chip("arm", "right", arm, mode === "bat" ? "Right-handed" : "Right arm")}${chip("arm", "left", arm, mode === "bat" ? "Left-handed" : "Left arm")}</div></div>
  <label style="display:flex;align-items:center;gap:10px;margin:0 0 14px;min-height:44px;cursor:pointer"><input type="checkbox" id="annet" ${pref("anNet", "") === "1" ? "checked" : ""} style="width:22px;height:22px;accent-color:var(--lime)"> <span>Filmed through a net? <span class="muted" style="font-size:13px">Crease clears it out first (a bit slower)</span></span></label>
  <div class="card" style="background:var(--s1)"><h2>How to film it</h2><div id="antips">${tipsFor().map((t) => `<p class="soft" style="margin:0 0 6px">• ${esc(t)}</p>`).join("")}</div></div>
  <label class="f" id="anh-w" ${mode === "bat" ? "hidden" : ""}>Your height in cm (optional, for release height in metres)<input id="anh" type="number" inputmode="numeric" min="100" max="230" value="${esc(pref("height", ""))}" placeholder="e.g. 175"></label>
  <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">Choose or film a clip<input id="anf" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>
  ${left === null ? "" : `<p class="soft" style="text-align:center;margin:12px 0 0"><b style="color:var(--lime)">${left} free ${left === 1 ? "analysis" : "analyses"} left.</b> Unlimited with Premium.</p>`}
  <p class="note" style="margin-top:12px">Your video is analysed on this phone and never uploaded. Results are estimates from a 2D video, so use them as a guide alongside your coach.</p>
  </div>`);
  const sync = () => {
    $("anstyle-w").hidden = mode === "bat"; $("anh-w").hidden = mode === "bat";
    $("anarm-l").textContent = mode === "bat" ? "You bat" : "Bowling arm";
    const [r, l] = document.querySelectorAll("#anarm .chip"); r.textContent = mode === "bat" ? "Right-handed" : "Right arm"; l.textContent = mode === "bat" ? "Left-handed" : "Left arm";
    $("antips").innerHTML = tipsFor().map((t) => `<p class="soft" style="margin:0 0 6px">• ${esc(t)}</p>`).join("");
  };
  document.querySelectorAll("#an-body [data-g]").forEach((b) => (b.onclick = () => {
    const g = b.dataset.g, v = b.dataset.v;
    if (g === "mode") mode = v; else if (g === "style") style = v; else arm = v;
    setPref(g, v); document.querySelectorAll(`#an-body [data-g="${g}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); if (g === "mode") sync();
  }));
  $("anf").onchange = async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const h = $("anh").value; if (h) setPref("height", h);
    const net = $("annet").checked; setPref("anNet", net ? "1" : ""); if (net) setPref("cpNet", "1");
    const body = $("an-body");
    showUploadLoading("Analysing your action", "Opening your clip…");
    body.innerHTML = `<div class="card" style="background:var(--s1);text-align:center"><p id="anp" class="soft" style="margin:0 0 12px">Starting…</p>
      <div style="height:10px;border-radius:5px;background:var(--s2);overflow:hidden"><i id="anbar" style="display:block;height:100%;width:2%;background:var(--lime);transition:width .2s"></i></div>
      <p class="note" style="margin:12px 0 0">Keep this screen open. The first time takes longer while body tracking downloads.</p></div>`;
    if (!window.Analyse) { hideUploadLoading(); body.innerHTML = '<p class="err">Analysis is still loading. Close this and try again in a few seconds.</p>'; return; }
    try {
      const pickPerson = (img, n) => new Promise((resolve) => {
        const keep = body.innerHTML;
        hideUploadLoading();
        body.innerHTML = `<h2 style="font-size:20px;margin-bottom:8px">Which one is you?</h2><p class="soft" style="margin:0 0 10px">There's more than one person in the clip. Tap the ${mode === "bat" ? "batter" : "bowler"}'s number.</p>
        <img src="${img}" alt="Video frame with each person numbered" style="width:100%;border-radius:16px;margin-bottom:10px">
        <div class="chips">${Array.from({ length: n }, (_, i) => `<button type="button" class="chip" data-pick="${i}" style="flex:1;min-width:70px">Person ${i + 1}</button>`).join("")}</div>`;
        body.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { body.innerHTML = keep; showUploadLoading("Analysing your action", "Continuing the analysis…"); resolve(Number(b.dataset.pick)); }));
      });
      const r = await window.Analyse.analyse(file, { mode, style, arm, heightCm: mode === "bat" ? null : h, pickPerson, net }, (msg, f) => {
        updateUploadLoading(msg, f);
        if ($("anp")) { $("anp").textContent = msg; $("anbar").style.width = Math.round(f * 100) + "%"; }
      });
      hideUploadLoading();
      try { Store.logAnalysis(mode, mode === "bat" ? null : style, { raw: r.raw || null, speed: r.rawSpeed || null, metrics: (r.metrics || []).map((m) => ({ k: m.k, v: m.v, g: m.grade })) }).catch(() => {}); if (r.ballKmh) Store.logSpeed(r.ballKmh, "ai").catch(() => {}); } catch (x) {}
      if (!hasFull()) { devUse("analysis"); const n = (num(S.profile.analyses_used) || 0) + 1; S.profile.analyses_used = n; Store.countAnalysis(S.user.id, n).catch(() => {}); }
      const col = { good: "var(--lime)", ok: "var(--gold)", work: "var(--coral)" };
      body.innerHTML = `${r.image ? `<img src="${r.image}" alt="Your action at release, with body tracking lines" style="width:100%;border-radius:18px;margin-bottom:12px;background:#111">` : ""}
        ${r.view === "front" ? `<div class="card" style="background:var(--s1);margin-bottom:12px"><h2 style="margin-bottom:4px">Filmed front-on</h2><p class="soft" style="margin:0">Front-on is great for checking your head stays still and level, so that's what Crease looked at. The contact point below still works, but the distances are rough from this angle. For the best read, film side-on: phone square on the off side, level with you, about 5 metres away.</p></div>` : ""}
        ${r.contact && r.contact.frames && r.contact.frames.length ? `<div id="cpbox" style="margin-bottom:12px"></div>` : ""}
        ${r.pose3d && window.Replay3D ? `<button class="btn" id="r3btn" style="margin-bottom:12px">🧍 3D replay of your ${r.pose3d && r.pose3d.mode === "bat" ? "shot" : "action"}</button><div id="r3box" style="margin-bottom:12px"></div>` : ""}
      <div class="card" style="background:var(--s1)"><h2>${esc(r.title || "At release")}</h2>${r.metrics.map((m) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--s2)"><span style="flex:none;width:12px;height:12px;border-radius:50%;background:${col[m.grade]}"></span><span style="flex:1"><b>${esc(m.k)}</b><br><span class="muted" style="font-size:13px">${esc(m.note)}</span></span><b style="font-size:18px">${esc(m.v)}</b></div>`).join("")}
      ${r.fps ? `<p class="note" style="margin:10px 0 0">Measured at ${r.fps} frames a second${r.model === "full" ? " with detailed tracking" : ""}.${r.fps < 50 ? " Film in slo-mo for a sharper read of a fast arm." : ""}</p>` : ""}
      ${r.confidence === "low" ? `<p class="note" style="margin:6px 0 0;color:var(--gold)">Your body was hard to see in parts of this clip, so treat these numbers as rough. Film side-on, closer, with your whole body in shot.</p>` : ""}</div>
      ${r.speeds && r.speeds.length ? `<div class="card" style="background:var(--s1)"><h2>Speed</h2>${r.ballKmh ? `<div style="text-align:center;padding:4px 0 10px"><div style="font-size:56px;font-weight:800;letter-spacing:-.04em;line-height:1;color:var(--lime)">${r.ballKmh}<span style="font-size:20px;color:var(--mut)"> km/h</span></div><div class="muted" style="font-size:13px">ball speed, measured automatically</div></div>` : ""}
        ${r.speeds.map((m) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--s2)"><span style="flex:1"><b>${esc(m.k)}</b><br><span class="muted" style="font-size:13px">${esc(m.note)}</span></span><b style="font-size:18px;white-space:nowrap">${esc(m.v)}</b></div>`).join("")}
        ${r.ballKmh && r.ballKmh > (num(S.profile.speed_pb) || 0) ? `<button class="btn" id="anpb" style="margin-top:8px">Save ${r.ballKmh} km/h as my speed PB</button>` : ""}
        <p class="note" style="margin:8px 0 0">${!h ? "Add your height above for truer speeds. " : ""}Ball speed is an estimate from video. Film landscape (phone sideways) so the ball stays in shot.</p></div>` : ""}
      ${r.runup ? `<div class="card" style="background:var(--s1)"><h2>Run-up</h2>${r.runup.metrics.map((m) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--s2)"><span style="flex:1"><b>${esc(m.k)}</b><br><span class="muted" style="font-size:13px">${esc(m.note)}</span></span><b style="font-size:16px;white-space:nowrap;color:${m.grade === "good" ? "var(--lime)" : m.grade === "ok" ? "var(--gold)" : "var(--coral)"}">${esc(m.v)}</b></div>`).join("")}
        <p class="note" style="margin:8px 0 0">Start filming at the start of your run-up, side-on, for the full breakdown.</p></div>` : !mode || mode === "bat" ? "" : `<div class="card" style="background:var(--s1)"><h2>Run-up</h2><p class="muted" style="margin:0">Not enough run-up in this clip. Start filming further back, side-on, to get your stride rhythm, speed build and jump.</p></div>`}
      ${(() => { const pm = window.PROS && window.PROS.match(mode, r.raw, { style, arm }, r.rawSpeed || {}); r.pro = pm; if (!pm) return "";
        return `<div class="card" style="background:var(--s1);border:2px solid var(--sky)"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em">${mode === "bat" ? "YOU BAT MOST LIKE" : "YOU BOWL MOST LIKE"}</div>
        <h2 style="font-size:26px;margin:4px 0 2px;color:var(--sky)">${esc(pm.name)}</h2><p class="muted" style="margin:0 0 8px;font-size:14px">${esc(pm.style)} · ${pm.similarity}% match${pm.runnerUp ? ` · then ${esc(pm.runnerUp)}` : ""}</p>
        <p class="soft" style="margin:0 0 10px">${esc(pm.what)}</p>
        ${pm.work.length ? `<div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin-bottom:4px">TO BE MORE LIKE ${esc(pm.name.split(" ").pop().toUpperCase())}</div>${pm.work.map((w) => `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 10px;padding:8px 0;border-top:1px solid var(--s2)"><b style="min-width:0">${esc(w.k)}</b><span style="margin-left:auto;text-align:right;min-width:0;overflow-wrap:anywhere">you ${esc(w.you)} <span class="muted">→</span> <b style="color:var(--sky)">${esc(w.style)}</b></span></div>`).join("")}` : `<p class="soft" style="margin:0">Your numbers are already close to this style. Keep doing what you're doing.</p>`}
        <button class="btn" id="anpro" style="margin-top:10px;background:var(--sky)">Work towards this style (add ${pm.drills.length} drills)</button>
        <p class="note" style="margin:8px 0 0">A fun match based on your clip's numbers and Crease's picture of each style, not official measurements of the player. Every body is different, so make it your own.</p></div>`; })()}
      <h2 style="font-size:20px;margin:18px 0 10px">What to work on</h2>${r.tips.map(([t, d, drills]) => `<div class="card" style="background:var(--s1)"><p style="margin:0 0 4px"><b style="color:var(--lime);font-size:17px">${esc(t)}</b></p><p class="soft" style="margin:0 0 10px">${esc(d)}</p>
        <div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em;margin-bottom:4px">DRILLS</div>
        ${(drills || []).map(([n, how, dose]) => `<div style="padding:10px 0;border-top:1px solid var(--s2)"><div style="display:flex;justify-content:space-between;gap:10px"><b>${esc(n)}</b><span style="color:var(--gold);font-weight:700;white-space:nowrap">${esc(dose)}</span></div><div class="soft" style="font-size:14px;margin-top:2px">${esc(how)}</div></div>`).join("")}</div>`).join("")}
      <p class="err" id="anerr"></p><button class="btn" id="andrills">Add these drills to my plan</button><button class="btn ghost" id="ansave" style="margin-top:8px">Save to my diary</button><button class="btn ghost" id="anagain" style="margin-top:8px">Analyse another ball</button>
      <p class="note" style="margin-top:12px">Estimates from a 2D video. Camera angle changes the numbers, so compare clips filmed the same way.</p>`;
      if ($("cpbox")) try { contactMount($("cpbox"), r.contact, arm); } catch (x) { $("cpbox").remove(); }
      $("anagain").onclick = () => analyseSheet();
      if ($("r3btn")) $("r3btn").onclick = () => { $("r3btn").remove(); try { window.Replay3D.mount($("r3box"), r.pose3d); $("r3box").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (x) { $("r3box").innerHTML = '<p class="soft">Couldn\'t build the 3D replay for this clip.</p>'; } };
      if ($("anpro") && r.pro) $("anpro").onclick = async () => {
        const have = new Set((S.profile.drills || []).map((d) => d.name));
        const add = r.pro.drills.filter(([n]) => !have.has(n)).map(([name, how, dose, type]) => ({ name, how, dose, type, fix: `Like ${r.pro.name}`, added: today(), done: null }));
        const list = (S.profile.drills || []).concat(add).slice(-20);
        try { await Store.saveDrills(S.user.id, list); S.profile.drills = list; $("anpro").textContent = add.length ? `Added ${add.length} drills to Gym → My drills` : "Already in your plan"; $("anpro").disabled = true; }
        catch (x) { $("anerr").textContent = "Could not save. Try again."; }
      };
      if ($("anpb")) $("anpb").onclick = async () => { try { await Store.saveSpeedPb(S.user.id, r.ballKmh); S.profile.speed_pb = r.ballKmh; await addToToday(`Speed (AI): about ${r.ballKmh} km/h (new PB)`, { kind: "nets" }); $("anpb").textContent = "New PB saved!"; $("anpb").disabled = true; render(); } catch (x) { $("anerr").textContent = "Could not save. Try again."; } };
      $("andrills").onclick = async () => {
        const have = new Set((S.profile.drills || []).map((d) => d.name));
        const add = []; for (const [fix, , drills] of r.tips) for (const [name, how, dose, type] of drills || []) if (!have.has(name)) { have.add(name); add.push({ name, how, dose, type: type || "nets", fix, added: today(), done: null }); }
        const list = (S.profile.drills || []).concat(add).slice(-20);
        try { await Store.saveDrills(S.user.id, list); S.profile.drills = list; $("andrills").textContent = add.length ? `Added ${add.length} drill${add.length === 1 ? "" : "s"} to Gym → My drills` : "Already in your plan"; $("andrills").disabled = true; }
        catch (x) { $("anerr").textContent = /drills/.test(x.message || "") ? "Drills are still being switched on. Try again soon." : "Could not save. Try again."; }
      };
      $("ansave").onclick = async () => {
        const summary = r.metrics.map((m) => `${m.k}: ${m.v}`).join(" · ");
        try { await Store.addSession({ day: today(), kind: "nets", minutes: null, overs: null, effort: null, went_well: (mode === "bat" ? "Batting" : style === "spin" ? "Spin bowling" : "Bowling") + " analysis · " + summary, work_on: r.tips.map((t) => t[0] + " (drills: " + (t[2] || []).map((d) => d[0]).join(", ") + ")").join("; ").slice(0, 990) }); await refresh(); closeSheet(); render(); toast("Saved to your diary"); }
        catch (x) { $("anerr").textContent = "Could not save. Try again."; }
      };
    } catch (x) {
      hideUploadLoading();
      body.innerHTML = `<div class="card" style="background:var(--s1)"><h2>Couldn't analyse that clip</h2><p class="soft">${esc(x.message || "Something went wrong.")}</p><button class="btn" id="anretry">Try another clip</button></div>`;
      $("anretry").onclick = () => analyseSheet();
    }
  };
}

const PAY = {
  pro_m: "https://buy.stripe.com/00weVces552p0PHdzT57W00",
  pro_y: "https://buy.stripe.com/9B6bJ01FjeCZ41T3Zj57W01",
  prem_m: "https://buy.stripe.com/4gM9AS0BfdyV1TLbrL57W02",
  prem_y: "https://buy.stripe.com/14A6oG2JndyVgOF3Zj57W03",
  family: "https://buy.stripe.com/14A4gy4Rv9iF8i98fz57W06",
};
// The account id rides along so a payment can be matched to the right player.
const FOUNDING_END = Date.parse("2027-02-01T00:00:00+10:00");
const payUrl = (k) => {
  const q = [];
  if (S.user && /^[\w-]{1,200}$/.test(S.user.id)) q.push("client_reference_id=" + S.user.id);
  // Yearly plans get the real founding code filled in until it ends on 31 Jan.
  if (/_y$/.test(k) && Date.now() < FOUNDING_END) q.push("prefilled_promo_code=FOUNDING20");
  return PAY[k] + (q.length ? "?" + q.join("&") : "");
};
// ---------- batting contact point ----------
// The batter picks the frame where bat meets ball and taps the ball. Body tracking gives the feet, knees,
// hips and head, so Crease can say front or back foot, how far in front of the foot, and if the head was over it.
function contactRead(fr, tap, aspect, arm, heightCm) {
  const P = fr.pts, right = arm !== "left";
  const front = right ? P.lAn : P.rAn, back = right ? P.rAn : P.lAn, fKn = right ? P.lKn : P.rKn;
  const ankleY = Math.max(P.lAn.y, P.rAn.y), bodyH = (ankleY - P.nose.y) * 1.06; // fraction of picture height
  if (!(bodyH > 0.15)) return null;
  const dir = Math.sign(front.x - back.x) || 1; // which way the bowler is, from back foot to front foot
  const cmPer = (heightCm || 170) / bodyH; // centimetres per picture-height
  const stride = Math.abs(front.x - back.x) * aspect / bodyH;
  const foot = stride >= 0.25 ? "front" : "back";
  const ref = foot === "front" ? front : back;
  const cm = Math.round((tap.x - ref.x) * aspect * dir * cmPer);
  const head = Math.abs(P.nose.x - tap.x) * aspect / bodyH;
  const hipY = (P.lHip.y + P.rHip.y) / 2;
  const level = tap.y > fKn.y ? "Below the knee" : tap.y > hipY ? "Knee to hip" : "Above the hip";
  let verdict, grade;
  if (foot === "front") {
    if (cm < -10) { verdict = "Behind your front pad. You're playing it late and away from your body, which brings bat-pad catches into play against spin. Stride closer to the pitch of the ball."; grade = "work"; }
    else if (cm <= 35) { verdict = "Right alongside your front pad. That's where you want it against spin: under your eyes, bat and pad together."; grade = "good"; }
    else { verdict = "Out in front of your front foot. You're reaching for it with your hands, so any turn finds the edge. Get your front foot further to the pitch, or go back."; grade = "ok"; }
  } else {
    if (cm < -20) { verdict = "Behind you. You're getting cramped, so the ball's beating you for pace or turn. Get back and across early so it's alongside you."; grade = "work"; }
    else if (cm <= 25) { verdict = "Under your eyes beside your back foot. Nice and late, which is exactly right off the back foot against spin."; grade = "good"; }
    else { verdict = "In front of you off the back foot. Go deeper in the crease and let it come to you, so you can play it late."; grade = "ok"; }
  }
  const fHip = right ? P.lHip : P.rHip, ang = (A, B, C2) => { const ux = (A.x - B.x) * aspect, uy = A.y - B.y, vx = (C2.x - B.x) * aspect, vy = C2.y - B.y; return Math.round(Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1)))) * 180 / Math.PI); };
  const knee = ang(fHip, fKn, front), strideCm = Math.round(Math.abs(front.x - back.x) * aspect * cmPer);
  return { foot, cm, headOver: head < 0.08, level, verdict, grade, knee, strideCm };
}
// The sweet spot against spin, as a box on the frame: alongside the front pad (or beside the back foot),
// from the ground up to hip height. Same ranges as contactRead's "good" verdicts.
const CP_TARGETS = { late: ["Late", "under your eyes", { front: [-25, 10], back: [-30, 5] }], pad: ["By the pad", "alongside the pad", { front: [-10, 35], back: [-20, 25] }], early: ["Out in front", "out in front", { front: [25, 70], back: [20, 60] }] };
function contactZone(fr, aspect, arm, heightCm, target) {
  const P = fr.pts, right = arm !== "left", front = right ? P.lAn : P.rAn, back = right ? P.rAn : P.lAn;
  const ankleY = Math.max(P.lAn.y, P.rAn.y), bodyH = (ankleY - P.nose.y) * 1.06;
  if (!(bodyH > 0.15)) return null;
  const dir = Math.sign(front.x - back.x) || 1, cmPer = (heightCm || 170) / bodyH;
  const foot = Math.abs(front.x - back.x) * aspect / bodyH >= 0.25 ? "front" : "back", ref = foot === "front" ? front : back;
  const [a, b] = (CP_TARGETS[target] || CP_TARGETS.pad)[2][foot];
  const xa = ref.x + (a / cmPer) / aspect * dir, xb = ref.x + (b / cmPer) / aspect * dir;
  const hipY = (P.lHip.y + P.rHip.y) / 2;
  return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: hipY, y1: ankleY + 0.01, foot };
}
// Separable 5-tap median (rows then columns) on each colour: cheap, and enough to wipe out net strands.
function medianImg(src) {
  return new Promise((res) => { const im = new Image(); im.onload = () => {
    const w = im.naturalWidth, h = im.naturalHeight, c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.drawImage(im, 0, 0); const id = g.getImageData(0, 0, w, h), d = id.data, t = new Uint8ClampedArray(d.length);
    const med = (a, b, c2, e, f) => { const v = [a, b, c2, e, f].sort((x, y) => x - y); return v[2]; };
    for (let pass = 0; pass < 2; pass++) { const S = pass ? t : d, D = pass ? d : t, step = pass ? w * 4 : 4, lim = pass ? h : w;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, p = pass ? y : x;
        for (let ch = 0; ch < 3; ch++) { const at = (k) => S[o + Math.max(-p, Math.min(lim - 1 - p, k)) * step + ch]; D[o + ch] = med(at(-2), at(-1), at(0), at(1), at(2)); }
        D[o + 3] = 255; } }
    g.putImageData(id, 0, 0); res(c.toDataURL("image/jpeg", 0.8)); }; im.onerror = () => res(src); im.src = src; });
}
function contactMount(box, C, arm) {
  let auto = false, i = C.start || 0, tap = null, tapAt = null, playing = null, target = CP_TARGETS[pref("cpTarget", "pad")] ? pref("cpTarget", "pad") : "pad";
  const inTarget = (fr, t) => { const z = t && contactZone(fr, C.aspect, arm, hCm, target); return !!(z && t.x >= z.x0 && t.x <= z.x1 && t.y >= z.y0 && t.y <= z.y1); };
  const stop = () => { if (playing) { clearInterval(playing); playing = null; } };
  // "Clear the net": a median filter wipes out thin net strands but keeps the batter, bat and ball.
  let denet = pref("cpNet", "") === "1"; const clean = {};
  const frameSrc = (k) => (denet && clean[k]) || C.frames[k].img;
  const cleanAll = async () => { for (let k = 0; k < C.frames.length; k++) { if (clean[k]) continue; clean[k] = await medianImg(C.frames[k].img); if (k === i && denet) frameOnly(); } };
  // While playing, swap just the picture and the overlay, like a slow-mo replay with the sweet-spot box on it.
  const frameOnly = () => { const im = box.querySelector("#cpwrap img"), sv = box.querySelector("#cpwrap svg"); if (!im || !sv) return; const fr = C.frames[i]; im.src = frameSrc(i); sv.innerHTML = overlay(fr, i === tapAt ? tap : null); const n = box.querySelector("#cpn"); if (n) n.textContent = `${i + 1} / ${C.frames.length}`; const sc = box.querySelector("#cpscrub"); if (sc) sc.value = i; };
  const hCm = num(pref("height", "")) || null;
  const overlay = (fr, tap) => { const res = tap ? contactRead(fr, tap, C.aspect, arm, hCm) : null; return `${(() => { const z = contactZone(fr, C.aspect, arm, hCm, target); if (!z) return "";
          const H = 1000 / C.aspect, inZ = tap && tap.x >= z.x0 && tap.x <= z.x1 && tap.y >= z.y0 && tap.y <= z.y1, c = !tap ? "#F2F5F3" : inZ ? "#C8F031" : "#FF4D4D";
          return `<rect x="${z.x0 * 1000}" y="${z.y0 * H}" width="${(z.x1 - z.x0) * 1000}" height="${(z.y1 - z.y0) * H}" fill="${c}" fill-opacity="${tap ? 0.28 : 0.16}" stroke="${c}" stroke-width="4" stroke-opacity=".9"/>`; })()}${tap && res ? (() => {
          const H = 1000 / C.aspect, P = fr.pts, right = arm !== "left", ref = res.foot === "front" ? (right ? P.lAn : P.rAn) : (right ? P.rAn : P.lAn);
          const X = (x) => x * 1000, Y = (y) => y * H;
          return `<line x1="${X(ref.x)}" y1="${Y(ref.y) - 40}" x2="${X(ref.x)}" y2="${Y(tap.y) - 60}" stroke="#F2F5F3" stroke-width="4" stroke-dasharray="10 8"/>
            <line x1="${X(P.nose.x)}" y1="${Y(P.nose.y)}" x2="${X(P.nose.x)}" y2="${Y(tap.y)}" stroke="${res.headOver ? "#C8F031" : "#FF7A59"}" stroke-width="4" stroke-dasharray="4 8"/>
            <line x1="${X(ref.x)}" y1="${Y(tap.y)}" x2="${X(tap.x)}" y2="${Y(tap.y)}" stroke="${res.grade === "good" ? "#C8F031" : res.grade === "ok" ? "#F5C451" : "#FF7A59"}" stroke-width="6"/>
            <circle cx="${X(tap.x)}" cy="${Y(tap.y)}" r="16" fill="none" stroke="#fff" stroke-width="5"/><circle cx="${X(tap.x)}" cy="${Y(tap.y)}" r="7" fill="#FF7A59"/>`; })() : ""}`; };
  const draw = () => {
    const fr = C.frames[i], res = tap ? contactRead(fr, tap, C.aspect, arm, hCm) : null;
    const col = res ? { good: "var(--lime)", ok: "var(--gold)", work: "var(--coral)" }[res.grade] : "var(--lime)";
    box.innerHTML = `<div class="card" style="background:var(--s1)"><h2 style="margin-bottom:4px">Contact point · shot analysis</h2>
      <p class="soft" style="margin:0 0 10px;font-size:14px">${auto && tap ? "Crease thinks this is the ball. If it's wrong, step to the right frame and tap the ball yourself." : tap ? "Tap again to move it, or pick another frame." : "Drag the slider to the frame where bat meets ball, then tap the ball. You'll get your shot analysis at that moment."}</p>
      <div class="f" style="margin:0 0 10px"><span style="font-size:14px">Where do you want to hit it? Move the box:</span><div class="chips" id="cptgt">${Object.entries(CP_TARGETS).map(([k, [l]]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === target}" style="min-height:40px;padding:0 14px;font-size:14px">${l}</button>`).join("")}</div></div>
      <label style="display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:14px;min-height:40px;cursor:pointer"><input type="checkbox" id="cpnet" ${denet ? "checked" : ""} style="width:22px;height:22px;accent-color:var(--lime)"> Filmed through a net? Clear it out</label>
      <div id="cpwrap" style="position:relative;touch-action:manipulation;cursor:crosshair;border-radius:14px;overflow:hidden;background:#111">
        <img src="${frameSrc(i)}" alt="Frame ${i + 1} of ${C.frames.length} around contact" draggable="false" style="display:block;width:100%;user-select:none;-webkit-user-drag:none;pointer-events:none">
        <svg viewBox="0 0 1000 ${Math.round(1000 / C.aspect)}" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" aria-hidden="true">${overlay(fr, tap)}</svg></div>
      <input type="range" id="cpscrub" min="0" max="${C.frames.length - 1}" value="${i}" aria-label="Scrub to the moment of contact" style="width:100%;accent-color:var(--lime);margin:10px 0 0">
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
        <button class="btn ghost" id="cpplay" style="flex:none;width:52px;min-height:44px;padding:0" aria-label="${playing ? "Pause" : "Play the shot"}">${playing ? "❚❚" : "▶"}</button>
        <button class="btn ghost" id="cpprev" style="flex:1;min-height:44px" ${i === 0 ? "disabled" : ""} aria-label="Earlier frame">◀</button>
        <span class="muted" id="cpn" style="font-size:13px;white-space:nowrap">${i + 1} / ${C.frames.length}</span>
        <button class="btn ghost" id="cpnext" style="flex:1;min-height:44px" ${i === C.frames.length - 1 ? "disabled" : ""} aria-label="Later frame">▶▶</button></div>
      ${res ? `<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--s2)">
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>In your box (${CP_TARGETS[target][0].toLowerCase()})</b><b style="color:${inTarget(fr, tap) ? "var(--lime)" : "var(--coral)"}">${inTarget(fr, tap) ? "Yes" : "Missed it"}</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Shot</b><b>${res.foot === "front" ? "Front foot" : "Back foot"}</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Contact</b><b style="color:${target === "pad" ? col : inTarget(fr, tap) ? "var(--lime)" : "var(--coral)"};text-align:right">${Math.abs(res.cm) < 5 ? "Level with" : `About ${Math.abs(res.cm)} cm ${res.cm > 0 ? "in front of" : "behind"}`} your ${res.foot} foot</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Head over the ball</b><b style="color:${res.headOver ? "var(--lime)" : "var(--coral)"}">${res.headOver ? "Yes" : "No"}</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Height</b><b>${res.level}</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Front knee</b><b style="color:${res.knee <= 165 ? "var(--lime)" : "var(--gold)"}">${res.knee}° ${res.knee <= 165 ? "· bent into it" : "· quite straight"}</b></div>
        <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><b>Stride</b><b>About ${res.strideCm} cm</b></div>
        <p class="soft" style="margin:8px 0 10px">${esc(target === "pad" ? res.verdict : (() => { const z = contactZone(fr, C.aspect, arm, hCm, target); if (inTarget(fr, tap)) return `Right in your box. That's ${CP_TARGETS[target][1]}, where you wanted it.`; if (z && (tap.y < z.y0 || tap.y > z.y1)) return "Your contact is above or below your box. Check you tapped the ball, not the bat handle."; const mid = (z.x0 + z.x1) / 2, P = fr.pts, right = arm !== "left", dir = Math.sign((right ? P.lAn : P.rAn).x - (right ? P.rAn : P.lAn).x) || 1; return (tap.x - mid) * dir > 0 ? "You're hitting it earlier than your box, further out in front. Wait for it a fraction longer." : "You're hitting it later than your box, closer to your body. Get your front foot to the ball and meet it earlier."; })())}${res.headOver ? "" : " Your head's not over it, so get your eyes over the line of the ball."}</p>
        <button class="btn" id="cpsave">Save to my contact map</button></div>` : ""}
      <div id="cpmap"></div>
      <p class="note" style="margin:10px 0 0">Rough, from a 2D video filmed side-on.${hCm ? "" : " Add your height in the setup screen for truer centimetres."}</p></div>`;
    $("cpnet").onchange = (e) => { denet = e.target.checked; setPref("cpNet", denet ? "1" : ""); if (denet) cleanAll(); frameOnly(); };
    document.querySelectorAll("#cptgt .chip").forEach((b) => (b.onclick = () => { target = b.dataset.v; setPref("cpTarget", target); draw(); }));
    $("cpscrub").oninput = (e) => { stop(); i = +e.target.value; tap = null; auto = false; frameOnly(); const n = box.querySelector("#cpn"); if (n) n.textContent = `${i + 1} / ${C.frames.length}`; };
    $("cpscrub").onchange = () => draw();
    $("cpprev").onclick = () => { stop(); i--; tap = null; draw(); };
    $("cpnext").onclick = () => { stop(); i++; tap = null; draw(); };
    $("cpplay").onclick = () => { if (playing) { stop(); if (tap && tapAt !== null) i = tapAt; draw(); return; } tapAt = tap ? i : tapAt; playing = setInterval(() => { if (!document.body.contains(box)) return stop(); i = (i + 1) % C.frames.length; frameOnly(); }, 140); draw(); };
    $("cpwrap").onpointerup = (e) => { stop(); auto = false; const b = $("cpwrap").getBoundingClientRect(); tap = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }; tapAt = i; draw(); };
    if ($("cpsave")) $("cpsave").onclick = () => {
      let list = []; try { list = JSON.parse(pref("contacts", "[]")); } catch (x) {}
      list.push({ d: today(), foot: res.foot, cm: res.cm, head: res.headOver ? 1 : 0, tgt: target, inb: inTarget(C.frames[i], tap) ? 1 : 0 }); list = list.slice(-40);
      setPref("contacts", JSON.stringify(list)); $("cpsave").textContent = "Saved"; $("cpsave").disabled = true; map();
    };
    map();
  };
  if (denet) cleanAll();
  // Try to find the ball automatically; the batter can still tap to fix it.
  if (window.Analyse && window.Analyse.findBall) window.Analyse.findBall(C, arm).then((b) => { if (!b || tap || !document.body.contains(box)) return; stop(); i = b.i; tap = { x: b.x, y: b.y }; tapAt = i; auto = true; draw(); }).catch(() => {});
  const map = () => {
    let list = []; try { list = JSON.parse(pref("contacts", "[]")); } catch (x) {}
    if (!list.length || !$("cpmap")) return;
    const X = (cm) => 20 + (Math.max(-60, Math.min(90, cm)) + 60) / 150 * 280, row = { front: 34, back: 84 };
    const good = (c) => c.foot === "front" ? c.cm >= -10 && c.cm <= 35 : c.cm >= -20 && c.cm <= 25;
    const g = list.filter(good).length;
    $("cpmap").innerHTML = `<div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--s2)"><b>Your contact map</b> <span class="muted" style="font-size:13px">· ${g} of ${list.length} in the sweet spot</span>
      <svg viewBox="0 0 320 112" style="width:100%;margin-top:6px" role="img" aria-label="Where you've made contact: ${g} of ${list.length} in the sweet spot">
        <rect x="${X(-10)}" y="16" width="${X(35) - X(-10)}" height="36" rx="6" fill="rgba(200,240,49,.18)"/><rect x="${X(-20)}" y="66" width="${X(25) - X(-20)}" height="36" rx="6" fill="rgba(200,240,49,.18)"/>
        <line x1="${X(0)}" y1="12" x2="${X(0)}" y2="106" stroke="#F2F5F3" stroke-width="2"/>
        <text x="4" y="10" fill="#9AA39E" font-size="10">FRONT FOOT</text><text x="4" y="62" fill="#9AA39E" font-size="10">BACK FOOT</text>
        <text x="${X(0) + 4}" y="110" fill="#9AA39E" font-size="9">your foot</text><text x="300" y="110" fill="#9AA39E" font-size="9" text-anchor="end">towards bowler →</text>
        ${list.map((c, k) => `<circle cx="${X(c.cm)}" cy="${row[c.foot] + ((k * 7) % 22) - 11}" r="5" fill="${good(c) ? "#C8F031" : "#FF7A59"}" stroke="#000" stroke-width="1"/>`).join("")}</svg></div>`;
  };
  draw();
}

function premiumSheet(why) {
  // One clear offer: Premium yearly. Every other plan sits under "See other plans".
  const deal = Date.now() < FOUNDING_END;
  const b = (k, label, price) => `<a class="btn ghost" href="${payUrl(k)}" target="_blank" rel="noopener" style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;text-decoration:none"><span>${label}</span><span style="text-align:right">${price}</span></a>`;
  const tick = (t) => `<div style="display:flex;gap:12px;padding:7px 0"><b style="color:var(--lime)" aria-hidden="true">✓</b><span>${t}</span></div>`;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Upgrade now</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 14px">${why || "AI analysis is part of Premium."}</p>
  <div class="card" style="margin:0 0 14px;border:2px solid var(--lime)"><b style="font-size:18px">Premium yearly</b>
  <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:6px 0 2px"><b style="font-size:42px;line-height:1.1;letter-spacing:-.03em">${deal ? "A$119.20" : "A$149"}</b><span class="soft">${deal ? "for your first year" : "a year"}</span></div>
  <p class="soft" style="margin:0 0 10px;font-size:14px">${deal ? "Then A$149 a year. Founding 20% off ends 31 January." : "Works out to about A$2.87 a week."} Cancel any time.</p>
  ${tick("Unlimited AI analysis and speed checks")}${tick("All the gym plans, with targets to beat")}${tick("Pitch maps, DRS reviews and 3D replay")}
  <a class="btn" href="${payUrl("prem_y")}" target="_blank" rel="noopener" style="display:flex;align-items:center;justify-content:center;margin-top:14px;min-height:60px;font-size:19px;text-decoration:none">Upgrade to yearly</a></div>
  ${onPro() ? `<p class="soft" style="margin:0 0 12px;font-size:14px"><b>Already paying for Pro?</b> Premium is a separate plan, so <a href="https://billing.stripe.com/p/login/00weVces552p0PHdzT57W00" target="_blank" rel="noopener" style="color:var(--lime)">cancel Pro</a> once Premium is on. Otherwise you'll pay for both.</p>` : ""}
  <p class="note" style="margin:0 0 12px">Under 18? Ask a parent to pay. Stripe handles the payment. Use the same email as your Crease account and Premium switches on once it goes through.</p>
  <details class="more"><summary>See other plans</summary>
  ${b("prem_m", "Premium monthly", "A$19.99")}${onPro() ? "" : b("pro_m", "Pro monthly", "A$9.99") + b("pro_y", "Pro yearly", deal ? "A$63.20 first year" : "A$79")}${b("family", "Family yearly", "A$249")}
  <p class="note" style="margin-top:10px">${onPro() ? "" : "Pro is the gym plans, season phases, game-day primer and meal plan. "}Family is Premium for up to 4 players.${deal && !onPro() ? " Pro yearly is A$79 a year after the first." : ""}</p></details>
  <button type="button" class="link" data-close style="display:block;margin:6px auto 0;min-height:44px">Not now</button>`);
}

// ---------- coach accounts ----------
async function loadSquads() {
  try {
    if (S.profile.role === "coach") {
      S.squads = await Store.coachSquads();
      S.overview = {};
      await Promise.all(S.squads.map(async (q) => { S.overview[q.id] = await Store.squadOverview(q.id).catch(() => []); }));
    }
    S.joined = await Store.mySquads();
    S.messages = await Store.squadMessages([...(S.squads || []).map((q) => q.id), ...(S.joined || []).map((q) => q.squad_id)]).catch(() => []);
    S.tm = (S.joined || []).length ? await Store.teamMatches().catch(() => []) : [];
    S.cs = ((S.squads || []).length || (S.joined || []).length) ? await Store.coachSessions(new Date(Date.now() - 14 * 864e5).toISOString()).catch(() => []) : [];
    const past = S.cs.filter((x) => new Date(x.starts_at) < new Date()).map((x) => x.id);
    S.csf = past.length ? await Store.sessionFeedback(past).catch(() => []) : [];
  } catch (x) { S.squads = S.squads || []; S.joined = S.joined || []; S.messages = S.messages || []; }
}
function playerFlag(r) {
  const o7 = Number(r.overs7) || 0, prev = Math.max(0, (Number(r.overs28) || 0) - o7) / 3, tgt = r.target || 0;
  if (tgt && o7 > tgt) return ["var(--coral)", "Over limit"];
  if (prev > 0 && o7 >= 10 && o7 / prev > 1.5) return ["var(--coral)", "Big jump"];
  if (!tgt) return o7 > (DEFAULT_TARGET[r.skill] || 25) ? ["var(--gold)", "Big week"] : ["#8B968F", "No limit set"];
  if (o7 > tgt * 0.85) return ["var(--gold)", "Near limit"];
  return ["var(--lime)", "OK"];
}
const ago = (d) => { if (!d) return "No sessions yet"; const n = Math.round((new Date(today() + "T12:00:00") - new Date(d + "T12:00:00")) / 864e5); return n <= 0 ? "Trained today" : n === 1 ? "Trained yesterday" : `Last trained ${n} days ago`; };
const when = (iso) => { const d = new Date(iso), m = Math.round((Date.now() - d) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }); };
// Player home: latest coach messages from the last fortnight.
function coachMsgCard() {
  const j = S.joined || []; if (!j.length) return "";
  const cut = Date.now() - 14 * 864e5, list = (S.messages || []).filter((m) => new Date(m.created_at) > cut).slice(0, 3);
  if (!list.length) return "";
  const sq = (id) => j.find((q) => q.squad_id === id) || {};
  return `<div class="card coachmsg"><h2 style="margin-bottom:6px">📣 From your coach</h2>${list.map((m) => `<div class="cm"><div class="m">${esc("Coach " + String(sq(m.squad_id).coach || "").split(" ")[0])} · ${esc(sq(m.squad_id).squad || "")} · ${esc(when(m.created_at))}</div><div class="t">${esc(m.body)}</div></div>`).join("")}</div>`;
}
const COACH_CSS = `<style>
  .chero{border-radius:24px;padding:18px;margin-bottom:14px;background:radial-gradient(120% 100% at 0% 0%,#26391a 0%,#101413 65%);border:1px solid #2f4a22}
  .chero h2{font-size:24px;margin:2px 0 14px}.chero .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .chero .st{background:#0009;border-radius:16px;padding:12px 10px;text-align:center}.chero .st b{display:block;font-size:30px;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums}.chero .st span{font-size:12px;color:var(--mut);font-weight:700}
  .chero .alerts{margin-top:12px;display:grid;gap:6px}.chero .al{display:flex;gap:10px;align-items:center;background:#0009;border-radius:14px;padding:10px 12px;font-size:14px}.chero .al i{font-style:normal;font-size:18px}
  .sqhead{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin:-16px -16px 6px;padding:16px;border-radius:20px 20px 0 0;background:linear-gradient(180deg,#1a2a14,transparent)}
  .prow{display:flex;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}.prow .av{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:16px;color:#000}
  .prow .bar{height:8px;border-radius:9px;background:var(--s2);overflow:hidden;margin:6px 0 4px}.prow .bar i{display:block;height:100%;border-radius:9px}
  .teamplan{border:1px solid #2c3a52!important;background:linear-gradient(180deg,#121a2a,#0f1420)!important;border-radius:18px!important}.teamplan summary{font-size:17px;padding:4px 0}
  .ctools button{transition:transform .1s}.ctools button:active{transform:scale(.96)}
</style>`;
const playerRow = (q) => (r) => {
  const [c, lbl] = playerFlag(r), tgt = r.target || 0, o = Number(r.overs7) || 0, pct = tgt ? Math.min(100, Math.round((o / tgt) * 100)) : 0;
  const ini = String(r.name || "P").split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase();
  return `<div class="prow"><span class="av" style="background:${c}">${esc(ini)}</span><div style="flex:1;min-width:0">
    <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(r.name || "Player")}</b><b style="color:${c};font-size:13px;white-space:nowrap">${lbl}</b></div>
    ${tgt ? `<div class="bar"><i style="width:${pct}%;background:${c}"></i></div>` : ""}
    <div class="m" style="font-size:13px">${tgt ? `${fmt(o)} of ${tgt} overs` : `${fmt(o)} overs this week`} · ${r.sessions7} session${r.sessions7 === 1 ? "" : "s"} · ${esc(ago(r.last_day))}</div></div>
    <button class="btn ghost" style="width:auto;min-height:36px;padding:0 12px;font-size:14px;flex:none" data-act="coachlog" data-p="${esc(r.player_id)}" data-n="${esc(r.name || "Player")}" aria-label="Log overs for ${esc(r.name || "player")}">+ Overs</button>
    <button class="x" data-act="kick" data-v="${esc(q.id)}" data-p="${esc(r.player_id)}" aria-label="Remove ${esc(r.name || "player")}">×</button></div>`;
};
function coachHero() {
  const all = (S.squads || []).flatMap((q) => (S.overview && S.overview[q.id]) || []);
  const flags = all.map((r) => [r, playerFlag(r)[1]]), over = flags.filter(([, f]) => f === "Over limit" || f === "Big jump"), near = flags.filter(([, f]) => f === "Near limit" || f === "Big week"), noLim = all.filter((r) => !r.target).length;
  const wk = addDays(today(), -6), trained = all.filter((r) => r.last_day && r.last_day >= wk).length;
  const fb = (S.csf || []), avg = fb.length ? Math.round(fb.reduce((a, y) => a + y.feel, 0) / fb.length) : 0;
  const nm = (r) => esc(String(r.name || "Player").split(" ")[0]);
  const alerts = [...over.slice(0, 3).map(([r, f]) => `<div class="al"><i>🔴</i><span><b>${nm(r)}</b> ${f === "Big jump" ? "jumped a lot on last week. Worth a lighter week." : "is over their limit. Worth a rest or a short spell."}</span></div>`),
    ...near.slice(0, 2).map(([r, f]) => `<div class="al"><i>🟡</i><span><b>${nm(r)}</b> ${f === "Big week" ? `bowled ${fmt(Number(r.overs7) || 0)} overs this week. Check that's right for their age.` : "is close to their limit this week."}</span></div>`)];
  return `<div class="chero"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.12em">THIS WEEK</div><h2>Your squad at a glance</h2>
    <div class="stats"><div class="st"><b>${all.length}</b><span>players</span></div><div class="st"><b style="color:var(--lime)">${trained}</b><span>trained</span></div><div class="st"><b style="color:${over.length ? "var(--coral)" : "var(--lime)"}">${over.length}</b><span>over limit</span></div></div>
    ${alerts.length ? `<div class="alerts">${alerts.join("")}</div>` : all.length ? `<div class="alerts"><div class="al"><i>✅</i><span>${noLim ? "No big jumps in overs this week." : "Everyone's within their bowling limits."}</span></div></div>` : ""}
    ${noLim ? `<p class="soft" style="margin:10px 0 0;font-size:13px">${noLim === all.length ? "No players have a weekly limit set yet" : `${noLim} player${noLim === 1 ? " has" : "s have"} no weekly limit set`}. They can add one in Me, then Edit profile.</p>` : ""}
    ${avg ? `<p class="soft" style="margin:10px 0 0;font-size:14px">Last sessions felt ${FEEL_E[avg]} on average.</p>` : ""}</div>`;
}
function coachToolsView() {
  return `${COACH_CSS}<div class="top"><h1 style="font-size:28px">Tools</h1></div>
  <button class="btn ghost" data-act="tour" style="margin-bottom:14px">👋 How to use Crease as a coach</button>
  ${coachToolsCard()}
  <div class="card"><h2>✍️ Log overs for a player</h2><p class="soft" style="margin:0 0 12px">After a clinic or net session, put in what each player bowled. It counts in their load and warnings.</p><button class="btn" data-act="coachplus">Log overs</button></div>
  <div class="card"><h2>📤 Get players in</h2><p class="soft" style="margin:0 0 12px">Each squad has its own join link. Send it to the group chat and players are in with one tap.</p>${(S.squads || []).map((q) => `<button class="btn ghost" style="margin-top:8px" data-act="sqinvite" data-v="${esc(q.id)}">${esc(q.name)}: invite link</button>`).join("") || '<button class="btn ghost" data-act="newsquad">Make a squad first</button>'}</div>
  <div class="card"><h2>🔒 What you can see</h2><p class="soft" style="margin:0">Overs, sessions and load only. Players' sleep, check-ins and diary stay private to them.</p></div>`;
}
function coachPlusSheet() {
  const all = (S.squads || []).flatMap((q) => ((S.overview && S.overview[q.id]) || []).map((r) => [q, r]));
  if (!all.length) { openSheet(`<div class="sheet-head"><h2>No players yet</h2><button class="close" data-close aria-label="Close">×</button></div><p class="soft">Once players join your squad you can log overs for them here.</p>${(S.squads || []).length ? `<button class="btn" data-act="sqinvite" data-v="${esc(S.squads[0].id)}">Invite players</button>` : '<button class="btn" data-act="newsquad">Make a squad</button>'}`); return; }
  openSheet(`<div class="sheet-head"><h2>Who bowled?</h2><button class="close" data-close aria-label="Close">×</button></div>
  ${all.map(([q, r]) => `<button class="btn ghost" style="margin-top:8px;justify-content:space-between;display:flex" data-act="coachlog" data-p="${esc(r.player_id)}" data-n="${esc(r.name || "Player")}"><span>${esc(r.name || "Player")}</span><span class="muted" style="font-size:13px">${esc(q.name)}</span></button>`).join("")}`);
}
function coachHome() {
  const first = esc(S.profile.name.split(" ")[0]);
  const sq = S.squads || [];
  return `${COACH_CSS}<div class="top"><span style="display:flex;align-items:center;gap:8px">${logo}<span style="background:var(--lime);color:#0B0F0D;font-weight:900;font-size:11px;letter-spacing:.14em;padding:4px 8px;border-radius:8px">COACH</span></span><span class="tr"><span class="hello">${first}</span>${meBtn()}</span></div>
  ${sq.length ? coachHero() : ""}
  <button class="cta" data-act="newsquad"><span>New squad<small>Get a link your players join with</small></span><span aria-hidden="true" style="font-size:24px">+</span></button>
  ${sq.length ? coachCalCard() : ""}
  ${sq.length ? "" : '<div class="card"><p class="empty" style="padding:8px">Make your first squad, then send the link to your players\' group chat. They tap it and they\'re in.</p></div>'}
  ${sq.map((q) => { const rows = (S.overview && S.overview[q.id]) || []; return `<div class="card">
    <div class="sqhead"><div><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.12em">SQUAD</div><h2 style="margin:2px 0 2px;font-size:24px">${esc(q.name)}</h2><span class="soft" style="font-size:14px">${rows.length} player${rows.length === 1 ? "" : "s"}</span></div>
    <div style="text-align:right"><div class="muted" style="font-size:11px;font-weight:800;letter-spacing:.1em">JOIN CODE</div><b style="font-size:24px;letter-spacing:.12em;color:var(--lime)">${esc(q.code)}</b></div></div>
    <button class="btn ghost" style="min-height:40px;margin-top:10px" data-act="sqinvite" data-v="${esc(q.id)}">📤 Invite players with a link</button>
    ${rows.length ? "" : `<p class="soft" style="font-size:14px;margin:10px 0 0">No players yet. Send the link to your group chat and they'll show up here with their overs for the week.</p>`}
    ${rows.length ? `<div class="cshead" style="margin-top:14px">Bowling load this week</div>${rows.slice().sort((a, b) => (Number(b.overs7) || 0) / (b.target || DEFAULT_TARGET[b.skill] || 25) - (Number(a.overs7) || 0) / (a.target || DEFAULT_TARGET[a.skill] || 25)).map(playerRow(q)).join("")}` : ""}
    <details class="teamplan"><summary>🎯 Team game plan${q.plan ? `: ${q.plan.good || 0}% good length · ${q.plan.line || 0}% on target` : " (not set)"}</summary>
      <div class="row2" style="margin-top:8px"><label class="f">Good length target %<input type="number" inputmode="numeric" min="0" max="100" id="tpg-${esc(q.id)}" value="${esc(q.plan && q.plan.good != null ? q.plan.good : 60)}"></label><label class="f">Stumps or channel %<input type="number" inputmode="numeric" min="0" max="100" id="tpl-${esc(q.id)}" value="${esc(q.plan && q.plan.line != null ? q.plan.line : 70)}"></label></div>
      <label class="f">This week's focus<input maxlength="140" id="tpf-${esc(q.id)}" placeholder="e.g. Hit top of off, make them play every ball" value="${esc((q.plan && q.plan.focus) || "")}"></label>
      <button class="btn ghost" style="min-height:42px" data-act="saveplan" data-v="${esc(q.id)}">Save game plan</button>
      <p class="note" style="margin:6px 0 0">Players see this on their pitch map, with a tick or cross for each target, and it goes in the recap they share to the team chat.</p></details>
    <button class="cta" style="margin:10px 0;background:var(--s2);color:var(--ink)" data-act="teamsheet" data-v="${esc(q.id)}"><span>📋 Team sheet<small style="color:var(--mut)">Batting order, captain, keeper and the scorecard</small></span><span aria-hidden="true" style="font-size:22px">→</span></button>
    <div class="msgbox"><label><span style="position:absolute;left:-9999px">Message to ${esc(q.name)}</span><textarea id="msg-${esc(q.id)}" maxlength="500" rows="2" placeholder="Message the whole squad, e.g. Training moved to 5pm Thursday"></textarea></label>
      <button class="btn" style="min-height:42px" data-act="postmsg" data-v="${esc(q.id)}">Send to squad</button>
      ${(S.messages || []).filter((m) => m.squad_id === q.id).slice(0, 3).map((m) => `<div class="cm"><div class="m">${esc(when(m.created_at))}</div><div style="display:flex;gap:8px"><div class="t" style="flex:1">${esc(m.body)}</div><button class="x" data-act="delmsg" data-v="${esc(m.id)}" aria-label="Delete message">×</button></div></div>`).join("")}</div>
    <div style="display:flex;gap:8px;margin:12px 0 4px"><button class="btn ghost" style="min-height:42px;flex:1;width:auto" data-act="sharecode" data-v="${esc(q.code)}" data-n="${esc(q.name)}">Share code</button><button class="btn ghost" style="min-height:42px;width:auto;flex:none;padding:0 16px;color:var(--mut)" data-act="delsquad" data-v="${esc(q.id)}">Delete</button></div>
  </div>`; }).join("")}
  <p class="note">You see training numbers only: overs, sessions and load. Players' sleep, check-ins and diary notes stay private to them. Messages go to the whole squad, never to one player. Players get a notification, and parents who have their child's parent link see your messages too.</p>`;
}
// ---------- coach sessions: calendar, player feedback, coach notes ----------
const FEEL_E = ["", "😫", "😕", "😐", "🙂", "🔥"];
const csTime = (iso) => { const d = new Date(iso); return nice(d.toLocaleDateString("en-CA")) + " · " + d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }); };
const csIsPast = (x) => new Date(x.starts_at).getTime() + (x.minutes || 60) * 60000 < Date.now();
function csWho(x) {
  const ids = x.player_ids || []; if (!ids.length) return "Whole squad";
  const rows = (S.overview && S.overview[x.squad_id]) || [], nm = (id) => ((rows.find((r) => r.player_id === id) || {}).name || "Player").split(" ")[0];
  return ids.length === 1 ? "1-on-1 with " + nm(ids[0]) : ids.length + " players";
}
function coachCalCard() {
  const now = Date.now(), list = (S.cs || []).filter((x) => new Date(x.starts_at).getTime() < now + 14 * 864e5);
  const up = list.filter((x) => !csIsPast(x)), past = list.filter(csIsPast).reverse().slice(0, 6);
  const fb = (id) => (S.csf || []).filter((f) => f.session_id === id);
  const sqName = (id) => ((S.squads || []).find((q) => q.id === id) || {}).name || "";
  const row = (x, isPast) => { const f = fb(x.id), n = (x.player_ids || []).length || ((S.overview && S.overview[x.squad_id]) || []).length;
    const avg = f.length ? Math.round(f.reduce((a, y) => a + y.feel, 0) / f.length) : 0;
    const sore = {}; f.forEach((y) => (y.sore || []).forEach((z) => (sore[z] = (sore[z] || 0) + 1)));
    const soreTxt = Object.entries(sore).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v > 1 ? " ×" + v : ""}`).join(", ");
    const dd = new Date(x.starts_at);
    return `<div class="entry cs"><div style="flex:none;width:48px;text-align:center;border-radius:14px;background:${isPast ? "var(--s2)" : "rgba(200,240,49,.12)"};padding:6px 0;align-self:flex-start"><div style="font-size:11px;font-weight:800;color:${isPast ? "var(--mut)" : "var(--lime)"}">${dd.toLocaleDateString("en-AU", { month: "short" }).toUpperCase()}</div><div style="font-size:22px;font-weight:800;line-height:1.1">${dd.getDate()}</div></div><div style="flex:1"><div class="t">${esc(x.title)} <span class="m">· ${esc(csWho(x))}</span></div>
      <div class="m">${esc(csTime(x.starts_at))} · ${x.minutes || 60} min · ${esc(sqName(x.squad_id))}</div>
      ${isPast ? `<div class="m">${f.length ? `${f.length} of ${n} rated it · ${FEEL_E[avg]} on average${soreTxt ? ` · <b style="color:var(--gold)">Sore: ${esc(soreTxt)}</b>` : ""}` : "No player feedback yet"}</div>
      ${x.coach_note ? `<div class="csnote">${esc(x.coach_note)}</div>` : ""}
      <button class="link" style="min-height:36px;padding:4px 0" data-act="csnote" data-v="${esc(x.id)}">${x.coach_note ? "Edit your session note" : "Write a session note"}</button>` : ""}</div>
      <button class="x" data-act="csdel" data-v="${esc(x.id)}" aria-label="Delete session">×</button></div>`; };
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">📅 Sessions</h2><button class="btn" style="width:auto;min-height:40px;padding:0 16px" data-act="newcs">+ Add</button></div>
  ${up.length ? `<div class="cshead">Coming up</div>${up.map((x) => row(x, false)).join("")}` : `<p class="soft" style="margin:10px 0 0">Add squad trainings or 1-on-1 sessions. After each one, your players rate how it felt and anything sore, and you can write a note back.</p>`}
  ${past.length ? `<div class="cshead">Done</div>${past.map((x) => row(x, true)).join("")}` : ""}</div>`;
}
function coachToolsCard() {
  return `<div class="card"><h2 style="margin-bottom:4px">🧰 Coach tools</h2><p class="soft" style="margin:0 0 12px;font-size:14px">Use these on your players at training. Results stay on your account.</p>
  <div class="ctools"><button data-act="analyse"><span>🎥</span>Video analysis</button><button data-act="speed"><span>⚡</span>Speed check</button><button data-act="hawk"><span>🎯</span>Pitch map</button></div></div>`;
}
function newCoachSessionSheet() {
  const sq = S.squads || []; let squad = sq[0] && sq[0].id, picked = [];
  const t = new Date(Date.now() + 864e5);
  const players = () => ((S.overview && S.overview[squad]) || []);
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Add a session</h2><button class="close" data-close aria-label="Close">×</button></div>
  ${sq.length > 1 ? `<label class="f">Squad<select id="css">${sq.map((q) => `<option value="${esc(q.id)}">${esc(q.name)}</option>`).join("")}</select></label>` : ""}
  <label class="f">What is it?<input id="cst" maxlength="60" value="Training" placeholder="e.g. Training, 1-on-1 bowling"></label>
  <div class="row2"><label class="f">Day<input id="csd" type="date" value="${t.toLocaleDateString("en-CA")}"></label><label class="f">Time<input id="csh" type="time" value="16:30"></label></div>
  <label class="f">How long (minutes)<input id="csm" type="number" inputmode="numeric" min="10" max="300" value="60"></label>
  <div class="f"><span>Who's in it?</span><div class="chips" id="csp"></div><p class="note" style="margin:6px 0 0">Leave everyone off for the whole squad. Pick one player for a 1-on-1.</p></div>
  <p class="err" id="cserr" role="alert"></p><button class="btn" id="cssave">Add to calendar</button>`);
  const drawP = () => { $("csp").innerHTML = players().length ? players().map((r) => `<button type="button" class="chip" data-v="${esc(r.player_id)}" aria-pressed="${picked.includes(r.player_id)}">${esc((r.name || "Player").split(" ")[0])}</button>`).join("") : '<span class="muted" style="font-size:14px">No players in this squad yet.</span>'; };
  drawP();
  if ($("css")) $("css").onchange = () => { squad = $("css").value; picked = []; drawP(); };
  $("csp").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; const id = b.dataset.v; picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]; b.setAttribute("aria-pressed", String(picked.includes(id))); if (picked.length === 1 && $("cst").value === "Training") $("cst").value = "1-on-1"; if (picked.length !== 1 && $("cst").value === "1-on-1") $("cst").value = "Training"; };
  $("cssave").onclick = async () => {
    const title = $("cst").value.trim(), d = $("csd").value, h = $("csh").value, m = Math.round(Number($("csm").value) || 60);
    if (!title) return ($("cserr").textContent = "Give it a name.");
    if (!d || !h) return ($("cserr").textContent = "Pick a day and time.");
    const at = new Date(d + "T" + h); if (isNaN(at)) return ($("cserr").textContent = "That day or time doesn't look right.");
    try { await Store.saveCoachSession({ squad_id: squad, title, starts_at: at.toISOString(), minutes: Math.max(10, Math.min(300, m)), player_ids: picked }); await loadSquads(); closeSheet(); render(); toast("Added. Your players will see it."); }
    catch (x) { $("cserr").textContent = /coach_sessions|does not exist|schema cache/i.test(x.message || "") ? "Sessions are still being switched on. Try again soon." : (x.message || "Could not save. Try again."); }
  };
}
function csNoteSheet(id) {
  const x = (S.cs || []).find((y) => y.id === id); if (!x) return;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Session note</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 10px">${esc(x.title)} · ${esc(csWho(x))} · ${esc(csTime(x.starts_at))}</p>
  <button type="button" class="btn" id="cnmic" style="min-height:76px;margin:0 0 12px;font-size:19px;border-radius:22px;box-shadow:0 0 0 6px rgba(200,240,49,.15)"><span style="font-size:30px;vertical-align:middle;margin-right:8px" aria-hidden="true">🎤</span>Summarise session by voice</button>
  <label class="f">What went well, and what to work on<textarea id="csn" maxlength="600" rows="5" placeholder="Tap the mic and talk, or type. e.g. Great rhythm today. Next time: front arm up longer and hit the top of off.">${esc(x.coach_note || "")}</textarea></label>
  <p class="note" style="margin:0 0 12px">Your words become text, not a voice note. Everyone in this session sees your note (players with notifications on get it straight away), and so do their parents on the parent page. Read it over before you send.</p>
  <p class="err" id="cnerr" role="alert"></p><button class="btn" id="cnsave">${x.coach_note ? "Save and send update" : "Send to players"}</button>`);
  csMic($("cnmic"), $("csn"));
  $("cnsave").onclick = async () => {
    if (S.csRec) { try { S.csRec.stop(); } catch (e) {} }
    const v = $("csn").value.trim();
    try { await Store.saveCoachSession({ id, coach_note: v || null }); if (v && Store.pushSessionNote) Store.pushSessionNote(id); await loadSquads(); closeSheet(); render(); toast(v ? "Sent. Your players will get it." : "Note removed"); }
    catch (x2) { $("cnerr").textContent = x2.message || "Could not save. Try again."; }
  };
}
// Voice to text for coach notes: the phone's own speech recognition types into the box. No audio is saved.
function csMic(btn, box) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { btn.onclick = () => { box.focus(); toast("Tap the 🎤 on your keyboard and start talking"); }; return; }
  let rec = null, base = "";
  const label = btn.innerHTML, idle = () => { btn.innerHTML = label; btn.style.background = ""; btn.style.color = ""; S.csRec = null; rec = null; };
  btn.onclick = () => {
    if (rec) { rec.stop(); return; }
    try { rec = new SR(); } catch (e) { box.focus(); return toast("Tap the 🎤 on your keyboard and start talking"); }
    rec.lang = "en-AU"; rec.continuous = true; rec.interimResults = true; S.csRec = rec;
    base = box.value.trim() ? box.value.trim() + " " : "";
    rec.onresult = (ev) => { let fin = "", tmp = ""; for (let i = 0; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t; else tmp += t; }
      const txt = (fin + tmp).trim(); box.value = (base + (txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : "")).slice(0, 600); };
    rec.onerror = (ev) => { if (ev.error === "not-allowed" || ev.error === "service-not-allowed") { box.focus(); toast("Mic is off for Crease. Use the 🎤 on your keyboard instead."); } };
    rec.onend = idle;
    try { rec.start(); btn.innerHTML = '<span style="font-size:24px;vertical-align:middle;margin-right:8px" aria-hidden="true">●</span>Listening… tap when you\'re done'; btn.style.background = "var(--coral)"; btn.style.color = "#000"; } catch (e) { idle(); box.focus(); toast("Tap the 🎤 on your keyboard and start talking"); }
  };
}
// Player side: upcoming coach sessions, "how did it go?" after, and the coach's notes.
function playerSessionsCard() {
  const cs = S.cs || []; if (!cs.length) return "";
  const now = Date.now(), mine = (id) => (S.csf || []).find((f) => f.session_id === id);
  const sq = (id) => (S.joined || []).find((q) => q.squad_id === id) || {};
  const up = cs.filter((x) => !csIsPast(x) && new Date(x.starts_at).getTime() < now + 7 * 864e5).slice(0, 3);
  const ask = cs.filter((x) => csIsPast(x) && now - new Date(x.starts_at).getTime() < 4 * 864e5 && !mine(x.id)).slice(-2);
  const notes = cs.filter((x) => x.coach_note && now - new Date(x.note_at || x.starts_at).getTime() < 14 * 864e5).slice(-2).reverse();
  if (!up.length && !ask.length && !notes.length) return "";
  const who = (x) => ((x.player_ids || []).length === 1 ? "1-on-1" : sq(x.squad_id).squad || "Squad");
  return `<div class="card"><h2 style="margin-bottom:6px">📅 With your coach</h2>
  ${ask.map((x) => `<button class="cta" style="margin:8px 0" data-act="csfb" data-v="${esc(x.id)}"><span>How did ${esc(x.title.toLowerCase())} go?<small>${esc(csTime(x.starts_at))} · 10 seconds</small></span><span aria-hidden="true" style="font-size:24px">→</span></button>`).join("")}
  ${up.map((x) => `<div class="entry"><div style="flex:1"><div class="t">${esc(x.title)} <span class="m">· ${esc(who(x))}</span></div><div class="m">${esc(csTime(x.starts_at))} · ${x.minutes || 60} min · Coach ${esc(String(sq(x.squad_id).coach || "").split(" ")[0])}</div></div></div>`).join("")}
  ${notes.map((x) => `<div class="cm"><div class="m">Coach ${esc(String(sq(x.squad_id).coach || "").split(" ")[0])} · after ${esc(x.title.toLowerCase())}</div><div class="t">${esc(x.coach_note)}</div></div>`).join("")}</div>`;
}
function csFeedbackSheet(id) {
  const x = (S.cs || []).find((y) => y.id === id); if (!x) return;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">How did it go?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 6px">${esc(x.title)} · ${esc(csTime(x.starts_at))}</p>${feelHtml("csf")}
  <p class="note" style="margin:4px 0 12px">Your coach sees this so they can plan the next session. Nothing else from your diary or check-ins is shared.</p>
  <p class="err" id="cferr" role="alert"></p><button class="btn" id="cfsave">Send to coach</button>`);
  const get = wireFeel("csf");
  $("cfsave").onclick = async () => {
    const v = get(); if (!v.feel) return ($("cferr").textContent = "Tap how you feel first.");
    try { await Store.saveFeedback({ session_id: id, feel: v.feel, sore: v.sore || [] }); await loadSquads(); closeSheet(); render(); toast("Sent to your coach"); }
    catch (x2) { $("cferr").textContent = x2.message || "Could not send. Try again."; }
  };
}
// Coach logs overs for a player in their squad (after a clinic or net session). Counts in the player's load.
function coachLogSheet(pid, name) {
  let ov = 6, kind = "nets";
  openSheet(`<div class="sheet-head"><h2>Log overs for ${esc(String(name).split(" ")[0])}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div class="chips" id="clk" style="margin-bottom:12px"><button type="button" class="chip" data-v="nets" aria-pressed="true">Nets</button><button type="button" class="chip" data-v="match" aria-pressed="false">Match</button></div>
  <label class="f">Day<input id="cld" type="date" max="${today()}" min="${addDays(today(), -13)}" value="${today()}"></label>
  <div style="display:flex;align-items:center;justify-content:center;gap:18px;margin:14px 0"><button type="button" class="btn ghost" id="clm" style="width:56px;min-height:56px;font-size:26px">−</button><div style="text-align:center"><b id="clv" style="font-size:44px">6</b><div class="muted" style="font-size:13px">overs</div></div><button type="button" class="btn ghost" id="clp" style="width:56px;min-height:56px;font-size:26px">+</button></div>
  <p class="err" id="clerr" role="alert"></p><button class="btn" id="clsave">Save</button>
  <p class="note" style="margin-top:10px">It goes straight into their bowling load and warnings. They'll see it was logged by you.</p>`);
  const show = () => ($("clv").textContent = fmt(ov));
  $("clm").onclick = () => { ov = Math.max(0, ov - 1); show(); }; $("clp").onclick = () => { ov = Math.min(60, ov + 1); show(); };
  document.querySelectorAll("#clk .chip").forEach((b) => (b.onclick = () => { kind = b.dataset.v; document.querySelectorAll("#clk .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
  const save = async (again) => {
    const b = $("clsave"), day = $("cld").value || today(), k = kind, n = ov; if (b.disabled) return;
    b.disabled = true; $("clerr").textContent = "";
    try { await Store.coachLog(pid, day, n, k, again); closeSheet(); toast(`Logged ${fmt(n)} overs for ${String(name).split(" ")[0]}`); await loadSquads(); render(); }
    catch (x) {
      b.disabled = false;
      const had = /already have ([\d.]+) overs/.exec(x.message || "");
      if (had) return sameSessionSheet(`${esc(String(name).split(" ")[0])} already has ${fmt(Number(had[1]))} ${k === "match" ? "match" : "nets"} overs ${day === today() ? "today" : "on " + esc(fmtDay(day))}`,
        "Is this the same session? If it is, leave it so it doesn't count twice.", "Same session, leave it", () => { closeSheet(); toast("Nothing added. Already counted."); },
        `Different session, add ${fmt(n)} more`, async () => { await Store.coachLog(pid, day, n, k, true); closeSheet(); toast(`Added ${fmt(n)} more overs`); await loadSquads(); render(); });
       $("clerr").textContent = /not in one of your squads/.test(x.message || "") ? "They're not in your squad." : /function|does not exist/i.test(x.message || "") ? "Coach logging isn't switched on yet." : x.message || "Couldn't save. Try again."; }
  };
  $("clsave").onclick = () => save(false);
}
// One session, one entry: asked when a coach and a player have both logged overs for the same day.
function sameSessionSheet(title, text, sameLabel, onSame, otherLabel, onOther) {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${/couldn't save/.test(title) ? "Not saved yet" : "Already logged?"}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p style="margin:0 0 6px;font-size:19px;font-weight:700">${title}.</p><p class="soft" style="margin:0 0 16px">${text}</p>
  <p class="err" id="sserr" role="alert"></p><button class="btn" id="sssame">${sameLabel}</button><button class="btn ghost" id="ssother" style="margin-top:8px">${otherLabel}</button>`);
  const go = (fn) => async () => { const bs = [$("sssame"), $("ssother")]; bs.forEach((b) => (b.disabled = true)); try { await fn(); } catch (x) { bs.forEach((b) => (b.disabled = false)); $("sserr").textContent = x.message || "Couldn't save. Try again."; } };
  $("sssame").onclick = go(onSame); $("ssother").onclick = go(onOther);
}
// The entry a coach already logged for this player on that day, if there is one. Checks the latest saved sessions first.
async function coachEntry(day, kind) {
  let list = S.sessions; try { list = await Store.sessions(day); } catch (x) {}
  return list.find((s) => s.day === day && s.kind === kind && s.logged_by && s.logged_by !== S.user.id && Number(s.overs) > 0) || null;
}
function squadMadeSheet(q) {
  const link = `https://creasecricket.app/app/?join=${q.code}`;
  openSheet(`<div class="sheet-head"><h2>🎉 ${esc(q.name)} is ready</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 12px">Send this link to your players' group chat. They tap it, sign up and they're in your squad.</p>
  <div style="background:var(--s2);border-radius:14px;padding:12px 14px;font-weight:700;overflow-wrap:anywhere">${esc(link)}</div>
  <button class="btn" id="sqshare" style="margin-top:14px">📤 Send to my players</button>
  <button class="btn ghost" id="sqcopy" style="margin-top:8px">Copy link</button>
  <div class="card" style="margin:16px 0 0;background:var(--s1)"><h2 style="font-size:16px;margin:0 0 6px">What happens next</h2>
  <p class="soft" style="margin:0;font-size:14px">1. Players join and log their overs in a few seconds.<br>2. You see everyone's load against their limit on your home screen.<br>3. After a clinic, tap <b>+ Overs</b> next to a player to log it for them.</p></div>`);
  const msg = `Join my squad "${q.name}" on Crease. Tap this link and sign up, and you're in: ${link}`;
  $("sqshare").onclick = async () => { try { if (navigator.share) await navigator.share({ text: msg }); else { await navigator.clipboard.writeText(msg); toast("Copied. Paste it in your group chat."); } } catch (x) {} };
  $("sqcopy").onclick = async () => { try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch (x) { toast(link); } };
}
function newSquadSheet() {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">New squad</h2><button class="close" data-close aria-label="Close">×</button></div>
  <label class="f">Squad name<input id="sqn" maxlength="60" placeholder="e.g. Under 15 Div 1"></label><p class="err" id="sqerr" role="alert"></p><button class="btn" id="sqsave">Create squad</button>`);
  $("sqsave").onclick = async () => {
    const n = $("sqn").value.trim(); if (!n) return ($("sqerr").textContent = "Give the squad a name.");
    try { await Store.createSquad(n); await loadSquads(); closeSheet(); render(); const q = (S.squads || []).find((x) => x.name === n) || (S.squads || [])[0]; if (q) squadMadeSheet(q); else toast("Squad made. Share the code!"); }
    catch (x) { $("sqerr").textContent = /coaches/.test(x.message || "") ? "Set your role to Coach in Me → Edit profile first." : /squad|function/i.test(x.message || "") && /not find|does not exist/i.test(x.message || "") ? "Coach accounts are still being switched on. Try again soon." : (x.message || "Could not create. Try again."); }
  };
}
// Coach and squad invite links: /app/?coach=1 starts sign-up as a coach; /app/?join=CODE joins that squad once signed in.
(function captureLinks() {
  try { const q = new URLSearchParams(location.search);
    if (q.get("coach") === "1") { localStorage.setItem("crease-wantCoach", "1"); authView.mode = "up"; authView.role = "coach"; }
    const rc = (q.get("code") || "").trim().toUpperCase(); if (/^[A-Z0-9]{3,20}$/.test(rc)) { localStorage.setItem("crease-ref", JSON.stringify({ code: rc, at: Date.now() })); authView.mode = "up"; }
    const j = (q.get("join") || "").toUpperCase(); if (/^[A-Z0-9]{6}$/.test(j)) { localStorage.setItem("crease-joinCode", j); authView.mode = "up"; authView.role = "player"; }
  } catch (e) {}
})();
// Came from an ambassador's link in the last 30 days? Credit them once. The server only accepts new accounts.
async function claimRef() {
  let r = null; try { r = JSON.parse(pref("ref", "null")); } catch (e) {}
  if (!r || !S.user || !S.profile) return;
  if (!(Date.now() - r.at < 30 * 864e5)) return setPref("ref", "");
  try { await Store.claimReferral(r.code); setPref("ref", ""); } catch (e) { /* try again next time */ }
}
async function autoJoin() {
  const code = pref("joinCode", ""); if (!code || !S.user || !S.profile || S.profile.role === "coach") return;
  setPref("joinCode", "");
  try { const r = await Store.joinSquad(code); await loadSquads(); render(); toast(`You're in ${r.squad}. Your coach can see your overs now.`); }
  catch (x) { if (!/already/.test(x.message || "")) toast(/no squad/.test(x.message || "") ? "That squad link didn't work. Ask your coach for the code." : "Couldn't join the squad. Try the code in Me."); }
}
function squadCard() {
  const j = S.joined || [];
  return `<div class="card"><h2>My coach</h2>
  ${j.length ? j.map((q) => `<div class="entry"><div style="flex:1"><div class="t">${esc(q.squad)}</div><div class="m">Coach ${esc(q.coach || "")}</div></div><button class="btn ghost" style="width:auto;min-height:40px" data-act="leave" data-v="${esc(q.squad_id)}">Leave</button></div>`).join("") : '<p class="soft" style="margin:0 0 10px">Got a code from your coach? Join their squad so they can see your training load.</p>'}
  <div style="display:flex;gap:8px;margin-top:10px"><label style="flex:1"><span style="position:absolute;left:-9999px">Squad code</span><input id="jcode" maxlength="6" autocomplete="off" placeholder="Squad code" style="text-transform:uppercase;letter-spacing:.1em"></label><button class="btn" style="width:auto" data-act="join">Join</button></div>
  <p class="note" style="margin:10px 0 0">Coaches see your overs, sessions and load. Never your sleep, check-ins or diary notes. You can leave any time.</p></div>`;
}

// ---------- planned focus ("work on this on Thursday") ----------
function focusCard() {
  const t = today(), list = S.profile.focus || [];
  const due = list.map((f, i) => ({ ...f, i })).filter((f) => !f.done && f.day <= t);
  const soon = list.map((f, i) => ({ ...f, i })).filter((f) => !f.done && f.day > t && f.day <= addDays(t, 7));
  if (!due.length && !soon.length) return "";
  return `<div class="card" style="border:1px solid #5A4520"><h2>${due.length ? "Today's focus" : "Coming up"}</h2>
  ${due.map((f) => `<div class="entry"><div style="flex:1"><div class="t">${f.auto === "skills" ? `<button class="link" data-act="skillsday" style="padding:0;min-height:32px;text-align:left;font-weight:700">${esc(f.text)} →</button>` : esc(f.text)}</div><div class="m">${f.day < t ? "Planned for " + esc(nice(f.day)) + ", still to do" : "Planned for today"}</div></div>
    <div style="display:flex;flex-direction:column;align-items:flex-end"><button class="btn" style="width:auto;min-height:40px;padding:0 16px" data-act="focusdone" data-v="${f.i}">Done</button><button class="x" data-act="focusdel" data-v="${f.i}" aria-label="Remove">×</button></div></div>`).join("")}
  ${soon.map((f) => `<div class="entry"><div style="flex:1"><div class="t">${esc(f.text)}</div><div class="m">${esc(nice(f.day))}</div></div><button class="x" data-act="focusdel" data-v="${f.i}" aria-label="Remove">×</button></div>`).join("")}</div>`;
}
function planFocusSheet(sessionId) {
  const s = S.sessions.find((x) => x.id === sessionId); if (!s) return;
  const t = today();
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let game = Number(pref("gameDay", "6")), picked = new Set();
  const label = (d) => d === t ? "Today" : d === addDays(t, 1) ? "Tomorrow" : new Date(d + "T12:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric" });
  const daysBeforeGame = () => { // today up to the day before your next game (at most a week)
    const out = []; for (let i = 0; i < 7; i++) { const d = addDays(t, i); if (new Date(d + "T12:00:00").getDay() === game && i > 0) break; if (new Date(d + "T12:00:00").getDay() !== game) out.push(d); }
    return out;
  };
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Plan it in before your game</h2><button class="close" data-close aria-label="Close">×</button></div>
  <label class="f">What will you work on?<textarea id="fx" maxlength="300">${esc((s.work_on || "").replace(/\s*\(drills:.*?\)/g, "").slice(0, 300))}</textarea></label>
  <label class="f">Game day<select id="fg">${DOW.map((d, i) => `<option value="${i}" ${i === game ? "selected" : ""}>${d}</option>`).join("")}</select></label>
  <div class="f"><span>Which days are you free before then? Pick one or more.</span><div class="chips" id="fd"></div></div>
  <p class="err" id="ferr" role="alert"></p><button class="btn" id="fsave">Add to my week</button>
  <p class="note" style="margin-top:10px">Each day shows on your Home screen until you tick it off.</p>`);
  const draw = () => {
    const ds = daysBeforeGame(); picked = new Set([...picked].filter((d) => ds.includes(d)));
    $("fd").innerHTML = ds.length ? ds.map((d) => `<button type="button" class="chip" data-v="${d}" aria-pressed="${picked.has(d)}">${esc(label(d))}</button>`).join("") : '<p class="muted" style="margin:0">Game day is today. Pick a different game day, or plan it for next week.</p>';
    document.querySelectorAll("#fd .chip").forEach((b) => (b.onclick = () => { picked.has(b.dataset.v) ? picked.delete(b.dataset.v) : picked.add(b.dataset.v); b.setAttribute("aria-pressed", String(picked.has(b.dataset.v))); }));
  };
  $("fg").onchange = () => { game = Number($("fg").value); setPref("gameDay", String(game)); draw(); };
  draw();
  $("fsave").onclick = async () => {
    const text = $("fx").value.trim(); if (!text) return ($("ferr").textContent = "Write what you'll work on.");
    if (!picked.size) return ($("ferr").textContent = "Pick at least one day.");
    const add = [...picked].sort().map((day) => ({ text, day, done: false }));
    const list = (S.profile.focus || []).filter((f) => !f.done || f.day >= addDays(t, -14)).concat(add).slice(-30);
    try { await Store.saveFocus(S.user.id, list); S.profile.focus = list; closeSheet(); render(); toast(add.length === 1 ? "Planned for " + label(add[0].day).toLowerCase() : `Planned on ${add.length} days before your game`); }
    catch (x) { $("ferr").textContent = /focus/.test(x.message || "") ? "Planning is still being switched on. Try again soon." : "Could not save. Try again."; }
  };
}

// Add a note to today's latest diary entry instead of making a new one. Only makes a new entry if there's nothing logged today.
async function addToToday(note, fallback, workOn) {
  const t = today(), s = S.sessions.find((x) => x.day === t);
  if (s) {
    const ww = s.went_well || "", wo = s.work_on || "", patch = {};
    const next = (ww ? ww + " · " : "") + note;
    if (!ww.includes(note) && next.length <= 1000) patch.went_well = next;
    if (workOn && !wo.includes(workOn)) { const n2 = (wo ? wo + " · " : "") + workOn; if (n2.length <= 1000) patch.work_on = n2; }
    if (Object.keys(patch).length) await Store.updateSession(s.id, patch);
  } else await Store.addSession({ day: t, kind: "other", minutes: null, overs: null, effort: null, work_on: workOn || null, ...fallback, went_well: note });
  await refresh();
  return s;
}

// ---------- pitch map: "Hawk-Eye lite" from a phone behind the bowler ----------
const FREE_MAPS = 1;
const SKILL_WHY = "The skills coach is part of Premium: drill sessions for swing, seam, spin, yorkers, pace, batting and fielding.";
const DRS_WHY = "DRS-style LBW reviews are part of Premium: see where it pitched, where it hit and whether it was hitting the stumps.";
// ---------- Match tab: pitch map, DRS reviews and bowling plans in one place ----------
function matchView() {
  if (S.isAdmin === undefined) { Store.unlimited().catch(() => false).then((u) => { S.isAdmin = u; if (S.tab === "match") render(); }); return `<div class="top"><h1 style="font-size:28px">Match</h1></div><p class="muted" style="text-align:center">Loading…</p>`; }
  if (needsPremium()) return `<div class="top"><h1 style="font-size:28px">Match</h1></div>
  <div class="card" style="text-align:center;border:2px solid var(--gold)"><div style="font-size:44px" aria-hidden="true">🏏</div>
    <div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--gold);margin-top:6px">★ PREMIUM</div>
    <h2 style="margin:6px 0 8px">Your nets and match day, sorted</h2>
    <div style="text-align:left;line-height:1.9;margin:0 auto 14px;max-width:320px">
      ✅ Live pitch map from a phone on a tripod<br>
      ✅ Nets chase with a live scoreboard<br>
      ✅ Bowling plans and field settings<br>
      ✅ DRS-style LBW reviews<br>
      ✅ AI analysis and speed checks</div>
    <button class="btn" data-act="matchpremium">Unlock Crease</button></div>`;
  let tb = []; try { const s = JSON.parse(pref("hawkBalls", "null")); if (s && s.day === today()) tb = s.balls || []; } catch (x) {}
  const style = pref("hawkStyle", "pace"), hand = pref("hawkHand", "right"), pitch = Number(pref("pitch", "20.12"));
  setTimeout(() => { const h = $("mplans"); if (h) plansSheet(h); document.querySelectorAll("[data-mdrs]").forEach((b) => (b.onclick = () => onPro() ? premiumSheet(DRS_WHY) : drsReview(tb[Number(b.dataset.mdrs)], style, pitch, hand))); }, 0);
  return `<style>.mtab .card{position:relative;overflow:hidden}.mtab .card>h2:first-child{display:flex;align-items:center;gap:10px;font-size:21px}.mtab .card>h2:first-child .ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:24px;flex:none}
  .mtab .card::before{content:"";position:absolute;inset:0 0 auto 0;height:90px;background:linear-gradient(180deg,var(--acc,#C8F03122),transparent);pointer-events:none}</style>
  <div class="mtab"><div class="top"><h1 style="font-size:28px">Match</h1></div>
  <div class="card" style="--acc:#46D17A22"><h2><span class="ic" style="background:#46D17A33">📡</span>Pitch map</h2><p class="soft" style="margin:0 0 10px">Where every ball pitched, live from a phone on a tripod.</p>
    ${tb.length ? `<div style="margin-bottom:10px">${HAWK.mapSVG(tb, style, pitch, hand, { width: 300, tilt: 0 })}</div>` : ""}
    <button class="btn" data-act="hawk">${tb.length ? `Keep going (${tb.length} ball${tb.length === 1 ? "" : "s"} today)` : "Start the pitch map"}</button></div>
  <div class="card" style="--acc:#6EA8FF22"><h2><span class="ic" style="background:#6EA8FF33">🔍</span>DRS: LBW review${onPro() ? ' <span style="color:var(--gold);font-size:11px;letter-spacing:.04em;white-space:nowrap;margin-left:auto">★ PREMIUM</span>' : ""}</h2>
    ${tb.length ? `<p class="soft" style="margin:0 0 10px">Had a shout? Review any ball from today.</p><button class="btn ghost" data-mdrs="${tb.length - 1}" style="margin-bottom:8px">Review the last ball</button>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${tb.map((b, i) => `<button class="chip" data-mdrs="${i}" style="min-height:38px;padding:0 12px;font-size:14px"><span style="width:10px;height:10px;border-radius:50%;background:${b.color};display:inline-block;margin-right:6px"></span>Ball ${i + 1}</button>`).join("")}</div>`
    : `<p class="soft" style="margin:0 0 10px">Bowl with the pitch map and every ball can be reviewed here, TV style: pitching, impact, wickets and the call.</p>`}
    <button class="btn ${tb.length ? "ghost" : ""}" data-act="drsvideo" style="margin-top:10px">🎥 Review from a video</button></div>
  ${chaseCard()}
  <div class="card" style="--acc:#FF7A5922"><h2><span class="ic" style="background:#FF7A5933">🎯</span>Bowling plans and fields</h2><div id="mplans"></div></div></div>`;
}
// ---------- Nets chase: a match scenario in the nets. Set a target ("10 off 6"), set the field, the umpire scores every ball. ----------
const chaseHist = () => { try { const h = JSON.parse(pref("chases", "[]")); return Array.isArray(h) ? h : []; } catch (x) { return []; } };
function chaseCard() {
  const h = chaseHist(), bat = h.filter((c) => c.won === "bat").length, bowl = h.length - bat;
  return `<div class="card" style="--acc:#C8F03126"><h2><span class="ic" style="background:#C8F03133">🏏</span>Nets chase</h2><p class="soft" style="margin:0 0 12px">Play a real finish in the nets. "Need 10 off 6", set the field, and the umpire calls every ball.</p>
    ${h.length ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 12px"><div style="background:var(--s2);border-radius:14px;padding:10px;text-align:center"><b style="font-size:26px;color:var(--lime)">${bowl}</b><div class="muted" style="font-size:12px;font-weight:700">BOWLER WINS</div></div><div style="background:var(--s2);border-radius:14px;padding:10px;text-align:center"><b style="font-size:26px;color:var(--sky)">${bat}</b><div class="muted" style="font-size:12px;font-weight:700">BATTER WINS</div></div></div>` : ""}
    <button class="btn" data-act="chase">Start a chase</button></div>`;
}
function chaseSheet() {
  const last = chaseHist()[0] || {};
  const st = { need: last.need || 10, balls: last.balls || 6, wk: last.wk || 1, sc: last.sc || "death", bat: last.bat || "", bowl: last.bowl || "", log: [], on: false, fx: "" };
  const fieldOf = (id) => { let c = {}; try { c = JSON.parse(pref("fields", "{}")) || {}; } catch (x) {} const S0 = SCENARIOS.find((x) => x.id === id) || SCENARIOS[2]; return (c[id] && c[id].length ? c[id].map((q) => q.n) : S0.field); };
  const tally = () => { let runs = 0, legal = 0, out = 0; for (const b of st.log) { runs += b.r; if (b.x !== "wd" && b.x !== "nb") legal++; if (b.out) out++; } return { runs, legal, out, left: st.balls - legal, need: st.need - runs }; };
  const CSS = `<style>
    .chs .board{border-radius:24px;padding:18px 16px;text-align:center;background:radial-gradient(120% 90% at 50% 0%,#24361b 0%,#101413 70%);border:1px solid #2f4a22;position:relative;overflow:hidden}
    .chs .board.fx4{animation:chfx 0.6s;box-shadow:0 0 0 3px var(--sky)}.chs .board.fx6{animation:chfx 0.6s;box-shadow:0 0 0 3px var(--lime)}.chs .board.fxW{animation:chfx 0.6s;box-shadow:0 0 0 3px var(--coral)}
    @keyframes chfx{0%{transform:scale(1)}30%{transform:scale(1.03)}100%{transform:scale(1)}}
    .chs .vs{display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:15px;margin-bottom:6px}.chs .vs span{padding:4px 10px;border-radius:999px;background:#0008}
    .chs .need{font-size:84px;font-weight:800;line-height:.95;color:var(--lime);font-variant-numeric:tabular-nums;letter-spacing:-.03em}
    .chs .off{font-size:20px;font-weight:700;margin-top:2px}.chs .meta{display:flex;justify-content:center;gap:8px;margin-top:12px;flex-wrap:wrap}.chs .meta b{background:#0008;border-radius:999px;padding:5px 11px;font-size:13px;font-weight:700;color:var(--soft)}
    .chs .balls{display:flex;flex-wrap:wrap;gap:7px;justify-content:center;margin:14px 0 4px}.chs .balls span{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:14px}
    .chs .pad{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:14px}.chs .pad button{min-height:78px;border:0;border-radius:20px;font-size:30px;font-weight:800;color:var(--ink);background:var(--s2);transition:transform .08s}.chs .pad button:active{transform:scale(.94)}
    .chs .pad button small{display:block;font-size:11px;font-weight:700;opacity:.7;margin-top:2px}
    .chs .pad .b4{background:var(--sky);color:#000}.chs .pad .b6{background:var(--lime);color:#000}.chs .pad .ex{min-height:58px;font-size:17px;background:#3a3216;color:var(--gold)}.chs .pad .out{min-height:58px;font-size:19px;background:var(--coral);color:#000}
    .chs .win{font-size:64px;line-height:1;margin:4px 0}
  </style>`;
  const draw = () => {
    if (!st.on) {
      const q = (h, sub) => `<p class="mpk"></p><h2 class="mpq">${h}</h2><p class="mps">${sub}</p>`;
      const tile = (attr, v, cur, big, small) => `<button type="button" class="chip" ${attr}="${v}" aria-pressed="${v === cur}"><b style="display:block;font-size:26px">${big}</b><small style="display:block">${small}</small></button>`;
      const steps = [
        { key: "need", html: q("What's the chase?", "How many runs does the batter need?") + `<div class="chips tiles">${[4, 6, 8, 10, 12, 15, 20, 24].map((n) => tile("data-chn", n, st.need, n, n <= 6 ? "Tight" : n <= 12 ? "Game on" : "Big hitting")).join("")}</div>` },
        { key: "balls", html: q("Off how many balls?", "Most chases are one or two overs.") + `<div class="chips tiles">${[6, 12, 18, 24].map((n) => tile("data-chb", n, st.balls, n + " balls", n / 6 + " over" + (n > 6 ? "s" : ""))).join("")}</div>
          <p class="mps" style="margin-top:16px">Wickets in hand</p><div class="chips tiles">${[1, 2, 3].map((n) => tile("data-chw", n, st.wk, n, n === 1 ? "Last pair" : "wickets")).join("")}</div>` },
        { key: "field", html: q("Set the field", "Picture it from the bowler's end. Your own field from Bowling plans is used if you've set one.") + `<div class="chips tiles">${SCENARIOS.map((x) => tile("data-chf", x.id, st.sc, `<span style="font-size:17px">${esc(x.name)}</span>`, esc(x.sub))).join("")}</div>
          <p class="muted" style="margin:12px 0 0;font-size:14px" id="chfl">${esc(fieldOf(st.sc).join(" · "))}</p>` },
        { key: "who", html: q("Who's playing?", "First names. Leave blank for Batter and Bowler.") + `<label class="f">🏏 Batter<input id="chbat" maxlength="20" placeholder="First name" value="${esc(st.bat)}"></label><label class="f">🎯 Bowler<input id="chbowl" maxlength="20" placeholder="First name" value="${esc(st.bowl)}"></label>
          <div class="card" style="background:var(--s1);margin-top:12px"><b>📱 Umpire's view</b><p class="soft" style="margin:4px 0 0;font-size:14px">Phone on a tripod where the umpire stands, or the umpire holds it. They tap what each ball would have been in a game.</p></div>` },
      ];
      openSheet(WIZ_CSS + wizHTML("🏏 Nets chase", steps, `<button class="btn" id="chgo" data-wzsave hidden>Start: need ${st.need} off ${st.balls}</button>`).replace(WIZ_CSS, ""));
      const sb = $("sheet-body"), pick = (sel, key, conv = Number) => sb.querySelectorAll(`[${sel}]`).forEach((b) => (b.onclick = () => { st[key] = conv(b.dataset[sel.replace("data-", "").replace(/-./g, (m) => m[1].toUpperCase())]); sb.querySelectorAll(`[${sel}]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $("chgo").textContent = `Start: need ${st.need} off ${st.balls}`; if (key === "sc") $("chfl").textContent = fieldOf(st.sc).join(" · "); }));
      pick("data-chn", "need"); pick("data-chb", "balls"); pick("data-chw", "wk"); pick("data-chf", "sc", String);
      wizWire(steps.map((x) => x.key));
      $("chgo").onclick = () => { st.bat = $("chbat").value.trim(); st.bowl = $("chbowl").value.trim(); st.on = true; st.log = []; draw(); };
      return;
    }
    const t = tally(), done = t.need <= 0 ? "bat" : t.left <= 0 || t.out >= st.wk ? "bowl" : "";
    const bat = st.bat || "Batter", bowl = st.bowl || "Bowler";
    const slot = (b) => b ? `<span style="background:${b.out ? "var(--coral)" : b.x ? "#3a3216" : b.r === 6 ? "var(--lime)" : b.r === 4 ? "var(--sky)" : "var(--s2)"};color:${b.x ? "var(--gold)" : b.out || b.r >= 4 ? "#000" : "var(--ink)"}">${b.out ? "W" : b.x === "wd" ? "wd" : b.x === "nb" ? "nb" : b.r || "•"}</span>` : `<span style="border:2px dashed var(--line)"></span>`;
    const legalLeft = Math.max(0, t.left), slots = st.log.map(slot).join("") + (done ? "" : Array.from({ length: legalLeft }, () => slot(null)).join(""));
    const rr = t.left > 0 && t.need > 0 ? ((t.need / t.left) * 6).toFixed(1) : "";
    openSheet(`${CSS}<div class="chs"><div class="sheet-head" style="margin-bottom:10px"><h2 id="sheet-title" style="font-size:17px;color:var(--mut)">🏏 Nets chase</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div class="board ${st.fx}"><div class="vs"><span>🏏 ${esc(bat)}</span><span style="background:none;color:var(--mut)">v</span><span>🎯 ${esc(bowl)}</span></div>
    ${done ? `<div class="win" aria-hidden="true">${done === "bat" ? "🎉" : "🎯"}</div><h2 style="font-size:30px;margin:6px 0 4px">${esc(done === "bat" ? bat : bowl)} wins!</h2>
      <p class="soft" style="margin:0">${done === "bat" ? `Chased ${st.need} with ${t.left} ball${t.left === 1 ? "" : "s"} to spare.` : t.out >= st.wk ? `Bowled out with ${t.need} still needed.` : `Defended it. ${t.need} run${t.need === 1 ? "" : "s"} short.`}</p>`
      : `<div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.14em;margin-top:6px">NEED</div><div class="need" aria-live="polite">${t.need}</div><div class="off">off ${t.left} ball${t.left === 1 ? "" : "s"}</div>
      <div class="meta"><b>${t.runs} scored</b><b>${st.wk - t.out} wkt${st.wk - t.out === 1 ? "" : "s"} left</b>${rr ? `<b>RRR ${rr}</b>` : ""}<b>${esc((SCENARIOS.find((x) => x.id === st.sc) || {}).name || "")}</b></div>`}
    <div class="balls">${slots}</div></div>
    ${done ? `<div style="display:grid;gap:8px;margin-top:14px"><button class="btn" id="chagain">🔁 Go again</button><button class="btn ghost" id="chswap">⇄ Swap: ${esc(bowl)} bats</button><button class="btn ghost" id="chnew">New chase</button></div>`
    : `<div class="pad"><button data-chr="0">•<small>Dot</small></button><button data-chr="1">1<small>Run</small></button><button data-chr="2">2<small>Runs</small></button><button data-chr="3">3<small>Runs</small></button><button class="b4" data-chr="4">4<small>Four</small></button><button class="b6" data-chr="6">6<small>Six</small></button>
      <button class="ex" data-chr="0" data-chx="wd">Wide</button><button class="ex" data-chr="0" data-chx="nb">No ball</button><button class="out" data-chr="0" data-chx="out">OUT</button></div>
      <button class="link" id="chundo" style="margin-top:12px;display:block;margin-inline:auto" ${st.log.length ? "" : "disabled"}>↶ Undo last ball</button>`}</div>`);
    st.fx = "";
    const sb = $("sheet-body");
    sb.querySelectorAll("[data-chr]").forEach((b) => (b.onclick = () => {
      const x = b.dataset.chx, r = +b.dataset.chr;
      st.log.push(x === "out" ? { r: 0, out: true } : x ? { r: 1, x } : { r });
      st.fx = x === "out" ? "fxW" : r === 6 ? "fx6" : r === 4 ? "fx4" : "";
      if (navigator.vibrate) try { navigator.vibrate(x === "out" ? [60, 40, 60] : r >= 4 ? [30, 30, 30] : 20); } catch (e) {}
      const t2 = tally(), end = t2.need <= 0 ? "bat" : t2.left <= 0 || t2.out >= st.wk ? "bowl" : "";
      if (end) setPref("chases", JSON.stringify([{ need: st.need, balls: st.balls, wk: st.wk, sc: st.sc, bat: st.bat, bowl: st.bowl, won: end, runs: t2.runs, day: today() }, ...chaseHist()].slice(0, 30)));
      draw();
    }));
    if ($("chundo")) $("chundo").onclick = () => { st.log.pop(); draw(); };
    if ($("chagain")) $("chagain").onclick = () => { st.log = []; draw(); };
    if ($("chswap")) $("chswap").onclick = () => { [st.bat, st.bowl] = [st.bowl, st.bat]; st.log = []; draw(); };
    if ($("chnew")) $("chnew").onclick = () => { st.on = false; draw(); };
  };
  draw();
}
// ---------- Bowling plans: pick a match scenario, see the field and where to bowl, drag fielders to set your own ----------
// Field spots for a right-hander, seen from behind the bowler: x < 0 is the off side (bowler's left), y > 0 is behind the batter.
const SPOTS = {
  "Keeper": [0, 0.47], "1st slip": [-0.12, 0.53], "2nd slip": [-0.23, 0.52], "3rd slip": [-0.34, 0.49], "Gully": [-0.46, 0.4],
  "Leg slip": [0.14, 0.53], "Short leg": [0.14, 0.25], "Silly point": [-0.14, 0.25], "Point": [-0.55, 0.15], "Backward point": [-0.5, 0.27],
  "Cover": [-0.52, -0.06], "Extra cover": [-0.4, -0.24], "Mid-off": [-0.3, -0.48], "Mid-on": [0.3, -0.48], "Midwicket": [0.48, -0.08],
  "Square leg": [0.55, 0.16], "Fine leg": [0.45, 0.76], "Short fine leg": [0.22, 0.45], "Third man": [-0.5, 0.78], "Deep point": [-0.93, 0.12],
  "Deep cover": [-0.8, -0.45], "Long off": [-0.33, -0.92], "Long on": [0.33, -0.92], "Deep midwicket": [0.8, -0.45], "Deep square leg": [0.93, 0.14],
};
const SCENARIOS = [
  { id: "new", name: "New ball", sub: "First 6 overs", lengths: ["Good length"], lines: ["Off-stump channel", "On the stumps"],
    field: ["1st slip", "2nd slip", "3rd slip", "Gully", "Point", "Cover", "Mid-off", "Mid-on", "Fine leg"],
    plan: ["Hit a good length in the off-stump channel. Make them play at it.", "Pitch it up a touch if it's swinging. Let the slips do the work.", "Don't waste it short and wide: that's 4 runs and no pressure."] },
  { id: "mid", name: "Middle overs", sub: "Build pressure", lengths: ["Good length", "Back of a length"], lines: ["Off-stump channel", "On the stumps"],
    field: ["1st slip", "Point", "Cover", "Extra cover", "Mid-off", "Mid-on", "Midwicket", "Square leg", "Fine leg"],
    plan: ["Dot balls are wickets. Same spot, over and over: top of off stump.", "Hit back of a length now and then to stop them leaning forward.", "Bowl to your field: the gaps are where they'll score."] },
  { id: "death", name: "Death overs", sub: "Last 4 overs", lengths: ["Yorker", "Full"], lines: ["On the stumps", "Off-stump channel"],
    field: ["Third man", "Deep point", "Deep cover", "Long off", "Long on", "Deep midwicket", "Deep square leg", "Fine leg", "Mid-off"],
    plan: ["Yorker on the stumps is your stock ball. Miss full, never short.", "Change pace: a slower ball every few balls stops them lining you up.", "Wide yorker outside off if they're backing away."] },
  { id: "attack", name: "Batter on the attack", sub: "They're hitting out", lengths: ["Back of a length", "Good length"], lines: ["On the stumps", "Off-stump channel"],
    field: ["1st slip", "Third man", "Deep point", "Cover", "Mid-off", "Mid-on", "Deep midwicket", "Deep square leg", "Fine leg"],
    plan: ["Take the pace off their swing: hard back of a length, into the body or top of off.", "Make them hit to the long side of the ground.", "Stay calm. They'll take risks: that's your wicket chance."] },
  { id: "newbat", name: "New batter in", sub: "First 10 balls", lengths: ["Full", "Good length"], lines: ["On the stumps"],
    field: ["1st slip", "2nd slip", "3rd slip", "Gully", "Short leg", "Point", "Mid-off", "Mid-on", "Fine leg"],
    plan: ["Attack the stumps and pads before they settle. Bowled and LBW are in play.", "Full and straight, with a surprise bouncer to set up the next full one.", "Keep the slips in. Edges come early."] },
  { id: "tail", name: "Tail-ender", sub: "Finish the innings", lengths: ["Yorker", "Full"], lines: ["On the stumps"],
    field: ["1st slip", "2nd slip", "Gully", "Short leg", "Point", "Mid-off", "Mid-on", "Square leg", "Fine leg"],
    plan: ["Full and straight. Tail-enders miss the yorker.", "One short ball to push them back, then go full again.", "Don't get bored: keep it on the stumps, every ball."] },
];
function plansSheet(host) {
  const inline = !!host;
  let sc = pref("planSc", "new"), hand = pref("hawkHand", "right"), sel = null, edit = false;
  const custom = () => { try { return JSON.parse(pref("fields", "{}")) || {}; } catch (x) { return {}; } };
  const W = 340, H = 380, cx = W / 2, cy = H / 2, rx = W / 2 - 8, ry = H / 2 - 8;
  const toPx = ([x, y]) => [cx + x * rx * (hand === "left" ? -1 : 1), cy - y * ry];
  const fromPx = (px, py) => [Math.max(-1, Math.min(1, ((px - cx) / rx) * (hand === "left" ? -1 : 1))), Math.max(-1, Math.min(1, -(py - cy) / ry))];
  const SHORT = { "1st slip": "1st", "2nd slip": "2nd", "3rd slip": "3rd", "Keeper": "WK" };
  const labAt = (x, y) => { const dx = x - cx, dy = y - cy; if (Math.abs(dy) > Math.abs(dx) * 1.6) { const up = (dy < 0) !== (Math.abs(dy) / ry > 0.7); return [x, y + (up ? -15 : 22), "middle"]; } const out = (dx > 0) !== (Math.abs(dx) / rx > 0.6); return [x + (out ? 14 : -14), y + 4, out ? "start" : "end"]; }; // deep fielders: label points inwards so it isn't cut off
  const field = () => { const S0 = SCENARIOS.find((s) => s.id === sc); const c = custom()[sc]; return c && c.length ? c : S0.field.map((n) => ({ n, p: SPOTS[n] })); };
  const fieldSVG = (f) => {
    const off = hand === "left" ? "right" : "left";
    let s = `<svg id="plsvg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;touch-action:none;user-select:none" role="img" aria-label="Field setting">
      <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#1f5a33" stroke="#fff6" stroke-width="2"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${rx * 0.52}" ry="${ry * 0.5}" fill="none" stroke="#fff4" stroke-dasharray="5 5"/>
      <rect x="${cx - 9}" y="${cy - ry * 0.33}" width="18" height="${ry * 0.63}" rx="3" fill="#c9b27c"/>
      <text x="${off === "left" ? 14 : W - 14}" y="22" text-anchor="${off === "left" ? "start" : "end"}" font-size="12" font-weight="800" fill="#fffc">OFF SIDE</text>
      <text x="${off === "left" ? W - 14 : 14}" y="22" text-anchor="${off === "left" ? "end" : "start"}" font-size="12" font-weight="800" fill="#fffc">LEG SIDE</text>
`;
    const lab = labAt;
    const dot = (p, label, col, i) => { const [x, y] = toPx(p), [tx, ty, an] = lab(x, y); return `<g ${i !== undefined ? `data-fi="${i}" style="cursor:grab"` : ""}><circle cx="${x}" cy="${y}" r="${i !== undefined ? 10 : 8}" fill="${col}" stroke="#000" stroke-width="1.5"/><text x="${tx}" y="${ty}" text-anchor="${an}" font-size="11" font-weight="700" fill="#fff" style="paint-order:stroke;stroke:#000a;stroke-width:3px">${esc(SHORT[label] || label)}</text></g>`; };
    s += dot([0, 0.47], "Keeper", "#9fb0a6") + dot([0, -0.36], "You", "#9fb0a6");
    f.forEach((q, i) => (s += dot(q.p, q.n, sel === i ? "#fff" : "#C8F031", i)));
    return s + "</svg>";
  };
  const nearest = ([x, y]) => { let best = "Fielder", bd = 9; for (const [n, p] of Object.entries(SPOTS)) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = n; } } return bd < 0.3 ? best : "Fielder"; };
  const draw = () => {
    const S0 = SCENARIOS.find((s) => s.id === sc), f = field(), isCustom = !!(custom()[sc] || []).length;
    const today0 = (() => { try { const s = JSON.parse(pref("hawkBalls", "null")); return s && s.day === today() ? s.balls : []; } catch (x) { return []; } })();
    const hit = today0.filter((b) => S0.lengths.includes(b.length) && S0.lines.includes(b.line)).length;
    host.innerHTML = `${inline ? "" : `<div class="sheet-head"><h2 id="sheet-title">🎯 Bowling plans</h2><button class="close" data-close aria-label="Close">×</button></div>`}
    <p class="soft" style="margin-top:0">Pick the situation. See the field, where to bowl and how. Drag fielders to set your own.</p>
    <div class="chips" id="plsc" style="margin-bottom:10px">${SCENARIOS.map((s) => `<button type="button" class="chip" aria-pressed="${s.id === sc}" data-v="${s.id}" style="min-height:40px;padding:0 12px;font-size:14px">${esc(s.name)}</button>`).join("")}</div>
    <div class="row2" style="margin-bottom:10px"><button class="btn ${hand === "right" ? "" : "ghost"}" data-plh="right" style="min-height:40px;font-size:14px">Right-hander</button><button class="btn ${hand === "left" ? "" : "ghost"}" data-plh="left" style="min-height:40px;font-size:14px">Left-hander</button></div>
    <div class="card" style="background:var(--s1);padding:10px"><div style="display:flex;justify-content:space-between;align-items:baseline;margin:0 4px 6px"><b>${esc(S0.name)}</b><span class="muted" style="font-size:13px">${esc(S0.sub)}${isCustom ? " · your field" : ""}</span></div>
      <div id="plbox">${fieldSVG(f)}</div>
      <p class="note" id="plhint" style="margin:6px 4px 0">${sel !== null ? `Now tap where <b>${esc(f[sel].n)}</b> should go.` : "Tap a fielder, then tap where to put them. Or drag them."}</p>
      ${isCustom ? `<button class="link" id="plreset" style="margin-top:6px">Reset to the suggested field</button>` : ""}</div>
    <div class="card" style="background:var(--s1)"><h2 style="margin-bottom:6px">Where to bowl</h2>
      <p style="margin:0 0 8px"><b style="color:var(--lime)">${esc(S0.lengths.join(" or "))}</b>, <b style="color:var(--lime)">${esc(S0.lines.join(" or ").toLowerCase())}</b></p>
      ${S0.plan.map((t) => `<p class="soft" style="margin:0 0 6px">• ${esc(t)}</p>`).join("")}
      ${today0.length ? `<p style="margin:10px 0 0;padding-top:10px;border-top:1px solid var(--line)">Today's pitch map: <b style="color:var(--lime)">${hit} of ${today0.length}</b> balls (${Math.round((hit / today0.length) * 100)}%) were on this plan.</p>` : `<p class="note" style="margin:10px 0 0">Bowl some balls with the pitch map and it'll tell you how many hit this plan.</p>`}</div>`;
    $("plsc").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; sc = b.dataset.v; sel = null; setPref("planSc", sc); draw(); };
    host.querySelectorAll("[data-plh]").forEach((b) => (b.onclick = () => { hand = b.dataset.plh; setPref("hawkHand", hand); draw(); }));
    if ($("plreset")) $("plreset").onclick = () => { const c = custom(); delete c[sc]; setPref("fields", JSON.stringify(c)); sel = null; draw(); };
    const svg = $("plsvg"), pt = (ev) => { const r = svg.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H]; };
    const save = (f2) => { const c = custom(); c[sc] = f2; setPref("fields", JSON.stringify(c)); };
    let drag = null, moved = false, dragP = null;
    svg.addEventListener("pointerdown", (ev) => { // grab the nearest fielder to the finger (slips sit close together)
      const [px, py] = pt(ev), r = svg.getBoundingClientRect(), k = W / r.width; let bi = -1, bd = 26 * k;
      field().forEach((q, i) => { const [x, y] = toPx(q.p), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0) { drag = bi; moved = false; dragP = null; try { svg.setPointerCapture(ev.pointerId); } catch (x) {} ev.preventDefault(); }
    });
    svg.addEventListener("pointermove", (ev) => { if (drag === null) return; const p0 = pt(ev); if (!moved && dragP === null) { dragP = 0; } moved = true; const p = fromPx(...pt(ev)); dragP = p; const [x, y] = toPx(p), g = svg.querySelector(`[data-fi="${drag}"]`); if (!g) return; g.querySelectorAll("circle").forEach((c) => { c.setAttribute("cx", x); c.setAttribute("cy", y); }); const t = g.querySelector("text"), [tx, ty, an] = labAt(x, y); t.setAttribute("x", tx); t.setAttribute("y", ty); t.setAttribute("text-anchor", an); });
    svg.addEventListener("pointerup", (ev) => {
      if (drag !== null) { const i = drag; drag = null; if (moved && dragP) { const f2 = field().map((q) => ({ ...q })); f2[i].p = dragP; f2[i].n = nearest(dragP); save(f2); sel = null; draw(); } else { sel = sel === i ? null : i; draw(); } return; }
      if (sel !== null) { const f2 = field().map((q) => ({ ...q })); f2[sel].p = fromPx(...pt(ev)); f2[sel].n = nearest(f2[sel].p); save(f2); sel = null; draw(); }
    });
  };
  if (!inline) { openSheet(""); host = $("sheet-body"); } draw();
}
// DRS from a video: no pitch map needed. Watch the clip back in slow motion, tap where the ball pitched, get the call.
function drsVideoSheet() {
  let hand = pref("hawkHand", "right"), style = pref("hawkStyle", "pace"), spot = null, url = null;
  const pitch = Number(pref("pitch", "20.12")), W = 300, H = 380, LEN = 12, sx = W / 3.4, sy = (H - 40) / LEN, cx = W / 2, top = 24;
  const toPx = (x, y) => [cx + x * sx, top + y * sy], fromPx = (px, py) => [Math.max(-1.7, Math.min(1.7, (px - cx) / sx)), Math.max(0, Math.min(LEN, (py - top) / sy))];
  const pitchSVG = () => {
    const off = hand === "left" ? "right" : "left";
    let s = `<svg id="dvp" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-width:340px;margin:0 auto;touch-action:none;cursor:crosshair" role="img" aria-label="Pitch: tap where the ball pitched">
      <rect x="${cx - 1.52 * sx}" y="${top}" width="${3.04 * sx}" height="${LEN * sy}" rx="6" fill="#c9b27c"/>
      <rect x="${cx - 0.114 * sx}" y="${top}" width="${0.228 * sx}" height="${LEN * sy}" fill="rgba(70,140,255,.25)"/>
      ${[[0, 2], [1.22, 2.5]].map(([y, w]) => `<line x1="${cx - 1.83 * sx}" x2="${cx + 1.83 * sx}" y1="${toPx(0, y)[1]}" y2="${toPx(0, y)[1]}" stroke="#fff" stroke-width="${w}"/>`).join("")}
      ${[-0.114, 0, 0.114].map((o) => `<circle cx="${toPx(o, 0)[0]}" cy="${top}" r="3.5" fill="#f4efe2"/>`).join("")}
      ${[[2, "Yorker"], [5, "Full"], [7, "Good length"], [9, "Back of a length"], [11.5, "Short"]].map(([y, n]) => `<text x="${W - 4}" y="${toPx(0, y)[1]}" text-anchor="end" font-size="10" fill="#0008" font-weight="700">${n}</text>`).join("")}
      <text x="${off === "left" ? 4 : W - 4}" y="14" text-anchor="${off === "left" ? "start" : "end"}" font-size="11" font-weight="800" fill="#9aa59f">OFF</text>
      <text x="${off === "left" ? W - 4 : 4}" y="14" text-anchor="${off === "left" ? "end" : "start"}" font-size="11" font-weight="800" fill="#9aa59f">LEG</text>
      <text x="${cx}" y="${H - 4}" text-anchor="middle" font-size="11" fill="#9aa59f">↑ bowled from this end</text>
      ${spot ? `<circle cx="${toPx(...spot)[0]}" cy="${toPx(...spot)[1]}" r="9" fill="#ff3b2f" stroke="#fff" stroke-width="2.5"/>` : ""}</svg>`;
    return s;
  };
  const draw = () => {
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">🔍 DRS from a video</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft" style="margin-top:0">Got an LBW shout on video? Watch it back in slow motion, then tap where the ball pitched.</p>
    ${url ? `<video id="dvv" src="${url}" playsinline muted controls style="width:100%;border-radius:14px;background:#000;max-height:46vh"></video>
      <div class="chips" id="dvsp" style="margin:8px 0 12px"><button type="button" class="chip" data-v="0.25" aria-pressed="true">¼ speed</button><button type="button" class="chip" data-v="0.5" aria-pressed="false">½ speed</button><button type="button" class="chip" data-v="1" aria-pressed="false">Normal</button></div>`
    : `<label class="btn ghost" style="display:flex;align-items:center;justify-content:center;cursor:pointer;margin-bottom:12px">Choose or film the clip<input id="dvf" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>`}
    <div class="row2" style="margin-bottom:8px"><button class="btn ${hand === "right" ? "" : "ghost"}" data-dvh="right" style="min-height:40px;font-size:14px">Right-hand bat</button><button class="btn ${hand === "left" ? "" : "ghost"}" data-dvh="left" style="min-height:40px;font-size:14px">Left-hand bat</button></div>
    <div class="row2" style="margin-bottom:10px"><button class="btn ${style === "pace" ? "" : "ghost"}" data-dvs="pace" style="min-height:40px;font-size:14px">Pace</button><button class="btn ${style === "spin" ? "" : "ghost"}" data-dvs="spin" style="min-height:40px;font-size:14px">Spin</button></div>
    <div class="card" style="background:var(--s1);padding:10px"><b style="display:block;margin:0 4px 6px">Tap where it pitched</b>${pitchSVG()}</div>
    <button class="btn" id="dvgo" ${spot ? "" : "disabled"}>Review it</button>
    <p class="note" style="margin-top:8px">The video stays on your phone. The call assumes the ball went straight on after pitching and hit the pad in line, so it can't see swing or seam.</p>`;
    if ($("dvf")) $("dvf").onchange = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); draw(); };
    if ($("dvv")) { $("dvv").playbackRate = 0.25; $("dvsp").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; $("dvv").playbackRate = Number(b.dataset.v); $("dvsp").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); }; }
    $("sheet-body").querySelectorAll("[data-dvh]").forEach((b) => (b.onclick = () => { hand = b.dataset.dvh; setPref("hawkHand", hand); spot = null; keepVideo(draw); }));
    $("sheet-body").querySelectorAll("[data-dvs]").forEach((b) => (b.onclick = () => { style = b.dataset.dvs; setPref("hawkStyle", style); keepVideo(draw); }));
    $("dvp").addEventListener("pointerdown", (ev) => { const r = $("dvp").getBoundingClientRect(); spot = fromPx(((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H); const t = $("dvv") ? $("dvv").currentTime : 0; keepVideo(draw, t); });
    $("dvgo").onclick = () => { if (!spot) return; const [x, y] = spot; if ($("dvv")) $("dvv").pause(); drsReview({ x, y }, style, pitch, hand); };
  };
  // Redraw without losing the clip's place.
  const keepVideo = (fn, t) => { const v = $("dvv"), at = t !== undefined ? t : v ? v.currentTime : 0, rate = v ? v.playbackRate : 0.25; fn(); const v2 = $("dvv"); if (v2) { v2.addEventListener("loadedmetadata", () => { v2.currentTime = at; v2.playbackRate = rate; }, { once: true }); } };
  openSheet(""); draw();
}
// DRS-style review of an LBW shout: ball tracking from where it pitched, then the three checks and the call.
function drsReview(ball, style, pitch, hand) {
  const r = HAWK.drs(ball, style, pitch, hand);
  const ov = document.createElement("div");
  ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "DRS review");
  ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:#05080a;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:max(14px,env(safe-area-inset-top)) 14px 14px;overflow:auto";
  ov.innerHTML = `<div style="width:100%;max-width:520px;display:flex;justify-content:space-between;align-items:center"><b style="letter-spacing:.2em;font-size:13px;color:#9fb0a6">DECISION REVIEW</b><button class="close" id="drsx" aria-label="Close">×</button></div>
    <canvas id="drsc" style="width:100%;max-width:520px;aspect-ratio:4/3;border-radius:16px;margin-top:8px"></canvas>
    <div id="drsrows" style="width:100%;max-width:520px;display:grid;gap:8px;margin-top:12px"></div>
    <div id="drsv" aria-live="assertive" style="margin-top:14px;font-size:44px;font-weight:900;letter-spacing:.04em;opacity:0;transition:opacity .4s,transform .4s;transform:scale(.8)"></div>
    <p class="note" style="max-width:520px;text-align:center;margin-top:10px">An estimate from where the ball pitched. It assumes the ball went straight on and hit the pad in line with that, so it can't see swing, seam or spin after the bounce.</p>`;
  document.body.appendChild(ov);
  let raf = 0; const close = () => { cancelAnimationFrame(raf); ov.remove(); };
  $("drsx").onclick = close;
  const cv = $("drsc"), dpr = window.devicePixelRatio || 1, Wd = cv.clientWidth, Hd = cv.clientHeight; cv.width = Wd * dpr; cv.height = Hd * dpr;
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const L = pitch, camY = Math.min(L - 4, 10.5), camH = 2.4, F = Wd * 1.25, hor = Hd * 0.08; // broadcast-style: high, behind the bowler, looking at the batter's end
  const P = (X, Y, Z) => { const d = Math.max(0.6, camY - Y); return [Wd / 2 + (F * X) / d, hor + (F * (camH - Z)) / d]; };
  const vis = (p) => camY - p[1] > 1.4;
  const relX = (hand === "left" ? -1 : 1) * 0.3, rel = [relX, L - 1.4, 2.05], bnc = [ball.x, r.y, 0], stp = [ball.x, 0, r.h];
  const at = (u) => { // ball position along the path, u 0..1 (bounce at 0.62)
    if (u <= 0.62) { const k = u / 0.62; return [rel[0] + (bnc[0] - rel[0]) * k, rel[1] + (bnc[1] - rel[1]) * k, rel[2] * (1 - k) * (1 - 0.15 * k)]; }
    const k = (u - 0.62) / 0.38; return [bnc[0] + (stp[0] - bnc[0]) * k, bnc[1] + (stp[1] - bnc[1]) * k, stp[2] * Math.sin((k * Math.PI) / 2)];
  };
  const col = { "In line": "#46D17A", "Hitting": "#46D17A", "Umpire's call": "#F5C451" };
  const scene = (u) => {
    const sky = g.createLinearGradient(0, 0, 0, Hd); sky.addColorStop(0, "#0b1a12"); sky.addColorStop(1, "#13301f"); g.fillStyle = sky; g.fillRect(0, 0, Wd, Hd);
    const poly = (pts, f) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(...p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fillStyle = f; g.fill(); };
    poly([[-1.55, -1.5, 0], [1.55, -1.5, 0], [1.55, camY - 1.4, 0], [-1.55, camY - 1.4, 0]], "#b39c6e");
    // the stumps-wide corridor, like the broadcast
    poly([[-0.114, 0, 0], [0.114, 0, 0], [0.114, camY - 1.4, 0], [-0.114, camY - 1.4, 0]], "rgba(70,140,255,.28)");
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2;
    for (const yy of [1.22]) { const [a1, b1] = P(-1.83, yy, 0), [a2, b2] = P(1.83, yy, 0); g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); }
    for (const sx of [-0.114, 0, 0.114]) { const [x1, y1] = P(sx, 0, 0), [, y2] = P(sx, 0, 0.711); g.strokeStyle = "#f4efe2"; g.lineWidth = Math.max(2, Wd / 140); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1, y2); g.stroke(); }
    // path so far
    const N = 60; g.lineCap = "round";
    for (let i = 1; i <= N * u; i++) { const p0 = at((i - 1) / N), p1 = at(i / N); if (!vis(p0) || !vis(p1)) continue; const [x1, y1] = P(...p0), [x2, y2] = P(...p1); g.strokeStyle = i / N > 0.62 ? "rgba(70,140,255,.95)" : "rgba(255,80,60,.95)"; g.lineWidth = Math.max(2.5, Math.min(9, (F * 0.06) / (camY - p1[1]))); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    if (u > 0.62) { const [bx, by] = P(...bnc); g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.ellipse(bx, by, 9, 4, 0, 0, 7); g.fill(); }
    if (vis(at(u))) { const [x, y] = P(...at(u)), rad = Math.max(3.5, Math.min(10, (F * 0.036) / (camY - at(u)[1]))); g.fillStyle = "#ff3b2f"; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
    if (u >= 1) { // the stumps close-up
      const bw = Wd * 0.3, bh = bw * 1.05, ox = Wd - bw - 10, oy = Hd - bh - 10, s = bh / 1.0; g.fillStyle = "rgba(0,0,0,.7)"; g.fillRect(ox, oy, bw, bh);
      const cx = ox + bw / 2, base = oy + bh - 10; g.fillStyle = "#f4efe2"; for (const sx of [-0.114, 0, 0.114]) g.fillRect(cx + sx * s - 3, base - 0.711 * s, 6, 0.711 * s);
      g.fillStyle = "#f4efe2"; g.fillRect(cx - 0.13 * s, base - 0.711 * s - 4, 0.26 * s, 4);
      const bxw = (hand === "left" ? -1 : 1) * 0 + ball.x; g.fillStyle = r.wickets === "Missing" ? "rgba(255,80,60,.85)" : r.wickets === "Hitting" ? "rgba(70,209,122,.85)" : "rgba(245,196,81,.9)";
      g.beginPath(); g.arc(cx + bxw * s, base - r.h * s, 0.036 * s * 1.6, 0, 7); g.fill();
    }
  };
  const t0 = performance.now(), dur = 1700;
  const rows = [["PITCHING", r.pitching], ["IMPACT", r.impact], ["WICKETS", r.wickets]];
  const frame = (now) => {
    if (!ov.isConnected) return;
    const u = Math.min(1, (now - t0) / dur); scene(u);
    const box = $("drsrows");
    rows.forEach(([k, v], i) => { if (now - t0 > dur + i * 600 && !box.children[i]) { const c = col[v] || "#FF5A4A"; box.insertAdjacentHTML("beforeend", `<div style="display:flex;justify-content:space-between;align-items:center;border-radius:12px;padding:12px 14px;background:${c}22;border:2px solid ${c}"><b style="letter-spacing:.14em;font-size:14px">${k}</b><b style="color:${c};font-size:18px">${esc(v.toUpperCase())}</b></div>`); try { navigator.vibrate && navigator.vibrate(40); } catch (x) {} } });
    if (now - t0 > dur + rows.length * 600 + 300) { const el = $("drsv"); if (el && el.style.opacity !== "1") { el.textContent = r.verdict; el.style.fontSize = r.verdict.length > 8 ? "32px" : "44px"; el.style.color = r.verdict === "OUT" ? "#FF5A4A" : r.verdict === "NOT OUT" ? "#46D17A" : "#F5C451"; el.style.opacity = "1"; el.style.transform = "scale(1)"; try { navigator.vibrate && navigator.vibrate(r.verdict === "OUT" ? [80, 60, 200] : 120); } catch (x) {} } return; }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
// Pitch-map speeds are rough (the camera is behind the bowler). Hide any that can't be right rather than show a silly number.
function saneKmh(k, others = []) {
  k = num(k); if (!k) return undefined;
  const pb = num(S.profile && S.profile.speed_pb), cap = pb ? pb + 10 : 125;
  if (k < 55 || k > cap) return undefined;
  const o = others.filter(Boolean); if (o.length >= 3) { const m = o.slice().sort((x, y) => x - y)[Math.floor(o.length / 2)]; if (k > m * 1.18) return undefined; }
  return k;
}
async function hawkSheet() {
  if (!window.HAWK) return toast("Pitch map is still loading. Try again in a sec.");
  if (S.isAdmin === undefined) S.isAdmin = await Store.unlimited().catch(() => false);
  if (!hasFull() && Math.max(num(S.profile.pitch_used) || 0, devUsed("pitch")) >= FREE_MAPS) return premiumSheet("The live pitch map is part of Premium.");
  let pitch = Number(pref("pitch", "20.12")), style = pref("hawkStyle", "pace"), hand = pref("hawkHand", "right");
  let balls = []; try { const saved = JSON.parse(pref("hawkBalls", "null")); if (saved && saved.day === today()) balls = saved.balls; } catch (x) {}
  const PITCHES = [[20.12, "Full pitch (22 yards)"], [19, "19 m"], [18, "18 m (U13s)"], [17, "17 m"], [16, "16 m (U10 to U12)"]];
  const chip = (id, val, cur, label) => `<button class="btn ${val === cur ? "" : "ghost"}" data-${id}="${val}" aria-pressed="${val === cur}" style="flex:1;min-height:44px;font-size:15px">${label}</button>`;
  const intro = () => {
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Pitch map</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft" style="margin-top:0">Hawk-Eye for your nets. See exactly where every ball pitched: yorker, full, good length or short, and on the stumps or wide.</p>
    ${hasFull() ? "" : `<p class="note" style="margin:0 0 12px">Your free pitch map. It counts once you add your first ball.</p>`}
    <div class="card" style="background:var(--s1)"><h2>How to film</h2>
    <p class="soft" style="margin:0 0 6px">• Put the phone on a tripod <b>where the umpire stands</b>, behind the bowler's stumps, as high as you can.</p>
    <p class="soft" style="margin:0 0 6px">• Get the <b>whole pitch</b> and both creases in shot. Don't move the phone.</p>
    <p class="soft" style="margin:0">• Film a whole over in one clip. Tap the 4 crease corners once, then the AI finds every ball, where it bounced and roughly how fast it was. Slo-mo works best.</p></div>
    <label class="f">Pitch length<select id="hkp">${PITCHES.map(([v, l]) => `<option value="${v}" ${v === pitch ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="f"><span>Bowling</span><div style="display:flex;gap:8px">${chip("hs", "pace", style, "Pace")}${chip("hs", "spin", style, "Spin")}</div></div>
    <div class="f"><span>Batter</span><div style="display:flex;gap:8px">${chip("hh", "right", hand, "Right-handed")}${chip("hh", "left", hand, "Left-handed")}</div></div>
    <button class="btn ghost" data-act="plans" style="margin-bottom:8px">🎯 Bowling plans and fields</button>
    <button class="btn" id="hklive" style="margin-bottom:8px">📡 Live mode: stats after every ball</button>
    <label class="btn ghost" style="display:flex;align-items:center;justify-content:center;cursor:pointer">Use a video I've filmed<input id="hkf" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>
    ${balls.length ? `<div class="card" style="background:var(--s1);margin-top:10px"><p class="soft" style="margin:0 0 8px">Today's map already has <b>${balls.length} ball${balls.length === 1 ? "" : "s"}</b> from earlier. New balls get added to it.</p>
      <div class="row2"><button class="btn ghost" id="hkres" style="min-height:44px">See today's map</button><button class="btn ghost" id="hkfresh" style="min-height:44px">Start fresh</button></div></div>` : ""}
    <p class="note" style="margin-top:12px">Your video stays on this phone.</p>`;
    $("hkp").onchange = () => { pitch = Number($("hkp").value); setPref("pitch", String(pitch)); };
    $("sheet-body").querySelectorAll("[data-hs]").forEach((b) => (b.onclick = () => { style = b.dataset.hs; setPref("hawkStyle", style); intro(); }));
    $("sheet-body").querySelectorAll("[data-hh]").forEach((b) => (b.onclick = () => { hand = b.dataset.hh; setPref("hawkHand", hand); intro(); }));
    if ($("hkres")) $("hkres").onclick = results;
    if ($("hkfresh")) $("hkfresh").onclick = () => { balls = []; keep(); toast("Cleared. Fresh map."); intro(); };
    $("hkf").onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) marker(f); };
    $("hklive").onclick = () => live();
  };
  // ---------- live mode: phone on a tripod at the umpire's spot, stats pop up after every ball ----------
  // No tapping: line the phone up so the pitch outline on screen sits on the creases.
  const GUIDE = [[0.455, 0.3], [0.545, 0.3], [0.75, 0.84], [0.25, 0.84]]; // far-left, far-right, near-right, near-left (share of the picture)
  const live = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast("Live mode needs camera access, which this browser doesn't allow.");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, frameRate: { ideal: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
    catch (x) { return toast("Couldn't open the camera. Allow camera access for Crease in Settings and try again."); }
    let lock = null; try { lock = await navigator.wakeLock.request("screen"); } catch (x) {}
    let running = false, cal = null, roi = null, buf = [], lastT = -9, timer = null, frameCb = null, startN = balls.length, counted = false;
    const stop = () => { running = false; clearInterval(timer); try { stream.getTracks().forEach((t) => t.stop()); } catch (x) {} try { lock && lock.release(); } catch (x) {} S.liveStop = null; };
    S.liveStop = stop;
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Live pitch map</h2><button class="close" id="lvclose" aria-label="Close">×</button></div>
    <div id="lvwrap" style="position:relative;border-radius:16px;overflow:hidden;background:#000">
      <video id="lvv" playsinline muted autoplay style="display:block;width:100%;max-height:62vh;object-fit:contain"></video>
      <canvas id="lvc" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas>
      <div id="lvpop" aria-live="assertive" style="position:absolute;left:10px;right:10px;top:10px;display:none;border-radius:16px;padding:12px 14px;background:rgba(0,0,0,.82);border:2px solid var(--lime);text-align:center"></div>
      <div id="lvcount" style="position:absolute;right:10px;bottom:10px;background:rgba(0,0,0,.7);border-radius:999px;padding:6px 12px;font-weight:800;font-size:14px;display:none"></div></div>
    ${nudgeHtml("lvnudge")}
    <p class="soft" id="lvst" style="text-align:center;margin:10px 0" aria-live="polite">Put the phone on a tripod where the umpire stands. <b style="color:var(--lime)">Drag the outline onto the pitch</b> (the corners, or the top and bottom lines), or move the phone until it fits: the top line on the batter's crease, the bottom line on the bowler's crease.</p>
    <div class="row2" id="lvfit" style="margin-bottom:8px"><button class="btn ghost" id="lvtap" style="min-height:44px;font-size:15px">👆 Tap the 4 corners</button><button class="btn ghost" id="lvreset" style="min-height:44px;font-size:15px">↺ Reset outline</button></div>
    <button class="btn" id="lvgo">Lined up: start</button>
    <button class="btn ghost" id="lvmark" style="margin-top:8px" hidden>✋ Missed one? Tap where it pitched</button>
    <button class="btn ghost" id="lvdone" style="margin-top:8px">Finish and see my map</button>
    <p class="note" style="margin-top:10px">Keep the phone still and the screen on. Nothing is recorded or uploaded: Crease only looks for the ball.</p>`;
    const v = $("lvv"), cv = $("lvc"); v.srcObject = stream; try { await v.play(); } catch (x) {}
    const box = () => { const r = v.getBoundingClientRect(), vw = v.videoWidth || 1, vh = v.videoHeight || 1, k = Math.min(r.width / vw, r.height / vh); return { r, k, ox: (r.width - vw * k) / 2, oy: (r.height - vh * k) / 2, vw, vh }; };
    // The outline can be dragged to fit the pitch: grab a corner, or the top or bottom line. Remembered on this phone.
    let gd = GUIDE.map((p) => p.slice()); try { const s = JSON.parse(pref("liveguide2", "null")); if (Array.isArray(s) && s.length === 4 && s.every((p) => p.length === 2 && p.every((n) => n >= 0 && n <= 1))) gd = s; } catch (x) {}
    const guidePx = () => { const vw = v.videoWidth || 1, vh = v.videoHeight || 1; return gd.map(([x, y]) => [x * vw, y * vh]); };
    const drawGuide = () => {
      const b = box(), dpr = window.devicePixelRatio || 1; cv.width = b.r.width * dpr; cv.height = b.r.height * dpr;
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, b.r.width, b.r.height);
      const P = ([x, y]) => [b.ox + x * b.k, b.oy + y * b.k], q = guidePx().map(P);
      g.strokeStyle = running ? "rgba(200,240,49,.55)" : "#C8F031"; g.lineWidth = running ? 2 : 3; g.setLineDash(running ? [6, 6] : []);
      g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); g.setLineDash([]);
      if (!running) {
        g.fillStyle = "#C8F031"; g.strokeStyle = "#000"; g.lineWidth = 2;
        for (const [x, y] of q) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.stroke(); }
        for (const [i, j] of [[0, 1], [3, 2]]) { const mx = (q[i][0] + q[j][0]) / 2, my = (q[i][1] + q[j][1]) / 2; g.beginPath(); g.roundRect ? g.roundRect(mx - 22, my - 8, 44, 16, 8) : g.rect(mx - 22, my - 8, 44, 16); g.fill(); g.stroke(); g.fillStyle = "#000"; g.fillRect(mx - 10, my - 1, 20, 2); g.fillStyle = "#C8F031"; }
      }
      const c = HAWK.calibrate(guidePx(), pitch);
      let lastLab = -99;
      if (c) for (const [name, a0, , col] of HAWK.zones(style, pitch)) { const y = a0 - 1.22, D = pitch - 2.44; if (y <= 0 || y >= D) continue; const [x1, y1] = P(HAWK.apply(c.toImage, -1.32, y)), [x2, y2] = P(HAWK.apply(c.toImage, 1.32, y)); g.strokeStyle = col; g.globalAlpha = 0.7; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.globalAlpha = 1; if (Math.abs(y2 - lastLab) >= 13) { g.fillStyle = col; g.font = "700 11px system-ui"; g.fillText(name, x2 + 4, y2 + 4); lastLab = y2; } }
    };
    v.addEventListener("loadedmetadata", drawGuide); addEventListener("resize", drawGuide); setTimeout(drawGuide, 600);
    const toTop = () => { try { $("lvwrap").scrollIntoView({ block: "start" }); } catch (x) {} }; toTop(); setTimeout(toTop, 300);
    // Dragging the outline (before starting only).
    cv.style.pointerEvents = "auto"; cv.style.touchAction = "none";
    let drag = null;
    const toPic = (ev) => { const b = box(), r = cv.getBoundingClientRect(); return [(ev.clientX - r.left - b.ox) / (b.vw * b.k), (ev.clientY - r.top - b.oy) / (b.vh * b.k)]; };
    // Tap mode: tap the 4 corners where the return creases meet the popping creases, far end first.
    let taps = null;
    const TAPMSG = ["Tap the <b>far crease, left end</b> (batter's end)", "Tap the <b>far crease, right end</b>", "Tap the <b>near crease, right end</b> (your end)", "Tap the <b>near crease, left end</b>"];
    const saveGd = () => setPref("liveguide2", JSON.stringify(gd.map((p) => p.map((n) => +n.toFixed(4)))));
    $("lvtap").onclick = () => { taps = []; $("lvst").innerHTML = `👆 ${TAPMSG[0]}. Use the spot where the side line (return crease) crosses it.`; $("lvtap").textContent = "Tapping… (1 of 4)"; };
    $("lvreset").onclick = () => { taps = null; gd = GUIDE.map((p) => p.slice()); saveGd(); drawGuide(); $("lvtap").textContent = "👆 Tap the 4 corners"; };
    cv.addEventListener("pointerdown", (ev) => {
      if (running) return;
      if (taps) {
        const [px, py] = toPic(ev); if (px < 0 || px > 1 || py < 0 || py > 1) return;
        taps.push([px, py]); ev.preventDefault(); try { navigator.vibrate && navigator.vibrate(30); } catch (x) {}
        if (taps.length < 4) { $("lvst").innerHTML = `👆 ${TAPMSG[taps.length]}.`; $("lvtap").textContent = `Tapping… (${taps.length + 1} of 4)`; const g = cv.getContext("2d"), b = box(), dpr = window.devicePixelRatio || 1; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#C8F031"; for (const [x, y] of taps) { g.beginPath(); g.arc(b.ox + x * b.vw * b.k, b.oy + y * b.vh * b.k, 8, 0, 7); g.fill(); } return; }
        const t = taps; taps = null;
        if (!(t[0][1] < t[3][1] && t[1][1] < t[2][1]) || Math.hypot(t[1][0] - t[0][0], t[1][1] - t[0][1]) >= Math.hypot(t[2][0] - t[3][0], t[2][1] - t[3][1])) { $("lvst").innerHTML = "That didn't look right: the far crease should be higher up and narrower. Tap <b>👆 Tap the 4 corners</b> to try again."; $("lvtap").textContent = "👆 Tap the 4 corners"; drawGuide(); return; }
        gd = t; saveGd(); drawGuide(); $("lvtap").textContent = "👆 Tap the 4 corners";
        $("lvst").innerHTML = "Outline set. Check it sits on the creases, then tap <b>Lined up: start</b>. You can still drag a corner to fine-tune it.";
        return;
      }
      const b = box(), [px, py] = toPic(ev), sx = b.vw * b.k, sy = b.vh * b.k;
      const d = (x, y) => Math.hypot((x - px) * sx, (y - py) * sy);
      let best = null, bd = 64;
      gd.forEach(([x, y], i) => { const dd = d(x, y); if (dd < bd) { bd = dd; best = { corners: [i] }; } });
      for (const [i, j] of [[0, 1], [3, 2]]) { const dd = d((gd[i][0] + gd[j][0]) / 2, (gd[i][1] + gd[j][1]) / 2); if (dd < bd) { bd = dd; best = { corners: [i, j], edge: true }; } }
      if (!best) return;
      drag = { ...best, x: px, y: py, start: gd.map((p) => p.slice()) }; try { cv.setPointerCapture(ev.pointerId); } catch (x) {} ev.preventDefault();
    });
    cv.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      const [px, py] = toPic(ev), dx = px - drag.x, dy = py - drag.y, cl = (n) => Math.max(0, Math.min(1, n));
      for (const i of drag.corners) gd[i] = [cl(drag.start[i][0] + (drag.edge ? 0 : dx)), cl(drag.start[i][1] + dy)];
      if (gd[0][1] > gd[3][1] - 0.08) { gd[0][1] = gd[1][1] = Math.min(gd[0][1], gd[3][1] - 0.08); } // keep the far end above the near end
      drawGuide();
    });
    wireNudge("lvnudge", () => gd, 0.006, 0.006, 1, 1, (p) => { gd = p; drawGuide(); setPref("liveguide2", JSON.stringify(gd.map((q) => q.map((n) => +n.toFixed(4))))); });
    $("lvwrap").style.touchAction = "none"; noScroll($("lvwrap"), () => !running);
    const endDrag = () => { if (!drag) return; drag = null; setPref("liveguide2", JSON.stringify(gd.map((p) => p.map((n) => +n.toFixed(4))))); };
    cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
    const pop = (b) => {
      const el = $("lvpop"); if (!el) return;
      el.style.borderColor = b.color; el.innerHTML = `<div style="font-size:26px;font-weight:850;color:${b.color};letter-spacing:-.02em">${esc(b.length)}</div><div style="font-size:16px;font-weight:700">${esc(b.line)}${b.kmh ? ` · <span style="color:var(--coral)">about ${b.kmh} km/h</span>` : ""}</div>
        <div style="display:flex;gap:8px;justify-content:center;margin-top:8px"><button id="lvdrs" ${onPro() ? "hidden" : ""} style="${onPro() ? "display:none;" : ""}min-height:40px;padding:0 14px;border-radius:20px;border:0;background:#C8F031;color:#000;font-weight:800;pointer-events:auto">🔍 LBW? Review</button><button id="lvnot" style="min-height:40px;padding:0 14px;border-radius:20px;border:1px solid #fff5;background:rgba(0,0,0,.4);color:#fff;font-weight:700;pointer-events:auto">✕ Not a ball</button></div>`;
      el.style.pointerEvents = "auto";
      $("lvdrs").onclick = (ev) => { ev.stopPropagation(); clearTimeout(pop.t); el.style.display = "none"; drsReview(b, style, pitch, hand); };
      $("lvnot").onclick = (ev) => { ev.stopPropagation(); const k = balls.lastIndexOf(b); if (k >= 0) { balls.splice(k, 1); keep(); } el.style.display = "none"; const n = balls.length - startN; $("lvcount").textContent = `${n} ball${n === 1 ? "" : "s"}`; toast("Removed"); };
      el.style.display = "block"; clearTimeout(pop.t); pop.t = setTimeout(() => { if ($("lvpop")) $("lvpop").style.display = "none"; }, 6000);
      const n = balls.length - startN; $("lvcount").style.display = "block"; $("lvcount").textContent = `${n} ball${n === 1 ? "" : "s"}`;
      try { navigator.vibrate && navigator.vibrate(60); } catch (x) {}
    };
    let lastGrab = -1;
    const grab = (t) => {
      if (!running || !roi) return;
      if (t - lastGrab < 1 / 32) return; lastGrab = t; // about 30 sharp frames a second keeps older phones keeping up
      const { c, g, x0, y0, x1, y1, w, h } = roi;
      g.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data, gr = new Uint8Array(w * h);
      for (let k = 0, j = 0; k < gr.length; k++, j += 4) gr[k] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
      buf.push({ t, g: gr }); while (buf.length && t - buf[0].t > 2.6) buf.shift();
    };
    const loop = () => {
      if (!running) return;
      if ("requestVideoFrameCallback" in v) v.requestVideoFrameCallback((now, m) => { grab(m.mediaTime || now / 1000); loop(); });
      else requestAnimationFrame((now) => { grab(now / 1000); loop(); });
    };
    const check = () => {
      if (!running || buf.length < 12) return;
      const now = buf[buf.length - 1].t;
      let found = []; try { found = HAWK.findBalls(buf, roi.w, roi.h, { sx: 1 / roi.sc, sy: 1 / roi.sc, ox: roi.x0, oy: roi.y0 }, cal, style, hand, { strict: true }); } catch (x) { return; }
      for (const b of found) {
        if (b.t <= lastT + 6 || b.t > now - 0.35) continue; // nobody bowls two balls within 6 seconds // already counted, or the ball may still be travelling
        lastT = b.t;
        const ball = { x: b.x, y: b.y, length: b.length, line: b.line, color: b.color, kmh: saneKmh(b.kmh, balls.map((q) => q.kmh)), auto: true };
        balls.push(ball); keep(); pop(ball);
        if (!hasFull() && !counted) { counted = true; devUse("pitch"); const n = (num(S.profile.pitch_used) || 0) + 1; S.profile.pitch_used = n; Store.countPitch(S.user.id, n).catch(() => {}); }
      }
    };
    $("lvgo").onclick = () => {
      if (!v.videoWidth) return toast("Camera's still starting. Try again in a sec.");
      const taps = guidePx(); cal = HAWK.calibrate(taps, pitch); if (!cal) return toast("Couldn't set up. Try again.");
      const D = pitch - 2.44, pts = [[-2.2, -1.6], [2.2, -1.6], [2.2, D + 0.6], [-2.2, D + 0.6]].map(([x, y]) => HAWK.apply(cal.toImage, x, y));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), VW = v.videoWidth, VH = v.videoHeight;
      let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const padX = (x1 - x0) * 0.15, padY = (y1 - y0) * 0.45;
      x0 = Math.max(0, x0 - padX); x1 = Math.min(VW, x1 + padX); y0 = Math.max(0, y0 - padY); y1 = Math.min(VH, y1 + (y1 - y0) * 0.05);
      const sc = Math.min(1, 480 / Math.max(1, x1 - x0), 576 / Math.max(1, y1 - y0)), w = Math.max(8, Math.round((x1 - x0) * sc)), h = Math.max(8, Math.round((y1 - y0) * sc));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      roi = { c, g: c.getContext("2d", { willReadFrequently: true }), x0, y0, x1, y1, w, h, sc };
      running = true; buf = []; lastT = -9; drawGuide(); loop(); timer = setInterval(check, 900);
      if ($("lvmark")) $("lvmark").hidden = false;
      cv.style.pointerEvents = "none"; if ($("lvnudge")) $("lvnudge").hidden = true; if ($("lvfit")) $("lvfit").hidden = true; $("lvwrap").style.touchAction = ""; $("lvst").innerHTML = "Watching for balls… Bowl away. Each ball's length, line and speed will pop up here.";
      $("lvgo").textContent = "Watching…"; $("lvgo").disabled = true;
    };
    // Manual backup: tap the spot on the pitch where the ball landed.
    let marking = false;
    $("lvmark").onclick = () => {
      marking = !marking; cv.style.pointerEvents = marking ? "auto" : "none";
      $("lvmark").textContent = marking ? "Tap the pitch where it bounced (or tap here to cancel)" : "✋ Missed one? Tap where it pitched";
      if (marking) try { $("lvwrap").scrollIntoView({ block: "start" }); } catch (x) {}
    };
    cv.addEventListener("click", (ev) => {
      if (!marking || !cal) return;
      const b = box(), rc = cv.getBoundingClientRect(), x = (ev.clientX - rc.left - b.ox) / b.k, y = (ev.clientY - rc.top - b.oy) / b.k;
      const r = HAWK.classify(cal, x, y, style, hand);
      if (r.y < -0.5 || r.y > pitch + 1 || Math.abs(r.x) > 3) return toast("That's off the pitch. Tap where the ball bounced.");
      balls.push({ x: +r.x.toFixed(3), y: +r.y.toFixed(3), length: r.length, line: r.line, color: r.color }); keep();
      const n = balls.length - startN; $("lvcount").textContent = `${n} ball${n === 1 ? "" : "s"}`; $("lvcount").style.display = "block";
      toast(`Added: ${r.length}, ${r.line.toLowerCase()}`); $("lvmark").click();
    });
    $("lvdone").onclick = () => { stop(); removeEventListener("resize", drawGuide); results(); };
    $("lvclose").onclick = () => { stop(); removeEventListener("resize", drawGuide); closeSheet(); };
  };
  const keep = () => setPref("hawkBalls", JSON.stringify({ day: today(), balls }));
  const CORNERS = ["far crease, LEFT corner", "far crease, RIGHT corner", "near crease, RIGHT corner", "near crease, LEFT corner"];
  const marker = (file) => {
    const url = URL.createObjectURL(file);
    let taps = [], cal = null, pend = null, counted = false;
    try { const c = JSON.parse(pref("hawkCal", "null")); if (c && c.L === pitch) taps = c.taps; } catch (x) {}
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Pitch map</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div id="hkwrap" style="position:relative;border-radius:16px;overflow:hidden;background:#111;touch-action:manipulation">
      <video id="hkv" src="${url}" playsinline muted preload="auto" style="display:block;width:100%;max-height:58vh;object-fit:contain"></video>
      <canvas id="hkc" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none"></canvas></div>
    <input id="hkr" type="range" min="0" max="1000" value="0" aria-label="Scrub through the video" style="width:100%;margin:8px 0 6px;min-height:36px;padding:0;background:none;border:0">
    <div style="display:flex;gap:8px;justify-content:center;margin-bottom:10px">
      <button class="btn ghost" style="width:auto" data-hstep="-5" aria-label="Back 5 frames">«</button><button class="btn ghost" style="width:auto" data-hstep="-1" aria-label="Back 1 frame">‹ frame</button>
      <button class="btn ghost" style="width:auto" data-hstep="1" aria-label="Forward 1 frame">frame ›</button><button class="btn ghost" style="width:auto" data-hstep="5" aria-label="Forward 5 frames">»</button></div>
    <p class="soft" id="hkst" style="text-align:center;margin:6px 0 10px" aria-live="polite"></p>
    <div id="hkbtns"></div>`;
    const v = $("hkv"), cv = $("hkc"), sl = $("hkr"), FR = 1 / 30;
    v.load(); v.addEventListener("loadedmetadata", () => { sl.max = String(Math.round(v.duration * 1000)); try { v.play().then(() => v.pause()).catch(() => {}); } catch (x) {} draw(); });
    sl.oninput = () => { v.pause(); v.currentTime = Number(sl.value) / 1000; };
    v.addEventListener("seeked", () => { sl.value = String(Math.round(v.currentTime * 1000)); });
    $("sheet-body").querySelectorAll("[data-hstep]").forEach((b) => (b.onclick = () => { v.pause(); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + Number(b.dataset.hstep) * FR)); }));
    // Where the picture actually sits inside the video box (it may have black bars).
    const box = () => { const r = v.getBoundingClientRect(), vw = v.videoWidth || 1, vh = v.videoHeight || 1, k = Math.min(r.width / vw, r.height / vh); return { r, k, ox: (r.width - vw * k) / 2, oy: (r.height - vh * k) / 2 }; };
    const toVid = (cx, cy) => { const b = box(); return [(cx - b.r.left - b.ox) / b.k, (cy - b.r.top - b.oy) / b.k]; };
    const draw = () => {
      const b = box(), dpr = window.devicePixelRatio || 1; cv.width = b.r.width * dpr; cv.height = b.r.height * dpr;
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, b.r.width, b.r.height);
      const P = (x, y) => [b.ox + x * b.k, b.oy + y * b.k];
      if (cal) {
        const W2I = (x, y) => { const [a, c] = HAWK.apply(cal.toImage, x, y); return P(a, c); };
        const line = (x1, y1, x2, y2, col, w) => { const [a, c] = W2I(x1, y1), [d, e] = W2I(x2, y2); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a, c); g.lineTo(d, e); g.stroke(); };
        const D = pitch - 2.44;
        for (const [name, a, z, col] of HAWK.zones(style, pitch)) { const y = a - 1.22; if (y > 0 && y < D) { line(-1.5, y, 1.5, y, col, 2); const [tx, ty] = W2I(1.55, y); g.fillStyle = col; g.font = "700 11px system-ui"; g.fillText(name, tx + 2, ty - 2); } }
        line(-0.15, -1.22, -0.15, D, "rgba(255,255,255,.35)", 1); line(0.15, -1.22, 0.15, D, "rgba(255,255,255,.35)", 1);
        line(-1.32, 0, 1.32, 0, "#C8F031", 2); line(-1.32, D, 1.32, D, "#C8F031", 2);
      }
      if (taps.length === 4) for (const [i, j] of [[0, 1], [3, 2]]) { const [a1, c1] = P(...taps[i]), [a2, c2] = P(...taps[j]), mx = (a1 + a2) / 2, my = (c1 + c2) / 2; g.fillStyle = "#C8F031"; g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.roundRect ? g.roundRect(mx - 22, my - 8, 44, 16, 8) : g.rect(mx - 22, my - 8, 44, 16); g.fill(); g.stroke(); g.fillStyle = "#000"; g.fillRect(mx - 10, my - 1, 20, 2); }
      taps.forEach(([x, y], i) => { const [a, c] = P(x, y); g.fillStyle = "#C8F031"; g.beginPath(); g.arc(a, c, taps.length === 4 ? 11 : 7, 0, 7); g.fill(); g.fillStyle = "#000"; g.font = "800 10px system-ui"; g.textAlign = "center"; g.fillText(i + 1, a, c + 3.5); g.textAlign = "left"; });
      if (pend) { const [a, c] = P(pend[0], pend[1]); g.strokeStyle = "#FF7A59"; g.lineWidth = 3; g.beginPath(); g.arc(a, c, 12, 0, 7); g.stroke(); g.beginPath(); g.moveTo(a - 18, c); g.lineTo(a + 18, c); g.moveTo(a, c - 18); g.lineTo(a, c + 18); g.stroke(); }
    };
    addEventListener("resize", draw);
    const stepCal = () => {
      pend = null;
      if (taps.length < 4) {
        cal = null;
        $("hkst").innerHTML = `Set up (once per camera spot): tap the <b>${CORNERS[taps.length]}</b>, where the popping crease meets the return crease.`;
        $("hkbtns").innerHTML = taps.length ? `<button class="btn ghost" id="hkundo">Undo last tap</button>` : `<button class="btn ghost" id="hkstd">Skip: use the standard outline</button>`;
        if ($("hkstd")) $("hkstd").onclick = () => { if (!v.videoWidth) return; taps = GUIDE.map(([x, y]) => [x * v.videoWidth, y * v.videoHeight]); stepCal(); };
        if ($("hkundo")) $("hkundo").onclick = () => { taps.pop(); stepCal(); };
      } else {
        cal = HAWK.calibrate(taps, pitch);
        if (!cal) { taps = []; toast("Those taps didn't work. Try again."); return stepCal(); }
        $("hkst").innerHTML = "Do the coloured length lines sit on the pitch? If not, <b>drag the corners</b> (or the bar on the top or bottom line) onto the creases.";
        $("hkbtns").innerHTML = `${nudgeHtml("hknudge")}<div class="row2"><button class="btn ghost" id="hkredo">Redo set-up</button><button class="btn" id="hkok">Looks right</button></div>`;
        wireNudge("hknudge", () => taps, (v.videoWidth || 1280) * 0.006, (v.videoHeight || 720) * 0.006, v.videoWidth || 1280, v.videoHeight || 720, (p) => { taps = p; const c2 = HAWK.calibrate(taps, pitch); if (c2) cal = c2; draw(); });
        $("hkwrap").style.touchAction = "none";
        $("hkredo").onclick = () => { taps = []; stepCal(); };
        $("hkok").onclick = () => { setPref("hawkCal", JSON.stringify({ L: pitch, taps })); taps = []; $("hkwrap").style.touchAction = ""; stepBall(); };
      }
      draw();
    };
    // Automatic: scan the clip, follow each ball and find where it bounced (and roughly how fast it was).
    const autoFind = async () => {
      if (!cal) return;
      let stop = false;
      $("hkst").innerHTML = `Scanning the clip for balls… <b id="hkpc">0%</b>`;
      $("hkbtns").innerHTML = `<div style="height:10px;border-radius:5px;background:var(--s2);overflow:hidden;margin-bottom:10px"><i id="hkbar" style="display:block;height:100%;width:1%;background:var(--lime)"></i></div><button class="btn ghost" id="hkstop">Stop</button>`;
      $("hkstop").onclick = () => { stop = true; };
      const D = pitch - 2.44, pts = [[-2.2, -1.6], [2.2, -1.6], [2.2, D + 0.6], [-2.2, D + 0.6]].map(([x, y]) => HAWK.apply(cal.toImage, x, y));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), VW = v.videoWidth, VH = v.videoHeight;
      let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const padX = (x1 - x0) * 0.15, padY = (y1 - y0) * 0.45; // the ball is in the air above the pitch too
      x0 = Math.max(0, x0 - padX); x1 = Math.min(VW, x1 + padX); y0 = Math.max(0, y0 - padY); y1 = Math.min(VH, y1 + (y1 - y0) * 0.05);
      // Sharper frames find more balls, but every kept frame costs memory: give short clips the most detail.
      const budget = Math.max(360 * 420, Math.min(640 * 760, 2.2e8 / Math.max(1, (v.duration || 10) * 60))), ar = (x1 - x0) / Math.max(1, y1 - y0);
      const sc = Math.min(1, Math.sqrt(budget * ar) / Math.max(1, x1 - x0), Math.sqrt(budget / ar) / Math.max(1, y1 - y0)), w = Math.max(8, Math.round((x1 - x0) * sc)), h = Math.max(8, Math.round((y1 - y0) * sc));
      const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true });
      const dur = v.duration || 0, step = dur <= 30 ? 1 / 120 : 1 / 60, frames = []; let prev = null;
      const seekTo = (t) => new Promise((res) => { const done = () => { v.removeEventListener("seeked", done); res(); }; v.addEventListener("seeked", done); v.currentTime = t; setTimeout(done, 400); });
      v.pause();
      const take = (t) => {
        g.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data, gr = new Uint8Array(w * h);
        for (let k = 0, j = 0; k < gr.length; k++, j += 4) gr[k] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
        if (prev) { let diff = 0; for (let k = 0; k < gr.length; k += 97) diff += Math.abs(gr[k] - prev[k]); if (diff < gr.length / 97 * 0.3) return; } // same frame as before
        frames.push({ t, g: gr }); prev = gr;
        if (frames.length % 20 === 0 && $("hkbar")) { const f = dur ? t / dur : 0; $("hkbar").style.width = Math.round(f * 100) + "%"; $("hkpc").textContent = Math.round(f * 100) + "%"; }
      };
      if ("requestVideoFrameCallback" in v) {
        // Play the clip and take every real frame with its true time, the same way live mode reads the camera.
        // (Jumping around a video with seeks often hands back the wrong frame on phones, which looks like movement.)
        await seekTo(0); v.muted = true; v.playbackRate = dur > 20 ? 1 : 0.5;
        await new Promise((res) => {
          let lastMT = -1, fin = false; const end = () => { if (!fin) { fin = true; res(); } };
          const cb = (now, m) => {
            if (stop || frames.length >= 6000) return end();
            const t = m.mediaTime; if (t > lastMT) { take(t); lastMT = t; }
            if (v.ended || t >= dur - 0.03) return end();
            v.requestVideoFrameCallback(cb);
          };
          v.requestVideoFrameCallback(cb); v.onended = () => setTimeout(end, 150);
          v.play().catch(end);
          setTimeout(end, (dur / v.playbackRate + 5) * 1000);
        });
        v.pause(); v.onended = null; v.playbackRate = 1;
      } else {
        for (let t = 0; t <= dur && !stop && frames.length < 6000; t += step) { await seekTo(t); take(v.currentTime); }
      }
      let found = HAWK.findBalls(frames, w, h, { sx: 1 / sc, sy: 1 / sc, ox: x0, oy: y0 }, cal, style, hand, { strict: true });
      frames.length = 0;
      if (found.length) found = await checkFound(found);
      const raw = found.map((b) => b.kmh);
      for (const b of found) balls.push({ x: b.x, y: b.y, length: b.length, line: b.line, color: b.color, kmh: saneKmh(b.kmh, raw), auto: true });
      if (found.length) { keep(); if (!hasFull() && !counted) { counted = true; devUse("pitch"); const n = (num(S.profile.pitch_used) || 0) + 1; S.profile.pitch_used = n; Store.countPitch(S.user.id, n).catch(() => {}); } }
      toast(found.length ? `Found ${found.length} ball${found.length === 1 ? "" : "s"}. Check them on the map.` : "Couldn't spot any balls. Tap them by hand instead.");
      stepBall(); draw();
      if (found.length) { URL.revokeObjectURL(url); removeEventListener("resize", draw); results(); }
    };
    // Show a still of every ball it found, so fakes (people, shadows, the net) can be unticked before they go on the map.
    const checkFound = async (found) => {
      const shots = [], seekTo = (t) => new Promise((res) => { const fin = () => { v.removeEventListener("seeked", fin); res(); }; v.addEventListener("seeked", fin); v.currentTime = t; setTimeout(fin, 600); });
      for (const b of found) {
        await seekTo(Math.max(0, b.t));
        const [px, py] = HAWK.apply(cal.toImage, b.x, b.y - 1.22), S2 = Math.max(160, Math.min(v.videoWidth, v.videoHeight) * 0.35);
        const c = document.createElement("canvas"); c.width = c.height = 220; const g2 = c.getContext("2d");
        g2.drawImage(v, px - S2 / 2, py - S2 / 2, S2, S2, 0, 0, 220, 220);
        g2.strokeStyle = "#C8F031"; g2.lineWidth = 3; g2.beginPath(); g2.arc(110, 110, 22, 0, 7); g2.stroke();
        shots.push(c.toDataURL("image/jpeg", 0.8));
      }
      const keepIt = found.map(() => true);
      return new Promise((done) => {
        const paint = () => {
          $("hkst").innerHTML = `Found <b>${found.length}</b>. Each picture is the moment it thinks the ball bounced (in the circle). <b>Untick any that aren't a real ball.</b>`;
          $("hkbtns").innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">${found.map((b, i) => `<button type="button" data-ck="${i}" aria-pressed="${keepIt[i]}" style="position:relative;border:3px solid ${keepIt[i] ? "var(--lime)" : "#444"};border-radius:14px;padding:0;overflow:hidden;background:#000;opacity:${keepIt[i] ? 1 : 0.45}"><img src="${shots[i]}" alt="Ball ${i + 1}" style="display:block;width:100%"><span style="position:absolute;left:6px;top:6px;background:${keepIt[i] ? "var(--lime)" : "#444"};color:#000;border-radius:999px;padding:2px 8px;font-weight:800;font-size:13px">${keepIt[i] ? "✓" : "✕"} ${i + 1}</span><span style="display:block;padding:4px 6px;font-size:12px;color:#fff;text-align:left">${esc(b.length)} · ${esc(b.line)}</span></button>`).join("")}</div>
          <div class="row2"><button class="btn ghost" id="ckno">Untick all</button><button class="btn" id="ckok">Add ${keepIt.filter(Boolean).length} ball${keepIt.filter(Boolean).length === 1 ? "" : "s"}</button></div>`;
          $("hkbtns").querySelectorAll("[data-ck]").forEach((el) => (el.onclick = () => { const i = Number(el.dataset.ck); keepIt[i] = !keepIt[i]; paint(); }));
          $("ckno").onclick = () => { keepIt.fill(false); paint(); };
          $("ckok").onclick = () => done(found.filter((_, i) => keepIt[i]));
        };
        paint();
      });
    };
    const stepBall = () => {
      $("hkst").innerHTML = `Step to the frame where the ball <b>hits the pitch</b>, then tap the ball.${balls.length ? ` ${balls.length} ball${balls.length === 1 ? "" : "s"} so far.` : ""}`;
      $("hkbtns").innerHTML = `<button class="btn" id="hkauto" style="margin-bottom:8px">🤖 Find every ball automatically</button><button class="btn ghost" id="hkadd" ${pend ? "" : "disabled"}>Add this ball (tapped)</button>
      <div class="row2" style="margin-top:8px"><button class="btn ghost" id="hkdone" ${balls.length ? "" : "disabled"}>See my pitch map</button><button class="btn ghost" id="hkrecal">Redo set-up</button></div>`;
      $("hkadd").onclick = () => {
        if (!pend) return;
        const r = HAWK.classify(cal, pend[0], pend[1], style, hand);
        if (r.y < -0.5 || r.y > pitch + 1 || Math.abs(r.x) > 3) { toast("That's off the pitch. Tap where the ball bounces."); return; }
        balls.push({ x: +r.x.toFixed(3), y: +r.y.toFixed(3), length: r.length, line: r.line, color: r.color }); keep();
        if (!hasFull() && !counted) { counted = true; devUse("pitch"); const n = (num(S.profile.pitch_used) || 0) + 1; S.profile.pitch_used = n; Store.countPitch(S.user.id, n).catch(() => {}); }
        toast(`${r.length}, ${r.line.toLowerCase()}`); pend = null; stepBall(); draw();
      };
      $("hkdone").onclick = () => { URL.revokeObjectURL(url); removeEventListener("resize", draw); results(); };
      $("hkauto").onclick = () => autoFind();
      $("hkrecal").onclick = () => { taps = []; cal = null; stepCal(); };
    };
    // While checking the set-up, drag a corner (or the top or bottom line) to fit the pitch.
    let drg = null, dragged = false;
    const wrapEl = $("hkwrap"); noScroll(wrapEl, () => taps.length === 4);
    wrapEl.addEventListener("pointerdown", (e) => {
      if (taps.length !== 4 || !v.videoWidth) return;
      const b = box(), pt = toVid(e.clientX, e.clientY), sd = (p) => Math.hypot(p[0] - pt[0], p[1] - pt[1]) * b.k;
      let best = null, bd = 64;
      taps.forEach((p, i) => { const d = sd(p); if (d < bd) { bd = d; best = { idx: [i] }; } });
      for (const [i, j] of [[0, 1], [3, 2]]) { const d = sd([(taps[i][0] + taps[j][0]) / 2, (taps[i][1] + taps[j][1]) / 2]); if (d < bd) { bd = d; best = { idx: [i, j], edge: true }; } }
      if (!best) return;
      drg = { ...best, pt, start: taps.map((p) => p.slice()) }; dragged = false; wrapEl.style.touchAction = "none"; try { wrapEl.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault();
    });
    wrapEl.addEventListener("pointermove", (e) => {
      if (!drg) return;
      const pt = toVid(e.clientX, e.clientY), dx = pt[0] - drg.pt[0], dy = pt[1] - drg.pt[1];
      if (Math.abs(dx) + Math.abs(dy) > 2) dragged = true;
      const cx = (n) => Math.max(0, Math.min(v.videoWidth, n)), cy = (n) => Math.max(0, Math.min(v.videoHeight, n));
      for (const i of drg.idx) taps[i] = [cx(drg.start[i][0] + (drg.edge ? 0 : dx)), cy(drg.start[i][1] + dy)];
      const c2 = HAWK.calibrate(taps, pitch); if (c2) cal = c2;
      draw();
    });
    const endDrg = () => { if (!drg) return; drg = null; wrapEl.style.touchAction = ""; if (cal && !$("hkok") && $("hkadd")) setPref("hawkCal", JSON.stringify({ L: pitch, taps })); };
    wrapEl.addEventListener("pointerup", endDrg); wrapEl.addEventListener("pointercancel", endDrg);
    $("hkwrap").onclick = (e) => {
      if (dragged) { dragged = false; return; }
      if (!v.videoWidth) return;
      v.pause(); const pt = toVid(e.clientX, e.clientY);
      if (pt[0] < 0 || pt[1] < 0 || pt[0] > v.videoWidth || pt[1] > v.videoHeight) return;
      if (!cal || taps.length) { if (taps.length < 4 && !cal) { taps.push(pt); stepCal(); } return; }
      pend = pt; $("hkadd").disabled = false; draw();
    };
    // Re-use the last set-up if the phone hasn't moved.
    if (taps.length === 4) { taps = taps.slice(); stepCal(); $("hkst").innerHTML = "Using your last set-up. Check the lines still sit on the pitch. If not, use the buttons below or drag the yellow dots."; }
    else { taps = []; stepCal(); }
  };
  // Turn the map into plain "work on this" notes for the diary.
  const workOnFor = (sm) => {
    const out = [], cnt = (f) => balls.filter(f).length, n = balls.length;
    const short = cnt((b) => b.length === "Short" || b.length === "Back of a length"), full = cnt((b) => b.length === "Full" || b.length === "Yorker");
    const leg = cnt((b) => /leg/i.test(b.line)), wide = cnt((b) => b.line === "Wide outside off");
    if (sm.good < 50) out.push(short >= full ? `Length was too short (${Math.round((short / n) * 100)}% back of a length or short). Pitch it up to a good length.` : `Length was too full (${Math.round((full / n) * 100)}% full or yorker). Pull it back to a good length unless you meant to bowl yorkers.`);
    if (sm.channel < 60) out.push(leg >= wide ? `Line drifted down leg (${Math.round((leg / n) * 100)}% of balls). Aim at the top of off stump.` : `Line was too wide outside off (${Math.round((wide / n) * 100)}% of balls). Bring it in to the off-stump channel.`);
    if (!out.length) out.push(`Line and length were good (${sm.both}% good length on a good line). Keep it up and try it at match pace.`);
    return out;
  };
  const results = () => {
    const sm = HAWK.summary(balls);
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Your pitch map</h2><button class="close" data-close aria-label="Close">×</button></div>
    ${sm ? `<div class="stats" style="margin-bottom:12px"><div class="stat"><b>${sm.n}</b><span>balls</span></div><div class="stat"><b style="color:#46D17A">${sm.good}%</b><span>good length</span></div><div class="stat"><b style="color:var(--lime)">${sm.channel}%</b><span>stumps or channel</span></div></div>
    ${(() => { const sp = balls.map((b) => b.kmh).filter(Boolean); return sp.length ? `<div class="stats" style="margin:-4px 0 12px"><div class="stat"><b style="color:var(--coral)">${Math.max(...sp)}</b><span>top km/h</span></div><div class="stat"><b>${Math.round(sp.reduce((x, y) => x + y, 0) / sp.length)}</b><span>average km/h</span></div><div class="stat"><b>${sp.length}</b><span>balls timed</span></div></div><p class="note" style="margin:-6px 0 12px">Pitch-map speeds are a rough guide, because the camera is behind you. For your real speed, use the Speed check and film side-on.</p>` : ""; })()}` : `<p class="empty">No balls yet.</p>`}
    <div class="card" style="background:var(--s1);padding:10px"><div id="hkmap" style="touch-action:none;cursor:ns-resize;user-select:none">${HAWK.mapSVG(balls, style, pitch, hand, { numbers: true, tilt: mapTilt() })}</div>
    <div style="display:flex;align-items:center;gap:10px;margin:10px 4px 0"><span class="note" style="margin:0;font-weight:800">Flat</span><input id="hktilt" type="range" min="0" max="100" value="${Math.round(mapTilt() * 100)}" aria-label="Tilt the pitch map from flat to 3D" style="flex:1;accent-color:var(--lime);height:32px"><span class="note" style="margin:0;font-weight:800">3D</span></div></div>
    ${sm ? `<div class="card" style="background:var(--s1)"><h2 style="margin-bottom:10px">Line</h2>${HAWK.lineBars(balls, hand)}</div>` : ""}
    ${sm ? planCheckHtml(sm) : ""}
    <button class="btn ghost" data-hdrs="${balls.length - 1}" style="margin-bottom:10px">🔍 LBW shout? Review the last ball</button>
    <details class="card" style="background:var(--s1)"><summary style="cursor:pointer;font-weight:800">Every ball (${balls.length}): tap 🔍 LBW to review one</summary>
    <div style="margin-top:8px">${balls.map((b, i) => `<div class="entry" style="padding:6px 0"><span style="flex:none;width:22px;height:22px;border-radius:50%;background:${b.color};color:#000;font-weight:800;font-size:12px;display:grid;place-items:center">${i + 1}</span><div style="flex:1;font-size:15px">${esc(b.length)} · ${esc(b.line)}${b.kmh ? ` · <b>${b.kmh} km/h</b>` : ""}${b.auto ? ' <span class="muted" style="font-size:12px">(auto)</span>' : ""}</div><button class="link" data-hdrs="${i}" style="font-size:13px;min-height:34px;padding:0 6px" aria-label="LBW review for ball ${i + 1}">🔍 LBW</button><button class="x" data-hdel="${i}" aria-label="Remove ball ${i + 1}">×</button></div>`).join("")}</div></details>
    ${balls.filter((b) => b.auto).length > 1 ? `<button class="btn ghost" id="hkclrauto" style="margin-bottom:10px">Remove all ${balls.filter((b) => b.auto).length} auto-found balls</button>` : ""}
    <p class="err" id="hkerr"></p>
    ${sm ? `<div class="card" style="background:var(--s1)"><h2>What to work on</h2>${workOnFor(sm).map((w) => `<p class="soft" style="margin:0 0 6px">• ${esc(w)}</p>`).join("")}</div>
    <button class="btn" id="hksave">Add to today's diary</button>
    <button class="btn ghost" id="hkshare" style="margin-top:8px">📤 Share recap to the team chat</button>` : ""}
    <label class="btn ghost" style="display:flex;align-items:center;justify-content:center;cursor:pointer;margin-top:8px">Add another clip<input id="hkf2" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>
    ${sm ? `<button class="btn ghost" id="hkclear" style="margin-top:8px">Start a new map</button>` : ""}
    <p class="note" style="margin-top:10px">Where the ball pitched is worked out from your taps and the crease lines, so it's close but not perfect.</p>`;
    const drawMap = (t) => HAWK.mapSVG(balls, style, pitch, hand, { numbers: true, tilt: t });
    tiltDrag($("hkmap"), (t) => { if ($("hktilt")) $("hktilt").value = Math.round(t * 100); return drawMap(t); });
    $("hktilt").oninput = (ev) => { const t = ev.target.value / 100; $("hkmap").innerHTML = drawMap(t); setPref("maptilt", t.toFixed(2)); };
    $("sheet-body").querySelectorAll("[data-hdel]").forEach((b) => (b.onclick = () => { balls.splice(Number(b.dataset.hdel), 1); keep(); results(); }));
    $("sheet-body").querySelectorAll("[data-hdrs]").forEach((b) => (b.onclick = () => onPro() ? toast("DRS reviews are part of Premium") : drsReview(balls[Number(b.dataset.hdrs)], style, pitch, hand)));
    if ($("hkclrauto")) $("hkclrauto").onclick = () => { for (let k = balls.length - 1; k >= 0; k--) if (balls[k].auto) balls.splice(k, 1); keep(); results(); };
    $("hkf2").onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) marker(f); };
    if ($("hkclear")) $("hkclear").onclick = () => { if ($("hkclear").dataset.armed !== "1") { $("hkclear").dataset.armed = "1"; $("hkclear").textContent = "Tap again to clear this map"; return; } balls = []; keep(); intro(); };
    if ($("hkshare")) $("hkshare").onclick = () => shareRecap(balls, sm, style, pitch, hand);
    if ($("hksave")) $("hksave").onclick = async () => {
      try { const had = await addToToday(`Pitch map: ${sm.n} balls, ${sm.good}% good length, ${sm.channel}% stumps or channel`, { kind: "nets" }, workOnFor(sm).join(" ")); closeSheet(); render(); toast(had ? "Added to today's session" : "Saved to your diary"); }
      catch (x) { $("hkerr").textContent = "Could not save. Try again."; }
    };
  };
  openSheet(""); intro();
}

// ---------- team game plan + session recap for the group chat ----------
function teamPlan() { const j = (S.joined || []).find((q) => q.plan && (q.plan.good || q.plan.line || q.plan.focus)); return j ? { ...j.plan, squad: j.squad, coach: j.coach } : null; }
function planChecks(sm) {
  const p = teamPlan(); if (!p) return null;
  const rows = [];
  if (p.good) rows.push({ k: "Good length", target: p.good, got: sm.good, ok: sm.good >= p.good });
  if (p.line) rows.push({ k: "Stumps or channel", target: p.line, got: sm.channel, ok: sm.channel >= p.line });
  return { p, rows, hit: rows.filter((r) => r.ok).length };
}
function planCheckHtml(sm) {
  const c = planChecks(sm); if (!c) return "";
  return `<div class="card" style="background:var(--s1);border:1px solid #2A3F66"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em">TEAM GAME PLAN · ${esc(String(c.p.squad || "").toUpperCase())}</div>
    ${c.p.focus ? `<p class="soft" style="margin:6px 0 4px">“${esc(c.p.focus)}”</p>` : ""}
    ${c.rows.map((r) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--s2)"><span style="font-size:20px">${r.ok ? "✅" : "❌"}</span><span style="flex:1"><b>${esc(r.k)}</b><br><span class="muted" style="font-size:13px">Target ${r.target}%</span></span><b style="font-size:20px;color:${r.ok ? "var(--lime)" : "var(--coral)"}">${r.got}%</b></div>`).join("")}
    <p class="soft" style="margin:8px 0 0">${c.rows.length ? (c.hit === c.rows.length ? "On plan. That's exactly what the team asked for." : c.hit ? "Partly on plan. Keep working on the one with a cross." : "Not on plan yet. Your coach's targets are the thing to chase next session.") : ""}</p></div>`;
}
async function shareRecap(balls, sm, style, pitch, hand) {
  const first = String(S.profile.name || "").trim().split(/\s+/)[0] || "Player";
  const sp = balls.map((b) => b.kmh).filter(Boolean), c = planChecks(sm);
  const lines = [`🏏 ${first}'s session recap (Crease)`, `${sm.n} balls · ${sm.good}% good length · ${sm.channel}% stumps or channel${sp.length ? ` · top ${Math.max(...sp)} km/h` : ""}`];
  if (c) { lines.push(`Team plan${c.p.focus ? ` (“${c.p.focus}”)` : ""}:`); for (const r of c.rows) lines.push(`${r.ok ? "✅" : "❌"} ${r.k} ${r.got}% (target ${r.target}%)`); }
  const text = lines.join("\n");
  // picture: the map + headline numbers
  const W = 1080, Hh = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = Hh; const g = cv.getContext("2d");
  g.fillStyle = "#0A0D0B"; g.fillRect(0, 0, W, Hh);
  g.fillStyle = "#C8F031"; g.font = "800 44px Inter, system-ui, sans-serif"; g.fillText("crease.", 64, 96);
  g.fillStyle = "#F2F5F3"; g.font = "800 64px Inter, system-ui, sans-serif"; g.fillText(`${first}'s session`, 64, 190);
  g.fillStyle = "#9AA59F"; g.font = "600 34px Inter, system-ui, sans-serif"; g.fillText(new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" }), 64, 240);
  const stats = [[String(sm.n), "balls"], [sm.good + "%", "good length"], [sm.channel + "%", "on target"]]; if (sp.length) stats.push([String(Math.max(...sp)), "top km/h"]);
  stats.forEach(([v, l], i) => { const x = 64 + i * (952 / stats.length); g.fillStyle = "#F2F5F3"; g.font = "850 72px Inter, system-ui, sans-serif"; g.fillText(v, x, 350); g.fillStyle = "#9AA59F"; g.font = "600 28px Inter, system-ui, sans-serif"; g.fillText(l, x, 392); });
  try {
    const svg = HAWK.mapSVG(balls, style, pitch, hand, { width: 340, tilt: mapTilt() }).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
    const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
    const mw = c ? 560 : 700, mh = mw * (img.height / img.width || 1.5); g.drawImage(img, c ? 64 : (W - mw) / 2, 440, mw, Math.min(mh, 860));
  } catch (x) {}
  if (c) {
    let y = 480; g.fillStyle = "#6EA8FF"; g.font = "800 28px Inter, system-ui, sans-serif"; g.fillText("TEAM PLAN", 660, y); y += 50;
    for (const r of c.rows) { g.font = "700 30px Inter, system-ui, sans-serif"; g.fillStyle = "#F2F5F3"; g.fillText((r.ok ? "✅ " : "❌ ") + r.k, 660, y); y += 44; g.fillStyle = r.ok ? "#C8F031" : "#FF7A59"; g.font = "850 56px Inter, system-ui, sans-serif"; g.fillText(r.got + "%", 660, y + 10); g.fillStyle = "#9AA59F"; g.font = "600 26px Inter, system-ui, sans-serif"; g.fillText("target " + r.target + "%", 820, y + 10); y += 90; }
  }
  g.fillStyle = "#5F6B65"; g.font = "600 26px Inter, system-ui, sans-serif"; g.fillText("Pitch map by Crease · creasecricket.app", 64, Hh - 50);
  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  const file = blob ? new File([blob], "Crease recap.png", { type: "image/png" }) : null;
  try {
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (x) { if (x && x.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast("Recap copied. Paste it in the team chat."); } catch (x) { toast("Couldn't share. Try again."); }
}

// ---------- push reminders ----------
const b64u = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
async function notifCard() {
  const el = $("notifcard"); if (!el) return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const head = `<h2>Reminders</h2>`;
  if (!Store.live) { el.innerHTML = head + `<p class="soft" style="margin:0">Reminders need a real account.</p>`; return; }
  if (!supported) { el.innerHTML = head + `<p class="soft" style="margin:0">${ios && !standalone ? "On iPhone, add Crease to your Home Screen first (Share, then Add to Home Screen), open it from there, and turn reminders on here." : "This browser can't do notifications. Try Chrome, or Crease from your Home Screen."}</p>`; return; }
  const reg = await navigator.serviceWorker.ready.catch(() => null);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (Notification.permission === "denied") { el.innerHTML = head + `<p class="soft" style="margin:0">Notifications are blocked for Crease. Turn them on in your phone's Settings, then come back.</p>`; return; }
  if (!sub) {
    el.innerHTML = head + `<p class="soft" style="margin:0 0 12px">Get one notification a day with what's on today: your gym session, drills, and anything you planned to work on.</p><p class="err" id="nerr"></p><button class="btn" id="non">Turn on reminders</button>`;
    $("non").onclick = async () => {
      $("non").disabled = true;
      try {
        const perm = await Notification.requestPermission(); if (perm !== "granted") throw new Error("You'll need to tap Allow to get reminders.");
        const key = await Store.pushKey();
        const s2 = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
        await Store.savePushSub(s2, { today: true, hour: 7 });
        toast("Reminders on"); notifCard();
      } catch (x) { $("nerr").textContent = /push_subs/.test(x.message || "") ? "Reminders are still being switched on. Try again soon." : x.message || "Couldn't turn reminders on."; $("non").disabled = false; }
    };
    return;
  }
  let prefs = { today: true, hour: 7 };
  try { const r = await Store.getPushSub(sub.endpoint); if (r && r.prefs) prefs = { ...prefs, ...r.prefs }; else await Store.savePushSub(sub, prefs); } catch (x) {}
  el.innerHTML = head + `<p class="soft" style="margin:0 0 4px">🏏 <b>Today's training</b>, every morning at 9am.</p>
    <p class="soft" style="margin:0 0 8px">🔥 A 7pm heads-up if your streak is about to end.</p>
    <p class="err" id="nerr"></p>
    <button class="btn" id="ntoday" style="margin-top:8px">Send today's training now</button>
    <div class="row2" style="margin-top:8px"><button class="btn ghost" id="ntest">Send a test</button><button class="btn ghost" id="noff" style="color:var(--mut)">Turn off</button></div>`;
  $("ntoday").onclick = async () => { try { const r = await Store.testPush("today"); toast(r && r.sent ? "Sent. Check your notifications." : "Nothing sent. Try turning reminders off and on."); } catch (x) { $("nerr").textContent = "Couldn't send it. Try again in a minute."; } };
  $("ntest").onclick = async () => { try { const r = await Store.testPush(); toast(r && r.sent ? "Sent. Check your notifications." : "Nothing sent. Try turning reminders off and on."); } catch (x) { $("nerr").textContent = "Couldn't send a test. Notifications might not be fully set up yet."; } };
  $("noff").onclick = async () => { try { await Store.deletePushSub(sub.endpoint).catch(() => {}); await sub.unsubscribe(); toast("Reminders off"); notifCard(); } catch (x) { toast("Couldn't turn off. Try again."); } };
}

// Parent view: a private, read-only link for mum or dad (workload and injury risk only).
// Family plan: shown only to the person who paid for it. They add up to 4 players by email.
async function familyCard() {
  const el = $("familycard"); if (!el || !Store.myFamily) return;
  let f = null; try { f = await Store.myFamily(); } catch (x) {}
  if (!f) { el.innerHTML = ""; return; }
  const list = f.members || [];
  el.innerHTML = `<div class="card"><h2>👨‍👩‍👦 Family plan</h2><p class="soft" style="margin:0 0 10px">Add up to ${f.max} players. Each gets Premium as soon as they sign in to Crease with that email.</p>
  ${list.map((m) => `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--s2)"><span style="flex:1;overflow-wrap:anywhere">${esc(m)}</span><button class="x" data-famdel="${esc(m)}" aria-label="Remove ${esc(m)}">×</button></div>`).join("")}
  ${list.length < f.max ? `<div style="display:flex;gap:8px;margin-top:10px"><input id="famemail" type="email" inputmode="email" autocomplete="off" placeholder="Player's email" style="flex:1"><button class="btn" id="famadd" style="width:auto;min-width:80px">Add</button></div>` : `<p class="muted" style="margin:10px 0 0;font-size:14px">All ${f.max} spots used. Remove one to swap a player.</p>`}
  <p class="muted" style="margin:8px 0 0;font-size:13px">${list.length} of ${f.max} added</p></div>`;
  if ($("famadd")) $("famadd").onclick = async () => { const v = $("famemail").value.trim(); if (!v) return toast("Type their email first"); try { await Store.addFamily(v); toast("Added. They get Premium when they sign in."); familyCard(); } catch (x) { toast(x.message || "Couldn't add. Try again."); } };
  el.querySelectorAll("[data-famdel]").forEach((b) => (b.onclick = async () => { try { await Store.removeFamily(b.dataset.famdel); toast("Removed"); familyCard(); } catch (x) { toast("Couldn't remove. Try again."); } }));
}
async function parentCard() {
  const el = $("parentcard"); if (!el || (S.profile && S.profile.role === "coach")) return;
  let tok = null; try { tok = await Store.parentLink(); } catch (x) {}
  const url = tok ? new URL("parent.html?k=" + tok, location.href).href : "";
  el.innerHTML = `<div class="card"><h2>👪 Parent view</h2>
    <p class="soft" style="margin:0 0 10px">Give mum or dad a private link showing your overs, weekly limit, injury risk and your coach's squad messages. They <b>never</b> see your diary, check-ins or sleep.</p>
    ${tok ? `<div class="row2"><button class="btn" id="pvshare">Send link</button><a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:none;display:flex;align-items:center;justify-content:center">Preview</a></div>
      <button class="link" id="pvoff" style="margin-top:10px">Turn the link off</button>`
    : `<button class="btn" id="pvmake">Make a parent link</button>`}</div>`;
  if ($("pvmake")) $("pvmake").onclick = async () => { $("pvmake").disabled = true; try { await Store.makeParentLink(); toast("Parent link made"); } catch (x) { toast(/parent_links|function/i.test(x.message || "") ? "Parent view isn't switched on yet. Try again soon." : "Couldn't make it. Try again."); } parentCard(); };
  if ($("pvshare")) $("pvshare").onclick = async () => {
    const text = `Here's my Crease parent view: my overs and injury risk, updated when I log a session.`;
    try { if (navigator.share) { await navigator.share({ title: "Crease parent view", text, url }); return; } } catch (x) { if (x && x.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); toast("Link copied. Paste it to mum or dad."); } catch (x) { prompt("Copy this link:", url); }
  };
  if ($("pvoff")) $("pvoff").onclick = async () => { if (!confirm("Turn off the parent link? Anyone with it won't be able to see it any more. You can make a new one later.")) return; try { await Store.deleteParentLink(); toast("Parent link turned off"); } catch (x) { toast("Couldn't turn it off. Try again."); } parentCard(); };
}
// Brisbane clubs for the club picker. Typed names are matched to these, so "holland park cc" becomes "Holland Park".
const CLUBS = ["Albany Creek", "Ashgrove", "Bulimba", "Burpengary", "Carina", "Everton", "Ferny District", "Gold Crest", "Holland Park", "Ipswich", "Logan", "Mansfield", "Northern Suburbs", "Pine Rivers", "Redcliffe City", "Redlands", "Sandgate-Redcliffe", "South Brisbane", "St Patrick's College", "St Paul's School", "The Lakes", "Toombul", "University of Queensland", "Valley", "Western Suburbs", "Wilston North", "Wynnum Manly"];
const CLUB_ALIAS = { uq: "University of Queensland", uqcc: "University of Queensland", wests: "Western Suburbs", souths: "South Brisbane", norths: "Northern Suburbs", valleys: "Valley", "sandgate redcliffe": "Sandgate-Redcliffe", "st patricks": "St Patrick's College", "st pauls": "St Paul's School" };
function clubName(raw) {
  const s = String(raw || "").trim().slice(0, 80); if (!s) return "";
  const norm = (x) => x.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/\b(cricket|club|junior|juniors|district|districts|jcc|dcc|cc|inc|college|school|the)\b/g, " ").replace(/\s+/g, " ").trim();
  const n = norm(s); if (CLUB_ALIAS[n]) return CLUB_ALIAS[n];
  return CLUBS.find((c) => norm(c) === n) || s;
}
// Stop the page scrolling while a finger is on this element (iPhone ignores touch-action sometimes).
function noScroll(el, active = () => true) {
  if (!el) return;
  const stop = (e) => { if (active()) e.preventDefault(); };
  el.addEventListener("touchstart", stop, { passive: false });
  el.addEventListener("touchmove", stop, { passive: false });
}
// Buttons to fit the pitch outline (easier than dragging on a phone). pts: [far-left, far-right, near-right, near-left].
const nudgeHtml = (id) => `<div id="${id}" class="card" style="background:var(--s1);padding:10px;margin:10px 0">
  <div style="display:grid;grid-template-columns:auto 1fr;gap:8px 10px;align-items:center">
  ${[["top", "Top line"], ["bot", "Bottom line"]].map(([k, l]) => `<b style="font-size:13px">${l}</b><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
    <button class="btn ghost" style="min-height:44px;padding:0" data-n="${k}-up" aria-label="${l} up">▲</button><button class="btn ghost" style="min-height:44px;padding:0" data-n="${k}-down" aria-label="${l} down">▼</button>
    <button class="btn ghost" style="min-height:44px;padding:0;font-size:13px" data-n="${k}-wide" aria-label="${l} wider">↔ wider</button><button class="btn ghost" style="min-height:44px;padding:0;font-size:13px" data-n="${k}-thin" aria-label="${l} narrower">→← thinner</button></div>`).join("")}
  <b style="font-size:13px">Whole outline</b><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px"><button class="btn ghost" style="min-height:44px;padding:0" data-n="all-left" aria-label="Move outline left">◀ left</button><button class="btn ghost" style="min-height:44px;padding:0" data-n="all-right" aria-label="Move outline right">right ▶</button></div>
  </div><p class="note" style="margin:8px 0 0">Hold a button to keep moving. Or drag the yellow dots and bars on the picture.</p></div>`;
function wireNudge(id, pts, stepX, stepY, maxX, maxY, after) {
  const el = $(id); if (!el) return;
  const cx = (n) => Math.max(0, Math.min(maxX, n)), cy = (n) => Math.max(0, Math.min(maxY, n));
  const go = (n) => {
    const p = pts(); if (!p || p.length !== 4) return;
    const [part, mv] = n.split("-"), ids = part === "top" ? [0, 1] : part === "bot" ? [3, 2] : [0, 1, 2, 3];
    if (mv === "up" || mv === "down") for (const i of ids) p[i][1] = cy(p[i][1] + (mv === "up" ? -stepY : stepY));
    if (mv === "left" || mv === "right") for (const i of ids) p[i][0] = cx(p[i][0] + (mv === "left" ? -stepX : stepX));
    if (mv === "wide" || mv === "thin") { const s = mv === "wide" ? stepX : -stepX, [l, r] = ids; if (p[r][0] - p[l][0] - 2 * s > stepX || s > 0) { p[l][0] = cx(p[l][0] - s); p[r][0] = cx(p[r][0] + s); } }
    if (p[0][1] > p[3][1] - stepY * 4) { p[0][1] = p[1][1] = p[3][1] - stepY * 4; }
    after(p);
  };
  el.querySelectorAll("[data-n]").forEach((b) => {
    let tm = null, rp = null;
    const stop = () => { clearTimeout(tm); clearInterval(rp); tm = rp = null; };
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); go(b.dataset.n); tm = setTimeout(() => (rp = setInterval(() => go(b.dataset.n), 60)), 350); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, stop));
    b.addEventListener("click", (e) => e.preventDefault());
  });
}
// ---------- weekly check-in: how have you improved? (Monday to Sunday) ----------
const weekStart = (d = today()) => { const x = new Date(d + "T12:00:00"); const k = (x.getDay() + 6) % 7; return addDays(d, -k); };
// Which way is better for each measured number
const BETTER = { relRatio: 1, kneeFfc: 1, collapse: -1, headOff: -1, trunk: -1, bob: -1, headOver: -1, stride: 1, ball: 1, hand: 1, runup: 1 };
const LABEL = { relRatio: ["Release height", (v) => Math.round(v * 100) + "%"], kneeFfc: ["Front knee at landing", (v) => Math.round(v) + "°"], collapse: ["Front-leg bend", (v) => Math.round(v) + "°"], headOff: ["Head behind front foot", (v) => Math.round(v * 100) + "%"], trunk: ["Side lean", (v) => Math.round(v) + "°"],
  bob: ["Head movement", (v) => Math.round(v * 100) + "%"], headOver: ["Head past front knee", (v) => Math.round(v * 100) + "%"], stride: ["Stride", (v) => Math.round(v * 100) + "%"], ball: ["Ball speed (AI)", (v) => Math.round(v) + " km/h"], hand: ["Hand speed", (v) => Math.round(v) + " km/h"], runup: ["Run-up speed", (v) => Math.round(v) + " km/h"] };
// Gym progress for the weekly check-in: each lift's best per week (last 8 weeks) as a little graph, plus what to improve.
function gymProgress(ws = weekStart()) {
  const we = addDays(ws, 6), weeks = []; for (let i = 7; i >= 0; i--) weeks.push(addDays(ws, -7 * i));
  const wkOf = (d) => { for (let i = weeks.length - 1; i >= 0; i--) if (d >= weeks[i]) return i; return -1; };
  const by = {};
  for (const w of S.workouts || []) {
    const wi = w.day > we ? -1 : wkOf(w.day); if (wi < 0 || !Array.isArray(w.sets)) continue;
    for (const e of w.sets) {
      if (!e || !e.ex || !Array.isArray(e.reps) || !e.reps.length) continue;
      const top = Math.max(...e.reps), kg = num(e.kg);
      // Weighted lifts: estimated 1-rep max (kg x (1 + reps/30)). Bodyweight: most reps in a set.
      const v = kg ? Math.round(kg * (1 + top / 30) * 10) / 10 : top, unit = kg ? "kg" : "reps";
      const k = e.ex; by[k] = by[k] || { unit, pts: Array(8).fill(null), n: 0 };
      if (by[k].unit !== unit) continue;
      by[k].pts[wi] = Math.max(by[k].pts[wi] || 0, v); by[k].n++;
    }
  }
  const lifts = Object.entries(by).filter(([, d]) => d.pts.filter((x) => x !== null).length >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 4);
  const trend = (pts) => { const xs = pts.map((v, i) => [i, v]).filter(([, v]) => v !== null); const last = xs.slice(-2), prev = xs.slice(-5, -2);
    if (!prev.length) return xs[xs.length - 1][1] > xs[0][1] ? 1 : xs[xs.length - 1][1] < xs[0][1] ? -1 : 0;
    const a = Math.max(...last.map((x) => x[1])), b = Math.max(...prev.map((x) => x[1])); return a > b * 1.01 ? 1 : a < b * 0.97 ? -1 : 0; };
  const spark = (pts) => { const v = pts.filter((x) => x !== null), lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1;
    const P = pts.map((x, i) => x === null ? null : [8 + i * (284 / 7), 54 - ((x - lo) / r) * 44]).filter(Boolean);
    return `<svg viewBox="0 0 300 62" width="100%" height="62" aria-hidden="true"><polyline points="${P.map((p) => p.join(",")).join(" ")}" fill="none" stroke="var(--lime)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${P.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${i === P.length - 1 ? 5 : 3}" fill="var(--lime)"/>`).join("")}</svg>`; };
  // Consistency: gym days done this week vs the plan.
  let target = 2; try { const m = JSON.parse(pref("myplan", "null")); if (m && m.days) target = m.days; } catch (e) {}
  const doneWk = (S.workouts || []).filter((w) => w.day >= ws && w.day <= we).length;
  const tips = [];
  if (!lifts.length) return `<div class="card" style="background:var(--s1)"><h2>📈 Gym progress</h2><p class="soft" style="margin:0">Log a couple of gym sessions with your reps and weights and your graphs show up here, week by week.</p></div>`;
  const rows = lifts.map(([name, d]) => { const t = trend(d.pts), last = d.pts.filter((x) => x !== null).slice(-1)[0];
    const boom = /jump|hop|bound|throw|slam|sprint|skip|landing/i.test(name);
    if (t === 0 && !boom) tips.push(`<b>${esc(name)}</b> has stalled. Next time add ${d.unit === "kg" ? "2.5 kg" : "1 rep a set"}.`);
    if (t < 0) tips.push(`<b>${esc(name)}</b> dropped. Check your sleep and soreness, then build back up.`);
    return `<div style="padding:10px 0;border-top:1px solid var(--s2)"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(name)}</b><span style="font-size:14px">${t > 0 ? `<span style="color:var(--lime)">▲ going up</span>` : t < 0 ? `<span style="color:var(--coral)">▼ dropped</span>` : `<span class="muted">${boom ? "steady" : "stalled"}</span>`} · ${fmt(last)} ${d.unit === "kg" ? "kg est. max" : "reps"}</span></div>${spark(d.pts)}</div>`; });
  if (doneWk < target) tips.push(`You've done <b>${doneWk} of ${target}</b> gym sessions this week. Consistency is what makes the numbers go up.`);
  return `<div class="card" style="background:var(--s1)"><h2>📈 Gym progress</h2><p class="muted" style="margin:0 0 4px;font-size:13px">Your best each week, last 8 weeks</p>${rows.join("")}
  <h2 style="margin:14px 0 6px;font-size:17px">Where to improve</h2>${tips.length ? tips.map((t) => `<p style="margin:0 0 6px;font-size:15px">• ${t}</p>`).join("") : `<p style="margin:0;font-size:15px">Everything's going up. Keep doing what you're doing. 💪</p>`}</div>`;
}
// On Sundays from 4pm the week opens by itself, once. Missed it? It opens on Monday or Tuesday instead, for the week just gone.
// Only for players who logged something that week.
function weekPopup() {
  if (!S.user || !S.profile || S.profile.role === "coach" || S.onboardingOpen || $("sheet").hidden === false) return false;
  if (pref("onboardingDone-" + S.user.id, "") !== "1") return false;
  const now = new Date(), d = now.getDay(); let ws;
  if (d === 0 && now.getHours() >= 16) ws = weekStart(); else if (d === 1 || d === 2) ws = addDays(weekStart(), -7); else return false;
  if (pref("weekPop-" + S.user.id, "") >= ws) return false;
  const inWk = (x) => x.day >= ws && x.day <= addDays(ws, 6);
  if (!S.sessions.some(inWk) && !S.workouts.some(inWk)) return false;
  setPref("weekPop-" + S.user.id, ws); weekSheet(ws); return true;
}
// The home-screen app often stays open in the background, so look again when they come back to it.
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.tab === "home") setTimeout(() => { try { weekPopup(); } catch (x) {} }, 800); });
// from: the Monday of a week to look back on (the Sunday pop-up). Left out, it's this week so far.
async function weekSheet(from) {
  const title = from ? "Your week" : "Weekly check-in";
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${title}</h2><button class="close" data-close aria-label="Close">×</button></div><p class="muted" style="text-align:center">Loading your week…</p>`);
  const ws = from || weekStart(), we = addDays(ws, 6), lws = addDays(ws, -7), prevStart = addDays(ws, -56);
  let speeds = [], ans = [];
  try { [speeds, ans] = await Promise.all([Store.speeds(prevStart).catch(() => []), Store.analyses(prevStart).catch(() => [])]); } catch (x) {}
  const inW = (d) => d >= ws && d <= we, inL = (d) => d >= lws && d < ws;
  const ses = S.sessions || [], wo = S.workouts || [];
  const stat = (f) => ({ now: f(inW), last: f(inL) });
  const sessions = stat((w) => ses.filter((x) => w(x.day)).length);
  const ovOf = (b) => Number(`${Math.floor(b / 6)}.${b % 6}`), balls = stat((w) => ses.filter((x) => w(x.day)).reduce((a, x) => a + ballsIn(num(x.overs) || 0), 0)); // overs add up in balls
  const overs = { now: ovOf(balls.now), last: ovOf(balls.last), diff: ovOf(Math.abs(balls.now - balls.last)) };
  const gym = stat((w) => { const d = new Set(wo.map((x) => x.day)); return wo.filter((x) => w(x.day)).length + ses.filter((x) => x.kind === "gym" && w(x.day) && !d.has(x.day)).length; }); // gym logged by hand counts too
  const faced = stat((w) => ses.filter((x) => w(x.day)).reduce((a, x) => a + facedOf(x), 0));
  const fast = stat((w) => speeds.filter((x) => w(x.day)).reduce((a, x) => Math.max(a, x.kmh), 0));
  // Big number tiles. More overs isn't "better" (a jump can mean injury), so overs stay a neutral colour.
  const tile = (k, st, col, unit = "", plain) => { const n = st.now || 0, l = st.last || 0; if (!n && !l) return "";
    const df = st.diff !== undefined ? st.diff : Math.abs(Math.round((n - l) * 10) / 10), same = n === l;
    return `<div class="wkt" style="--c:${col}"><span>${k}</span><b>${n}${unit ? `<small>${unit}</small>` : ""}</b><em${same || plain ? "" : ` style="color:${n > l ? "var(--lime)" : "var(--coral)"}"`}>${same ? "Same as" : `${n > l ? "▲" : "▼"} ${df} vs`} ${from ? "week before" : "last week"}</em></div>`; };
  // Technique: newest analysis this week vs the one before it (same type)
  let tech = "";
  const thisWk = ans.find((a) => inW(a.day));
  if (thisWk) {
    const before = ans.find((a) => a !== thisWk && a.mode === thisWk.mode && (a.style || null) === (thisWk.style || null) && a.day < ws) || ans.find((a) => a !== thisWk && a.mode === thisWk.mode && new Date(a.created_at) < new Date(thisWk.created_at));
    const cur = { ...(thisWk.data.raw || {}), ...(thisWk.data.speed || {}) }, old = before ? { ...(before.data.raw || {}), ...(before.data.speed || {}) } : null;
    const rows = Object.keys(LABEL).filter((k) => cur[k] !== null && cur[k] !== undefined && !isNaN(cur[k])).map((k) => {
      const [lab, f] = LABEL[k], o = old && old[k] !== null && old[k] !== undefined ? old[k] : null;
      let ch = `<span class="muted">first one</span>`, better = 0;
      if (o !== null) { const d = (cur[k] - o) * (BETTER[k] || 1), rel = Math.abs(cur[k] - o) / (Math.abs(o) || 1); better = rel < 0.03 ? 0 : d > 0 ? 1 : -1; ch = better === 0 ? `<span class="muted">about the same</span>` : better > 0 ? `<span style="color:var(--lime)">▲ better (was ${f(o)})</span>` : `<span style="color:var(--coral)">▼ was ${f(o)}</span>`; }
      return { html: `<div style="display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--s2)"><b style="flex:1">${lab}</b><b>${f(cur[k])}</b><span style="min-width:120px;text-align:right;font-size:14px">${ch}</span></div>`, better };
    });
    const ups = rows.filter((r) => r.better > 0).length, downs = rows.filter((r) => r.better < 0).length;
    tech = `<div class="card" style="background:var(--s1)"><h2>Technique <span class="muted" style="font-size:14px;font-weight:600">${thisWk.mode === "bat" ? "batting" : thisWk.style === "spin" ? "spin bowling" : "bowling"} analysis</span></h2>
      <p class="soft" style="margin:0 0 6px">${old ? (ups > downs ? `Nice: ${ups} thing${ups === 1 ? "" : "s"} got better since your last analysis.` : downs > ups ? `${downs} thing${downs === 1 ? "" : "s"} slipped since last time. Check you filmed from the same spot, then go back to your drills.` : "Pretty steady since last time.") : "Your first analysis. Do another next week and this will show what's improved."}</p>
      ${rows.map((r) => r.html).join("")}</div>`;
  } else if (!from) {
    tech = `<div class="card" style="background:var(--s1)"><h2>Technique</h2><p class="soft" style="margin:0 0 10px">No AI analysis this week yet. Do one a week, filmed from the same spot, and this shows exactly what's improved.</p><button class="btn" id="wkan">Do this week's analysis</button></div>`;
  }
  let lb = "";
  if (S.profile.leaderboard && ws === weekStart()) {
    try { const rows = await Store.leaderboard("squad", "speedweek"); const me = rows.find((r) => r.me); lb = me ? `<p class="soft" style="margin:0">You're <b style="color:var(--lime)">#${me.pos}</b> for fastest ball in your squads this week.</p>` : ""; } catch (x) {}
  }
  let goal = {}; try { goal = JSON.parse(pref("weekGoal", "{}")); } catch (x) {}
  const goalWk = from ? addDays(ws, 7) : ws; // looking back: rate that week's goal and set the next one
  const lastGoal = goal.week === addDays(goalWk, -7) ? goal.text : null, thisGoal = goal.week === goalWk ? goal.text : null;
  if (!$("sheet-title") || $("sheet-title").textContent !== title) return; // closed while it was loading
  const days = new Set([...ses, ...wo].filter((x) => inW(x.day)).map((x) => x.day)).size, D = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // The week at a glance: how hard each day was, out of 21.
  const wkDays = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(ws, i)), sv = wkDays.map((d) => (d > today() ? 0 : Number(strainOf(d)) || 0)), big = sv.indexOf(Math.max(...sv));
  const over = `<div class="wkh"><span class="wkd">${`${D(ws)} to ${D(we)}`.toUpperCase()}</span>
    <div class="wkn"><b>${days}</b><p><strong>${days === 1 ? "day" : "days"} on</strong>${balls.now ? `${balls.now} ${balls.now === 1 ? "ball" : "balls"} bowled` : bats() && faced.now ? `${faced.now} ${faced.now === 1 ? "ball" : "balls"} faced` : "out of 7"}</p></div>
    <div class="wkc" role="img" aria-label="Strain each day: ${wkDays.map((d, i) => `${new Date(d + "T12:00:00").toLocaleDateString("en-AU", { weekday: "long" })} ${sv[i]}`).join(", ")}">${sv.map((v, i) => `<div><u style="color:${strainColor(v)}">${v ? v : ""}</u><i><s style="height:${v ? Math.max(8, v / 21 * 100) : 0}%;--c:${strainColor(v)};animation-delay:${i * 60}ms"></s></i><em${wkDays[i] === today() ? ' class="td"' : ""}>${"MTWTFSS"[i]}</em></div>`).join("")}</div>
    <p class="wkf">${Math.max(...sv) ? `Strain out of 21. Hardest day: <b>${new Date(wkDays[big] + "T12:00:00").toLocaleDateString("en-AU", { weekday: "long" })}</b>` : "Nothing logged yet this week."}</p></div>`;
  $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">${title}</h2><button class="close" data-close aria-label="Close">×</button></div>
    ${over}
    <div class="wkg">${tile("SESSIONS", sessions, "var(--lime)")}${tile("OVERS", overs, "var(--sky)", "", true)}${bats() ? tile("BALLS FACED", faced, BAT_COL, "", true) : ""}${tile("GYM", gym, "#B08CFF")}${tile("FASTEST", fast, "var(--gold)", "km/h")}</div>${lb}
    ${from ? `<button class="btn" id="wkshare" style="margin-bottom:12px">Share my week</button>` : ""}
    ${from && !S.workouts.length ? "" : gymProgress(ws)}
    ${tech}
    ${from && S.sessions.filter((x) => x.kind === "match").length < 3 ? "" : bestWhen()}
    ${lastGoal ? `<div class="card" style="background:var(--s1)"><h2>${from ? "How did your goal go?" : "Last week's goal"}</h2><p style="margin:0 0 10px">"${esc(lastGoal)}"</p><div style="display:flex;gap:8px">${["Nailed it", "Partly", "Not this time"].map((x) => `<button class="btn ${goal.result === x ? "" : "ghost"}" data-gr="${x}" style="flex:1;min-height:44px;font-size:14px">${x}</button>`).join("")}</div></div>` : ""}
    <div class="card" style="background:var(--s1)"><h2>${from ? (thisGoal ? "Next week's goal" : "Set a goal for next week") : thisGoal ? "This week's goal" : "Set a goal for this week"}</h2>
      <label class="f" style="margin:0 0 10px">One thing you'll work on<input id="wkg" maxlength="100" value="${esc(thisGoal || "")}" placeholder="e.g. Land with a firm front leg every ball"></label>
      <button class="btn" id="wkgs">${thisGoal ? "Update goal" : "Save goal"}</button></div>
    <p class="note">Your check-in is private. Weekly leaderboards reset every Monday.</p>`;
  if ($("wkan")) $("wkan").onclick = () => analyseSheet();
  $("sheet-body").querySelectorAll("[data-gr]").forEach((b) => (b.onclick = () => { goal.result = b.dataset.gr; setPref("weekGoal", JSON.stringify(goal)); toast(b.dataset.gr === "Nailed it" ? `Legend. Set a new one for ${from ? "next" : "this"} week.` : "All good. Keep at it."); weekSheet(from); }));
  $("wkgs").onclick = () => { const t = $("wkg").value.trim(); if (!t) return toast("Type a goal first"); setPref("weekGoal", JSON.stringify({ week: goalWk, text: t })); toast("Goal saved"); weekSheet(from); };
  if ($("wkshare")) $("wkshare").onclick = () => shareDaySheet(we);
}

// ---------- leaderboards: off until the player switches them on ----------
async function leaderSheet() {
  let metric = pref("lbMetric2", "speedweek"), scope = pref("lbScope", "squad");
  const draw = async () => {
    const on = !!S.profile.leaderboard, first = String(S.profile.name || "").trim().split(/\s+/), shown = first[0] + (first[1] ? " " + first[1][0] + "." : "");
    const tab = (k, v, cur, l) => `<button class="btn ${v === cur ? "" : "ghost"}" data-${k}="${v}" aria-pressed="${v === cur}" style="flex:1;min-height:44px;font-size:15px">${l}</button>`;
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Leaderboard</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div class="card" style="background:var(--s1);display:flex;align-items:center;gap:12px">
      <div style="flex:1"><b>Show me on leaderboards</b><br><span class="muted" style="font-size:14px">${on ? `You show as <b>${esc(shown)}</b> (first name and last initial only).` : "Off. Nobody can see you until you switch this on."}</span></div>
      <button class="btn ${on ? "" : "ghost"}" id="lbtog" role="switch" aria-checked="${on}" style="width:auto;min-width:72px">${on ? "On" : "Off"}</button></div>
    <div style="display:flex;gap:6px;margin-bottom:8px">${tab("lm", "speedweek", metric, "Fastest week")}${tab("lm", "speed", metric, "Fastest ever")}${tab("lm", "streak", metric, "Streak")}${tab("lm", "week", metric, "Sessions")}</div>
    <div style="display:flex;gap:8px;margin-bottom:12px">${tab("ls", "squad", scope, "My squads")}${tab("ls", "club", scope, "My club")}${tab("ls", "all", scope, "Everyone")}</div>
    <div id="lblist"><p class="muted" style="text-align:center">Loading…</p></div>
    <p class="note">${metric === "speed" ? "Best speed ever, from the speed check or AI analysis. Speeds are estimates." : metric === "speedweek" ? "Fastest ball since Monday. Resets every Monday, so everyone gets a fresh shot." : metric === "streak" ? "Days in a row with a check-in, session, workout or drill. Badges show the biggest milestone reached: 🔥7, 🔥14, 🔥30, 🔥50, 🔥100." : "Diary entries since Monday. Resets every Monday."} Only players who've switched leaderboards on are shown.</p>`;
    $("lbtog").onclick = async () => { try { await Store.setLeaderboard(S.user.id, !on); S.profile.leaderboard = !on; toast(!on ? "You're on the leaderboard" : "You're hidden from leaderboards"); draw(); } catch (x) { toast(/leaderboard/.test(x.message || "") ? "Leaderboards are still being switched on. Try again soon." : "Could not save. Try again."); } };
    $("sheet-body").querySelectorAll("[data-lm]").forEach((b) => (b.onclick = () => { metric = b.dataset.lm; setPref("lbMetric2", metric); draw(); }));
    $("sheet-body").querySelectorAll("[data-ls]").forEach((b) => (b.onclick = () => { scope = b.dataset.ls; setPref("lbScope", scope); draw(); }));
    let rows = [];
    if (scope === "club" && !String(S.profile.club || "").trim()) { if ($("lblist")) $("lblist").innerHTML = `<p class="empty">Add your club in <b>Me</b> to see who's leading at your club. Spell it the same as your mates (e.g. "Holland Park").</p>`; return; }
    try { rows = await Store.leaderboard(scope, metric); } catch (x) { if ($("lblist")) $("lblist").innerHTML = `<p class="err">${/leaderboard/.test(x.message || "") ? "Leaderboards are still being switched on." : "Couldn't load the leaderboard."}</p>`; return; }
    if (!$("lblist")) return;
    const unit = metric === "week" ? "" : metric === "streak" ? " days" : " km/h";
    const badge = (v) => { if (metric !== "streak") return ""; const m = [100, 50, 30, 14, 7].find((x) => v >= x); return m ? ` <span class="sk-badge">🔥${m}</span>` : ""; };
    const medal = (p) => (p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : p);
    $("lblist").innerHTML = rows.length ? `<div class="card" style="padding:6px 14px">${rows.map((r) => `<div class="entry" style="padding:10px 0;${r.me ? "background:rgba(200,240,49,.08);margin:0 -14px;padding:10px 14px" : ""}">
      <span style="flex:none;width:30px;font-weight:800;font-size:${r.pos <= 3 ? 20 : 16}px;text-align:center">${medal(r.pos)}</span>
      <div style="flex:1;font-weight:${r.me ? 800 : 600}">${esc(r.name)}${badge(r.value)}${r.me ? ' <span class="muted" style="font-size:13px">(you)</span>' : ""}</div>
      <b style="font-size:18px;color:${r.pos === 1 ? "var(--lime)" : "var(--ink)"}">${r.value}${unit}</b></div>`).join("")}</div>`
      : `<p class="empty">${scope === "club" ? `Nobody else from ${esc(S.profile.club)} is on the leaderboard yet. Get your clubmates to add the same club name in Me and switch the leaderboard on.` : scope === "squad" ? (on ? "Nobody in your squads is on the leaderboard yet. Get your mates to switch it on." : "Switch yourself on, and get your squad to do the same.") : on ? "No one's on here yet. Be the first." : "No one's on here yet. Switch yourself on to be the first."}${metric === "streak" ? " Check in or train today to start your streak." : metric !== "week" ? " Do a speed check to get your speed on the board." : ""}</p>`;
  };
  openSheet(""); draw();
}

// ---------- mindset: how pros get their head right ----------
const ROUTINE_DEFAULT = { reset: "Walk back slowly and let out one long breath", focus: "Pick one small target", word: "Smooth" };
const PREP = [
  ["Night before", ["Pack my bag (whites, boots, gear, water, snacks)", "Lights out at a decent time", "Picture my best over or innings for 2 minutes"]],
  ["Morning", ["Proper breakfast and a big drink of water", "Read my routine and my trigger word", "Leave early so I'm not rushed"]],
  ["At the ground", ["Full warm-up: jog, stretches, sprints", "A few balls or throwdowns at match pace", "Box breathing for 1 minute"]],
  ["Before I bat or bowl", ["One clear plan (e.g. hit the top of off, or watch the ball and play late)", "Say my trigger word", "Only the next ball counts"]],
];
function mindsetSheet() {
  const home = () => {
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Mindset</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft" style="margin-top:0">At the top level, everyone has skill. What separates the best is what's going on between their ears: routines, staying calm, and forgetting the last ball fast.</p>
    ${[["breathe", "Breathe and reset", "One minute to calm nerves", "var(--sky)"], ["routine", "My pre-ball routine", "The same 3 steps before every ball", "var(--lime)"], ["prep", "Match-day prep", "A checklist from the night before to your first ball", "var(--gold)"], ["mistake", "After a bad ball or getting out", "Reset in 10 seconds", "var(--coral)"], ["visual", "Picture it", "A guided 2-minute visualisation", "#46D17A"], ["reflect", "After the game", "3 quick questions, saved to your diary", "#B08CFF"], ["pros", "What the best players do", "6 habits of a strong mind", "var(--ink)"]]
      .map(([k, t, d, c]) => `<button class="card" data-ms="${k}" style="display:flex;width:100%;align-items:center;gap:12px;text-align:left;background:var(--s1);margin-bottom:8px;border:1px solid var(--line)"><span style="flex:none;width:10px;height:40px;border-radius:5px;background:${c}"></span><span style="flex:1"><b>${t}</b><br><span class="muted" style="font-size:14px">${d}</span></span><span aria-hidden="true" style="color:var(--mut);font-size:20px">→</span></button>`).join("")}`;
    $("sheet-body").querySelectorAll("[data-ms]").forEach((b) => (b.onclick = () => { const k = b.dataset.ms; if (k === "breathe") breatheSheet(); else views[k](); }));
  };
  const back = `<button class="link" id="msback" style="padding:0;min-height:36px">← Mindset</button>`;
  const wireBack = () => { if ($("msback")) $("msback").onclick = home; };
  const views = {
    routine() {
      let r = ROUTINE_DEFAULT; try { r = { ...r, ...JSON.parse(pref("routine", "{}")) }; } catch (x) {}
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">My pre-ball routine</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      <p class="soft">Top players do the same thing before every ball. It clears the last ball out and gets you ready for this one. Make yours:</p>
      <label class="f">1. Reset (between balls)<input id="rr" maxlength="80" value="${esc(r.reset)}"></label>
      <label class="f">2. Focus (just before the ball)<input id="rf" maxlength="80" value="${esc(r.focus)}"></label>
      <label class="f">3. Trigger word (one word you say to yourself)<input id="rw" maxlength="20" value="${esc(r.word)}"></label>
      <p class="muted" style="font-size:14px">Ideas: batters often watch the bowler's hand and say "watch" or "ball". Bowlers often look at their target and say "smooth", "hit it" or "top of off".</p>
      <button class="btn" id="rsave">Save my routine</button>
      <div class="card" style="background:var(--s1);margin-top:12px;border:2px solid var(--lime)"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em">READ THIS BEFORE YOU PLAY</div>
      <p style="margin:8px 0 4px"><b>1.</b> ${esc(r.reset)}</p><p style="margin:0 0 4px"><b>2.</b> ${esc(r.focus)}</p><p style="margin:0;font-size:22px;font-weight:800;color:var(--lime)">"${esc(r.word)}"</p></div>`;
      wireBack();
      $("rsave").onclick = () => { setPref("routine", JSON.stringify({ reset: $("rr").value.trim() || ROUTINE_DEFAULT.reset, focus: $("rf").value.trim() || ROUTINE_DEFAULT.focus, word: $("rw").value.trim() || ROUTINE_DEFAULT.word })); toast("Routine saved"); views.routine(); };
    },
    prep() {
      let done = {}; try { const d = JSON.parse(pref("prep", "{}")); if (d.day === today()) done = d.done || {}; } catch (x) {}
      const total = PREP.reduce((a, [, xs]) => a + xs.length, 0), n = Object.values(done).filter(Boolean).length;
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Match-day prep</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      <p class="soft">Good preparation means fewer things to worry about, so your head is free for cricket. Ticks reset each day.</p>
      <p style="font-weight:800;color:var(--lime)">${n} of ${total} done</p>
      ${PREP.map(([title, xs], gi) => `<div class="daytitle">${title}</div><div class="card" style="background:var(--s1);padding:4px 14px">${xs.map((x, i) => { const k = gi + "-" + i, on = !!done[k]; return `<label style="display:flex;gap:12px;align-items:center;padding:10px 0;min-height:44px;border-top:${i ? "1px solid var(--s2)" : "0"}"><input type="checkbox" data-pk="${k}" ${on ? "checked" : ""} style="width:22px;height:22px;flex:none"><span style="${on ? "text-decoration:line-through;color:var(--mut)" : ""}">${esc(x)}</span></label>`; }).join("")}</div>`).join("")}`;
      wireBack();
      $("sheet-body").querySelectorAll("[data-pk]").forEach((c) => (c.onchange = () => { done[c.dataset.pk] = c.checked; setPref("prep", JSON.stringify({ day: today(), done })); views.prep(); }));
    },
    mistake() {
      let r = ROUTINE_DEFAULT; try { r = { ...r, ...JSON.parse(pref("routine", "{}")) }; } catch (x) {}
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">After a bad ball</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      <p class="soft">Everyone bowls bad balls and gets out. The best players just move on faster. Use the 3 Rs:</p>
      ${[["Recognise", "Notice it: “that was a bad ball” or “I'm angry”. Naming it takes the sting out.", "var(--coral)"], ["Release", "Let it go with something physical: a long breath out, wipe the ball on your pants, or adjust your gloves.", "var(--gold)"], ["Refocus", `Back to your routine and your word: "${r.word}". Only the next ball counts.`, "var(--lime)"]]
        .map(([t, d, c], i) => `<div class="card" style="background:var(--s1);border-left:6px solid ${c}"><b style="font-size:18px;color:${c}">${i + 1}. ${t}</b><p class="soft" style="margin:6px 0 0">${esc(d)}</p></div>`).join("")}
      <div class="card" style="background:var(--s1)"><b>Got out?</b><p class="soft" style="margin:6px 0 0">Give yourself 5 minutes to be annoyed. Then ask one question: "What's one thing I'd do differently?" Write it in your diary, and you're done with it.</p></div>
      <button class="btn" id="mbreath">Do a long breath out now</button>`;
      wireBack();
      $("mbreath").onclick = () => { setPref("breath", "calm"); breatheSheet(); };
    },
    visual() {
      const steps = [
        ["Get comfy", "Sit or lie down. Close your eyes. Take three slow breaths."],
        ["See the ground", "Picture where you're playing: the pitch, the grass, the sounds, the weather."],
        ["Your routine", "See yourself doing your pre-ball routine, calm and in control."],
        ["Your best ball", "Watch yourself bowl your best ball or play your best shot. See it in slow motion, then full speed. Feel it."],
        ["Again", "Do it twice more. Same smooth action, same great result."],
        ["Something goes wrong", "Now picture a bad ball, or getting beaten. See yourself breathe out, reset, and nail the next one."],
        ["Open your eyes", "Take one big breath. You're ready."],
      ];
      let i = -1, timer = null;
      const show = () => {
        clearTimeout(timer);
        if (!$("vstep")) return;
        if (i >= steps.length) { $("vstep").innerHTML = `<b style="font-size:22px;color:var(--lime)">Done.</b><p class="soft">Do this the night before a game, or while you wait to bat.</p>`; $("vgo").textContent = "Start again"; i = -1; return; }
        const [t, d] = steps[i];
        $("vstep").innerHTML = `<div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.08em">STEP ${i + 1} OF ${steps.length}</div><b style="font-size:22px">${t}</b><p class="soft" style="font-size:18px">${d}</p>`;
        timer = setTimeout(() => { i++; show(); }, 17000);
      };
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Picture it</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      <p class="soft">Lots of top players picture their game before they play. Your brain practises without your body. About 2 minutes, and it moves on by itself.</p>
      <div class="card" id="vstep" style="background:var(--s1);min-height:160px" aria-live="polite"><p class="soft" style="margin:0">Tap start when you're settled.</p></div>
      <div class="row2"><button class="btn ghost" id="vnext">Next</button><button class="btn" id="vgo">Start</button></div>`;
      wireBack();
      $("vgo").onclick = () => { i = 0; $("vgo").textContent = "Restart"; show(); };
      $("vnext").onclick = () => { i = Math.min(steps.length, i + 1); show(); };
    },
    reflect() {
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">After the game</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      <p class="soft">Two minutes now beats a week of replaying it in your head. Win or lose, answer these:</p>
      <label class="f">What went well?<textarea id="q1" maxlength="300" rows="2"></textarea></label>
      <label class="f">What did I learn?<textarea id="q2" maxlength="300" rows="2"></textarea></label>
      <label class="f">One thing to work on next time<textarea id="q3" maxlength="200" rows="2"></textarea></label>
      <p class="err" id="qerr"></p><button class="btn" id="qsave">Save to my diary</button>`;
      wireBack();
      $("qsave").onclick = async () => {
        const a = $("q1").value.trim(), b = $("q2").value.trim(), c = $("q3").value.trim();
        if (!a && !b && !c) return ($("qerr").textContent = "Write at least one answer.");
        try { const had = await addToToday(["Reflection", a && `went well: ${a}`, b && `learnt: ${b}`].filter(Boolean).join(" · "), { kind: "match" }, c || null); closeSheet(); render(); toast(had ? "Added to today's session" : "Saved to your diary"); }
        catch (x) { $("qerr").textContent = "Could not save. Try again."; }
      };
    },
    pros() {
      const H = [
        ["Process, not results", "They focus on what they can do this ball (a good line, watching the ball), not the score or what people think."],
        ["Control the controllables", "Weather, umpires and the pitch aren't up to you. Your effort, attitude and preparation are."],
        ["The same routine, every ball", "A routine is a reset button. It makes ball 1 and ball 100 feel the same."],
        ["Talk to yourself like a coach", "Short, positive cues (“watch it”, “smooth”) beat “don't stuff this up”."],
        ["Short memory", "Great ball or terrible ball, it's gone. They treat every ball as a fresh start."],
        ["Prepare so you can relax", "Doing the work in training and packing the night before means there's less to worry about on game day."],
      ];
      $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">What the best players do</h2><button class="close" data-close aria-label="Close">×</button></div>${back}
      ${H.map(([t, d], i) => `<div class="card" style="background:var(--s1)"><b style="font-size:17px">${i + 1}. ${t}</b><p class="soft" style="margin:6px 0 0">${esc(d)}</p></div>`).join("")}
      <p class="note">Feeling really nervous, down or stressed a lot of the time? Talk to a parent, coach or someone you trust. That's what strong players do too.</p>`;
      wireBack();
    },
  };
  openSheet(""); home();
}

// ---------- bowl faster: drills to add to My drills ----------
const FASTER = "Bowling faster";
const SPEED_DRILLS = [
  ["Run-up build", "Mark your run-up. Start slow and build smoothly so your fastest strides are the last three into the crease. No sprint-then-slow-down.", "6 balls", "nets"],
  ["Front-leg block", "From 3 steps, land on a long, straight front leg and stop over it, like hitting a wall. Then do it off your full run.", "3 short + 6 full balls", "nets"],
  ["Coil and fire", "Stand in your load-up position, side-on. Turn the hips first, then let the chest and arm follow fast. Feel the stretch across your middle.", "2 × 6 balls", "nets"],
  ["Max-intent six", "Six balls as fast as you can with good form, resting a minute between. Film one and check your speed. These count towards your overs.", "6 balls", "nets"],
  ["Towel whips", "Hold a small towel like a ball and go through your action. Make the towel snap at the front. Fast arm, relaxed grip.", "2 × 10", "nets"],
  ["Med ball side throws", "Stand side-on to a wall with a light (2 to 3 kg) med ball. Turn hips then shoulders and throw it hard into the wall.", "3 × 6 each side", "gym"],
  ["Broad jumps", "Jump forward as far as you can, land softly, reset. Builds the power you push off with.", "3 × 5", "gym"],
  ["Sprint starts", "Sprint 20 m flat out from a standing start. Walk back to rest.", "6 × 20 m", "gym"],
];
async function addDrills(list) {
  const have = new Set((S.profile.drills || []).map((d) => d.name));
  const add = list.filter(([name]) => !have.has(name)).map(([name, how, dose, type]) => ({ name, how, dose, type, fix: FASTER, added: today(), done: null }));
  const all = (S.profile.drills || []).concat(add).slice(-20);
  await Store.saveDrills(S.user.id, all); S.profile.drills = all; return add.length;
}
function fasterSheet(kmh) {
  const have = () => new Set((S.profile.drills || []).map((d) => d.name));
  const draw = () => {
    const h = have();
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Want to bowl faster?</h2><button class="close" data-close aria-label="Close">×</button></div>
    <p class="soft" style="margin-top:0">${kmh ? `You're at about ${kmh} km/h. ` : ""}Speed comes from a smooth run-up, a strong front leg, a fast turn of the hips, and power from the gym. Add these to your plan, then tick them off. Each one you tick goes in your diary.</p>
    ${SPEED_DRILLS.map(([name, how, dose, type], i) => `<div class="card" style="background:var(--s1);margin-bottom:8px"><div style="display:flex;gap:10px;align-items:flex-start">
      <div style="background:${type === "gym" ? "var(--sky)" : "var(--lime)"};font-size:10px;flex:none;color:#000;font-weight:800;padding:4px 7px;border-radius:8px;margin-top:2px">${type === "gym" ? "GYM" : "NETS"}</div>
      <div style="flex:1"><b>${esc(name)}</b> <span style="color:var(--gold);font-weight:700;font-size:14px">${esc(dose)}</span><div class="soft" style="font-size:14px;margin-top:2px">${esc(how)}</div></div>
      <button class="btn ${h.has(name) ? "" : "ghost"}" data-fd="${i}" style="width:auto;min-height:40px;padding:6px 12px;font-size:14px" ${h.has(name) ? "disabled" : ""} aria-label="Add ${esc(name)} to my drills">${h.has(name) ? "✓ Added" : "Add"}</button></div></div>`).join("")}
    <p class="err" id="fderr"></p>
    <button class="btn" id="fdall">Add all to my drills</button>
    <p class="note" style="margin-top:10px">Fast bowling is hard on young bodies. Warm up first, keep within your weekly overs, and learn gym moves from a coach. Stop if anything hurts.</p>`;
    const fail = (x) => { $("fderr").textContent = /drills/.test(x.message || "") ? "Drills are still being switched on. Try again soon." : "Could not save. Try again."; };
    $("sheet-body").querySelectorAll("[data-fd]").forEach((b) => (b.onclick = async () => { try { await addDrills([SPEED_DRILLS[Number(b.dataset.fd)]]); draw(); toast("Added to Gym → My drills"); } catch (x) { fail(x); } }));
    $("fdall").onclick = async () => { try { const n = await addDrills(SPEED_DRILLS); draw(); toast(n ? `Added ${n} drills to Gym → My drills` : "They're all in your plan already"); } catch (x) { fail(x); } };
  };
  openSheet(""); draw();
}

// ---------- breathing: a guided reset before you bat or bowl ----------
const BREATHS = {
  box: { name: "Box breathing", use: "Calms nerves before you bat or bowl.", steps: [["Breathe in", 4], ["Hold", 4], ["Breathe out", 4], ["Hold", 4]], rounds: 5 },
  calm: { name: "Long breath out", use: "Settles you down fast after a bad ball or getting out.", steps: [["Breathe in", 4], ["Breathe out slowly", 6]], rounds: 6 },
};
function breatheSheet() {
  let timer = null, kind = pref("breath", "box");
  const stop = () => { clearTimeout(timer); timer = null; };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const draw = () => {
    stop();
    const b = BREATHS[kind];
    $("sheet-body").innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Breathe and reset</h2><button class="close" data-close aria-label="Close">×</button></div>
    <div class="chips" role="radiogroup" aria-label="Type of breathing" style="display:flex;gap:8px;margin-bottom:12px">${Object.entries(BREATHS).map(([k, v]) => `<button class="btn ${k === kind ? "" : "ghost"}" data-bk="${k}" role="radio" aria-checked="${k === kind}" style="flex:1;min-height:44px;font-size:15px">${v.name}</button>`).join("")}</div>
    <p class="soft" style="margin:0 0 8px;text-align:center">${b.use}</p>
    <div style="display:grid;place-items:center;height:280px">
      <div id="bcirc" style="width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,#C8F031 0%,#6E8A16 100%);display:grid;place-items:center;transition:transform 4s ease-in-out;transform:scale(1)">
      <div style="text-align:center;color:#000"><div id="bword" style="font-weight:800;font-size:17px">Ready?</div><div id="bnum" style="font-weight:800;font-size:28px"></div></div></div></div>
    <p class="muted" id="bround" style="text-align:center;margin:0 0 12px" aria-live="polite">${b.rounds} rounds, about ${Math.round(b.rounds * b.steps.reduce((a, x) => a + x[1], 0) / 6) / 10} minutes.</p>
    <button class="btn" id="bgo">Start</button>
    <div class="card" style="background:var(--s1);margin-top:12px"><h2>Between balls</h2>
    <p class="soft" style="margin:0 0 6px">• One slow breath out as you walk back or reset.</p>
    <p class="soft" style="margin:0 0 6px">• Pick one small target: a spot on the pitch, or where the ball's coming from.</p>
    <p class="soft" style="margin:0">• Last ball's gone. Only the next one counts.</p></div>`;
    $("sheet-body").querySelectorAll("[data-bk]").forEach((x) => (x.onclick = () => { kind = x.dataset.bk; setPref("breath", kind); draw(); }));
    $("bgo").onclick = () => { if (timer) { draw(); return; } $("bgo").textContent = "Stop"; run(0, 0); };
  };
  const run = (round, step) => {
    const b = BREATHS[kind], c = $("bcirc"); if (!c) return stop();
    if (round >= b.rounds) {
      $("bword").textContent = "Nice."; $("bnum").textContent = ""; c.style.transform = "scale(1)";
      $("bround").textContent = "Done. Ready to go.";
      timer = null;
      const t = today(), cur = S.sessions.find((x) => x.day === t), label = cur ? (KINDS[cur.kind] || KINDS.other)[0] : "";
      const note = `${b.name} done`;
      $("bgo").textContent = cur ? `Add to today's ${label} session` : "Add to my next session";
      $("bgo").onclick = async () => {
        try {
          if (cur) { await addToToday(note); toast(`Added to today's ${label} session`); }
          else { setPref("pendingNote", note); toast("It'll go on your next session"); }
          closeSheet(); render();
        } catch (x) { toast("Could not save. Try again."); }
      };
      return;
    }
    const [word, secs] = b.steps[step];
    c.style.transitionDuration = reduce ? "0s" : `${secs}s`;
    if (/in/i.test(word)) c.style.transform = "scale(2)"; else if (/out/i.test(word)) c.style.transform = "scale(1)";
    $("bword").textContent = word; $("bround").textContent = `Round ${round + 1} of ${b.rounds}`;
    let left = secs;
    const tick = () => {
      if (!$("bnum")) return stop();
      $("bnum").textContent = left;
      if (left-- > 1) { timer = setTimeout(tick, 1000); return; }
      timer = setTimeout(() => { const ns = (step + 1) % b.steps.length; run(ns === 0 ? round + 1 : round, ns); }, 1000);
    };
    tick();
  };
  openSheet(""); draw();
}

// ---------- share card: an Instagram-story image of a speed ----------
const CARD_F = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
function cardLogo(g, x, y, size) {
  const F = CARD_F, k = size / 88;
  g.save(); g.textAlign = "left"; g.lineWidth = 9 * k; g.strokeStyle = "#C8F031"; g.beginPath(); g.arc(x, y, 40 * k, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#F2F5F3"; [-11, 0, 11].forEach((dx) => g.fillRect(x + (dx - 3) * k, y - 15 * k, 6 * k, 34 * k));
  g.font = `800 ${size}px ${F}`; g.fillText("crease", x + 66 * k, y + 30 * k);
  g.fillStyle = "#C8F031"; g.fillText(".", x + 66 * k + g.measureText("crease").width, y + 30 * k); g.restore();
}
function cardDate() { return new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }); }
// Draw a photo or video frame so it fills the whole canvas (like a phone wallpaper).
function drawCover(g, src, W, H) {
  const sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height;
  if (!sw || !sh) return;
  const sc = Math.max(W / sw, H / sh), dw = sw * sc, dh = sh * sc;
  g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
}
// Strava-style overlay: stats over the bottom of your own photo or video, on a see-through background.
function drawOverlay(kmh, { isPb = false, name = "" } = {}) {
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), F = CARD_F;
  const top = g.createLinearGradient(0, 0, 0, 360); top.addColorStop(0, "rgba(0,0,0,.55)"); top.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = top; g.fillRect(0, 0, W, 360);
  const bot = g.createLinearGradient(0, H - 900, 0, H); bot.addColorStop(0, "rgba(0,0,0,0)"); bot.addColorStop(1, "rgba(0,0,0,.8)"); g.fillStyle = bot; g.fillRect(0, H - 900, W, 900);
  cardLogo(g, 110, 170, 70);
  g.textAlign = "left"; g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 18;
  g.fillStyle = "#C8F031"; g.font = `800 40px ${F}`; g.fillText(isPb ? "NEW PB · BOWLING SPEED" : "BOWLING SPEED", 80, H - 560);
  g.fillStyle = "#fff"; g.font = `800 300px ${F}`; g.fillText(String(kmh), 66, H - 290);
  const w = g.measureText(String(kmh)).width; g.font = `700 72px ${F}`; g.fillText("km/h", 66 + w + 20, H - 300);
  g.font = `700 44px ${F}`; g.fillStyle = "rgba(255,255,255,.85)"; g.fillText((name ? name + " · " : "") + cardDate(), 80, H - 200);
  g.fillStyle = "#C8F031"; g.font = `800 44px ${F}`; g.fillText("creasecricket.app", 80, H - 120);
  return c;
}
// Sticker: just the stats with no background, to paste on top of your own Instagram or TikTok story.
function drawSticker(kmh, { isPb = false, name = "" } = {}) {
  const W = 900, H = 560, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), F = CARD_F;
  g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 22; g.textAlign = "center";
  cardLogo(g, W / 2 - 120, 70, 56);
  g.fillStyle = "#C8F031"; g.font = `800 34px ${F}`; g.fillText(isPb ? "NEW PB · BOWLING SPEED" : "BOWLING SPEED", W / 2, 180);
  g.fillStyle = "#fff"; g.font = `800 230px ${F}`; g.fillText(String(kmh), W / 2 - 70, 400);
  const w = g.measureText(String(kmh)).width; g.textAlign = "left"; g.font = `700 60px ${F}`; g.fillText("km/h", W / 2 - 70 + w / 2 + 14, 395);
  g.textAlign = "center"; g.font = `700 36px ${F}`; g.fillStyle = "#fff"; g.fillText((name ? name + " · " : "") + "creasecricket.app", W / 2, 490);
  return c;
}
function drawSpeedCard(kmh, { isPb = false, name = "" } = {}) {
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), F = CARD_F;
  const LIME = "#C8F031", INK = "#F2F5F3", MUT = "#9AA59F", TRACK = "#1C2320";
  const bg = g.createRadialGradient(W / 2, 760, 80, W / 2, 760, 1100); bg.addColorStop(0, "#16201A"); bg.addColorStop(1, "#000"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  cardLogo(g, W / 2 - 150, 200, 88);
  const cx = W / 2, cy = 860, r = 330, a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, frac = Math.max(0.04, Math.min(1, kmh / 160));
  g.lineCap = "round"; g.lineWidth = 46; g.strokeStyle = TRACK; g.beginPath(); g.arc(cx, cy, r, a0, a0 + sweep); g.stroke();
  g.strokeStyle = LIME; g.beginPath(); g.arc(cx, cy, r, a0, a0 + sweep * frac); g.stroke();
  g.fillStyle = MUT; g.font = `800 40px ${F}`; g.fillText("BOWLING SPEED", cx, cy - 150);
  g.fillStyle = INK; g.font = `800 260px ${F}`; g.fillText(String(kmh), cx, cy + 80);
  g.fillStyle = MUT; g.font = `700 64px ${F}`; g.fillText("km/h", cx, cy + 170);
  if (isPb) {
    g.font = `800 52px ${F}`; const t = "NEW PB", w = g.measureText(t).width + 90, y = cy + 300;
    g.fillStyle = LIME; g.beginPath(); g.roundRect ? g.roundRect(cx - w / 2, y - 62, w, 92, 46) : g.rect(cx - w / 2, y - 62, w, 92); g.fill();
    g.fillStyle = "#000"; g.fillText(t, cx, y);
  }
  if (name) { g.fillStyle = INK; g.font = `800 72px ${F}`; g.fillText(name, cx, 1420); }
  g.fillStyle = MUT; g.font = `600 44px ${F}`; g.fillText(cardDate(), cx, name ? 1500 : 1440);
  g.fillStyle = INK; g.font = `700 50px ${F}`; g.fillText("How fast do you bowl?", cx, 1700);
  g.fillStyle = LIME; g.font = `800 50px ${F}`; g.fillText("creasecricket.app", cx, 1780);
  return c;
}
// Record a video with the stats on top (up to 15 seconds), right here on the phone.
async function recordOverlayVideo(file, overlay, progress) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error("This phone can't make videos here. Use a photo or the sticker instead.");
  const types = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error("This phone can't make videos here. Use a photo or the sticker instead.");
  const v = document.createElement("video"); v.src = URL.createObjectURL(file); v.muted = true; v.playsInline = true;
  v.style.cssText = "position:fixed;left:-9999px;width:2px;height:2px"; document.body.appendChild(v);
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("Couldn't open that video.")); });
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 16e6 }), chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  // Instagram Reels and TikTok want at least a few seconds, so short clips loop until 6 seconds.
  const len = Math.max(6, Math.min(15, v.duration || 6));
  v.loop = (v.duration || 0) < len;
  // Side-on clips are landscape: cropping them to fill a tall story zoomed in ~1.8x and went blurry.
  // Show the whole clip sharp across the width instead, over a soft blurred copy of itself.
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  const land = v.videoWidth > v.videoHeight * 1.05;
  const sm = document.createElement("canvas"); sm.width = 54; sm.height = 96; const sg = sm.getContext("2d");
  const draw = () => {
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    if (land) {
      drawCover(sg, v, 54, 96); g.globalAlpha = 0.45; g.drawImage(sm, 0, 0, W, H); g.globalAlpha = 1;
      const dh = W * v.videoHeight / v.videoWidth; g.drawImage(v, 0, Math.round((H - dh) / 2 - 140), W, Math.round(dh));
    } else drawCover(g, v, W, H);
    g.drawImage(overlay, 0, 0, W, H);
  };
  draw(); rec.start(); v.currentTime = 0; await v.play();
  const t0 = performance.now();
  await new Promise((res) => {
    const step = () => { draw(); const el = (performance.now() - t0) / 1000; progress && progress(Math.min(1, el / len)); if (el >= len || (!v.loop && v.ended)) return res(); requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  v.pause(); await new Promise((res) => { rec.onstop = res; rec.stop(); });
  URL.revokeObjectURL(v.src); v.remove();
  return new Blob(chunks, { type: mime.split(";")[0] });
}
function shareSpeedSheet(kmh, isPb, clip) {
  let showName = false, style = "card", photo = null, video = clip || null, blob = null, busy = false;
  const first = String(S.profile.name || "").trim().split(/\s+/)[0] || "";
  const STYLES = [["card", "Card"], ["photo", "My photo"], ["video", "My video"], ["sticker", "Sticker"]];
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Share your speed</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div role="radiogroup" aria-label="Style" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px">${STYLES.map(([k, l]) => `<button class="btn ${k === style ? "" : "ghost"}" data-st="${k}" role="radio" aria-checked="${k === style}" style="min-height:44px;padding:6px 4px;font-size:14px">${l}</button>`).join("")}</div>
  <div id="shpick"></div>
  <div id="shprev" style="display:grid;place-items:center;margin-bottom:12px"></div>
  ${first ? `<label style="display:flex;align-items:center;gap:10px;margin:0 0 12px;font-weight:600;min-height:44px"><input type="checkbox" id="shname" style="width:22px;height:22px"> Put my first name on it</label>` : ""}
  <button class="btn" id="shgo">Share to Instagram or TikTok</button><button class="btn ghost" id="shsave" style="margin-top:8px">Save to camera roll</button>
  <p class="note" id="shnote" style="margin-top:10px"></p>`);
  const opts = () => ({ isPb, name: showName ? first : "" });
  const ext = () => (blob && /mp4/.test(blob.type) ? "mp4" : blob && /webm/.test(blob.type) ? "webm" : "png");
  const fname = () => `crease-speed-${kmh}.${ext()}`;
  const notes = {
    card: "Made for stories. Tap Share, pick Instagram or TikTok, and paste the caption (it's copied for you).",
    photo: "Pick a photo of you bowling and your speed goes over the top, like Strava.",
    video: "Your speed goes over the top of your video (up to 15 seconds). It's made on your phone, nothing is uploaded.",
    sticker: "Story: tap Copy sticker, open your story, tap and hold, then Paste. Reel: tap Save sticker, then in your Reel tap Stickers, then Photo (or Cutout) and pick it.",
  };
  const pickHtml = (k) => k === "photo" ? `<label class="btn ghost" style="display:flex;align-items:center;justify-content:center;cursor:pointer;margin-bottom:12px">${photo ? "Change photo" : "Choose a photo"}<input id="shph" type="file" accept="image/*" style="position:absolute;left:-9999px"></label>`
    : k === "video" ? `<label class="btn ghost" style="display:flex;align-items:center;justify-content:center;cursor:pointer;margin-bottom:12px">${video ? "Use a different video" : "Choose a video"}<input id="shvd" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>${video && clip === video ? `<p class="muted" style="margin:-6px 0 12px;font-size:14px;text-align:center">Using the clip you just timed.</p>` : ""}` : "";
  const showImg = (b, alt, checker) => { $("shprev").innerHTML = `<img alt="${alt}" src="${URL.createObjectURL(b)}" style="display:block;width:${style === "sticker" ? "80%" : "62%"};border-radius:16px;border:1px solid var(--line);${checker ? "background:repeating-conic-gradient(#2C3631 0 25%,#1C2320 0 50%) 0 0/24px 24px" : ""}">`; };
  const toBlob = (c) => new Promise((res) => c.toBlob(res, "image/png"));
  const make = async () => {
    blob = null; const my = Symbol(); make.cur = my;
    $("shnote").textContent = notes[style];
    if (style === "card") { const b = await toBlob(drawSpeedCard(kmh, opts())); if (make.cur !== my) return; blob = b; showImg(b, `Your speed card: ${kmh} km/h`); }
    else if (style === "sticker") { const b = await toBlob(drawSticker(kmh, opts())); if (make.cur !== my) return; blob = b; showImg(b, `Speed sticker: ${kmh} km/h`, true); }
    else if (style === "photo") {
      if (!photo) { $("shprev").innerHTML = ""; return; }
      const img = new Image(); img.src = URL.createObjectURL(photo); await img.decode().catch(() => {});
      const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const g = c.getContext("2d");
      g.fillStyle = "#000"; g.fillRect(0, 0, 1080, 1920); drawCover(g, img, 1080, 1920); g.drawImage(drawOverlay(kmh, opts()), 0, 0);
      const b = await toBlob(c); if (make.cur !== my) return; blob = b; showImg(b, `Your photo with ${kmh} km/h on it`);
    } else if (style === "video") {
      if (!video) { $("shprev").innerHTML = ""; return; }
      busy = true; $("shprev").innerHTML = `<p class="soft" id="shprog" style="text-align:center;margin:20px 0">Making your video… 0%</p>`;
      try {
        const b = await recordOverlayVideo(video, drawOverlay(kmh, opts()), (f) => { if ($("shprog")) $("shprog").textContent = `Making your video… ${Math.round(f * 100)}%`; });
        if (make.cur !== my) return; blob = b;
        $("shprev").innerHTML = `<video src="${URL.createObjectURL(b)}" playsinline muted loop autoplay controls style="display:block;width:62%;border-radius:16px;border:1px solid var(--line)"></video>`;
      } catch (x) { if (make.cur === my) $("shprev").innerHTML = `<p class="err" style="text-align:center">${esc(x.message || "Couldn't make the video.")}</p>`; }
      busy = false;
    }
  };
  const wire = () => {
    $("shpick").innerHTML = pickHtml(style);
    if ($("shph")) $("shph").onchange = (e) => { photo = e.target.files && e.target.files[0]; wire(); make(); };
    if ($("shvd")) $("shvd").onchange = (e) => { video = e.target.files && e.target.files[0]; wire(); make(); };
  };
  $("sheet-body").querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => {
    if (busy) return toast("One sec, still making your video");
    style = b.dataset.st;
    $("sheet-body").querySelectorAll("[data-st]").forEach((x) => { x.className = "btn " + (x === b ? "" : "ghost"); x.setAttribute("aria-checked", String(x === b)); });
    $("shgo").textContent = style === "sticker" ? "Copy sticker (for Stories)" : "Share to Instagram or TikTok";
    $("shsave").textContent = style === "sticker" ? "Save sticker to camera roll (for Reels)" : "Save to camera roll";
    wire(); make();
  }));
  if ($("shname")) $("shname").onchange = (e) => { showName = e.target.checked; if (!busy) make(); };
  wire(); make();
  const caption = `${kmh} km/h${isPb ? ", new PB" : ""} on Crease 🏏 How fast do you bowl? creasecricket.app`;
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname(); document.body.appendChild(a); a.click(); a.remove(); };
  // Share only the file (no text). With text attached, iPhones often send just the words.
  const shareFile = async () => {
    const f = new File([blob], fname(), { type: blob.type || "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (x) { /* closed the share menu */ } return true; }
    return false;
  };
  const notReady = () => { if (blob) return false; toast(busy ? "One sec, still making your video" : style === "photo" ? "Choose a photo first" : style === "video" ? "Choose a video first" : "One sec, still making your image"); return true; };
  $("shsave").onclick = async () => {
    if (notReady()) return;
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) { toast(ext() === "png" ? 'Tap "Save Image" to put it in your photos' : 'Tap "Save Video" to put it in your photos'); if (await shareFile()) return; }
    download(); toast("Saved");
  };
  $("shgo").onclick = async () => {
    if (notReady()) return;
    if (style === "sticker" && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); toast("Sticker copied. In your story, tap and hold, then Paste."); return; } catch (x) { toast("Couldn't copy it, so here's the share menu instead"); }
    }
    if (style !== "sticker") { try { await navigator.clipboard.writeText(caption); toast("Caption copied. Paste it in your post."); } catch (x) { /* fine */ } }
    if (!(await shareFile())) { download(); toast("Saved. Post it from your photos."); }
  };
}

// My speeds: every saved speed, with delete (e.g. a mate's ball saved by mistake). The PB is the fastest one left.
async function mySpeedsSheet() {
  let list = []; try { list = await Store.speeds("2000-01-01"); } catch (x) {}
  const pb = Math.round(num(S.profile.speed_pb) || 0);
  const src = (x) => x.source === "ai" ? "AI analysis" : "Speed check";
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">My speeds</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft" style="margin:0 0 10px">${pb ? `Your PB: <b style="color:var(--lime)">${pb} km/h</b>. ` : ""}Saved one by mistake, like a mate's ball? Delete it and your PB updates to the fastest one left.</p>
  ${list.length ? list.map((x) => `<div class="entry" style="align-items:center"><div style="flex:1"><div class="t">${Math.round(x.kmh)} km/h${pb && Math.round(x.kmh) === pb ? ' <span class="muted" style="font-size:13px">PB</span>' : ""}</div><div class="m">${esc(nice(x.day))} · ${esc(src(x))}</div></div><button class="x" data-spdel="${esc(x.id)}" aria-label="Delete ${Math.round(x.kmh)} km/h">×</button></div>`).join("")
    : `<p class="muted" style="margin:6px 0">No saved speeds yet.</p>`}
  ${pb && !list.some((x) => Math.round(x.kmh) === pb) ? `<p class="note" style="margin:12px 0 8px">Your PB of ${pb} km/h isn't in this list (it was saved before Crease kept every speed).</p><button class="btn ghost" id="spclearpb">Clear my PB</button>` : ""}`);
  const setPb = async (left) => { const v = left.length ? Math.max(...left.map((x) => Math.round(x.kmh))) : null; if (v !== (Math.round(num(S.profile.speed_pb)) || null)) { await Store.saveSpeedPb(S.user.id, v); S.profile.speed_pb = v; } };
  document.querySelectorAll("[data-spdel]").forEach((b) => b.onclick = async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Delete?"; b.style.color = "var(--coral)"; b.style.fontSize = "13px"; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ""; b.textContent = "×"; b.style.color = ""; b.style.fontSize = ""; } }, 3000); return; }
    try { await Store.deleteSpeed(b.dataset.spdel); await setPb(list.filter((x) => x.id !== b.dataset.spdel)); render(); toast("Speed deleted"); mySpeedsSheet(); } catch (x) { toast("Could not delete. Try again."); }
  });
  if ($("spclearpb")) $("spclearpb").onclick = async () => {
    const b = $("spclearpb"); if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tap again to clear your PB"; return; }
    try { await setPb(list); if (!list.length) { await Store.saveSpeedPb(S.user.id, null); S.profile.speed_pb = null; } render(); toast("PB updated"); mySpeedsSheet(); } catch (x) { toast("Could not save. Try again."); }
  };
}
// ---------- speed check: time the ball over a known distance ----------
const FREE_SPEED = 0;
async function speedSheet() {
  if (S.isAdmin === undefined) S.isAdmin = await Store.unlimited().catch(() => false);
  if (!hasFull() && Math.max(num(S.profile.speed_used) || 0, devUsed("speed")) >= FREE_SPEED) {
    premiumSheet("Speed checks are part of Premium.");
    const pb = Math.round(num(S.profile.speed_pb) || 0);
    $("sheet-body").insertAdjacentHTML("beforeend", `<button class="btn ghost" id="spfast2" style="margin-top:8px">Want to bowl faster? Get drills</button>`); $("spfast2").onclick = () => fasterSheet(pb);
    if (pb) { $("sheet-body").insertAdjacentHTML("beforeend", `<button class="btn ghost" id="sppb2" style="margin-top:8px">Share my PB (${pb} km/h)</button>`); $("sppb2").onclick = () => shareSpeedSheet(pb, false); }
    $("sheet-body").insertAdjacentHTML("beforeend", `<button class="btn ghost" id="spmine2" style="margin-top:8px">My speeds</button>`); $("spmine2").onclick = () => mySpeedsSheet();
    return;
  }
  const freeNote = hasFull() ? "" : `<p class="note" style="margin:0 0 12px">Your free speed check. If a reading looks wrong, it won't count, so you can re-mark the clip.</p>`;
  let pitch = Number(pref("pitch", "20.12")), slow = Number(pref("slowmo", "1"));
  const PITCHES = [[20.12, "Full pitch (22 yards)"], [19, "19 m"], [18, "18 m (U13s)"], [17, "17 m"], [16, "16 m (U10 to U12)"]];
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">How fast do I bowl?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div id="sp-body">${num(S.profile.speed_pb) ? `<button class="btn ghost" id="sppbshare" style="margin-bottom:12px">Share my PB (${Math.round(num(S.profile.speed_pb))} km/h)</button>` : ""}<button class="btn ghost" id="spfast0" style="margin-bottom:12px">Want to bowl faster? Get drills</button><button class="btn ghost" id="spmine" style="margin-bottom:12px">My speeds</button>${freeNote}
  <div class="card" style="background:var(--s1)"><h2>How it works</h2>
  <p class="soft" style="margin:0 0 6px">• Film side-on from about square leg so you can see the bowler and the batter's stumps.</p>
  <p class="soft" style="margin:0 0 6px">• The AI finds the release and follows the ball by itself. If it can't, you can step through and tap the release and when it reaches the stumps.</p>
  <p class="soft" style="margin:0 0 6px">• Use slo-mo if your phone has it. It's far more accurate than normal video.</p>
  <p class="soft" style="margin:0">• Hold the phone still (lean it on something) and keep the whole pitch in shot.</p></div>
  <label class="f">Pitch length<select id="spp">${PITCHES.map(([v, l]) => `<option value="${v}" ${v === pitch ? "selected" : ""}>${l}</option>`).join("")}</select></label>
  <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">Choose or film a clip<input id="spf" type="file" accept="video/*" style="position:absolute;left:-9999px"></label>
  <p class="note" style="margin-top:12px">Your video stays on this phone. It's an estimate: phone timing is less precise than a speed gun.</p></div>`);
  $("spfast0").onclick = () => fasterSheet(Math.round(num(S.profile.speed_pb) || 0));
  $("spmine").onclick = () => mySpeedsSheet();
  if ($("sppbshare")) $("sppbshare").onclick = () => shareSpeedSheet(Math.round(num(S.profile.speed_pb)), false);
  $("spp").onchange = () => { pitch = Number($("spp").value); setPref("pitch", String(pitch)); };
  $("spf").onchange = (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const url = URL.createObjectURL(file), body = $("sp-body");
    let rel = null, arr = null, counted = false, logged = false, fps = 30, t0 = 0, hiFps = false, zoom = false;
    body.innerHTML = `<div id="spwrap" style="position:relative;overflow:hidden;border-radius:16px;background:#111">
      <video id="spv" src="${url}" playsinline muted preload="auto" style="display:block;width:100%;max-height:50vh;transition:transform .2s"></video>
      <button class="btn ghost" id="spz" style="position:absolute;right:8px;top:8px;width:auto;min-height:40px;padding:6px 12px;font-size:14px;background:rgba(0,0,0,.6)">Zoom in</button></div>
    <p class="note" id="spfps" style="margin:6px 0 0;text-align:center">Checking the video's frame rate…</p>
    <input id="spr" type="range" min="0" max="1000" value="0" aria-label="Scrub through the video" style="width:100%;margin:8px 0 6px;min-height:36px;padding:0;background:none;border:0">
    <div style="display:flex;gap:8px;justify-content:center;margin-bottom:12px">
      <button class="btn ghost" style="width:auto" data-step="-5" aria-label="Back 5 frames">«</button><button class="btn ghost" style="width:auto" data-step="-1" aria-label="Back 1 frame">‹ frame</button>
      <button class="btn ghost" style="width:auto" data-step="1" aria-label="Forward 1 frame">frame ›</button><button class="btn ghost" style="width:auto" data-step="5" aria-label="Forward 5 frames">»</button></div>
    <label class="f" id="spslw">Filmed in<select id="sps2"><option value="1">Normal speed</option><option value="4">Slo-mo, plays 4× slower</option><option value="8">Slo-mo, plays 8× slower</option></select></label>
    <div class="row2"><button class="btn" id="spm1" style="background:var(--sky)">1. Ball released</button><button class="btn" id="spm2" style="background:var(--coral)">2. Reaches stumps</button></div>
    <p class="soft" id="spst" style="text-align:center;margin:10px 0">Step to the <b>first frame the ball is out of the hand</b>, then tap 1.</p>
    <div id="spres"></div>`;
    const v = $("spv"), sl = $("spr"), sel = $("sps2");
    sel.value = String(slow);
    sel.onchange = () => { slow = Number(sel.value); setPref("slowmo", String(slow)); show(); };
    // Zoom: tap the video to choose where to zoom, so the ball is easier to see.
    $("spz").onclick = () => { zoom = !zoom; v.style.transform = zoom ? "scale(2.2)" : "none"; $("spz").textContent = zoom ? "Zoom out" : "Zoom in"; };
    v.onclick = (ev) => { const r = v.getBoundingClientRect(); v.style.transformOrigin = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`; if (!zoom) $("spz").click(); };
    const frameAt = (t) => Math.max(0, Math.round((t - t0) * fps));
    const seekFrame = (k) => { v.pause(); const d = v.duration || 0; v.currentTime = Math.max(0, Math.min(d, t0 + (k + 0.3) / fps)); };
    // Work out the real frame rate so each step is exactly one frame.
    const detect = () => new Promise((res) => {
      if (!("requestVideoFrameCallback" in HTMLVideoElement.prototype)) return res(null);
      const times = []; let done = false;
      const finish = () => { if (done) return; done = true; v.pause(); res(times); };
      const cb = (now, m) => { times.push(m.mediaTime); if (times.length >= 24) finish(); else v.requestVideoFrameCallback(cb); };
      v.requestVideoFrameCallback(cb); v.play().catch(finish); setTimeout(finish, 2500);
    });
    v.load();
    v.addEventListener("loadedmetadata", async () => {
      sl.max = String(Math.round(v.duration * 1000));
      const times = await detect();
      let note = "Couldn't read the frame rate, so assuming 30 frames a second.";
      if (times && times.length > 6) {
        const d = []; for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0.0005) d.push(x); }
        d.sort((x, y) => x - y);
        const med = d[Math.floor(d.length / 4)] || 1 / 30; // smallest common gap = one frame (skipped frames give bigger gaps)
        fps = Math.min(480, Math.max(10, Math.round(1 / med)));
        t0 = times[0] - Math.floor(times[0] * fps) / fps;
        hiFps = fps >= 90;
        note = hiFps ? `${fps} frames a second with real timing. Great, this gives the most accurate reading.` : `${fps} frames a second.`;
      }
      if (hiFps) { slow = 1; sel.value = "1"; $("spslw").style.display = "none"; }
      $("spfps").textContent = note;
      seekFrame(0);
    });
    sl.oninput = () => { v.pause(); v.currentTime = Number(sl.value) / 1000; };
    v.addEventListener("seeked", () => { sl.value = String(Math.round(v.currentTime * 1000)); });
    body.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => seekFrame(frameAt(v.currentTime) + Number(b.dataset.step))));
    const speedFor = (frames, sm) => {
      const dt = frames / fps / sm;
      // Release is about 0.6 m in front of the bowler's popping crease, which is 1.22 m from the stumps.
      const dist = pitch - 1.22 - 0.6;
      return { dt, dist, avg: dist / dt * 3.6, gun: dist / dt * 3.6 * 1.12 }; // a speed gun reads release speed, about 12% above the average over the pitch
    };
    const show = () => {
      if (rel === null) return;
      if (arr === null) { $("spst").innerHTML = `Release marked. Now step to the <b>first frame the ball reaches the stumps</b> (or passes them) and tap 2.`; return; }
      const frames = arr - rel;
      if (frames < 1) { $("spst").textContent = "The stumps moment has to be after the release. Check the two moments."; $("spres").innerHTML = ""; return; }
      const r = speedFor(frames, slow), hi = speedFor(Math.max(0.5, frames - 1), slow), lo = speedFor(frames + 1, slow);
      if (r.dt <= 0.2 || r.gun > 170) { $("spst").textContent = `That works out at ${Math.round(r.gun)} km/h, which is faster than anyone bowls. Check the two moments and the "Filmed in" setting.`; $("spres").innerHTML = ""; return; }
      if (r.gun < 30) { $("spst").textContent = `That works out at ${Math.round(r.gun)} km/h, which looks too slow. If the clip plays in slo-mo, change "Filmed in" above.`; $("spres").innerHTML = ""; return; }
      if (!hasFull() && !counted) { counted = true; devUse("speed"); const n = (num(S.profile.speed_used) || 0) + 1; S.profile.speed_used = n; Store.countSpeed(S.user.id, n).catch(() => {}); }
      const gun = Math.round(r.gun), pb = num(S.profile.speed_pb) || 0, isPb = gun > pb;
      const spread = Math.max(1, Math.round((hi.gun - lo.gun) / 2));
      const slowHint = slow === 1 && !hiFps && r.gun < 80
        ? `<p class="soft" style="margin:10px 0 0">Does the clip play in slo-mo? Then it's really about <b>${Math.round(speedFor(frames, 4).gun)} km/h</b> (4× slower) or <b>${Math.round(speedFor(frames, 8).gun)} km/h</b> (8× slower). Change "Filmed in" above.</p>` : "";
      $("spst").textContent = `${frames} frames, so the ball took ${r.dt.toFixed(3)} s over about ${r.dist.toFixed(1)} m.`;
      $("spres").innerHTML = `<div class="card" style="background:var(--s1);text-align:center"><div class="muted" style="font-size:13px;font-weight:800;letter-spacing:.08em">ABOUT</div>
      <div style="font-size:64px;font-weight:800;letter-spacing:-.04em;line-height:1;color:var(--lime)">${gun}<span style="font-size:22px;color:var(--mut)"> km/h</span></div>
      <p class="soft" style="margin:8px 0 0">Give or take about ${spread} km/h. ${isPb ? "🎉 New PB!" : `Your PB is ${Math.round(pb)} km/h.`}</p>
      ${spread > 6 ? `<p class="note" style="margin:8px 0 0">One frame either way changes this a lot. Film in slo-mo for a tighter reading.</p>` : ""}${slowHint}
      <p class="note" style="margin:8px 0 0">TV replays are slowed by an unknown amount, so they can't be measured properly.</p></div>
      <p class="err" id="sperr"></p><button class="btn" id="spsave">Save${isPb ? " my new PB" : ""} to my diary</button><button class="btn ghost" id="spshare" style="margin-top:8px">Share my speed</button><button class="btn ghost" id="spfaster" style="margin-top:8px;border-color:var(--coral);color:var(--coral)">Want to bowl faster? Get drills</button><button class="btn ghost" id="spagain" style="margin-top:8px">${S.isAdmin ? "Time another ball" : "Re-mark this clip"}</button>`;
      $("spagain").onclick = () => { if (!hasFull()) { rel = arr = null; $("spres").innerHTML = ""; $("spst").innerHTML = "Step to the <b>first frame the ball is out of the hand</b>, then tap 1."; return; } URL.revokeObjectURL(url); speedSheet(); };
      $("spfaster").onclick = async () => {
        try { await addToToday(`Speed check: about ${gun} km/h${isPb ? " (new PB)" : ""}`, { kind: "nets" }); if (!logged) { logged = true; Store.logSpeed(gun, "check").catch(() => {}); } if (isPb) { await Store.saveSpeedPb(S.user.id, gun); S.profile.speed_pb = gun; } await refresh(); render(); } catch (x) { /* still show drills */ }
        URL.revokeObjectURL(url); fasterSheet(gun);
      };
      $("spshare").onclick = async () => {
        try { await addToToday(`Speed check: about ${gun} km/h${isPb ? " (new PB)" : ""}`, { kind: "nets" }); if (!logged) { logged = true; Store.logSpeed(gun, "check").catch(() => {}); } if (isPb) { await Store.saveSpeedPb(S.user.id, gun); S.profile.speed_pb = gun; } await refresh(); render(); } catch (x) { /* still let them share */ }
        URL.revokeObjectURL(url); shareSpeedSheet(gun, isPb, file);
      };
      $("spsave").onclick = async () => {
        try {
          await addToToday(`Speed check: about ${gun} km/h${isPb ? " (new PB)" : ""}`, { kind: "nets" }); if (!logged) { logged = true; Store.logSpeed(gun, "check").catch(() => {}); }
          if (isPb) { await Store.saveSpeedPb(S.user.id, gun); S.profile.speed_pb = gun; }
          URL.revokeObjectURL(url); await refresh(); closeSheet(); render(); toast(isPb ? "New PB saved!" : "Saved to your diary");
        } catch (x) { $("sperr").textContent = /speed_pb/.test(x.message || "") ? "Speed PBs are still being switched on. Try again soon." : "Could not save. Try again."; }
      };
    };
    $("spm1").onclick = () => { v.pause(); rel = frameAt(v.currentTime); arr = null; $("spres").innerHTML = ""; show(); };
    $("spm2").onclick = () => { v.pause(); if (rel === null) { $("spst").textContent = "Mark the release first (button 1)."; return; } arr = frameAt(v.currentTime); show(); };
  };
  let lastEvt = null, lastFile = null, lastImg = "", lastFps = 0;
  // Automatic first: the AI finds the release and follows the ball. If it can't, or the player thinks it's wrong, mark it by hand.
  const byHand = $("spf").onchange;
  $("spf").onchange = async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const body = $("sp-body");
    if (!window.Analyse) return byHand(e);
    showUploadLoading("Finding the ball", "Preparing your video…");
    body.innerHTML = `<div class="card" style="background:var(--s1);text-align:center"><p id="anp" class="soft" style="margin:0 0 12px">Finding the ball…</p>
      <div style="height:10px;border-radius:5px;background:var(--s2);overflow:hidden"><i id="anbar" style="display:block;height:100%;width:2%;background:var(--lime);transition:width .2s"></i></div>
      <p class="note" style="margin:12px 0 0">The AI is finding the release and following the ball. Keep this screen open.</p>
      <button class="btn ghost" id="sphand0" style="margin-top:12px">Skip, I'll mark it by hand</button></div>`;
    let skipped = false; $("sphand0").onclick = () => { skipped = true; hideUploadLoading(); byHand(e); };
    const pickPerson = (img, n) => new Promise((resolve) => {
      if (skipped) return resolve(0);
      const keep = body.innerHTML;
      hideUploadLoading();
      body.innerHTML = `<h2 style="font-size:20px;margin-bottom:8px">Which one is the bowler?</h2><img src="${img}" alt="Video frame with each person numbered" style="width:100%;border-radius:16px;margin-bottom:10px">
      <div class="chips">${Array.from({ length: n }, (_, i) => `<button type="button" class="chip" data-pick="${i}" style="flex:1;min-width:70px">Person ${i + 1}</button>`).join("")}</div>`;
      body.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { body.innerHTML = keep; $("sphand0").onclick = () => { skipped = true; hideUploadLoading(); byHand(e); }; showUploadLoading("Finding the ball", "Continuing the analysis…"); resolve(Number(b.dataset.pick)); }));
    });
    let r = null, why = ""; lastEvt = e; lastFile = file; lastImg = ""; lastFps = 0;
    try { r = await window.Analyse.analyse(file, { mode: "speed", arm: pref("arm", "right"), heightCm: Number(pref("height", "")) || null, pickPerson }, (msg, f) => {
      if (skipped) return;
      updateUploadLoading(msg, f);
      if ($("anp")) { $("anp").textContent = msg; $("anbar").style.width = Math.round(f * 100) + "%"; }
    }); }
    catch (x) { why = x.message || ""; }
    if (skipped) { hideUploadLoading(); return; }
    hideUploadLoading();
    if (r) { lastImg = r.image || ""; lastFps = r.fps || 0; }
    if ((!r || !r.ballKmh) && r && r.retryBall) {
      // Let the player point at the ball, then try again from there.
      const url = URL.createObjectURL(file);
      body.innerHTML = `<div class="card" style="background:var(--s1)"><h2>Show me the ball</h2><p class="soft" style="margin:0">The AI found your release but lost the ball. Step to a frame <b>just after release</b> where you can see the ball, then <b>tap the ball</b>.</p></div>
        <div id="tpw" style="position:relative;border-radius:16px;overflow:hidden;background:#111;touch-action:manipulation"><video id="tpv" src="${url}" playsinline muted preload="auto" style="display:block;width:100%;max-height:52vh;object-fit:contain"></video><canvas id="tpc" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas></div>
        <div style="display:flex;gap:8px;justify-content:center;margin:10px 0"><button class="btn ghost" style="width:auto" data-tp="-3">«</button><button class="btn ghost" style="width:auto" data-tp="-1">‹ frame</button><button class="btn ghost" style="width:auto" data-tp="1">frame ›</button><button class="btn ghost" style="width:auto" data-tp="3">»</button></div>
        <p class="err" id="tperr"></p><button class="btn ghost" id="sphand">Mark it by hand instead</button>`;
      $("sphand").onclick = () => { URL.revokeObjectURL(url); byHand(e); };
      const tv = $("tpv"), FR = 1 / Math.max(30, r.fps || 30); let first = null;
      tv.addEventListener("loadedmetadata", () => { try { tv.play().then(() => { tv.pause(); tv.currentTime = r.tRel + 3 * FR; }).catch(() => { tv.currentTime = r.tRel + 3 * FR; }); } catch (x) { tv.currentTime = r.tRel + 3 * FR; } });
      body.querySelectorAll("[data-tp]").forEach((b) => (b.onclick = () => { tv.pause(); tv.currentTime = Math.max(0, tv.currentTime + Number(b.dataset.tp) * FR); }));
      $("tpw").onclick = (ev) => {
        const rc = tv.getBoundingClientRect(), vw = tv.videoWidth || 1, vh = tv.videoHeight || 1, k = Math.min(rc.width / vw, rc.height / vh), ox = (rc.width - vw * k) / 2, oy = (rc.height - vh * k) / 2;
        const x = (ev.clientX - rc.left - ox) / (vw * k), y = (ev.clientY - rc.top - oy) / (vh * k);
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        const t = tv.currentTime;
        if (t <= r.tRel) { $("tperr").textContent = "That's before the ball's been let go. Step forward a few frames."; return; }
        if (t > r.tRel + 0.75) { $("tperr").textContent = "That's a bit late. Step back to just after release."; return; }
        const g = $("tpc").getContext("2d"), dpr = window.devicePixelRatio || 1; $("tpc").width = rc.width * dpr; $("tpc").height = rc.height * dpr; g.scale(dpr, dpr); g.strokeStyle = "#FF7A59"; g.lineWidth = 3; g.beginPath(); g.arc(ox + x * vw * k, oy + y * vh * k, 14, 0, 7); g.stroke();
        if (first) { // second tap: speed from the two taps
          const k2 = r.twoTaps(first, { x, y, t });
          if (!k2) { $("tperr").textContent = "Those two taps didn't add up. Tap the ball again a few frames on from the first tap."; return; }
          URL.revokeObjectURL(url); showAuto(k2, "Worked out from your two taps on the ball."); return;
        }
        const got = r.retryBall(x, y, t);
        if (got && got.how === "tracked") { URL.revokeObjectURL(url); showAuto(got.kmh, "Found by following the ball from your tap."); return; }
        first = { x, y, t };
        $("tperr").innerHTML = `<span style="color:var(--ink)">${got ? `About <b>${got.kmh} km/h</b> from that tap. ` : ""}For a better number, step forward 3 to 5 frames and <b>tap the ball again</b>.</span>`;
        if (got && !$("tpuse")) { $("tperr").insertAdjacentHTML("afterend", `<button class="btn" id="tpuse" style="margin-bottom:8px">Use ${got.kmh} km/h</button>`); $("tpuse").onclick = () => { URL.revokeObjectURL(url); showAuto(got.kmh, "Worked out from your tap and the release. A rough estimate."); }; }
      };
      return;
    }
    if (!r || !r.ballKmh) {
      body.innerHTML = `<div class="card" style="background:var(--s1)"><h2>Couldn't spot the ball</h2><p class="soft" style="margin:0 0 8px">${esc(why || "The ball didn't show up clearly enough.")}</p>
      <p class="soft" style="margin:0">Best results: phone sideways, held still, slo-mo, good light, plain background, bowler and ball in shot. You can mark this clip by hand instead.</p></div>
      <button class="btn" id="sphand">Mark it by hand</button>`;
      $("sphand").onclick = () => byHand(e); return;
    }
    showAuto(r.ballKmh, "");
  };
  function showAuto(kmh, howNote) {
    const body = $("sp-body"), e = lastEvt, file = lastFile;
    const isPb = kmh > (num(S.profile.speed_pb) || 0);
    if (!hasFull()) { devUse("speed"); const n = (num(S.profile.speed_used) || 0) + 1; S.profile.speed_used = n; Store.countSpeed(S.user.id, n).catch(() => {}); }
    let logged = false;
    const keep = async () => { if (logged) return; logged = true; await addToToday(`Speed check (auto): about ${kmh} km/h${isPb ? " (new PB)" : ""}`, { kind: "nets" }); Store.logSpeed(kmh, "ai").catch(() => {}); if (isPb) { await Store.saveSpeedPb(S.user.id, kmh); S.profile.speed_pb = kmh; } };
    body.innerHTML = `${lastImg && !howNote ? `<img src="${lastImg}" alt="The release, with the ball's path marked in orange" style="width:100%;border-radius:18px;margin-bottom:12px;background:#111">` : ""}
      <div class="card" style="background:var(--s1);text-align:center"><div class="muted" style="font-size:12px;font-weight:800;letter-spacing:.1em">${howNote ? "WITH YOUR HELP" : "FOUND AUTOMATICALLY"}</div>
      <div style="font-size:64px;font-weight:850;letter-spacing:-.04em;line-height:1;color:var(--lime);margin:6px 0">${kmh}<span style="font-size:22px;color:var(--mut)"> km/h</span></div>
      ${isPb ? '<div style="color:var(--gold);font-weight:800">New PB! 🔥</div>' : ""}
      <p class="note" style="margin:8px 0 0">${howNote ? esc(howNote) + " " : `Orange dots show where the ball was found (${lastFps || "?"} frames a second). `}${pref("height", "") ? "" : "Add your height in AI analysis for a truer number. "}It's an estimate, not a speed gun.</p></div>
      <p class="err" id="sperr"></p>
      <button class="btn" id="spsave">Save${isPb ? " my new PB" : ""} to my diary</button>
      <button class="btn ghost" id="spshare" style="margin-top:8px">Share my speed</button>
      <button class="btn ghost" id="sphand" style="margin-top:8px">Looks wrong? Mark it by hand</button>`;
    $("spsave").onclick = async () => { try { await keep(); await refresh(); closeSheet(); render(); toast(isPb ? "New PB saved!" : "Saved to your diary"); } catch (x) { $("sperr").textContent = "Could not save. Try again."; } };
    $("spshare").onclick = async () => { try { await keep(); } catch (x) {} shareSpeedSheet(kmh, isPb, file); };
    $("sphand").onclick = () => byHand(e);
  };
}

// ---------- sheets ----------
function showUploadLoading(title, status, progress) {
  const overlay = $("upload-loading");
  if (!overlay) return;
  $("upload-loading-title").textContent = title || "Processing your video";
  $("upload-loading-status").textContent = status || "Preparing your clip…";
  if (typeof progress === "number") $("upload-loading-bar").style.width = Math.max(2, Math.round(progress * 100)) + "%";
  overlay.hidden = false;
}
function updateUploadLoading(status, progress) {
  if ($("upload-loading").hidden) return;
  if (status) $("upload-loading-status").textContent = status;
  if (typeof progress === "number") $("upload-loading-bar").style.width = Math.max(2, Math.round(progress * 100)) + "%";
}
function hideUploadLoading() {
  if ($("upload-loading")) $("upload-loading").hidden = true;
  if ($("upload-loading-bar")) $("upload-loading-bar").style.width = "2%";
}
function openSheet(html) { $("sheet-body").innerHTML = html; $("sheet").hidden = false; const f = $("sheet-body").querySelector("input,button"); if (f) f.focus(); }
function closeSheet() { if (S.onboardingOpen) finishWelcome(); hideUploadLoading(); if (S.csRec) { try { S.csRec.abort(); } catch (x) {} S.csRec = null; } if (S.liveStop) { try { S.liveStop(); } catch (x) {} S.liveStop = null; } $("sheet").hidden = true; $("sheet-body").innerHTML = ""; }
const scale = (id, n, v) => `<div class="scale${n === 10 ? " ten" : ""}" id="${id}">${Array.from({ length: n }, (_, i) => `<button type="button" class="chip" data-v="${i + 1}" aria-pressed="${v === i + 1}">${i + 1}</button>`).join("")}</div>`;
function wireScale(id, set) { document.querySelectorAll(`#${id} .chip`).forEach((b) => (b.onclick = () => { set(Number(b.dataset.v)); document.querySelectorAll(`#${id} .chip`).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); })); }

// Step-by-step sheets: one question per screen, a progress bar, big tiles, Back and Next.
const WIZ_CSS = `<style>
  .wz .mpbar{display:flex;gap:6px;margin:2px 0 18px}.wz .mpbar i{flex:1;height:5px;border-radius:9px;background:var(--s2)}.wz .mpbar i.on{background:var(--lime)}
  .wz .mpk{font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--lime);margin:0 0 6px}.wz .mpq{font-size:26px;line-height:1.15;margin:0 0 6px}.wz .mps{color:var(--mut);margin:0 0 18px;font-size:15px}
  .wz section[hidden]{display:none}.wz section{min-height:min(52vh,430px)}
  .wz .chips .chip{min-height:54px;border-radius:16px;font-size:16px;padding:0 16px}
  .wz .tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}.wz .tiles .chip{min-height:76px;font-size:17px;font-weight:800;justify-content:flex-start;text-align:left;padding:0 16px;width:100%}
  .wz .scale{gap:8px}.wz .scale .chip{min-height:58px;font-size:20px;font-weight:800;border-radius:16px}
  .wz .stepper{transform:scale(1.15);transform-origin:left center;margin:6px 0 10px}
  .wz input,.wz textarea,.wz select{font-size:17px}
  .wz .tiles .chip{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;min-height:96px}.wz .tiles .chip .e{font-size:28px;line-height:1}.wz .tiles .chip small{font-size:12px;font-weight:600;color:var(--mut)}
  .wz .tiles .chip[aria-pressed=true]{background:rgba(200,240,49,.1);border:2px solid var(--lime);color:var(--ink)}.wz .tiles .chip[aria-pressed=true] small{color:var(--soft)}
  .wz .mood{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}.wz .mood .chip{flex-direction:column;min-height:80px;font-size:28px;padding:0;border-radius:16px}.wz .mood .chip small{font-size:11px;margin-top:4px}
  .wz .bigstep{display:flex;align-items:center;justify-content:center;gap:22px;margin:26px 0 8px}.wz .bigstep button{width:68px;height:68px;border-radius:50%;border:0;background:var(--s2);color:var(--ink);font-size:34px;font-weight:700}.wz .bigstep button:active{transform:scale(.94)}
  .wz .bigstep output{font-size:64px;font-weight:800;min-width:140px;text-align:center;color:var(--lime);font-variant-numeric:tabular-nums}
  .wz .elabel{text-align:center;font-size:22px;font-weight:800;margin:18px 0 0;min-height:30px}
  .wz .mpnav{display:flex;gap:10px;padding-top:16px;position:sticky;bottom:0;background:linear-gradient(transparent,var(--bg) 30%)}.wz .mpnav .btn{flex:1}.wz .mpnav .ghost{flex:0 0 auto;width:auto;padding:0 20px}
</style>`;
// steps: [{ key, html }] each html starts with its own question. Returns the markup; call wizWire(steps, opts) after openSheet.
const wizHTML = (title, steps, saveBtn) => `${WIZ_CSS}<div class="wz"><div class="sheet-head" style="margin-bottom:8px"><h2 id="sheet-title" style="font-size:17px;color:var(--mut)">${esc(title)}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div class="mpbar" id="wzbar" aria-hidden="true"></div>${steps.map((x, i) => `<section data-st="${x.key}" ${i ? "hidden" : ""}>${x.html}</section>`).join("")}
  <div class="mpnav"><button class="btn ghost" id="wzback" hidden>Back</button><button class="btn" id="wznext">Next</button>${saveBtn}</div></div>`;
function wizWire(keys, { skip = () => false, check = () => "", onStep = () => {} } = {}) {
  let cur = 0;
  const live = () => keys.filter((k) => !skip(k));
  const show = () => {
    const L = live(), k = L[Math.min(cur, L.length - 1)], last = cur >= L.length - 1;
    document.querySelectorAll(".wz section[data-st]").forEach((x) => (x.hidden = x.dataset.st !== k));
    $("wzbar").innerHTML = L.map((_, i) => `<i class="${i <= cur ? "on" : ""}"></i>`).join("");
    const kk = document.querySelector(`.wz section[data-st="${k}"] .mpk`); if (kk) kk.textContent = `STEP ${cur + 1} OF ${L.length}`;
    $("wzback").hidden = cur === 0; $("wznext").hidden = last;
    document.querySelectorAll(".wz [data-wzsave]").forEach((b) => (b.hidden = !last));
    $("sheet-body").scrollTop = 0; onStep(k);
  };
  $("wznext").onclick = () => { const L = live(), err = check(L[cur]); if (err) return toast(err); cur = Math.min(cur + 1, L.length - 1); show(); };
  $("wzback").onclick = () => { cur = Math.max(0, cur - 1); show(); };
  show();
  return { next: () => $("wznext").click() };
}

function checkinSheet() {
  const t = today(), c = S.checkins.find((x) => x.day === t) || {};
  const v = { sleep_hours: num(c.sleep_hours) ?? 8, soreness: c.soreness || null, energy: c.energy || null, mood: c.mood || null };
  const q = (h, sub) => `<p class="mpk"></p><h2 class="mpq">${h}</h2><p class="mps">${sub}</p>`;
  const steps = [
    { key: "sleep", html: `${q("How much did you sleep?", "Private to you. Got it wrong? Change it and save again.")}<div class="bigstep"><button type="button" id="sm" aria-label="Less sleep">−</button><output id="sv">${fmt(v.sleep_hours)} h</output><button type="button" id="sp" aria-label="More sleep">+</button></div>
      <p style="text-align:center;font-size:30px;margin:6px 0 0" id="smoon" aria-hidden="true"></p><p class="muted" style="text-align:center;margin-top:10px">Teens need about 8 to 10 hours.</p>` },
    { key: "sore", html: `${q("How sore are you?", "1 is not at all, 5 is very sore.")}${scale("cs", 5, v.soreness)}<div class="scale-l"><span>Not at all</span><span>Very sore</span></div>` },
    { key: "energy", html: `${q("How's your energy?", "1 is flat, 5 is buzzing.")}${scale("ce", 5, v.energy)}<div class="scale-l"><span>Flat</span><span>Buzzing</span></div>` },
    { key: "mood", html: `${q("And your mood?", "1 is rough, 5 is great.")}${scale("cm", 5, v.mood)}<div class="scale-l"><span>Rough</span><span>Great</span></div><p class="err" id="cerr" role="alert"></p>` },
  ];
  openSheet(wizHTML("Daily check-in", steps, '<button class="btn" id="csave" data-wzsave hidden>Save check-in</button>'));
  const upd = () => { $("sv").textContent = fmt(v.sleep_hours) + " h"; $("smoon").textContent = v.sleep_hours >= 8 ? "😴 Nice, well rested" : v.sleep_hours >= 6.5 ? "🙂 Not bad" : "🥱 Short night"; $("smoon").style.fontSize = "18px"; };
  upd();
  $("sm").onclick = () => { v.sleep_hours = Math.max(0, v.sleep_hours - 0.5); upd(); };
  $("sp").onclick = () => { v.sleep_hours = Math.min(16, v.sleep_hours + 0.5); upd(); };
  const w = wizWire(steps.map((x) => x.key), { check: (k) => (k === "sore" && !v.soreness ? "Pick a number" : k === "energy" && !v.energy ? "Pick a number" : "") });
  // tapping a number moves straight on
  wireScale("cs", (n) => { v.soreness = n; setTimeout(w.next, 180); }); wireScale("ce", (n) => { v.energy = n; setTimeout(w.next, 180); }); wireScale("cm", (n) => (v.mood = n));
  $("csave").onclick = async () => {
    if (!v.soreness || !v.energy || !v.mood) return ($("cerr").textContent = "Pick a number for soreness, energy and mood.");
    const row = { day: t, ...v }; row.readiness = readinessOf(row);
    const b = $("csave"); setBusy(b, true, "Saving check-in…");
    try { await Store.saveCheckin(S.user.id, row); S.checkins = S.checkins.filter((x) => x.day !== t).concat([row]); closeSheet(); render(); toast("Recovery " + ((recoveryNow(row) || {}).score ?? row.readiness) + "%"); }
    catch (x) { setBusy(b, false); $("cerr").textContent = x.message || "Could not save. Try again."; }
  };
}

const KIND_TILE = { nets: ["🏏", "Bowling or batting"], match: ["🏆", "A real game"], gym: ["🏋️", "Weights or fitness"], fielding: ["🧤", "Catches and throws"], other: ["✨", "Anything else"] };
const EFFORT_L = ["", "😌 Super easy", "🙂 Easy", "🙂 Light", "💪 Steady", "💪 Solid", "🔥 Hard", "🔥 Hard", "🥵 Very hard", "🥵 Brutal", "💀 Flat out"];
function logSheet(edit, preset) {
  const v = edit ? { ...edit } : { day: (preset && preset.day) || today(), kind: (preset && preset.kind) || "nets", extra: preset && preset.extra ? preset.extra : undefined, minutes: "", overs: "", effort: null, went_well: "", work_on: "" };
  if (!edit && preset && preset.overs !== undefined) v.overs = preset.overs;
  const ex = { ...(v.extra || {}) };
  const facedF = `<div id="lbw"><label class="f" style="margin-bottom:8px">Balls faced<input id="lbf" type="number" inputmode="numeric" min="0" max="1000" placeholder="0" value="${esc(ex.balls ?? "")}"></label>
      <div class="chips" style="margin:0 0 14px">${[6, 30, 60].map((n) => `<button type="button" class="chip" data-bf="${n}" aria-label="Add ${n} balls faced">+${n}</button>`).join("")}</div></div>`;
  const batOnly = ["batter", "keeper"].includes(S.profile.skill), oversF = `<label class="f" id="low">${batOnly ? "Overs bowled (if you bowled)" : "Overs bowled"}<input id="lo" type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="0" value="${esc(v.overs ?? "")}"></label>`, countF = batOnly ? facedF + oversF : oversF + facedF;
  const q = (h, sub) => `<p class="mpk"></p><h2 class="mpq">${h}</h2>${sub ? `<p class="mps">${sub}</p>` : ""}`;
  const H = {
    kind: `<div class="chips tiles" id="lk">${Object.entries(KINDS).map(([k, [l]]) => { const [e, d] = KIND_TILE[k] || ["•", ""]; return `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === v.kind}"><span class="e" aria-hidden="true">${e}</span><b style="display:block">${l}</b><small style="display:block">${d}</small></button>`; }).join("")}</div>`,
    when: `<div class="row2"><label class="f">Day<input id="ld" type="date" value="${v.day}" max="${today()}"></label><label class="f">Minutes<input id="lm" type="number" inputmode="numeric" min="0" max="600" placeholder="60" value="${esc(v.minutes ?? "")}"></label></div>
      ${countF}`,
    effort: `${scale("lf", 10, v.effort)}<div class="scale-l"><span>Easy</span><span>Flat out</span></div><p class="elabel" id="lfl"></p>`,
    feel: `<div class="f"><span>How did you feel about it?</span><div class="chips mood" id="lmood">${MOODS.map(([e, l], i) => `<button type="button" class="chip" data-v="${i + 1}" aria-pressed="${ex.mood === i + 1}" aria-label="${l}">${e}<small>${l}</small></button>`).join("")}</div></div>
      <div class="f"><span>Anything sore? (tap any)</span><div class="chips" id="lsore">${SORE.map((x) => `<button type="button" class="chip" aria-pressed="${(ex.sore || []).includes(x)}" data-v="${x}">${x}</button>`).join("")}</div></div>`,
    notes: `<label class="f">Best moment<input id="lbest" maxlength="200" placeholder="e.g. Bowled their opener with a yorker" value="${esc(ex.best || "")}"></label>
      <label class="f">What went well?<textarea id="lw" maxlength="1000" placeholder="e.g. Hit my yorker 4 out of 6">${esc(v.went_well || "")}</textarea></label>
      <label class="f">What do you want to work on?<textarea id="lx" maxlength="1000" placeholder="e.g. Front foot landing, kept overstepping">${esc(v.work_on || "")}</textarea></label>`,
  };
  const matchHTML = `
    <div class="mb-h">🏏 Batting</div>
    <div class="row3"><label class="f">Runs<input id="mr" type="number" inputmode="numeric" min="0" max="400" value="${esc(ex.runs ?? "")}"></label><label class="f">Balls<input id="mb" type="number" inputmode="numeric" min="0" max="500" value="${esc(ex.balls ?? "")}"></label><label class="f">Out?<select id="mo"><option value="">-</option><option value="0" ${ex.out === false ? "selected" : ""}>Not out</option><option value="1" ${ex.out === true ? "selected" : ""}>Out</option></select></label></div>
    <div class="mb-h">🎯 Bowling</div>
    <div class="row2"><label class="f">Wickets<input id="mw" type="number" inputmode="numeric" min="0" max="10" value="${esc(ex.wkts ?? "")}"></label><label class="f">Runs given<input id="mc" type="number" inputmode="numeric" min="0" max="300" value="${esc(ex.conceded ?? "")}"></label></div>
    <label class="f">Catches<input id="mk" type="number" inputmode="numeric" min="0" max="10" value="${esc(ex.catches ?? "")}"></label>
    <div class="mb-h">🧠 How did you go?</div>
    <div class="f"><span>Did you bowl your lines and lengths?</span><div class="chips" id="mll">${["Spot on", "Mostly", "Patchy", "Struggled", "Didn't bowl"].map((x) => `<button type="button" class="chip" data-v="${x}" aria-pressed="${ex.ll === x}">${x}</button>`).join("")}</div></div>
    <div class="f"><span>Where did it go wrong?</span><div class="chips" id="merr">${["Dropped a catch", "Misfield", "Bad shot", "Run out", "Too short", "Too full", "Too wide", "No-balls", "Lost focus"].map((x) => `<button type="button" class="chip" data-v="${x}" aria-pressed="${(ex.errs || []).includes(x)}">${x}</button>`).join("")}</div></div>
    <label class="f">What would you do differently?<input id="mdiff" maxlength="200" placeholder="e.g. Leave more outside off early on" value="${esc(ex.diff || "")}"></label>
  `;
  if (!edit) {
    const steps = [
      { key: "kind", html: q("What did you do?", "Tap one.") + H.kind + (preset ? "" : '<button type="button" class="btn ghost" data-act="cardio" style="margin-top:10px">🏃 Log a run, bike or swim</button>') },
      { key: "when", html: q("When, and how long?", bats() ? "Add what you remember. A good guess is fine." : "Overs only count for nets and games.") + H.when },
      { key: "effort", html: q("How hard was it?", "1 is easy, 10 is flat out.") + H.effort },
      { key: "feel", html: q("How did you feel?", "Optional. Sore spots help Crease spot a niggle early.") + H.feel },
      { key: "match", html: q("How did the game go?", "Fill in what you remember.") + `<div id="lmatch" class="matchbox" style="margin:0">${matchHTML}</div>` },
      { key: "notes", html: q("Any notes?", "Optional, but future you will thank you.") + H.notes + '<p class="err" id="lerr" role="alert"></p>' },
    ];
    openSheet(wizHTML("Log a session", steps, '<button class="btn" id="lsave" data-wzsave hidden>Save to diary</button>'));
    S.logWiz = wizWire(steps.map((x) => x.key), { skip: (k) => k === "match" && v.kind !== "match" });
  } else {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${edit ? "Edit entry" : "Log a session"}</h2><button class="close" data-close aria-label="Close">×</button></div>
  <div class="f"><span>What was it?</span><div class="chips" id="lk">${Object.entries(KINDS).map(([k, [l]]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === v.kind}">${l}</button>`).join("")}</div></div>
  <div class="row2"><label class="f">Day<input id="ld" type="date" value="${v.day}" max="${today()}"></label><label class="f">Minutes<input id="lm" type="number" inputmode="numeric" min="0" max="600" placeholder="60" value="${esc(v.minutes ?? "")}"></label></div>
  ${countF}
  <div class="f"><span>How hard was it? (1 easy, 10 flat out)</span>${scale("lf", 10, v.effort)}</div>
  <details class="more" ${ex.mood || (ex.sore || []).length ? "open" : ""}><summary>How you felt${(ex.sore || []).length ? " · " + (ex.sore || []).length + " sore" : ""}</summary>
  <div class="f"><span>How did you feel about it?</span><div class="chips mood" id="lmood">${MOODS.map(([e, l], i) => `<button type="button" class="chip" data-v="${i + 1}" aria-pressed="${ex.mood === i + 1}" aria-label="${l}">${e}<small>${l}</small></button>`).join("")}</div></div>
  <div class="f"><span>Anything sore? (tap any)</span><div class="chips" id="lsore">${SORE.map((s) => `<button type="button" class="chip" aria-pressed="${(ex.sore || []).includes(s)}" data-v="${s}" style="min-height:38px;padding:0 13px;font-size:14px">${s}</button>`).join("")}</div></div>
  </details>
  <div id="lmatch" class="matchbox">
    <div class="mb-h">🏏 Batting</div>
    <div class="row3"><label class="f">Runs<input id="mr" type="number" inputmode="numeric" min="0" max="400" value="${esc(ex.runs ?? "")}"></label><label class="f">Balls<input id="mb" type="number" inputmode="numeric" min="0" max="500" value="${esc(ex.balls ?? "")}"></label><label class="f">Out?<select id="mo"><option value="">-</option><option value="0" ${ex.out === false ? "selected" : ""}>Not out</option><option value="1" ${ex.out === true ? "selected" : ""}>Out</option></select></label></div>
    <div class="mb-h">🎯 Bowling</div>
    <div class="row2"><label class="f">Wickets<input id="mw" type="number" inputmode="numeric" min="0" max="10" value="${esc(ex.wkts ?? "")}"></label><label class="f">Runs given<input id="mc" type="number" inputmode="numeric" min="0" max="300" value="${esc(ex.conceded ?? "")}"></label></div>
    <label class="f">Catches<input id="mk" type="number" inputmode="numeric" min="0" max="10" value="${esc(ex.catches ?? "")}"></label>
    <div class="mb-h">🧠 How did you go?</div>
    <div class="f"><span>Did you bowl your lines and lengths?</span><div class="chips" id="mll">${["Spot on", "Mostly", "Patchy", "Struggled", "Didn't bowl"].map((x) => `<button type="button" class="chip" data-v="${x}" aria-pressed="${ex.ll === x}">${x}</button>`).join("")}</div></div>
    <div class="f"><span>Where did it go wrong?</span><div class="chips" id="merr">${["Dropped a catch", "Misfield", "Bad shot", "Run out", "Too short", "Too full", "Too wide", "No-balls", "Lost focus"].map((x) => `<button type="button" class="chip" data-v="${x}" aria-pressed="${(ex.errs || []).includes(x)}">${x}</button>`).join("")}</div></div>
    <label class="f">What would you do differently?<input id="mdiff" maxlength="200" placeholder="e.g. Leave more outside off early on" value="${esc(ex.diff || "")}"></label>
  </div>
  <details class="more" ${ex.best || v.went_well || v.work_on ? "open" : ""}><summary>Notes</summary>
  <label class="f">Best moment<input id="lbest" maxlength="200" placeholder="e.g. Bowled their opener with a yorker" value="${esc(ex.best || "")}"></label>
  <label class="f">What went well?<textarea id="lw" maxlength="1000" placeholder="e.g. Hit my yorker 4 out of 6">${esc(v.went_well || "")}</textarea></label>
  <label class="f">What do you want to work on?<textarea id="lx" maxlength="1000" placeholder="e.g. Front foot landing, kept overstepping">${esc(v.work_on || "")}</textarea></label>
  </details>
  <p class="err" id="lerr" role="alert"></p><button class="btn" id="lsave">${edit ? "Save changes" : "Save to diary"}</button>
  ${edit ? '<button class="btn danger" id="ldel" style="margin-top:8px">Delete this entry</button>' : ""}`);
  }
  if (edit) $("ldel").onclick = async () => {
    const b = $("ldel"); if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tap again to delete"; return; }
    try { await Store.deleteSession(edit.id); S.sessions = S.sessions.filter((x) => x.id !== edit.id); closeSheet(); render(); toast("Entry deleted"); } catch (x) { $("lerr").textContent = "Could not delete. Try again."; }
  };
  document.querySelectorAll("#mll .chip").forEach((b) => (b.onclick = () => { const on = b.getAttribute("aria-pressed") === "true"; document.querySelectorAll("#mll .chip").forEach((x) => x.setAttribute("aria-pressed", "false")); b.setAttribute("aria-pressed", on ? "false" : "true"); }));
  document.querySelectorAll("#merr .chip").forEach((b) => (b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true")));
  const showOvers = () => { $("low").hidden = !["nets", "match"].includes(v.kind); $("lbw").hidden = v.kind !== "nets" || !(bats() || num(ex.balls) > 0); $("lmatch").hidden = v.kind !== "match"; };
  document.querySelectorAll("#lbw [data-bf]").forEach((b) => (b.onclick = () => { $("lbf").value = Math.min(1000, (Math.round(Number($("lbf").value)) || 0) + Number(b.dataset.bf)); }));
  $("lsore").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); };
  document.querySelectorAll("#lmood .chip").forEach((b) => (b.onclick = () => { const n = Number(b.dataset.v); ex.mood = ex.mood === n ? null : n; document.querySelectorAll("#lmood .chip").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.v) === ex.mood))); }));
  document.querySelectorAll("#lk .chip").forEach((b) => (b.onclick = () => { v.kind = b.dataset.v; document.querySelectorAll("#lk .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); showOvers(); }));
  wireScale("lf", (n) => { v.effort = n; if ($("lfl")) $("lfl").textContent = EFFORT_L[n] || ""; }); if ($("lfl") && v.effort) $("lfl").textContent = EFFORT_L[v.effort]; showOvers();
  $("lsave").onclick = async () => {
    const day = $("ld").value || today();
    if (day > today()) return ($("lerr").textContent = "That day hasn't happened yet.");
    const mins = $("lm").value === "" ? null : Math.round(Number($("lm").value));
    const overs = $("low").hidden || $("lo").value === "" ? null : Math.round(Number($("lo").value) * 10) / 10;
    if (mins !== null && (mins < 0 || mins > 600)) return ($("lerr").textContent = "Minutes should be between 0 and 600.");
    if (overs !== null && (overs < 0 || overs > 100)) return ($("lerr").textContent = "Overs should be between 0 and 100.");
    const faced = $("lbw").hidden || $("lbf").value === "" ? undefined : Math.round(Number($("lbf").value));
    if (faced !== undefined && !(faced >= 0 && faced <= 1000)) return ($("lerr").textContent = "Balls faced should be between 0 and 1000.");
    const row = { day, kind: v.kind, minutes: mins, overs, effort: v.effort, went_well: $("lw").value.trim() || null, work_on: $("lx").value.trim() || null };
    const n = (id, max) => { const x = $(id).value; if (x === "") return undefined; const k = Math.round(Number(x)); return k >= 0 && k <= max ? k : undefined; };
    const soreSel = [...document.querySelectorAll('#lsore [aria-pressed="true"]')].map((b) => b.dataset.v);
    const extra = { ...ex, mood: ex.mood || undefined, sore: soreSel.length ? soreSel : undefined, best: $("lbest").value.trim().slice(0, 200) || undefined };
    if (v.kind !== "match") extra.balls = faced || undefined;
    if (v.kind === "match") Object.assign(extra, { runs: n("mr", 400), balls: n("mb", 500), out: $("mo").value === "" ? undefined : $("mo").value === "1", wkts: n("mw", 10), conceded: n("mc", 300), catches: n("mk", 10) });
    if (v.kind === "match") { const ll = document.querySelector('#mll [aria-pressed="true"]'), errs = [...document.querySelectorAll('#merr [aria-pressed="true"]')].map((b) => b.dataset.v), diff = ($("mdiff").value || "").trim().slice(0, 200); Object.assign(extra, { ll: ll ? ll.dataset.v : undefined, errs: errs.length ? errs : undefined, diff: diff || undefined }); }
    Object.keys(extra).forEach((k) => extra[k] === undefined && delete extra[k]);
    if (Object.keys(extra).length || (edit && edit.extra)) row.extra = Object.keys(extra).length ? extra : null;
    const b = $("lsave"); setBusy(b, true, edit ? "Saving changes…" : "Saving session…");
    const pend = edit ? "" : pref("pendingNote", "");
    if (pend && row.day === today()) row.went_well = ((row.went_well ? row.went_well + " · " : "") + pend).slice(0, 1000);
    let mergeId = null;
    const put = async (r) => { if (edit) await Store.updateSession(edit.id, r); else if (mergeId) await Store.updateSession(mergeId, { ...r, logged_by: null }); else await Store.addSession(r); };
    const saveRow = async () => { try { await put(row); } catch (x) { if (/extra/.test(x.message || "") && row.extra !== undefined) { delete row.extra; await put(row); } else throw x; } if (!edit && pend && row.day === today()) setPref("pendingNote", ""); await refresh(); closeSheet(); render(); toast(edit ? "Entry updated" : "Saved to your diary"); };
    try {
      const had = !edit && row.overs > 0 && ["nets", "match"].includes(row.kind) ? await coachEntry(row.day, row.kind) : null;
      if (had) return sameSessionSheet(`Your coach already logged ${fmt(Number(had.overs))} ${row.kind === "match" ? "match" : "nets"} overs for this day`,
        "Is this the same session? If it is, we'll use your entry so it doesn't count twice.", `Same session, use my ${fmt(row.overs)}`, () => { mergeId = had.id; return saveRow(); }, "Different session, count both", saveRow);
      await saveRow();
    } catch (x) { setBusy(b, false); $("lerr").textContent = x.message || "Could not save. Try again."; }
  };
}

function wipeSheet() {
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Delete all your data?</h2><button class="close" data-close aria-label="Close">×</button></div>
  <p class="soft">This permanently deletes your profile, check-ins and diary. It can't be undone.</p>
  <button class="btn danger" id="wyes" style="margin-top:8px">Yes, delete everything</button><button class="btn ghost" data-close style="margin-top:8px">Keep my data</button>`);
  $("wyes").onclick = async () => { try { await Store.deleteAll(S.user.id); S.profile = null; S.sessions = []; S.checkins = []; S.workouts = []; closeSheet(); render(); toast("Your data was deleted"); } catch (x) { toast("Could not delete. Try again."); } };
}

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const gw = e.target.closest("#gwhen .chip");
  if (gw) { gw.parentNode.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === gw))); return; }
  const t = e.target.closest("[data-tab],[data-act],[data-close],[data-del],[data-edit]");
  if (!t) return;
  if (t.dataset.close !== undefined) return closeSheet();
  if (t.dataset.tab) { S.tab = t.dataset.tab; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.edit) { const s = S.sessions.find((x) => x.id === t.dataset.edit); if (s) logSheet(s); return; }
  if (t.dataset.del) {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = "Delete?"; t.style.color = "var(--coral)"; t.style.fontSize = "13px"; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ""; t.textContent = "×"; t.style.color = ""; t.style.fontSize = ""; } }, 3000); return; }
    try { await Store.deleteSession(t.dataset.del); S.sessions = S.sessions.filter((s) => s.id !== t.dataset.del); render(); toast("Entry deleted"); } catch (x) { toast("Could not delete. Try again."); }
    return;
  }
  const a = t.dataset.act;
  if (a === "howhome") { const h = homeScreenSteps(); openSheet(`<div class="sheet-head"><h2 id="sheet-title">Add Crease to your home screen</h2><button class="close" data-close aria-label="Close">×</button></div><p class="soft" style="margin:0 0 14px">On your ${h.who === "computer" ? "phone" : h.who}:</p>${h.html}<button class="btn" data-close style="margin-top:8px">Got it</button>`); return; }
  if (a === "tour") { if (S.profile.role === "coach") welcomeSheet(); else { S.tab = "home"; render(); setTimeout(guidedTour, 350); } return; }
  if (a === "dismiss-install") { setPref("installGuideDismissed", "1"); t.closest(".install-guide").remove(); return; }
  if (a === "checkin") checkinSheet();
  else if (a === "log") logSheet();
  else if (a === "logmatch") logSheet(null, { kind: "match", day: t.dataset.v });
  else if (a === "nogame") { setPref("gameasked", t.dataset.v); render(); }
  else if (a === "wipe") wipeSheet();
  else if (a === "analyse") analyseSheet();
  else if (a === "speed") speedSheet();
  else if (a === "breathe") breatheSheet();
  else if (a === "mindset") mindsetSheet();
  else if (a === "hawk") hawkSheet();
  else if (a === "plans") { if (S.profile.role !== "coach" && needsPremium()) premiumSheet("Bowling plans and field settings are part of Premium."); else plansSheet(); }
  else if (a === "drsvideo") { if (needsPremium()) premiumSheet(DRS_WHY); else drsVideoSheet(); }
  else if (a === "leader") leaderSheet();
  else if (a === "week") weekSheet();
  else if (a === "newsquad") newSquadSheet();
  else if (a === "sharecode") { const msg = `Join my squad "${t.dataset.n}" on Crease. Tap this link and sign up, and you're in: https://creasecricket.app/app/?join=${t.dataset.v}`; try { if (navigator.share) await navigator.share({ text: msg }); else { await navigator.clipboard.writeText(msg); toast("Copied, paste it to your players"); } } catch (x) {} }
  else if (a === "delsquad" || a === "kick" || a === "leave") {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.dataset.old = t.textContent; t.textContent = a === "kick" ? "Remove?" : "Sure?"; t.style.color = "var(--coral)"; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ""; t.textContent = t.dataset.old; t.style.color = ""; } }, 3000); return; }
    try {
      if (a === "delsquad") await Store.deleteSquad(t.dataset.v);
      else if (a === "kick") await Store.removeMember(t.dataset.v, t.dataset.p);
      else await Store.leaveSquad(t.dataset.v, S.user.id);
      await loadSquads(); render(); toast(a === "leave" ? "You left the squad" : a === "kick" ? "Player removed" : "Squad deleted");
    } catch (x) { toast("Could not do that. Try again."); }
  }
  else if (a === "join") {
    const code = ($("jcode").value || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return toast("Codes are 6 letters and numbers");
    try { const r = await Store.joinSquad(code); await loadSquads(); render(); toast(`Joined ${r.squad}`); }
    catch (x) { toast(/no squad/.test(x.message || "") ? "No squad with that code" : /own squad/.test(x.message || "") ? "That's your own squad" : "Could not join. Try again."); }
  }
  else if (a === "plan") {
    const d = S.planDraft || planKeys(), k = t.dataset.v;
    if (GYM.PLANS[k] && GYM.PLANS[k].premium && S.isAdmin === false) return premiumSheet("Explosive power is a Premium plan: jumps, throws and sprints that make you faster and more powerful, plus season phases and a weekly plan with a game-day primer.");
    if (d.includes(k)) S.planDraft = d.filter((x) => x !== k);
    else if (d.length && S.isAdmin === false) S.planDraft = [k]; // free: one plan at a time (tap swaps it)
    else S.planDraft = d.concat(k);
    render();
  }
  else if (a === "chase") { if (S.profile.role !== "coach" && needsPremium()) premiumSheet("Nets chase is part of Premium: set a target, set the field and play a real finish."); else chaseSheet(); }
  else if (a === "remindno") { setPref("remindAsked", "1"); render(); }
  else if (a === "remindon") { t.disabled = true; turnOnReminders().then(() => { setPref("remindAsked", "1"); render(); toast("Reminders on"); }).catch((x) => { t.disabled = false; toast(x.message || "Couldn't turn reminders on. Try again in Me."); if (!canRemind()) render(); }); }
  else if (a === "myplan") myPlanSheet();
  else if (a === "mpcheck") myPlanCheck(t.dataset.v);
  else if (a === "saveplans") { if ((S.planDraft || []).length) await savePlans(S.planDraft); }
  else if (a === "changeplan") { S.pickPlan = true; S.planDraft = planKeys(); render(); }
  else if (a === "cancelplan") { S.pickPlan = false; S.planDraft = null; render(); }
  else if (a === "workout") {
    // Gym session on a day planned for something else: instead of it, or extra?
    const v = t.dataset.v, td = (new Date().getDay() + 6) % 7; let wx = {}; try { wx = JSON.parse(pref("wkExtra", "{}")) || {}; } catch (x) {}
    const plan = (() => { try { return weekDays()[td]; } catch (x) { return null; } })(), k = plan && plan.kind;
    const names = { run: "a run", offfeet: "a bike session", recover: "recovery", skills: "skills", rest: "a rest day", train: "team training", game: "a game" };
    if (S.isAdmin !== false && !String(v).startsWith("primer") && names[k] && !wx[today()] && !S.workouts.some((w) => w.day === today() && w.plan !== "primer")) {
      openSheet(`<div class="sheet-head"><h2>Today's plan is ${names[k]}</h2><button class="close" data-close aria-label="Close">×</button></div>
      <p class="soft" style="margin:0 0 14px">Doing this gym session ${k === "rest" ? "on your rest day" : "instead"}, or as extra on top?</p>
      <button class="btn" id="wxin">${k === "rest" ? "Train today instead of resting" : `Instead of ${names[k]}`}</button>
      ${k === "rest" ? "" : `<button class="btn ghost" id="wxex" style="margin-top:8px">As extra, I'm still doing ${names[k]}</button>`}
      ${k === "rest" || k === "recover" ? '<p class="note" style="margin-top:10px">Rest days are when you get stronger. If you\'re sore or tired, keep it light.</p>' : ""}`);
      const go = (c) => { wx[today()] = c; Object.keys(wx).forEach((d) => d < addDays(today(), -14) && delete wx[d]); setPref("wkExtra", JSON.stringify(wx)); closeSheet(); setTimeout(() => workoutSheet(v), 250); };
      $("wxin").onclick = () => go("instead"); if ($("wxex")) $("wxex").onclick = () => go("extra");
    } else workoutSheet(v);
  }
  else if (a === "planfocus") planFocusSheet(t.dataset.v);
  else if (a === "focusdone" || a === "focusdel") {
    const list = (S.profile.focus || []).slice(), i = Number(t.dataset.v);
    if (a === "focusdel") list.splice(i, 1); else list[i] = { ...list[i], done: true };
    try { await Store.saveFocus(S.user.id, list); S.profile.focus = list; render(); if (a === "focusdone") toast("Nice work. Ticked off."); } catch (x) { toast("Could not save. Try again."); }
  }
  else if (a === "teamsheet") teamSheet(t.dataset.v);
  else if (a === "tmadd") addTmToDiary(t.dataset.v);
  else if (a === "tmhide") { setPref("tmdone", (pref("tmdone", "") + "," + t.dataset.v).slice(-2000)); render(); }
  else if (a === "saveplan") {
    const id = t.dataset.v, cl = (x) => Math.max(0, Math.min(100, Math.round(Number(x) || 0)));
    const plan = { good: cl($("tpg-" + id).value), line: cl($("tpl-" + id).value), focus: ($("tpf-" + id).value || "").trim().slice(0, 140) || undefined, set: today() };
    try { await Store.saveSquadPlan(id, plan); await loadSquads(); render(); toast("Game plan saved. Your players will see it."); }
    catch (x) { toast(/plan/.test(x.message || "") ? "Game plans are still being switched on. Try again soon." : "Could not save. Try again."); }
  }
  else if (a === "caage") { setPref("caAge", t.dataset.v); render(); }
  else if (a === "gymwhere") { setPref("gymWhere", t.dataset.v); const inSheet = !!document.getElementById("wsave"); render(); if (inSheet && S.openWorkout) workoutSheet(S.openWorkout); toast(t.dataset.v === "home" ? "No-gym versions on" : "Gym versions on"); }
  else if (a === "calimits") caLimitsSheet();
  else if (a === "newcs") newCoachSessionSheet();
  else if (a === "csnote") csNoteSheet(t.dataset.v);
  else if (a === "csfb") csFeedbackSheet(t.dataset.v);
  else if (a === "csdel") {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = "Delete?"; t.style.color = "var(--coral)"; t.style.fontSize = "13px"; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ""; t.textContent = "×"; t.style.color = ""; t.style.fontSize = ""; } }, 3000); return; }
    try { await Store.deleteCoachSession(t.dataset.v); await loadSquads(); render(); toast("Session deleted"); } catch (x) { toast("Could not delete. Try again."); }
  }
  else if (a === "postmsg") {
    const box = $("msg-" + t.dataset.v), txt = (box && box.value || "").trim(); if (!txt) return toast("Type a message first");
    t.disabled = true;
    try { await Store.postMessage(t.dataset.v, txt.slice(0, 500)); await loadSquads(); render(); toast("Sent to the squad"); }
    catch (x) { t.disabled = false; toast(/limit/.test(x.message || "") ? "That's 10 messages today for this squad. Try tomorrow." : /squad_messages/.test(x.message || "") ? "Messages are still being switched on. Try again soon." : "Could not send. Try again."); }
  }
  else if (a === "delmsg") { try { await Store.deleteMessage(t.dataset.v); S.messages = (S.messages || []).filter((m) => m.id !== t.dataset.v); render(); toast("Message deleted"); } catch (x) { toast("Could not delete. Try again."); } }
  else if (a === "calendar") calendarSheet();
  else if (a === "meals") mealSheet();
  else if (a === "cardio") cardioSheet();
  else if (a === "timer") timerSheet();
  else if (a === "wrapped") wrappedSheet();
  else if (a === "compare") compareSheet();
  else if (a === "cond") condSheet(t.dataset.v);
  else if (a === "skillsday") { if (needsPremium()) premiumSheet(SKILL_WHY); else skillsSheet(); }
  else if (a === "skill") { if (needsPremium()) premiumSheet(SKILL_WHY); else { setPref("skillFocus", t.dataset.v); syncSkillsPush(); skillsSheet(t.dataset.v); } }
  else if (a === "batting") battingSheet();
  else if (a === "sharerings") shareRingsSheet();
  else if (a === "shareday") shareDaySheet();
  else if (a === "skillstoggle") { setPref("skillsDay", pref("skillsDay", "1") === "1" ? "0" : "1"); render(); }
  else if (a === "wkmove") moveSheet(t.dataset.v);
  else if (a === "trainday") { const d = Number(t.dataset.v), cur = trainDays(); setPref("traindays", (cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d)).sort().join(",")); render(); }
  else if (a === "goprem") premiumSheet("Add AI analysis, speed checks, pitch maps, DRS reviews and the skills coach to what you've already got.");
  else if (a === "matchpremium") premiumSheet("Premium unlocks the Match tab: the live pitch map, DRS reviews, nets chase, bowling plans and fields, plus AI analysis and speed checks.");
  else if (a === "gympremium3") premiumSheet("Premium unlocks the whole Gym: cricket gym plans, season phases, your week planned around games and training, the elite game primer, the meal plan, and exactly what to beat every session.");
  else if (a === "gympremium2") premiumSheet("Premium plans your season: pick your phase (off-season, pre-season, in season or season break) and Crease lays out your week around game day, with an elite primer (flexibility, power and speed) the day before you play. It also unlocks the Explosive power plan.");
  else if (a === "season") seasonSheet();
  else if (a === "phase") { if (S.isAdmin === false) return premiumSheet("Season phases are part of Pro and Premium. Crease changes your sets and sessions for each part of the season, and plans your week around game day."); const v = t.dataset.v; saveSeason(v); render(); toast(GYM.PHASES[v].name + " phase"); }
  else if (a === "gympremium") premiumSheet("Free gets you one gym plan. Premium lets you combine plans (like Bowl faster + Anaerobic) and tells you exactly what to beat each session, based on last time.");
  else if (a === "streakinfo") { const k = streak(); openSheet(`<div class="top"><h1 style="font-size:26px">🔥 ${k.n}-day streak</h1><button class="x" data-close aria-label="Close" style="font-size:22px">×</button></div>
    <p class="soft">Do one thing for your cricket every day to keep your streak going: a daily check-in, a session in your diary, a gym workout or a drill.</p>
    <p class="soft">Rest days count too. A 30-second check-in on a rest day keeps it alive.</p>
    <div class="stats" style="margin-top:12px"><div class="stat"><b>${k.n}</b><span>now</span></div><div class="stat"><b>${k.best}</b><span>best</span></div><div class="stat"><b>${STREAK_MILESTONES.find((m) => m > k.n) || "∞"}</b><span>next goal</span></div></div>
    ${k.doneToday ? "" : '<button class="btn" data-act="checkin" style="margin-top:16px">Check in now (30 seconds)</button>'}`); }
  else if (a === "milestones") milestonesListSheet();
  else if (a === "coachplus") coachPlusSheet();
  else if (a === "sqinvite") { const q = (S.squads || []).find((x) => x.id === t.dataset.v); if (q) squadMadeSheet(q); }
  else if (a === "coachlog") coachLogSheet(t.dataset.p, t.dataset.n);
  else if (a === "road") roadSheet();
  else if (a === "trialup") premiumSheet("You're on your free week of Premium. Keep everything unlocked after it ends: gym plans, AI analysis, speed checks and the Match tab.");
  else if (a === "roadplan") roadPlanSheet();
  else if (a === "roadshare") roadShare();
  else if (a === "goaladd" || a === "goaldone" || a === "goaldel") {
    const list = (S.profile.goals || []).slice();
    if (a === "goaladd") {
      const text = ($("gtext").value || "").trim(); if (!text) return toast("Type a goal first");
      const w = (document.querySelector('#gwhen [aria-pressed="true"]') || {}).dataset; list.push({ text: text.slice(0, 80), when: (w && w.v) || "season", made: today(), done: false });
      if (list.length > 30) list.splice(0, list.length - 30);
    } else { const i = Number(t.dataset.v); if (!list[i]) return; if (a === "goaldel") list.splice(i, 1); else list[i] = { ...list[i], done: true, doneDay: today() }; }
    try { await Store.saveGoals(S.user.id, list); S.profile.goals = list; render(); if (a === "goaldone") checkMilestones(); else toast(a === "goaladd" ? "Goal added. Go get it." : "Goal removed"); }
    catch (x) { toast(/goals/.test(x.message || "") ? "Goals are still being switched on. Try again soon." : "Could not save. Try again."); }
  }
  else if (a === "drilldone" || a === "drilldel") {
    const list = (S.profile.drills || []).slice(), i = Number(t.dataset.v);
    const nowDone = a === "drilldone" && list[i].done !== today();
    if (a === "drilldel") list.splice(i, 1); else list[i] = { ...list[i], done: nowDone ? today() : null };
    try {
      await Store.saveDrills(S.user.id, list); S.profile.drills = list;
      if (nowDone) { const d = list[i]; const had = await addToToday(`Drill: ${d.name} (${d.dose})`, { kind: d.type === "gym" ? "gym" : "nets" }); toast(had ? "Done. Added to today's session." : "Done. Added to your diary."); }
      render();
    } catch (x) { toast("Could not save. Try again."); }
  }
  else if (a === "delworkout") {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = "Delete?"; t.style.color = "var(--coral)"; t.style.fontSize = "13px"; return; }
    try { await Store.deleteWorkout(t.dataset.v); S.workouts = S.workouts.filter((w) => w.id !== t.dataset.v); render(); toast("Workout deleted"); } catch (x) { toast("Could not delete. Try again."); }
  }
  else if (a === "profile") { openSheet(""); setupView($("sheet-body"), true); }
  else if (a === "offask") offlineAsk();
  else if (a === "out") {
    if (Offline.pending() && !confirm("Some of your logs haven't been sent yet. They'll stay on this phone and send next time you sign in here. Sign out anyway?")) return;
    try { await Store.signOut(); } catch (x) { return toast(x.message || "Couldn't sign out. Try again."); }
    S.user = null; S.profile = null; S.loaded = false; authView.mode = "in"; render(); }
});
$("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });

// ---------- start ----------
const bootStart = Date.now();
function hideSplash() {
  const sp = $("splash"); if (!sp || sp.dataset.gone) return; sp.dataset.gone = "1";
  setTimeout(() => { sp.classList.add("out"); setTimeout(() => sp.remove(), 400); }, Math.max(0, 700 - (Date.now() - bootStart)));
}
const WHATS_NEW = "wn-2027-01";
function maybeWhatsNew() {
  if (!S.user || !S.profile || S.onboardingOpen || pref("onboardingDone-" + S.user.id, "") !== "1" || pref(WHATS_NEW, "") === "1") return;
  if ($("sheet") && !$("sheet").hidden) return;
  setPref(WHATS_NEW, "1");
  const coach = S.profile.role === "coach";
  const items = coach ? [["👥", "Your own coach app", "Squads, Tools and Me. Everything for coaching, nothing you don't need."], ["✍️", "Log overs for players", "After a clinic, tap + and pick who bowled. It counts in their load."], ["🔗", "One-tap join links", "Send a squad link to the group chat and players are straight in."]]
    : [["⏱", "Gym sessions time themselves", "Open a workout and the clock starts. Minutes add to your week."], ["💾", "Nothing gets lost", "Sets and added exercises save as you go, even if your phone locks."], ["🔄", "Pick any gym day", "Tap Do this one on any day. Lower and upper keep swapping, and your week shows what you really did."], ["🏆", "New bests, celebrated", "Beat your best weight or reps and Crease tells you."]];
  openSheet(`<div class="sheet-head"><h2>✨ New in Crease</h2><button class="close" data-close aria-label="Close">×</button></div>
  ${items.map(([e, t, d], i) => `<div style="display:flex;gap:14px;align-items:flex-start;padding:12px 0;border-top:${i ? "1px solid var(--line)" : "0"};animation:bannerup .5s cubic-bezier(.2,1.4,.4,1) ${0.1 + i * 0.12}s both"><span style="font-size:28px;width:36px;text-align:center">${e}</span><div><b>${t}</b><div class="soft" style="font-size:14px">${d}</div></div></div>`).join("")}
  <button class="btn" data-close style="margin-top:12px">${coach ? "Let's go" : "Let's train"}</button>`);
}
function maybeShowWelcome() {
  const email = String(S.user && S.user.email || "").toLowerCase();
  const pending = pref("signupOnboarding", "").toLowerCase();
  const done = S.user && pref("onboardingDone-" + S.user.id, "") === "1";
  // New sign-ups, and everyone who signed up before onboarding existed, see it once on this phone.
  if (!email || done || S.onboardingOpen) return;
  S.onboardingOpen = true;
  setTimeout(() => {
    if (!S.user || !S.profile || $("sheet").hidden === false) return;
    welcomeSheet();
  }, 0);
}
// Guided tour: spotlights the real buttons on screen, one at a time, with a short tip. Skippable.
function guidedTour() {
  const T = [
    { sel: '.rings [data-act="checkin"]', h: "Check in each morning", t: "Tap your Recovery ring for a 20-second check-in on sleep, soreness and energy. It's private to you." },
    { sel: ".rings", h: "Your rings", t: `Recovery is how ready you are. ${showLoad() ? "Load is your overs this week against your limit. " : ""}${bats() ? "Batting is the balls you've faced this week against your goal. " : ""}Strain is how hard today was. Tap any ring for more.` },
    { sel: '.plus[data-act="log"]', h: "Tap + after every session", t: "Nets, games, gym or fielding. It takes about 10 seconds, and Crease counts your overs for you." },
    { sel: 'nav.tabs [data-tab="load"]', h: "Stats", t: `${showLoad() ? "Your bowling load" : "Your batting"}, injury risk and your training diary.` },
    { sel: 'nav.tabs [data-tab="match"]', h: "Match", t: "Pitch maps, DRS-style reviews, nets chase and bowling plans." },
    { sel: 'nav.tabs [data-tab="gym"]', h: "Gym", t: "Gym plans built for cricketers, with rest timers and a warm-up." },
    { sel: '[data-tab="me"]', h: "Me", t: "Your profile, age group, overs limit, parent link and reminders." },
  ].filter((x) => document.querySelector(x.sel));
  if (!T.length) return;
  document.getElementById("gtour")?.remove();
  const o = document.createElement("div"); o.id = "gtour"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "App tour");
  o.innerHTML = `<style>#gtour{position:fixed;inset:0;z-index:9999}#gtour .gh{position:fixed;border-radius:18px;box-shadow:0 0 0 9999px rgba(0,0,0,.74),0 0 0 3px var(--lime),0 0 30px 6px rgba(200,240,49,.45);transition:all .3s ease;pointer-events:none}
  #gtour .gc{position:fixed;left:14px;right:14px;max-width:420px;margin:0 auto;background:var(--s1,#141917);border:1px solid #2b332f;border-radius:20px;padding:16px 16px 14px;box-shadow:0 20px 60px #000c;transition:top .3s ease}
  #gtour .gk{font-size:12px;font-weight:800;letter-spacing:.12em;color:var(--lime)}#gtour h3{margin:4px 0 6px;font-size:22px}#gtour p{margin:0 0 14px;color:var(--soft);line-height:1.45}
  #gtour .gb{display:flex;gap:10px;align-items:center}#gtour .gb .btn{flex:1;min-height:50px;margin:0}#gtour .gs{background:none;border:0;color:var(--soft);font-weight:700;min-height:44px;padding:0 10px}</style>
  <div class="gh"></div><div class="gc"><div class="gk"></div><h3></h3><p></p><div class="gb"><button class="gs" type="button">Skip tour</button><button class="btn" type="button" id="gnext">Next</button></div></div>`;
  document.body.appendChild(o);
  const hl = o.querySelector(".gh"), card = o.querySelector(".gc");
  let i = 0;
  const end = (log) => { o.remove(); window.removeEventListener("resize", show); setPref("tourDone", "1"); if (log) logSheet(); };
  function show() {
    const st = T[i], el = document.querySelector(st.sel); if (!el) { i++; return i < T.length ? show() : end(); }
    el.scrollIntoView({ block: "center", behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
    const r = el.getBoundingClientRect(), pad = 8;
    Object.assign(hl.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    card.querySelector(".gk").textContent = `${i + 1} OF ${T.length}`; card.querySelector("h3").textContent = st.h; card.querySelector("p").textContent = st.t;
    const last = i === T.length - 1; $("gnext").textContent = last ? "Log my first session" : "Next";
    const below = r.top + r.height / 2 < innerHeight / 2;
    card.style.top = below ? Math.min(innerHeight - 230, r.bottom + 18) + "px" : Math.max(12, r.top - 18 - card.offsetHeight) + "px";
    $("gnext").focus();
  }
  o.querySelector(".gs").onclick = () => end(false);
  $("gnext").onclick = () => { if (i === T.length - 1) return end(true); i++; show(); };
  o.addEventListener("click", (e) => { if (e.target === o) { if (i === T.length - 1) end(false); else { i++; show(); } } });
  window.addEventListener("resize", show);
  show();
}
function finishWelcome() {
  if (S.user) setPref("onboardingDone-" + S.user.id, "1");
  setPref("signupOnboarding", "");
  S.onboardingOpen = false;
}
// Install prompt (Chrome/Samsung on Android): keep it so onboarding can offer a one-tap install.
let installEvt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function homeScreenSteps() {
  const ua = navigator.userAgent || "";
  const step = (n, html) => `<div style="display:flex;gap:14px;align-items:center;padding:14px;border-radius:18px;background:var(--s1);margin-bottom:10px"><b style="flex:none;width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:var(--lime);color:#000;font-size:16px">${n}</b><span style="font-size:16px;line-height:1.35">${html}</span></div>`;
  const key = (t) => `<b style="display:inline-block;background:var(--s2);border-radius:8px;padding:1px 8px">${t}</b>`;
  // Inside another app (Google app, Facebook, Instagram, TikTok, Messenger): these can't add to the home screen.
  const inApp = /GSA\/|FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Messenger|Snapchat|Line\//i.test(ua);
  if (inApp) {
    const ios = /iPhone|iPad|iPod/.test(ua), br = ios ? "Safari" : "Chrome";
    const app = /GSA\//.test(ua) ? "the Google app" : /Instagram/i.test(ua) ? "Instagram" : /musical_ly|Bytedance|TikTok/i.test(ua) ? "TikTok" : /FBAN|FBAV|FB_IAB|Messenger/.test(ua) ? "Facebook" : "another app";
    return { who: ios ? "iPhone" : "phone", inApp: true, html:
      `<p class="note" style="margin:0 0 10px;color:var(--gold)">You've opened Crease inside ${app}. It can't add apps to your home screen, so open it in ${br} first.</p>` +
      step(1, ios ? `Tap ${key("⋯")} or the compass ${key("🧭")}, then ${key("Open in Safari")}.` : `Tap the menu ${key("⋮")} at the top right, then ${key("Open in Chrome")}.`) +
      step(2, `Can't see that? Tap ${key("Copy link")} below, open ${br}, and paste it in the address bar.`) +
      step(3, `Sign in, then come back here: Me, then ${key("How Crease works")}.`) +
      `<button type="button" class="btn ghost" id="copylink" style="margin-top:4px" onclick="navigator.clipboard&&navigator.clipboard.writeText('https://creasecricket.app/app/').then(()=>this.textContent='✅ Link copied').catch(()=>this.textContent='creasecricket.app/app')">📋 Copy link</button>` };
  }
  if (/iPhone|iPad|iPod/.test(ua)) {
    const notSafari = /CriOS|FxiOS|EdgiOS/.test(ua);
    return { who: "iPhone", html: (notSafari ? `<p class="note" style="margin:0 0 10px;color:var(--gold)">Open creasecricket.app/app in <b>Safari</b> first. iPhones only add apps to the home screen from Safari.</p>` : "") +
      step(1, `Tap the Share button ${key("⬆︎")} in Safari. Can't see it? Tap ${key("•••")} first.`) + step(2, `Scroll down and tap ${key("Add to Home Screen")}.`) + step(3, `Tap ${key("Add")}. Crease is now an app on your phone.`) };
  }
  if (/SamsungBrowser/i.test(ua)) return { who: "Samsung", html:
    step(1, `Tap the menu ${key("☰")} at the bottom right.`) + step(2, `Tap ${key("Add page to")}.`) + step(3, `Tap ${key("Home screen")}, then ${key("Add")}.`) };
  if (/Android/i.test(ua)) return { who: "Android", html:
    step(1, `Tap the menu ${key("⋮")} at the top right of Chrome.`) + step(2, `Tap ${key("Add to Home screen")} or ${key("Install app")}.`) + step(3, `Tap ${key("Install")} or ${key("Add")}.`) +
    `<p class="note" style="margin:4px 0 0">Using the Samsung Internet browser? Tap ${key("☰")} at the bottom right, then Add page to, then Home screen.</p>` };
  return { who: "computer", html: step(1, `Open Crease on your phone at <b>creasecricket.app/app</b> and sign in.`) + step(2, `Add it to your home screen from the browser menu. That's where Crease works best.`) };
}
async function turnOnReminders() {
  const perm = await Notification.requestPermission(); if (perm !== "granted") throw new Error("You'll need to tap Allow to get reminders.");
  const reg = await navigator.serviceWorker.ready; const key = await Store.pushKey();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
  await Store.savePushSub(sub, { today: true, hour: 7 });
}
const CARDIO = [["run", "🏃", "Running", ""], ["bike", "🚴", "Cycling", "Road, trail or a spin bike"], ["swim", "🏊", "Swimming", ""], ["tennis", "🎾", "Tennis", "Or squash, badminton"], ["team", "🏉", "A team sport", "Touch, footy, basketball, soccer"], ["row", "🚣", "Rowing", "Or a rowing machine"]];
const cardioLikes = () => (pref("cardioLikes", "") || "").split(",").filter((k) => CARDIO.some((c) => c[0] === k));
// The same fitness job done in the cardio they enjoy. Hard phases get intervals, in-season stays short and fresh.
const CARDIO_SESSIONS = {
  bike: { prep: ["30 to 40 minutes, mostly easy", "In the middle: 6 × 1 minute hard, 1 minute easy"], pre: ["10 minutes easy", "10 × 30 seconds flat out, 30 seconds easy", "5 minutes easy"], comp: ["20 minutes easy spin", "Legs should feel looser after, not tired"], trans: ["Any ride you like, 30 to 60 minutes"] },
  swim: { prep: ["10 minutes easy laps", "8 × 1 lap hard, rest 30 seconds", "5 minutes easy"], pre: ["Warm up 5 minutes", "10 × half a lap flat out, rest 30 seconds"], comp: ["20 minutes easy swimming or pool walking", "Great the day after a game"], trans: ["A fun swim or a beach day"] },
  tennis: { prep: ["45 to 60 minutes of hitting and points", "Chase everything. It's sprint and recover, just like fielding"], pre: ["Warm up, then 6 games of points", "Run every ball down"], comp: ["30 minutes of easy rallying", "Stop before your legs feel heavy"], trans: ["Play as much as you like"] },
  team: { prep: ["A full game or training of touch, footy, basketball or soccer", "40 to 60 minutes"], pre: ["A game of touch or basketball", "Lots of short sprints: perfect for bowlers"], comp: ["Keep it social and short, 30 minutes", "Skip it the day before a cricket game"], trans: ["Play whatever you love"] },
  row: { prep: ["5 minutes easy", "8 × 1 minute hard, 1 minute easy", "5 minutes easy"], pre: ["10 × 30 seconds flat out, 30 seconds easy"], comp: ["15 to 20 minutes easy"], trans: ["Optional, or play another sport"] },
};
function welcomeSheet() {
  const coach = S.profile.role === "coach", first = esc(String(S.profile.name || "").split(" ")[0] || "mate");
  const pushOK = Store.live && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission !== "denied";
  const st = { age: pref("caAge", ""), lvl: pref("cricketLevel", "") };
  const tile = (attr, v, e, t, d, on) => `<button type="button" class="chip" ${attr}="${v}" aria-pressed="${on}" style="display:flex;align-items:center;gap:12px;text-align:left;min-height:64px;width:100%;margin:0 0 8px;padding:10px 14px"><span style="font-size:28px" aria-hidden="true">${e}</span><span><b style="display:block;font-size:17px">${t}</b>${d ? `<span class="td" style="font-size:13px;color:var(--soft);font-weight:500">${d}</span>` : ""}</span></button>`;
  const q = (h, sub) => `<p class="mpk"></p><h2 class="mpq">${h}</h2>${sub ? `<p class="mps">${sub}</p>` : ""}`;
  const row = (e, t, d) => `<div style="display:flex;gap:14px;align-items:center;padding:14px 0;border-top:1px solid var(--s2)"><span style="flex:none;width:52px;height:52px;border-radius:16px;background:var(--s1);display:grid;place-items:center;font-size:26px" aria-hidden="true">${e}</span><div><b style="font-size:17px">${t}</b><p class="soft" style="margin:2px 0 0;font-size:14px">${d}</p></div></div>`;
  const par = !coach && !!((S.user && S.user.user_metadata) || {}).parent;
  const hs = homeScreenSteps();
  // Coaches: numbered how-tos, one job per screen.
  const how = (list) => list.map((t, i) => `<div style="display:flex;gap:14px;align-items:center;padding:14px;border-radius:18px;background:var(--s1);margin-bottom:10px"><b style="flex:none;width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:var(--lime);color:#000;font-size:16px">${i + 1}</b><span style="font-size:16px;line-height:1.35">${t}</span></div>`).join("");
  const hasSquad = coach && (S.squads || []).length > 0;
  const steps = [
    ...(coach ? [
      { key: "hi", html: q(`Welcome to Crease, ${first} 👋`, "Here's what Crease does for your squad.") + row("👥", "Make a squad", "Send one link to your group chat and players are in.") + row("📊", "See every kid's bowling load", "Know who's done too much before you pick your team.") + row("✍️", "Log overs for them", "Put in what they bowled. It counts in their load.") + row("📣", "Message your players", "One message reaches the whole squad.") + row("🔒", "Their private stuff stays private", "You see overs and load. Never their sleep, check-ins or diary.") },
      { key: "csquad", html: q("Get your players in", "You do this once for each squad.") + how(["On Squads, tap <b>New squad</b> and give it a name.", "Tap <b>Invite players with a link</b> and send it to your group chat.", "Players tap the link and sign up. They show up in your squad."]) },
      { key: "covers", html: q("Add overs to a player's bowling load", "Do it after each session. It takes a few seconds per bowler.") + how(["Tap <b>+</b> at the bottom, or <b>+ Overs</b> next to a player.", "Pick the player, then Nets or Match, and the day.", "Set how many overs they bowled in that session and tap <b>Save</b>."]) + `<p class="muted" style="margin:10px 0 0;font-size:14px">If they've already logged overs for that day, Crease checks with you first so nothing counts twice.</p>` },
      { key: "cmsg", html: q("Message your players", "For training changes, reminders and well dones.") + how(["On Squads, find the message box in your squad.", "Type your message and tap <b>Send to squad</b>.", "Everyone in the squad sees it on their home page."]) + `<p class="muted" style="margin:10px 0 0;font-size:14px">Messages go to the whole squad, never to one player. Parents with their child's link see them too.</p>` },
    ] : [
      { key: "age", html: q(par ? `How old is ${first}?` : `Welcome, ${first} 👋 How old are you?`, "Under 19, Crease uses Cricket Australia's junior bowling limits. Over 19, it warns you when overs jump up fast.") +
      `<div class="chips tiles">${AGE_PICKS.map((g) => `<button type="button" class="chip" data-obage="${g.k}" aria-pressed="${st.age === g.k}"><b style="display:block;font-size:22px">${esc(g.label)}</b></button>`).join("")}</div>` },
      { key: "level", html: q(par ? "What level do they play?" : "What level do you play?", "So your skills sessions are the right difficulty.") + LEVELS.map(([k, e, t, d]) => tile("data-oblvl", k, e, t, d, pref("cricketLevel", "") === k)).join("") },
      { key: "season", html: q(par ? "Are they playing at the moment?" : "Are you playing at the moment?", "So Crease asks about games at the right time.") + seasonTiles() },
      // Everything else is asked where it's used: gym questions in Build my plan, the big goal on Home, reminders after the first log.
      { key: "go", html: q("You're all set 🎉", "Your first 7 days of Premium are free, so everything is unlocked.") +
        (isStandalone() ? "" : `<p style="margin:0 0 10px;font-weight:700">Put Crease on ${hs.who === "computer" ? "your phone" : "your home screen"} so it's easy to find:</p><div id="obinst"></div>${hs.html}`) +
        `<button type="button" class="link" id="obtour" style="display:block;margin:6px auto 0;min-height:44px">Show me around first</button>` },
    ]),
    ...(coach ? [
    { key: "home", html: q("Put Crease on your home screen", `Then it opens like a normal app. Here's how on ${hs.who === "computer" ? "your phone" : "your " + hs.who}:`) +
      `<div id="obinst"></div>` + hs.html + `<p class="muted" style="margin:10px 0 0;font-size:14px">Done it, or want to do it later? Tap Next.</p>` },
    ...(pushOK ? [{ key: "notif", html: q("Turn on reminders?", "Get a heads-up when players log sessions and when a kid's near their limit.") +
      `<div style="text-align:center;font-size:64px;margin:10px 0 18px" aria-hidden="true">🔔</div><button class="btn" id="obnotif" style="min-height:58px">Turn on reminders</button><p class="err" id="obnerr" role="alert"></p>` }] : []),
    { key: "go", html: q("You're all set 🎉", hasSquad ? "You can open this guide again any time from Tools." : "Start by making your squad. Then send its join link to your team chat.") +
      `<div style="text-align:center;font-size:72px;margin:20px 0" aria-hidden="true">👥</div>` },
    ] : []),
  ];
  openSheet(wizHTML("Getting started", steps, `<button class="btn" id="obgo" data-wzsave hidden>${coach ? (hasSquad ? "Done" : "Create my first squad") : par ? "Log their last net or game" : "Log my last net or game"}</button>`));
  if (installEvt && $("obinst")) {
    $("obinst").innerHTML = `<button class="btn" id="obinstall" style="min-height:58px;margin-bottom:14px">📲 Add to home screen</button>`;
    $("obinstall").onclick = async () => { try { installEvt.prompt(); const r = await installEvt.userChoice; if (r && r.outcome === "accepted") { toast("Crease is on your home screen"); installEvt = null; w.next(); } } catch (x) {} };
  }
  const pickOne = (attr, key, prefKey, after) => document.querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => { st[key] = b.getAttribute(attr); if (prefKey) setPref(prefKey, st[key]); document.querySelectorAll(`[${attr}]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); if (after) after(); setTimeout(() => w.next(), 200); }));
  pickOne("data-oblvl", "lvl", "cricketLevel");
  document.querySelectorAll("[data-obage]").forEach((b) => (b.onclick = () => { st.age = b.dataset.obage; setPref("caAge", st.age); document.querySelectorAll("[data-obage]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); setTimeout(() => w.next(), 200); }));
  const w = wizWire(steps.map((x) => x.key), { skip: (k) => k === "home" && isStandalone(),
    check: (k) => (k === "age" && !st.age ? (par ? "Pick their age" : "Pick your age") : k === "season" && !pref("phase", "") ? `Pick where ${par ? "they" : "you"} are in ${par ? "their" : "your"} season` : "") });
  wireSeason((v) => { if (v !== "comp") setTimeout(() => w.next(), 200); });
  if ($("obnotif")) $("obnotif").onclick = async () => {
    const b = $("obnotif"); b.disabled = true;
    try { await turnOnReminders(); b.textContent = "✅ Reminders on"; setTimeout(() => w.next(), 500); }
    catch (x) { $("obnerr").textContent = x.message || "Couldn't turn reminders on. You can do it later in Me."; b.disabled = false; }
  };
  const done = () => { finishWelcome(); closeSheet(); S.tab = "home"; render(); };
  $("obgo").onclick = () => { if (coach) { finishWelcome(); closeSheet(); if (hasSquad) render(); else newSquadSheet(); } else { done(); setTimeout(() => logSheet(), 350); } };
  if ($("obtour")) $("obtour").onclick = () => { done(); setTimeout(guidedTour, 350); };
}
async function boot() {
  try {
    if (Offline.broken) throw new Error("");
    S.user = await Store.user();
    if (S.user) { S.profile = await Store.getProfile(S.user.id); if (S.profile) await refresh(); S.isAdmin = await Store.unlimited().catch(() => undefined); S.prem = await Store.premiumSource().catch(() => null); }
  } catch (x) {
    $("root").innerHTML = `<div class="auth"><h1>Can't connect.</h1><p class="lede">${esc(!x.message || /fetch|network|load failed|timeout/i.test(x.message) ? "You look offline. Check your internet and try again. Everything you've logged is safe." : x.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`;
    hideSplash(); return;
  }
  render(); hideSplash();
  if (S.user && S.profile) { setTimeout(() => { syncSkillsPush(); skillsHooks(); claimRef(); }, 1500); }
  if (S.user && S.profile) setTimeout(autoJoin, 1200);
}
Store.onAuth((ev) => { if (ev === "PASSWORD_RECOVERY") { S.recovering = true; location.hash = "reset"; S.user = null; render(); } });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
boot();
})();
