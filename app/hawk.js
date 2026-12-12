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
    const o = hand === "left" ? -x : x; // positive = off side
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

  // Pitch map as SVG, Hawk-Eye style: looking down the pitch from behind the bowler, batter's stumps at the far end.
  function mapSVG(balls, style, L, hand, opts = {}) {
    const W = opts.width || 340, Ymax = Math.min(L, 13), d0 = 10;          // show up to 13 m from the stumps
    const F = (0.66 * W * d0) / 3.6, h = (1.25 * W) / (F * (1 / d0 - 1 / (Ymax + d0)));
    const yH = 46 - (F * h) / (Ymax + d0), cx = W / 2;
    const dep = (y) => Ymax - y + d0;
    const P = (x, y) => [cx + (F * x) / dep(y), yH + (F * h) / dep(y)];
    const H = Math.ceil(P(0, 0 - 0)[1] > 0 ? yH + (F * h) / d0 + 30 : 400);
    const f = (n) => n.toFixed(1);
    const poly = (pts) => pts.map(([x, y]) => f(x) + "," + f(y)).join(" ");
    const quad = (x1, x2, y1, y2) => poly([P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)]);
    const zs = zones(style, L), id = "pm" + Math.random().toString(36).slice(2, 7);
    const off = hand === "left" ? -1 : 1;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Pitch map of ${balls.length} balls, viewed from behind the bowler" style="display:block;max-width:${W}px;margin:0 auto">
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
      const y = Math.max(0.05, Math.min(b.y, Ymax - 0.05)), x = Math.max(-1.9, Math.min(1.9, b.x)), [px, py] = P(x, y), k = F / dep(y);
      const r = Math.max(6, 0.13 * k), last = i === balls.length - 1 && opts.highlightLast;
      s += `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(r * 2.2)}" ry="${f(r * 1.2)}" fill="url(#${id}b)" opacity=".7"/>`;
      s += `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(r * (last ? 1.3 : 1))}" ry="${f(r * 0.68 * (last ? 1.3 : 1))}" fill="${b.color}" stroke="#000" stroke-width="1.6"/>`;
      if (opts.numbers) s += `<text x="${f(px)}" y="${f(py + 3.5)}" text-anchor="middle" font-size="${r > 9 ? 10 : 8.5}" font-weight="900" fill="#000">${i + 1}</text>`;
    });
    // stumps at the batter's end
    const [sx0, sy0] = P(0, 0), kf = F / dep(0), sh = 0.71 * kf * 1.15, sw = Math.max(2.2, 0.035 * kf);
    for (const dx of [-0.114, 0, 0.114]) { const [x] = P(dx, 0); s += `<rect x="${f(x - sw / 2)}" y="${f(sy0 - sh)}" width="${f(sw)}" height="${f(sh)}" rx="1" fill="#F2F5F3"/>`; }
    s += `<rect x="${f(P(-0.13, 0)[0])}" y="${f(sy0 - sh - 2)}" width="${f(P(0.13, 0)[0] - P(-0.13, 0)[0])}" height="2" fill="#F5C451"/>`;
    const [ox, oy] = P(off * 1.25, Ymax - 0.2), [gx] = P(-off * 1.25, Ymax - 0.2);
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

  window.HAWK = { solveH, apply, calibrate, classify, summary, mapSVG, lineBars, zones, lineOf, world };
})();
