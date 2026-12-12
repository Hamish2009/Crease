// Crease Wrapped: a season story in the style of a fitness wearable recap. Black screens, huge numbers, rings.
(function () {
  const W = 1080, H = 1920, G = "#2BFF88", Y = "#FFD23F", R = "#FF4D4D", B = "#4FC3FF", INK = "#FFFFFF", MUT = "#8A8F98";
  const font = (w, s) => `${w} ${s}px -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif`;
  function base(g, n, total) {
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    const grd = g.createRadialGradient(W / 2, H * 0.42, 50, W / 2, H * 0.42, 900); grd.addColorStop(0, "rgba(255,255,255,0.06)"); grd.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = grd; g.fillRect(0, 0, W, H);
    for (let i = 0; i < total; i++) { g.fillStyle = i <= n ? "#fff" : "#333"; g.fillRect(60 + i * ((W - 120) / total), 60, (W - 120) / total - 10, 8); }
    g.fillStyle = INK; g.font = font(800, 34); g.textAlign = "left"; g.fillText("CREASE", 60, 140); g.fillStyle = MUT; g.font = font(600, 30); g.textAlign = "right"; g.fillText("WRAPPED", W - 60, 140);
    g.textAlign = "center"; g.fillStyle = MUT; g.font = font(600, 30); g.fillText("creasecricket.app", W / 2, H - 70);
  }
  function label(g, t, y, c = MUT) { g.fillStyle = c; g.font = font(800, 38); g.textAlign = "center"; g.letterSpacing = "6px"; g.fillText(t.toUpperCase(), W / 2, y); g.letterSpacing = "0px"; }
  function big(g, t, y, c = INK, s = 260) { g.fillStyle = c; g.font = font(900, s); g.textAlign = "center"; g.fillText(t, W / 2, y); }
  function line(g, t, y, c = INK, s = 46, w = 600) { g.fillStyle = c; g.font = font(w, s); g.textAlign = "center"; g.fillText(t, W / 2, y); }
  function ring(g, cx, cy, r, frac, col, lw = 44) {
    g.lineCap = "round"; g.lineWidth = lw; g.strokeStyle = "#1c1c1c"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 40; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, Math.min(1, frac))); g.stroke(); g.shadowBlur = 0;
  }
  function stat(g, x, y, v, l, c = INK) { g.textAlign = "center"; g.fillStyle = c; g.font = font(900, 96); g.fillText(v, x, y); g.fillStyle = MUT; g.font = font(700, 30); g.fillText(l.toUpperCase(), x, y + 50); }
  const zone = (p) => (p >= 67 ? G : p >= 34 ? Y : R);

  function build(d) {
    const slides = [];
    slides.push((g, n, t) => { base(g, n, t); label(g, "Your season", 560); big(g, d.season, 800, INK, 180); line(g, d.name, 920, MUT, 54);
      ring(g, W / 2, 1300, 230, 1, G, 30); ring(g, W / 2, 1300, 180, 0.75, Y, 30); ring(g, W / 2, 1300, 130, 0.5, B, 30); line(g, "Let's see what you did.", 1680, INK, 50, 700); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Season strain", 380); ring(g, W / 2, 760, 300, d.strain / 21, B, 56); big(g, d.strain.toFixed(1), 830, INK, 200); line(g, "out of 21", 900, MUT, 40);
      stat(g, W * 0.2, 1300, d.overs, "overs"); stat(g, W * 0.5, 1300, d.sessions, "sessions"); stat(g, W * 0.8, 1300, d.matches, "matches");
      stat(g, W * 0.33, 1580, d.gym, "gym sessions", B); stat(g, W * 0.67, 1580, d.hours, "hours trained", B); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Average recovery", 380); const c = zone(d.recovery || 0); ring(g, W / 2, 760, 300, (d.recovery || 0) / 100, c, 56); big(g, d.recovery ? d.recovery + "%" : "–", 830, c, 190);
      line(g, d.recovery >= 67 ? "In the green. You looked after yourself." : d.recovery >= 34 ? "Solid. More sleep = more green." : d.recovery ? "Running on empty. Sleep is your cheat code." : "Do daily check-ins to see this next season.", 1180, INK, 42);
      stat(g, W * 0.3, 1420, d.sleep ? d.sleep + "h" : "–", "avg sleep", G); stat(g, W * 0.7, 1420, d.greenDays, "green days", G);
      line(g, "From your daily check-ins:", 1660, MUT, 32, 500); line(g, "sleep, soreness, energy and mood.", 1710, MUT, 32, 500); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Fastest ball", 460); big(g, d.fastest ? String(d.fastest) : "–", 800, Y, 330); line(g, "km/h", 890, MUT, 56, 700);
      if (d.speedGain > 0) { line(g, `+${d.speedGain} km/h`, 1180, G, 110, 900); line(g, "faster than your first speed of the season", 1260, INK, 40); }
      else line(g, d.fastest ? "Your top speed this season." : "Use the speed check to get on the board.", 1180, INK, 44);
      if (d.speedRank) line(g, d.speedRank, 1500, MUT, 40); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Best game", 420);
      if (d.bestGame) { big(g, d.bestGame.main, 760, INK, 230); line(g, d.bestGame.sub, 860, MUT, 50, 700); line(g, d.bestGame.when, 960, MUT, 40); if (d.bestGame.best) line(g, "“" + d.bestGame.best.slice(0, 40) + "”", 1150, INK, 44, 700); }
      else { big(g, "–", 760); line(g, "Log your matches to see your best game.", 900, INK, 44); }
      stat(g, W * 0.3, 1480, d.runs, "runs", G); stat(g, W * 0.7, 1480, d.wkts, "wickets", Y); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Longest streak", 420); big(g, String(d.bestStreak), 760, Y, 330); line(g, "days in a row 🔥", 860, INK, 54, 800);
      stat(g, W * 0.3, 1250, d.activeDays, "days active", G); stat(g, W * 0.7, 1250, d.checkins, "check-ins", B);
      line(g, d.bestStreak >= 30 ? "Elite habits. That's what pros do." : d.bestStreak >= 7 ? "Consistent. Keep the chain going." : "Next season: chase a 7-day streak.", 1550, INK, 44, 700); });
    slides.push((g, n, t) => { base(g, n, t); label(g, "Your season in one word", 520); big(g, d.word.toUpperCase(), 820, G, d.word.length > 9 ? 150 : 200);
      line(g, d.wordWhy, 960, INK, 42); stat(g, W * 0.2, 1360, d.overs, "overs"); stat(g, W * 0.5, 1360, d.fastest || "–", "top km/h", Y); stat(g, W * 0.8, 1360, d.bestStreak, "best streak", G);
      line(g, "Track your season with Crease", 1640, INK, 46, 800); });
    return slides;
  }

  function data(S, h) {
    const now = new Date(), y = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1, start = `${y}-07-01`;
    const ses = S.sessions.filter((s) => s.day >= start), ck = S.checkins.filter((c) => c.day >= start), wk = S.workouts.filter((w) => w.day >= start);
    const overs = Math.round(ses.reduce((a, s) => a + (h.num(s.overs) || 0), 0)), mins = ses.reduce((a, s) => a + (h.num(s.minutes) || 0), 0) + wk.length * 45;
    const matches = ses.filter((s) => s.kind === "match");
    const rec = ck.map((c) => h.num(c.readiness) ?? h.readinessOf(c)).filter((x) => x != null && isFinite(x));
    const sleeps = ck.map((c) => h.num(c.sleep_hours)).filter((x) => x);
    const sp = (h.speeds || []).filter((x) => x.day >= start).sort((a, b) => (a.day < b.day ? -1 : 1));
    const fastest = Math.max(h.num(S.profile.speed_pb) || 0, ...sp.map((x) => x.kmh), 0) || null;
    const days = new Set([...ses, ...ck, ...wk].map((x) => x.day));
    let bestStreak = 0, run = 0, prev = null; for (const dd of [...days].sort()) { run = prev && h.addDays(prev, 1) === dd ? run + 1 : 1; bestStreak = Math.max(bestStreak, run); prev = dd; }
    bestStreak = Math.max(bestStreak, Number(h.pref("streakBest", "0")) || 0);
    let best = null, bs = -1; for (const m of matches) { const e = m.extra || {}, sc = (e.runs || 0) + (e.wkts || 0) * 20; if (sc > bs) { bs = sc; best = m; } }
    const ex = best ? best.extra || {} : null;
    const bestGame = best && bs > 0 ? { main: ex.wkts >= 2 && (ex.wkts * 20 >= (ex.runs || 0)) ? `${ex.wkts}/${ex.conceded ?? "?"}` : `${ex.runs || 0}${ex.out === false ? "*" : ""}`, sub: ex.wkts >= 2 && (ex.wkts * 20 >= (ex.runs || 0)) ? "wickets" : "runs" + (ex.balls ? ` off ${ex.balls}` : ""), when: new Date(best.day + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long" }), best: ex.best } : null;
    const strain = Math.min(21, Math.round((Math.log10(1 + overs * 6 + mins / 4) * 5.2) * 10) / 10);
    const recovery = rec.length ? Math.round(rec.reduce((a, b) => a + b, 0) / rec.length) : 0;
    const word = bestStreak >= 30 ? "Relentless" : fastest && sp.length > 1 && fastest - sp[0].kmh >= 5 ? "Rapid" : overs >= 150 ? "Workhorse" : recovery >= 67 ? "Fresh" : matches.length >= 8 ? "Battler" : "Building";
    const why = { Relentless: "You showed up day after day.", Rapid: "You got quicker. Batters noticed.", Workhorse: "You bowled the overs that win games.", Fresh: "You trained hard and recovered harder.", Battler: "Game after game, you turned up.", Building: "The foundations are in. Next season, go." }[word];
    return { season: `${y}/${String(y + 1).slice(2)}`, name: String(S.profile.name || "").split(" ")[0], overs, sessions: ses.length, matches: matches.length, gym: wk.length, hours: Math.round(mins / 60), strain,
      recovery, sleep: sleeps.length ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10 : 0, greenDays: rec.filter((x) => x >= 67).length, checkins: ck.length,
      fastest, speedGain: fastest && sp.length > 1 ? Math.round(fastest - sp[0].kmh) : 0, bestGame, runs: matches.reduce((a, m) => a + ((m.extra || {}).runs || 0), 0), wkts: matches.reduce((a, m) => a + ((m.extra || {}).wkts || 0), 0),
      bestStreak, activeDays: days.size, word, wordWhy: why };
  }

  function render(slide, n, total) { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); slide(g, n, total); return c; }
  window.Wrapped = { data, build, render, W, H };
})();
