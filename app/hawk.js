// Crease pitch map ("Hawk-Eye lite"): turns taps on a video into where the ball pitched.
// Film from behind the bowler. Tap the 4 crease corners once, then tap where each ball bounces.
(() => {
  const RET = 1.32; // half the gap between the return creases (2.64 m)

  // Solve the 3x3 homography that maps 4 src points onto 4 dst points.
  function solveH(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    // Gaussian elimination with partial pivoting
    const n = 8;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = A[r][c] / A[c][c]; if (!f) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }
  // World: x across the pitch (camera's left is negative), y = metres from the batter's popping crease towards the bowler.
  function world(L) { const D = L - 2.44; return [[-RET, 0], [RET, 0], [RET, D], [-RET, D]]; }
  // taps: far-left, far-right, near-right, near-left (camera behind the bowler, batter's end is "far")
  function calibrate(taps, L) {
    const W = world(L), toWorld = solveH(taps, W), toImage = solveH(W, taps);
    if (!toWorld || !toImage) return null;
    // sanity: the far crease should look narrower than the near one
    const far = Math.hypot(taps[1][0] - taps[0][0], taps[1][1] - taps[0][1]), near = Math.hypot(taps[2][0] - taps[3][0], taps[2][1] - taps[3][1]);
    return { toWorld, toImage, L, ok: far > 0 && near > 0 };
  }

  // Length zones in metres from the batter's stumps, for a full 22-yard pitch (scaled for shorter junior pitches).
  const ZONES = {
    pace: [["Yorker", 0, 2, "#F5C451"], ["Full", 2, 5, "#C8F031"], ["Good length", 5, 8, "#46D17A"], ["Back of a length", 8, 10, "#6EA8FF"], ["Short", 10, 99, "#FF7A59"]],
    spin: [["Yorker", 0, 1.5, "#F5C451"], ["Full", 1.5, 3, "#C8F031"], ["Good length", 3, 5.5, "#46D17A"], ["Short", 5.5, 99, "#FF7A59"]],
  };
  function zones(style, L) { const k = L / 20.12; return ZONES[style].map(([n, a, b, c]) => [n, a * k, b * k, c]); }
  // x is from the camera's view (behind the bowler). For a right-hander, off side is to the right.
  function lineOf(x, hand) {
    const o = hand === "left" ? x : -x; // positive = off side. Camera behind the bowler: a right-hander's off side is on the camera's left (negative x)
    if (o < -0.6) return "Wide down leg";
    if (o < -0.15) return "Down leg";
    if (o <= 0.15) return "On the stumps";
    if (o <= 0.5) return "Off-stump channel";
    return "Wide outside off";
  }
  function classify(H, px, py, style, hand) {
    const [x, y] = apply(H.toWorld, px, py), fromStumps = y + 1.22;
    const z = zones(style, H.L).find(([, a, b]) => fromStumps >= a && fromStumps < b) || zones(style, H.L)[0];
    return { x, y: fromStumps, length: z[0], color: z[3], line: lineOf(x, hand) };
  }
  function summary(balls) {
    const n = balls.length; if (!n) return null;
    const pct = (f) => Math.round((balls.filter(f).length / n) * 100);
    const good = pct((b) => b.length === "Good length"), stumps = pct((b) => b.line === "On the stumps"), channel = pct((b) => b.line === "On the stumps" || b.line === "Off-stump channel");
    const both = pct((b) => b.length === "Good length" && (b.line === "On the stumps" || b.line === "Off-stump channel"));
    return { n, good, stumps, channel, both };
  }

  // Pitch map as SVG, Hawk-Eye style.
  function mapSVG(balls, style, L, hand, opts = {}) {
    // opts.tilt: 0 = flat, looking straight down at the ground; 1 = 3D, looking down the pitch from behind the bowler.
    // Batter's stumps are at the top either way; dragging the map moves between the two.
    const W = opts.width || 340, Ymax = Math.min(L, 13), cx = W / 2, t = Math.max(0, Math.min(1, opts.tilt == null ? 0 : opts.tilt));
    const d0 = 10, F = (0.66 * W * d0) / 3.6, h = (1.25 * W) / (F * (1 / d0 - 1 / (Ymax + d0))), yH = 46 - (F * h) / (Ymax + d0);
    const dep3 = (y) => Ymax - y + d0, top = 40, kx = (0.44 * W) / 3.2, ky = Math.max(26, (1.35 * W) / (Ymax + 0.6));
    const P = (x, y) => [(1 - t) * (cx + kx * x) + t * (cx + (F * x) / dep3(y)), (1 - t) * (top + ky * (y + 0.6)) + t * (yH + (F * h) / dep3(y))];
    const scl = (y) => (1 - t) * kx + t * (F / dep3(y)); // pixels per metre across, at that spot
    const H = Math.ceil(Math.max(P(0, Ymax)[1], P(-1.6, Ymax)[1]) + 36);
    const f = (n) => n.toFixed(1);
    const poly = (pts) => pts.map(([x, y]) => f(x) + "," + f(y)).join(" ");
    const quad = (x1, x2, y1, y2) => poly([P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)]);
    const zs = zones(style, L), id = "pm" + Math.random().toString(36).slice(2, 7);
    const off = hand === "left" ? 1 : -1; // which way off side is drawn (right-hander: left of the map, as the bowler sees it)
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="Inter, system-ui, -apple-system, Helvetica, Arial, sans-serif" role="img" aria-label="Pitch map of ${balls.length} balls, viewed ${t < 0.5 ? "from above" : "from behind the bowler"}" style="display:block;max-width:${W}px;margin:0 auto">
      <defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A3A2C"/><stop offset="1" stop-color="#1A241C"/></linearGradient>
      <linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8C7B57"/><stop offset="1" stop-color="#A8936A"/></linearGradient>
      <radialGradient id="${id}b"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <rect x="0" y="0" width="${W}" height="${H}" rx="14" fill="url(#${id}g)"/>`;
    s += `<polygon points="${quad(-1.6, 1.6, -0.6, Ymax)}" fill="url(#${id}p)" opacity=".55"/>`;
    for (const [name, a, b, c] of zs) {
      if (a >= Ymax) continue;
      const y1 = Math.max(0, a), y2 = Math.min(b, Ymax);
      s += `<polygon points="${quad(-1.6, 1.6, y1, y2)}" fill="${c}" opacity=".22"/>`;
      const n = balls.filter((bb) => bb.length === name).length, pct = balls.length ? Math.round((n / balls.length) * 100) : 0;
      const [lx, ly] = P(-1.6, (y1 + y2) / 2), [rx] = P(1.6, (y1 + y2) / 2);
      s += `<text x="${f(lx - 6)}" y="${f(ly + 4)}" text-anchor="end" font-size="10.5" font-weight="800" fill="${c}">${name === "Back of a length" ? "Back of length" : name}</text>`;
      if (balls.length) s += `<text x="${f(rx + 6)}" y="${f(ly + 4)}" font-size="12" font-weight="800" fill="${c}">${pct}%</text>`;
    }
    // stump-to-stump corridor and creases
    s += `<polygon points="${quad(-0.114, 0.114, -0.6, Ymax)}" fill="#fff" opacity=".07"/>`;
    const ln = (x1, y1, x2, y2, w, o) => { const [a, b] = P(x1, y1), [c, d] = P(x2, y2); return `<line x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}" stroke="#fff" stroke-width="${w}" opacity="${o}"/>`; };
    s += ln(-1.6, 1.22, 1.6, 1.22, 2, 0.85) + ln(-1.32, -0.6, -1.32, 1.6, 1.4, 0.6) + ln(1.32, -0.6, 1.32, 1.6, 1.4, 0.6) + ln(-1.6, 0, 1.6, 0, 1.2, 0.4);
    // balls (far ones drawn first)
    [...balls.map((b, i) => ({ b, i }))].sort((p, q) => q.b.y - p.b.y).reverse().forEach(({ b, i }) => {
      const y = Math.max(0.05, Math.min(b.y, Ymax - 0.05)), x = Math.max(-1.9, Math.min(1.9, b.x)), [px, py] = P(x, y), k = scl(y);
      const r = Math.max(6, (1 - t) * 7 + t * 0.13 * k), sq = 1 - 0.32 * t, last = i === balls.length - 1 && opts.highlightLast;
      s += `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(r * 2.2)}" ry="${f(r * 2.2 * (1 - 0.45 * t))}" fill="url(#${id}b)" opacity=".7"/>`;
      s += `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(r * (last ? 1.3 : 1))}" ry="${f(r * sq * (last ? 1.3 : 1))}" fill="${b.color}" stroke="#000" stroke-width="1.6"/>`;
      if (opts.numbers) s += `<text x="${f(px)}" y="${f(py + 3.5)}" text-anchor="middle" font-size="${r > 9 ? 10 : 8.5}" font-weight="900" fill="#000">${i + 1}</text>`;
    });
    // stumps at the batter's end
    const [, sy0] = P(0, 0), kf = scl(0), sh = Math.max(3.2, t * 0.71 * kf * 1.15), sw = Math.max(3.2, t * 0.035 * kf);
    for (const dx of [-0.114, 0, 0.114]) { const [x] = P(dx, 0); s += `<rect x="${f(x - sw / 2)}" y="${f(sy0 - sh + (t < 0.15 ? sh / 2 : 0))}" width="${f(sw)}" height="${f(sh)}" rx="${f(Math.min(sw, sh) / 2)}" fill="#F2F5F3" stroke="#000" stroke-width="${t < 0.15 ? 1 : 0}"/>`; }
    s += `<rect x="${f(P(-0.13, 0)[0])}" y="${f(sy0 - (t < 0.15 ? 1.5 : sh + 2))}" width="${f(P(0.13, 0)[0] - P(-0.13, 0)[0])}" height="${t < 0.15 ? 3 : 2}" rx="1" fill="#F5C451"/>`;
    const [ox] = P(off * 1.25, Ymax), [gx] = P(-off * 1.25, Ymax), oy = P(0, Ymax)[1];
    s += `<text x="${f(ox)}" y="${f(oy + 22)}" text-anchor="middle" font-size="12" font-weight="800" fill="#9AA59F">OFF</text><text x="${f(gx)}" y="${f(oy + 22)}" text-anchor="middle" font-size="12" font-weight="800" fill="#9AA59F">LEG</text>`;
    return s + "</svg>";
  }

  // Line breakdown as a row of bars (leg to off).
  function lineBars(balls, hand) {
    const names = ["Wide down leg", "Down leg", "On the stumps", "Off-stump channel", "Wide outside off"], cols = ["#FF7A59", "#F5C451", "#C8F031", "#46D17A", "#6EA8FF"];
    const n = balls.length || 1;
    return `<div style="display:flex;gap:4px;align-items:flex-end;height:70px">${names.map((nm, i) => { const c = balls.filter((b) => b.line === nm).length, p = Math.round((c / n) * 100);
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><b style="font-size:12px;color:${cols[i]}">${p}%</b><i style="display:block;width:100%;height:${Math.max(3, p * 0.45)}px;border-radius:5px 5px 2px 2px;background:${cols[i]}"></i></div>`; }).join("")}</div>
      <div style="display:flex;gap:4px;margin-top:4px">${["Wide leg", "Leg", "Stumps", "Channel", "Wide off"].map((l) => `<span style="flex:1;text-align:center;font-size:10.5px;color:#9AA59F">${l}</span>`).join("")}</div>`;
  }


  // ---------- automatic: find each ball and where it bounced ----------
  // frames: [{t, g: Uint8Array}] grey copies of the pitch area (w x h), sx/sy/ox/oy map ROI px back to video px.
  // From behind the bowler a ball travels up the screen. Before it bounces it's dropping, which slows its climb up
  // the screen; after the bounce it rises, so it climbs faster. The bounce is where that climb suddenly speeds up.
  function findBalls(frames, w, h, map, H, style, hand, opts = {}) {
    // Sensitivity follows the camera: estimate pixel noise between two frames, then look for changes well above it.
    let thr = opts.thr;
    if (!thr) {
      const a = frames[0].g, b = frames[Math.min(frames.length - 1, 2)].g, ds = [];
      for (let k = 0; k < a.length; k += Math.max(1, (a.length / 3000) | 0)) ds.push(Math.abs(a[k] - b[k]));
      ds.sort((x, y) => x - y); const sig = 1.48 * (ds[(ds.length / 2) | 0] || 0);
      thr = Math.max(13, Math.min(22, Math.round(2.5 * sig + 6)));
    }
    const maxA = Math.max(30, (w * h) / (opts.strict ? 1400 : 900)), minA = 1;
    const cand = frames.map(() => []);
    // In high frame-rate clips the far-away ball barely moves between frames, so compare with frames a little further apart.
    const fps = frames.length > 2 ? (frames.length - 1) / (frames[frames.length - 1].t - frames[0].t || 1) : 30, S = Math.max(1, Math.round(fps / 40));
    // Spots that keep flickering all clip long (leaves, flags, a screen, shadows) are never the ball: count how often each pixel changes.
    const ons = [], hot = new Uint16Array(w * h);
    for (let i = S; i < frames.length - S; i++) {
      const a = frames[i - S].g, b = frames[i].g, c = frames[i + S].g, on = new Uint8Array(w * h); let cnt = 0;
      for (let k = 0; k < on.length; k++) { const d1 = b[k] - a[k], d2 = b[k] - c[k]; if ((d1 > thr && d2 > thr) || (d1 < -thr && d2 < -thr)) { on[k] = 1; cnt++; hot[k]++; } }
      ons[i] = cnt > w * h * 0.07 ? null : on; // only a real camera shake or light change moves this much of the picture // lots of the picture changing = the phone moved or the light changed
    }
    const nOn = Math.max(1, frames.length - 2 * S), busy = Math.max(3, nOn * 0.12);
    for (let i = S; i < frames.length - S; i++) {
      const on = ons[i]; if (!on) continue;
      for (let k = 0; k < on.length; k++) if (on[k] && hot[k] > busy) on[k] = 0;
      const seen = new Uint8Array(w * h), st = [];
      for (let k = 0; k < on.length; k++) {
        if (!on[k] || seen[k]) continue;
        let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st.push(k); seen[k] = 1;
        while (st.length) { const q = st.pop(), qx = q % w, qy = (q / w) | 0; n++; sx += qx; sy += qy; if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
          if (n > maxA * 2) { st.length = 0; break; }
          for (const nb of [q - 1, q + 1, q - w, q + w]) if (nb >= 0 && nb < on.length && on[nb] && !seen[nb]) { seen[nb] = 1; st.push(nb); } }
        if (n < minA || n > maxA || Math.max(x1 - x0, y1 - y0) > Math.sqrt(maxA) * 3) continue;
        cand[i].push({ x: sx / n, y: sy / n, used: false });
        if (cand[i].length > 40) break;
      }
    }
    // A frame full of moving spots is camera shake, a person or a light change, not a ball: ignore it.
    for (let i = 0; i < cand.length; i++) if (cand[i].length > 40) cand[i] = [];
    // A moving ball often shows up as two halves (front and back edge): merge sightings that are very close.
    for (let i = 0; i < cand.length; i++) {
      const c = cand[i], m = [];
      for (const q of c) { const near = m.find((r) => Math.hypot(r.x - q.x, r.y - q.y) < Math.max(5, h * 0.02)); if (near) { near.x = (near.x * near.n + q.x) / (near.n + 1); near.y = (near.y * near.n + q.y) / (near.n + 1); near.n++; } else m.push({ ...q, n: 1 }); }
      cand[i] = m;
    }
    // Note how far left or right of the stumps each sighting is (judged per path below: most of a real ball's path is over the pitch).
    if (opts.strict) for (const c of cand) for (const q of c) { const r = classify(H, map.ox + q.x * map.sx, map.oy + q.y * map.sy, style, hand); q.cx = isFinite(r.x) && Math.abs(r.x) < 40 ? r.x : null; }
    // Link sightings into tracks heading towards the batter's stumps (any direction on screen: it depends on camera height).
    const D0 = H.L - 2.44, far = apply(H.toImage, 0, 0), near = apply(H.toImage, 0, D0);
    const fx = (far[0] - map.ox) / map.sx, fy = (far[1] - map.oy) / map.sy, nx = (near[0] - map.ox) / map.sx, ny = (near[1] - map.oy) / map.sy;
    const span = Math.hypot(fx - nx, fy - ny) || h;
    const distFar = (p) => Math.hypot(p.x - fx, p.y - fy);
    const tracks = [], gate = Math.max(8, span * 0.12);
    for (let i = 1; i < frames.length - 1; i++) for (const c0 of cand[i]) {
      if (c0.used) continue;
      const tr = [{ i, ...c0 }]; let miss = 0;
      for (let j = i + 1; j < frames.length - 1 && miss <= 2 * S + 1; j++) {
        const last = tr[tr.length - 1], prev = tr.length > 1 ? tr[tr.length - 2] : null, k = j - last.i;
        let best = null, bd = Infinity;
        for (const c of cand[j]) {
          if (c.used) continue;
          let d;
          if (prev) { const vx = (last.x - prev.x) / (last.i - prev.i), vy = (last.y - prev.y) / (last.i - prev.i); d = Math.hypot(c.x - (last.x + vx * k), c.y - (last.y + vy * k)); if (d > gate * (0.6 + 0.4 * k)) continue; }
          else { d = Math.hypot(c.x - last.x, c.y - last.y); if (d > span * 0.25 * k) continue; }
          if (d < bd) { bd = d; best = c; }
        }
        if (best) { tr.push({ i: j, ...best }); best.used = true; miss = 0; } else miss++;
      }
      if (tr.length < 5) { for (const p of tr.slice(1)) { const c = cand[p.i].find((q) => q.x === p.x && q.y === p.y); if (c) c.used = false; } continue; }
      let travel = 0; for (let q = 1; q < tr.length; q++) travel += Math.hypot(tr[q].x - tr[q - 1].x, tr[q].y - tr[q - 1].y);
      const dur = frames[tr[tr.length - 1].i].t - frames[tr[0].i].t;
      const ext = Math.hypot(tr[tr.length - 1].x - tr[0].x, tr[tr.length - 1].y - tr[0].y);
      if (opts.why) opts.why({ n: tr.length, travel: +(travel / span).toFixed(2), ext: +(ext / span).toFixed(2), dur: +dur.toFixed(2) });
      // A real delivery covers a good chunk of the pitch in a fairly straight line; jitter and hands waving don't.
      const sane = opts.strict ? tr.map((p) => (p.cx != null ? Math.abs(p.cx) : null)).filter((v) => v != null).sort((a, b) => a - b) : [];
      const outside = opts.strict && !opts.noCorr && sane.length >= 2 && sane[(sane.length / 2) | 0] > 1.8; // most of the path is out over the side nets
      if (outside) { for (const p of tr) { const c = cand[p.i].find((q) => q.x === p.x && q.y === p.y); if (c) c.used = true; } c0.used = true; continue; } // nets: use these dots up so they can't form another fake path
      const strictBad = opts.strict && (tr.length < 4 || travel < span * 0.25);
      if (strictBad || travel < span * 0.2 || dur > 1.4 || dur < 0.06) { for (const p of tr.slice(1)) { const c = cand[p.i].find((q) => q.x === p.x && q.y === p.y); if (c) c.used = false; } continue; }
      c0.used = true; tracks.push(tr);
    }
    if (opts.debug) opts.debug({ cands: cand.reduce((a, c) => a + c.length, 0), tracks: tracks.length, lens: tracks.map((t) => t.length) });
    // Bounce + speed for each track.
    const out = [], D = H.L - 2.44;
    for (const tr of tracks) {
      const T = tr.map((p) => frames[p.i].t);
      const slope = (a, b) => { const n = b - a + 1; if (n < 2) return null; let mt = 0, my = 0; for (let k = a; k <= b; k++) { mt += T[k]; my += tr[k].y; } mt /= n; my /= n; let nu = 0, de = 0; for (let k = a; k <= b; k++) { nu += (T[k] - mt) * (tr[k].y - my); de += (T[k] - mt) ** 2; } return de ? nu / de : null; };
      // The bounce is where the ball's path bends hardest (its up-down motion flips when it hits the pitch).
      const vel = (a, b) => { const sa = slope2(a, b); return sa; };
      const slope2 = (a, b) => { const n = b - a + 1; if (n < 2) return null; let mt = 0, mx = 0, my = 0; for (let k = a; k <= b; k++) { mt += T[k]; mx += tr[k].x; my += tr[k].y; } mt /= n; mx /= n; my /= n; let nx2 = 0, ny2 = 0, de = 0; for (let k = a; k <= b; k++) { nx2 += (T[k] - mt) * (tr[k].x - mx); ny2 += (T[k] - mt) * (tr[k].y - my); de += (T[k] - mt) ** 2; } return de ? [nx2 / de, ny2 / de] : null; };
      let bk = -1, bestD = 0;
      for (let k = 2; k < tr.length - 2; k++) {
        const v1 = vel(Math.max(0, k - 3), k), v2 = vel(k, Math.min(tr.length - 1, k + 3)); if (!v1 || !v2) continue;
        const m = (Math.hypot(...v1) + Math.hypot(...v2)) / 2 || 1, dd = Math.hypot(v2[0] - v1[0], v2[1] - v1[1]) / m;
        if (dd > bestD) { bestD = dd; bk = k; }
      }
      if (bestD < 0.12) bk = -1;
      if (bk < 0) continue;
      // Pin the bounce: where the straight-ish path just before it meets the path just after it.
      const fit = (a, b) => { const n = b - a + 1; let mt = 0, mx = 0, my = 0; for (let k = a; k <= b; k++) { mt += T[k]; mx += tr[k].x; my += tr[k].y; } mt /= n; mx /= n; my /= n; let nx2 = 0, ny2 = 0, de = 0; for (let k = a; k <= b; k++) { nx2 += (T[k] - mt) * (tr[k].x - mx); ny2 += (T[k] - mt) * (tr[k].y - my); de += (T[k] - mt) ** 2; } return de ? { mt, mx, my, vx: nx2 / de, vy: ny2 / de } : null; };
      const A1 = fit(Math.max(0, bk - 4), Math.max(1, bk - 1)), A2 = fit(Math.min(tr.length - 2, bk + 1), Math.min(tr.length - 1, bk + 4));
      let tb = T[bk], bx = tr[bk].x, byy = tr[bk].y;
      if (A1 && A2) {
        const dv = A1.vy - A2.vy, use = Math.abs(dv) > Math.abs(A1.vx - A2.vx);
        const ts = use && Math.abs(dv) > 1e-6 ? (A2.my - A2.vy * A2.mt - A1.my + A1.vy * A1.mt) / dv : Math.abs(A1.vx - A2.vx) > 1e-6 ? (A2.mx - A2.vx * A2.mt - A1.mx + A1.vx * A1.mt) / (A1.vx - A2.vx) : null;
        if (ts !== null && ts > T[Math.max(0, bk - 4)] && ts < T[Math.min(tr.length - 1, bk + 4)]) { tb = ts; bx = A1.mx + A1.vx * (ts - A1.mt); byy = A1.my + A1.vy * (ts - A1.mt); }
      }
      const p = { x: bx, y: byy }, vx = map.ox + p.x * map.sx, vy = map.oy + p.y * map.sy, r = classify(H, vx, vy, style, hand);
      if (r.y < -0.3 || r.y > H.L - 1 || Math.abs(r.x) > 2.2) continue;
      // Speed: from release (first sighting, roughly over the front line) to the bounce, made up to release speed.
      const flight = tb - T[0], dist = D - 0.4 - (r.y - 1.22);
      let kmh = null; if (flight > 0.05 && dist > 2) { const v = (dist / flight) * 3.6; /* average speed to the bounce: the ball slows a little and the first sighting is a touch late, so these roughly cancel */ if (v > 40 && v < 170) kmh = Math.round(v); }
      if (opts.strict && (!kmh || kmh < 50 || kmh > 160)) continue; // no believable bowling speed: people walking, nets swaying, shadows. Not a ball.
      out.push({ x: +r.x.toFixed(3), y: +r.y.toFixed(3), length: r.length, line: r.line, color: r.color, kmh, t: +tb.toFixed(2) });
    }
    // Nobody bowls two balls within a few seconds: keep the first of any close together.
    const gap = opts.minGap ?? 3.5, kept = [];
    for (const b of out.sort((a, b) => a.t - b.t)) if (!kept.length || b.t - kept[kept.length - 1].t >= gap) kept.push(b);
    return kept;
  }

  // DRS-style LBW estimate from where the ball pitched. The pitch map only sees the bounce, so it assumes the ball
  // carried straight on and hit the pad in line with that, and guesses the height at the stumps from the length.
  function drs(b, style, L, hand) {
    const o = hand === "left" ? b.x : -b.x, y = Math.max(0, b.y); // o > 0 = off side
    const zone = 0.114 + 0.036; // half the stumps plus the ball's radius
    const pitching = o < -zone ? "Outside leg" : o > zone ? "Outside off" : "In line";
    const impact = Math.abs(o) <= zone ? "In line" : o > 0 ? "Outside off" : "Outside leg";
    const k = (style === "spin" ? 0.075 : 0.105) * (20.12 / L), h = Math.min(1.4, 0.06 + k * y); // ball height at the stumps (m)
    const side = Math.abs(o) <= 0.09 ? "hit" : Math.abs(o) <= zone ? "clip" : "miss";
    const top = h <= 0.64 ? "hit" : h <= 0.75 ? "clip" : "miss";
    const wickets = side === "miss" || top === "miss" ? "Missing" : side === "clip" || top === "clip" ? "Umpire's call" : "Hitting";
    const verdict = pitching === "Outside leg" || impact !== "In line" || wickets === "Missing" ? "NOT OUT" : wickets === "Umpire's call" ? "UMPIRE'S CALL" : "OUT";
    return { pitching, impact, wickets, verdict, h, x: b.x, y, o };
  }

  window.HAWK = { drs, solveH, apply, calibrate, classify, summary, mapSVG, lineBars, findBalls, zones, lineOf, world };
})();
