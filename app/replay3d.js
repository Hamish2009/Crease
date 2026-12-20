// 3D replay of a bowling action from the body tracking: drag to spin, play in slow motion, see the bowling hand's path.
(function () {
  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [27, 29], [24, 26], [26, 28], [28, 32], [28, 30]];
  const LIME = "#C8F031", INK = "#F2F5F3", MUT = "#56605a";
  function mount(el, P) {
    const BAT = P.mode === "bat", right = P.arm !== "left";
    const arm = BAT ? (right ? [11, 13, 15] : [12, 14, 16]) : P.arm === "left" ? [11, 13, 15] : [12, 14, 16], wrist = arm[2];
    const N = P.t.length, relI = Math.max(0, P.t.findIndex((t) => t >= (P.tRel ?? P.t[(N / 2) | 0])));
    // Smooth the 3D points a little over time (tracking is jittery in depth).
    // 5-frame weighted smoothing (1-4-6-4-1), stronger in depth where single-camera tracking wobbles most.
    const K = [1, 4, 6, 4, 1];
    const W3 = P.w.map((f, i) => f.map((p, j) => { const o = [0, 0, 0]; let ws = 0; const oz = [0, 0]; for (let k = -2; k <= 2; k++) { const q = P.w[Math.max(0, Math.min(N - 1, i + k))][j], w = K[k + 2]; o[0] += q[0] * w; o[1] += q[1] * w; o[2] += q[2] * w; ws += w; } return [o[0] / ws, o[1] / ws, o[2] / ws]; }));
    // Put the feet on the ground: lowest foot over the whole clip = floor.
    let floor = -Infinity; for (const f of W3) for (const j of [27, 28, 29, 30, 31, 32]) floor = Math.max(floor, f[j][1]);
    el.innerHTML = `<div style="position:relative;border-radius:18px;overflow:hidden;background:#8fc3ea;touch-action:none">
      <canvas style="display:block;width:100%;aspect-ratio:4/5"></canvas>
      <div class="r3lab" style="position:absolute;left:12px;top:10px;font-weight:800;font-size:12px;letter-spacing:.1em;color:#0b2a40;background:rgba(255,255,255,.7);border-radius:10px;padding:3px 8px">3D REPLAY · DRAG TO SPIN</div>
      <div class="r3rel" style="position:absolute;right:12px;top:8px;font-weight:900;font-size:14px;color:#000;background:${LIME};border-radius:12px;padding:4px 10px;display:none">${BAT ? "CONTACT" : "RELEASE"}</div></div>
      <input class="r3scrub" type="range" min="0" max="${N - 1}" value="0" aria-label="Scrub through the ${BAT ? "shot" : "action"}" style="width:100%;accent-color:${LIME};margin:10px 0 4px">
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
        <button class="btn ghost r3play" style="min-height:44px;padding:0">▶ Play</button><button class="btn ghost r3spd" style="min-height:44px;padding:0">Slow-mo</button>
        <button class="btn ghost r3rl" style="min-height:44px;padding:0">${BAT ? "Contact" : "Release"}</button><button class="btn ghost r3view" style="min-height:44px;padding:0">Side view</button></div>`;
    const cv = el.querySelector("canvas"), g = cv.getContext("2d"), scrub = el.querySelector(".r3scrub");
    let yaw = -1.1, pitch = 0.18, i = 0, playing = false, slow = true, last = 0, raf = 0, views = [["Side view", -Math.PI / 2], ["Front view", 0], ["Behind", Math.PI], ["3/4 view", -1.1]], vi = 0;
    const size = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); };
    const proj = (p) => { // rotate around vertical axis (yaw), tilt (pitch), then perspective
      const x = p[0], y = p[1] - floor, z = p[2];
      const cx = x * Math.cos(yaw) - z * Math.sin(yaw), cz = x * Math.sin(yaw) + z * Math.cos(yaw);
      const cy = y * Math.cos(pitch) - cz * Math.sin(pitch), cz2 = y * Math.sin(pitch) + cz * Math.cos(pitch);
      const dist = (BAT ? 4.6 : 4.2) + cz2, s = (cv.height * (BAT ? 1.0 : 1.15)) / dist;
      return [cv.width / 2 + cx * s, cv.height * (BAT ? 0.5 : 0.42) + (cy + 0.45) * s * 0.95, dist > 0.15 ? s : -1];
    };
    // Lay out a cricket pitch around the bowler: run direction from the hips, crease at the front foot at release.
    const mid = (f, a2, b2) => [(f[a2][0] + f[b2][0]) / 2, (f[a2][1] + f[b2][1]) / 2, (f[a2][2] + f[b2][2]) / 2];
    const h0 = mid(W3[0], 23, 24), h1 = mid(W3[N - 1], 23, 24);
    let ux = h1[0] - h0[0], uz = h1[2] - h0[2]; let ul = Math.hypot(ux, uz);
    if (BAT) { const C0 = W3[relI], fj = right ? 27 : 28, bj = right ? 28 : 27; ux = C0[fj][0] - C0[bj][0]; uz = C0[fj][2] - C0[bj][2]; ul = Math.hypot(ux, uz) > 0.1 ? 1 : 0; if (ul) { const l = Math.hypot(ux, uz); ux /= l; uz /= l; } }
    if (ul < 0.25 && !(BAT && ul)) { ux = 1; uz = 0; } else if (!BAT) { ux /= ul; uz /= ul; }
    const px = -uz, pz = ux; // sideways
    // Camera angles relative to the pitch, so "Side view" is really side-on whichever way the player faced the camera.
    const base = -Math.atan2(uz, ux), sgn = BAT ? -1 : 1;
    views = [["Side view", base], ["Front view", base - (Math.PI / 2) * sgn], ["Behind", base + (Math.PI / 2) * sgn], ["3/4 view", base - 0.75 * sgn]];
    yaw = base - 0.75 * sgn;
    const fr = W3[relI], dot = (p) => p[0] * ux + p[2] * uz, front = dot(fr[27]) > dot(fr[28]) ? fr[27] : fr[28];
    const side = Math.sign(((fr[wrist][0] - mid(fr, 23, 24)[0]) * px + (fr[wrist][2] - mid(fr, 23, 24)[2]) * pz) || 1);
    const at = (along, across, y = floor) => [front[0] + ux * along + px * across, y, front[2] + uz * along + pz * across];
    const sx = BAT ? -0.25 * (right ? 1 : -1) * side : 0.38 * side; // stumps sit just to the bowling-arm side of the bowler (behind the batter's legs when batting)
    // The bat: along the line from the top hand to the bottom hand's knuckles, smoothed over time.
    const batDir = W3.map((f) => { const top = right ? 15 : 16, bot = right ? 16 : 15, kn = [(f[bot + 4][0] + f[bot + 2][0]) / 2, (f[bot + 4][1] + f[bot + 2][1]) / 2, (f[bot + 4][2] + f[bot + 2][2]) / 2];
      const v = [kn[0] - f[top][0], kn[1] - f[top][1], kn[2] - f[top][2]]; const l = Math.hypot(...v) || 1; return v.map((c) => c / l); });
    const batD = batDir.map((v, k) => { const a = batDir[Math.max(0, k - 2)], b = batDir[Math.min(N - 1, k + 2)], c = [a[0] + 2 * v[0] + b[0], a[1] + 2 * v[1] + b[1], a[2] + 2 * v[2] + b[2]], l = Math.hypot(...c) || 1; return c.map((x) => x / l); });
    const batAt = (k) => { const f = W3[k], hands = mid(f, 15, 16), d2 = batD[k]; return { top: [hands[0] - d2[0] * 0.18, hands[1] - d2[1] * 0.18, hands[2] - d2[2] * 0.18], shoulder: [hands[0] + d2[0] * 0.12, hands[1] + d2[1] * 0.12, hands[2] + d2[2] * 0.12], toe: [hands[0] + d2[0] * 0.72, hands[1] + d2[1] * 0.72, hands[2] + d2[2] * 0.72] }; };
    // Biomechanics at release, from the 3D body (y points down in the tracking, so "up" is -y).
    const ang = (A, B, C) => { const u = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], v = [C[0] - B[0], C[1] - B[1], C[2] - B[2]]; const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1); return Math.round((Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI); };
    const BIO = (() => {
      const R0 = W3[relI], frontLeft = dot(R0[27]) > dot(R0[28]);
      const kneeJ = frontLeft ? 25 : 26, knee = frontLeft ? ang(R0[23], R0[25], R0[27]) : ang(R0[24], R0[26], R0[28]);
      const elbow = ang(R0[arm[0]], R0[arm[1]], R0[arm[2]]);
      const hm = mid(R0, 23, 24), smid = mid(R0, 11, 12), tv = [smid[0] - hm[0], -(smid[1] - hm[1]), smid[2] - hm[2]];
      const lean = Math.round((Math.acos(Math.max(-1, Math.min(1, tv[1] / (Math.hypot(...tv) || 1)))) * 180) / Math.PI);
      let sep = 0; for (let k = Math.max(0, relI - 15); k <= relI; k++) { const F = W3[k]; const a1 = Math.atan2(F[12][2] - F[11][2], F[12][0] - F[11][0]), a2 = Math.atan2(F[24][2] - F[23][2], F[24][0] - F[23][0]); let dd = Math.abs(((a1 - a2) * 180) / Math.PI) % 360; if (dd > 180) dd = 360 - dd; if (dd > 90) dd = 180 - dd; sep = Math.max(sep, dd); }
      let tall = 0; for (const F of W3) tall = Math.max(tall, floor - F[0][1]); tall = (tall || 1.6) + 0.1;
      const relH = Math.round(((floor - R0[arm[2]][1]) / tall) * 100), stride = Math.round((Math.hypot(R0[27][0] - R0[28][0], R0[27][2] - R0[28][2]) / tall) * 100);
      return { knee, kneeJ, elbow, lean, sep: Math.round(sep), relH, stride };
    })();
    const BIOB = BAT ? (() => {
      const R0 = W3[relI], fj = right ? 27 : 28, bj = right ? 28 : 27, fk = right ? 25 : 26, fh = right ? 23 : 24;
      const knee = ang(R0[fh], R0[fk], R0[fj]);
      let tall = 0; for (const F of W3) tall = Math.max(tall, floor - F[0][1]); tall = (tall || 1.6) + 0.1;
      const headPast = Math.round((dot(R0[0]) - dot(R0[fk])) * 100); // cm the head is ahead of (+) or behind (-) the front knee
      const stride = Math.round((Math.hypot(R0[fj][0] - R0[bj][0], R0[fj][2] - R0[bj][2]) / tall) * 100);
      const d2 = batD[relI], batTilt = Math.round((Math.acos(Math.max(-1, Math.min(1, d2[1]))) * 180) / Math.PI); // 0 = bat hanging straight down
      const hm = mid(R0, 23, 24), smid = mid(R0, 11, 12), tv = [smid[0] - hm[0], -(smid[1] - hm[1]), smid[2] - hm[2]];
      const lean = Math.round((Math.acos(Math.max(-1, Math.min(1, tv[1] / (Math.hypot(...tv) || 1)))) * 180) / Math.PI);
      return { knee, kneeJ: fk, headPast, stride, batTilt, lean };
    })() : null;
    const rate = (v, good, ok, hi) => (hi ? (v >= good ? "g" : v >= ok ? "o" : "b") : (v <= good ? "g" : v <= ok ? "o" : "b"));
    const tiles = BAT ? [
      ["Front knee", BIOB.knee + "°", BIOB.knee <= 160 && BIOB.knee >= 120 ? "g" : "o", BIOB.knee > 160 ? "Quite straight: bend it to get down to the ball" : BIOB.knee < 120 ? "Very bent: you may be over-reaching" : "Nicely bent, weight going into the shot"],
      ["Head vs front knee", (BIOB.headPast >= 0 ? "+" : "") + BIOB.headPast + " cm", BIOB.headPast >= -5 ? "g" : BIOB.headPast >= -15 ? "o" : "b", BIOB.headPast >= -5 ? "Head over or past the knee: in control" : "Head behind the knee: you're falling away"],
      ["Bat angle", BIOB.batTilt + "°", BIOB.batTilt <= 25 ? "g" : BIOB.batTilt <= 45 ? "o" : "b", BIOB.batTilt <= 25 ? "Straight bat at contact" : "Bat angled: fine for cuts and pulls, not drives"],
      ["Stride length", BIOB.stride + "%", BIOB.stride >= 30 && BIOB.stride <= 60 ? "g" : "o", "of your height"],
      ["Side lean", BIOB.lean + "°", BIOB.lean <= 30 ? "g" : "o", BIOB.lean <= 30 ? "Balanced and tall" : "Leaning over: check your balance"],
      ["Bat path", "Shown", "g", "The lime trail is the bat's toe through the shot"],
    ] : [
      ["Front knee", BIO.knee + "°", rate(BIO.knee, 165, 150, true), BIO.knee >= 165 ? "Braced: great for pace" : BIO.knee >= 150 ? "A bit soft: brace harder" : "Collapsing: losing pace"],
      ["Bowling elbow", BIO.elbow + "°", rate(BIO.elbow, 165, 155, true), BIO.elbow >= 165 ? "Nice and straight" : "Bent at release: worth a coach's eye"],
      ["Side bend", BIO.lean + "°", rate(BIO.lean, 25, 40, false), BIO.lean <= 25 ? "Tall and stable" : BIO.lean <= 40 ? "Some lean: watch your back" : "Big lean: linked to back stress"],
      ["Hip–shoulder separation", BIO.sep + "°", BIO.sep >= 20 && BIO.sep <= 45 ? "g" : "o", BIO.sep >= 20 && BIO.sep <= 45 ? "Good stretch through the trunk" : BIO.sep < 20 ? "Little separation: less whip" : "Very big twist: watch your back"],
      ["Release height", BIO.relH + "%", rate(BIO.relH, 110, 100, true), "of your height (higher = more bounce)"],
      ["Stride length", BIO.stride + "%", BIO.stride >= 70 && BIO.stride <= 95 ? "g" : "o", "of your height (about 75 to 90% is common)"],
    ];
    const dotc = { g: "#46D17A", o: "#F5C451", b: "#FF7A59" };
    el.insertAdjacentHTML("beforeend", `<div style="margin-top:12px;border-radius:16px;background:var(--s1,#101413);padding:12px">
      <div style="font-weight:800;font-size:12px;letter-spacing:.1em;color:#8A8F98;margin-bottom:8px">${BAT ? "AT CONTACT" : "BIOMECHANICS AT RELEASE"}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${tiles.map(([l, v, r, tip]) => `<div style="background:rgba(255,255,255,.04);border-radius:12px;padding:10px"><div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#9aa59f;font-weight:700"><i style="width:8px;height:8px;border-radius:50%;background:${dotc[r]};display:inline-block"></i>${l}</div><div style="font-size:22px;font-weight:900;margin:2px 0">${v}</div><div style="font-size:12px;color:#c9d1cc;line-height:1.3">${tip}</div></div>`).join("")}</div>
      <p style="font-size:12px;color:#8A8F98;margin:8px 0 0">Estimates from one phone camera, so treat them as a guide. Film side-on, full body in shot, for the best numbers.</p></div>`);
    const draw = () => {
      const f = W3[i], d = window.devicePixelRatio || 1, Wc = cv.width, Hc = cv.height;
      // sky
      const sky = g.createLinearGradient(0, 0, 0, Hc); sky.addColorStop(0, "#6fb0e6"); sky.addColorStop(0.45, "#cfe6f5"); sky.addColorStop(1, "#e9f3ea"); g.fillStyle = sky; g.fillRect(0, 0, Wc, Hc);
      const poly = (pts, fill) => { const q = pts.map(proj); if (q.some((p) => p[2] <= 0 || p[2] > 5000)) return; g.beginPath(); q.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = fill; g.fill(); };
      const fog = (rgb, dist) => { const k = Math.min(1, Math.max(0, (dist - 4) / 14)); return `rgb(${rgb.map((c, j) => Math.round(c + ([214, 232, 236][j] - c) * k)).join(",")})`; };
      // grass: 1 m tiles in mowing stripes, far tiles fade into haze
      for (let al = -8; al < 22; al++) for (let ac = -9; ac < 9; ac++) {
        const c0 = proj(at(al + 0.5, ac + 0.5)); if (c0[2] <= 0) continue;
        const stripe = Math.floor((al + 40) / 2) % 2 ? [88, 150, 70] : [104, 168, 82];
        poly([at(al, ac), at(al + 1, ac), at(al + 1, ac + 1), at(al, ac + 1)], fog(stripe, Math.hypot(al, ac)));
      }
      // pitch strip, creases, stumps
      for (let al = -4; al < 20; al++) poly([at(al, sx - 1.52), at(al + 1, sx - 1.52), at(al + 1, sx + 1.52), at(al, sx + 1.52)], fog([206, 184, 132], Math.abs(al)));
      const line = (p, q, w, col) => { const A = proj(p), B = proj(q); if (A[2] <= 0 || B[2] <= 0) return; g.strokeStyle = col; g.lineWidth = w * Math.min(A[2], B[2]) / 180 * d; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); };
      const white = "rgba(255,255,255,.95)";
      line(at(0, sx - 1.83), at(0, sx + 1.83), 3, white);              // popping crease at the front foot
      line(at(-1.22, sx - 1.32), at(-1.22, sx + 1.32), 3, white);      // bowling crease
      for (const s2 of [-1.32, 1.32]) line(at(-2.44, sx + s2), at(1.2, sx + s2), 3, white); // return creases
      line(at(17.68, sx - 1.83), at(17.68, sx + 1.83), 3, white);
      for (const [al, k] of [[-1.22, 1], [18.9, 0.8]]) for (const o of [-0.114, 0, 0.114]) line(at(al, sx + o), at(al, sx + o, floor - 0.71), 4.5 * k, "#f6efdc");
      // shadow of the body on the grass
      g.lineCap = "round";
      for (const [u, v] of BONES) line([f[u][0], floor, f[u][2]], [f[v][0], floor, f[v][2]], 14, "rgba(20,40,20,.09)");
      // bowling hand path so far
      for (let k = Math.max(1, i - 40); k <= i; k++) { const p0 = proj(BAT ? batAt(k - 1).toe : W3[k - 1][wrist]), p1 = proj(BAT ? batAt(k).toe : W3[k][wrist]); g.strokeStyle = `rgba(200,240,49,${0.2 + 0.75 * (1 - (i - k) / 40)})`; g.lineWidth = 5 * d; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
      // the bowler in whites: shaped limbs (thick thighs, slimmer shins and forearms), drawn back to front
      const Pj = (j) => proj(f[j]);
      const isRel = Math.abs(i - relI) <= 1;
      const parts = [
        { pts: [11, 12, 24, 23], torso: true },
        { chain: [23, 25, 27], w: BAT ? [0.125, 0.13] : [0.13, 0.095], col: "#ece7d6", pad: BAT }, { chain: [24, 26, 28], w: BAT ? [0.125, 0.13] : [0.13, 0.095], col: "#ece7d6", pad: BAT },
        ...(BAT ? [{ bat: true }] : []),
        { chain: [27, 29, 31], w: [0.07, 0.065], col: "#fafafa", shoe: true }, { chain: [28, 30, 32], w: [0.07, 0.065], col: "#fafafa", shoe: true },
        { chain: [11, 13, 15], w: [0.08, 0.065], col: "#f7f5ee", arm: true }, { chain: [12, 14, 16], w: [0.08, 0.065], col: "#f7f5ee", arm: true },
      ].map((p) => ({ ...p, z: p.bat ? (() => { const b = batAt(i); return (proj(b.shoulder)[2] + proj(b.toe)[2]) / 2 + 0.5; })() : (p.chain || p.pts).reduce((m, j) => m + Pj(j)[2], 0) / (p.chain || p.pts).length }))
        .sort((x, y) => x.z - y.z);
      const seg = (A, B, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); };
      g.lineCap = "round"; g.lineJoin = "round";
      for (const p of parts) {
        if (p.torso) {
          const q = p.pts.map(Pj), sc = (q[0][2] + q[1][2]) / 2;
          g.fillStyle = "#f7f5ee"; g.strokeStyle = "#9c9686"; g.lineWidth = 0.025 * sc; g.beginPath(); q.forEach((v, k) => (k ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1]))); g.closePath(); g.stroke(); g.fill();
          seg(q[0], q[1], 0.09 * sc, "#f7f5ee"); seg(q[3], q[2], 0.1 * sc, "#ece7d6"); // shoulders and hips rounded off
          continue;
        }
        if (p.bat) { // handle (rubber grip) then the willow blade, wider at the toe
          const b = batAt(i), T = proj(b.top), S = proj(b.shoulder), E = proj(b.toe); if (T[2] <= 0 || E[2] <= 0) continue;
          seg(T, S, 0.03 * S[2], "#1b1b1b");
          const dx = E[0] - S[0], dy = E[1] - S[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, w1 = 0.038 * S[2], w2 = 0.05 * E[2];
          g.fillStyle = "#e3c58f"; g.strokeStyle = "#8a6a3a"; g.lineWidth = 0.008 * S[2];
          g.beginPath(); g.moveTo(S[0] + nx * w1, S[1] + ny * w1); g.lineTo(E[0] + nx * w2, E[1] + ny * w2); g.quadraticCurveTo(E[0] + dx / L * w2 * 0.6, E[1] + dy / L * w2 * 0.6, E[0] - nx * w2, E[1] - ny * w2); g.lineTo(S[0] - nx * w1, S[1] - ny * w1); g.closePath(); g.fill(); g.stroke();
          g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = w1 * 0.5; g.beginPath(); g.moveTo(S[0] + nx * w1 * 0.4, S[1] + ny * w1 * 0.4); g.lineTo(E[0] + nx * w2 * 0.4, E[1] + ny * w2 * 0.4); g.stroke();
          continue;
        }
        const q = p.chain.map(Pj), hot = !BAT && p.arm && arm.includes(p.chain[0]);
        const ws = p.w.map((w, k) => w * Math.min(q[k][2], q[k + 1][2]));
        for (let k = 0; k < 2; k++) seg(q[k], q[k + 1], ws[k] + 0.016 * q[k][2], p.shoe ? "#4a4a4a" : "#9c9686");   // outline
        for (let k = 0; k < 2; k++) seg(q[k], q[k + 1], ws[k], hot ? "#eef8c9" : p.pad && k === 1 ? "#fbfbf8" : p.col);   // cloth (pads below the knee when batting)
        if (p.pad) { g.fillStyle = "#fbfbf8"; g.beginPath(); g.arc(q[1][0], q[1][1], ws[1] * 0.62, 0, 7); g.fill(); g.strokeStyle = "rgba(140,140,130,.6)"; g.lineWidth = ws[1] * 0.06; g.stroke();
          for (const o of [-0.3, 0, 0.3]) { const dx = q[2][0] - q[1][0], dy = q[2][1] - q[1][1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * ws[1] * o, ny = dx / L * ws[1] * o; seg([q[1][0] + nx + dx * 0.08, q[1][1] + ny + dy * 0.08], [q[2][0] + nx - dx * 0.12, q[2][1] + ny - dy * 0.12], ws[1] * 0.08, "rgba(140,140,130,.55)"); } }
        for (let k = 0; k < 2; k++) { const o = ws[k] * 0.22; seg([q[k][0] - o, q[k][1] - o], [q[k + 1][0] - o, q[k + 1][1] - o], ws[k] * 0.28, "rgba(255,255,255,.55)"); } // light from above-left
        if (p.shoe) seg(q[0], q[2], 0.02 * q[2][2], "#2f2f2f"); // sole
        if (p.arm) { const h = q[2]; g.fillStyle = BAT ? "#f4f4f0" : "#d9b08b"; g.beginPath(); g.arc(h[0], h[1], 0.04 * h[2], 0, 7); g.fill(); }
      }
      const wp = proj(f[wrist]);
      if (!BAT && (isRel || Math.abs(i - relI) <= 2)) { g.fillStyle = "#c0262d"; g.beginPath(); g.arc(wp[0], wp[1] - 0.05 * wp[2], 0.04 * wp[2], 0, 7); g.fill(); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 0.008 * wp[2]; g.beginPath(); g.arc(wp[0], wp[1] - 0.05 * wp[2], 0.04 * wp[2], -0.6, 0.9); g.stroke(); }
      // neck and head with a cap (brim faces where the nose points)
      const hd = proj(f[0]), nk = proj(mid(f, 11, 12)), ear = proj(mid(f, 7, 8));
      seg(nk, [hd[0] * 0.5 + nk[0] * 0.5, hd[1] * 0.5 + nk[1] * 0.5], 0.075 * hd[2], "#d9b08b");
      const R = 0.105 * hd[2], hx = ear[0] * 0.6 + hd[0] * 0.4, hy = ear[1] * 0.6 + hd[1] * 0.4;
      const skin = g.createRadialGradient(hx - R * 0.35, hy - R * 0.35, R * 0.2, hx, hy, R); skin.addColorStop(0, "#f0cba6"); skin.addColorStop(1, "#c4936b");
      g.fillStyle = skin; g.beginPath(); g.arc(hx, hy, R, 0, 7); g.fill();
      if (BAT) { g.fillStyle = "#14294d"; g.beginPath(); g.arc(hx, hy - R * 0.05, R * 1.12, Math.PI * 0.95, Math.PI * 2.05); g.fill(); }
      else { g.fillStyle = "#14294d"; g.beginPath(); g.arc(hx, hy - R * 0.12, R * 1.02, Math.PI * 1.02, Math.PI * 1.98); g.fill(); }
      const bx = hd[0] - ear[0], by = hd[1] - ear[1], bl = Math.hypot(bx, by) || 1;
      g.strokeStyle = "#0e1f3b"; g.lineWidth = R * 0.28; g.beginPath(); g.moveTo(hx, hy - R * 0.15); g.lineTo(hx + (bx / bl) * R * 1.35, hy - R * 0.15 + (by / bl) * R * 0.5); g.stroke();
      if (BAT) { g.strokeStyle = "#8c949b"; g.lineWidth = R * 0.09; for (const o of [0.05, 0.3, 0.55]) { g.beginPath(); g.moveTo(hx + (bx / bl) * R * 0.75, hy + R * o); g.lineTo(hx + (bx / bl) * R * 1.1, hy + R * o); g.stroke(); } g.beginPath(); g.moveTo(hx + (bx / bl) * R * 1.05, hy - R * 0.1); g.lineTo(hx + (bx / bl) * R * 1.05, hy + R * 0.65); g.stroke(); }
      // at release: angle tags on the front knee and bowling elbow
      if (isRel) {
        const tag = (j, txt, good) => { const p = Pj(j); g.font = `800 ${Math.round(13 * d)}px system-ui`; const tw = g.measureText(txt).width + 12 * d;
          g.fillStyle = good ? "rgba(70,209,122,.95)" : "rgba(255,122,89,.95)"; g.beginPath(); g.roundRect ? g.roundRect(p[0] + 10 * d, p[1] - 22 * d, tw, 20 * d, 8 * d) : g.rect(p[0] + 10 * d, p[1] - 22 * d, tw, 20 * d); g.fill();
          g.fillStyle = "#06120a"; g.fillText(txt, p[0] + 16 * d, p[1] - 7 * d); };
        if (BAT) { tag(BIOB.kneeJ, `Knee ${BIOB.knee}°`, BIOB.knee <= 160 && BIOB.knee >= 120); tag(0, `Head ${BIOB.headPast >= 0 ? "+" : ""}${BIOB.headPast} cm`, BIOB.headPast >= -5); }
        else { tag(BIO.kneeJ, `Knee ${BIO.knee}°`, BIO.knee >= 160); tag(arm[1], `Elbow ${BIO.elbow}°`, BIO.elbow >= 160); }
      }
      el.querySelector(".r3rel").style.display = Math.abs(i - relI) <= 1 ? "block" : "none";
      scrub.value = i;
    };
    const loop = (ts) => {
      if (!playing) return;
      const dt = (P.t[Math.min(N - 1, i + 1)] - P.t[i]) * 1000 * (slow ? 4 : 1);
      if (ts - last >= dt) { last = ts; i++; if (i >= N) { i = 0; } draw(); }
      raf = requestAnimationFrame(loop);
    };
    const play = (on) => { playing = on; el.querySelector(".r3play").textContent = on ? "❚❚ Pause" : "▶ Play"; if (on) { last = 0; raf = requestAnimationFrame(loop); } else cancelAnimationFrame(raf); };
    el.querySelector(".r3play").onclick = () => play(!playing);
    el.querySelector(".r3spd").onclick = (e) => { slow = !slow; e.target.textContent = slow ? "Slow-mo" : "Real speed"; };
    el.querySelector(".r3rl").onclick = () => { play(false); i = relI; draw(); };
    el.querySelector(".r3view").onclick = (e) => { const [nm, y] = views[vi % views.length]; vi++; yaw = y; pitch = nm === "Front view" || nm === "Behind" ? 0.12 : 0.18; e.target.textContent = views[vi % views.length][0]; draw(); };
    scrub.oninput = () => { play(false); i = +scrub.value; draw(); };
    // drag to spin (and tilt a little)
    let drag = null;
    const wrap = cv.parentElement;
    wrap.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch }; try { wrap.setPointerCapture(e.pointerId); } catch (x) {} });
    wrap.addEventListener("pointermove", (e) => { if (!drag) return; yaw = drag.yaw + (e.clientX - drag.x) / 120; pitch = Math.max(-0.2, Math.min(0.9, drag.pitch + (e.clientY - drag.y) / 300)); if (!playing) draw(); });
    const up = () => { drag = null; }; wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
    for (const ev of ["touchstart", "touchmove"]) wrap.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    size(); i = Math.max(0, relI - 20); draw(); play(true);
    const onR = () => { size(); draw(); }; addEventListener("resize", onR);
    return () => { play(false); removeEventListener("resize", onR); };
  }
  window.Replay3D = { mount };
})();
