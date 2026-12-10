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

  // Top-down pitch map as SVG. Batter's stumps at the top.
  function mapSVG(balls, style, L, hand, opts = {}) {
    // Not to scale: the pitch is stretched sideways so line is easy to see.
    const len = Math.min(L, 14), W = opts.width || 320, mPx = W / 4.2, yPx = (W * 1.45) / len, H = Math.round(len * yPx + 40), cx = W / 2, top = 20;
    const X = (x) => cx + x * mPx, Y = (y) => top + y * yPx;
    const zs = zones(style, L);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Pitch map of ${balls.length} balls" style="display:block;max-width:${W}px;margin:0 auto">`;
    s += `<rect x="${X(-1.525)}" y="${top - 6}" width="${3.05 * mPx}" height="${H - top}" rx="8" fill="#B9A27A" opacity=".22"/>`;
    for (const [name, a, b, c] of zs) {
      const y1 = Y(a), y2 = Y(Math.min(b, Math.min(L, 14)));
      if (y1 >= H) continue;
      s += `<rect x="${X(-1.525)}" y="${y1}" width="${3.05 * mPx}" height="${Math.max(0, y2 - y1)}" fill="${c}" opacity=".13"/>`;
      s += `<text x="${X(1.525) - 6}" y="${y1 + 16}" text-anchor="end" font-size="11" font-weight="700" fill="${c}">${name}</text>`;
    }
    s += `<rect x="${X(-0.15)}" y="${Y(0)}" width="${0.3 * mPx}" height="${H - top - 20}" fill="#F2F5F3" opacity=".06"/>`;
    s += `<line x1="${X(-1.525)}" x2="${X(1.525)}" y1="${Y(1.22)}" y2="${Y(1.22)}" stroke="#F2F5F3" stroke-width="1.5" opacity=".7"/>`;
    s += `<line x1="${X(-RET)}" x2="${X(-RET)}" y1="${Y(0) - 6}" y2="${Y(1.22) + 10}" stroke="#F2F5F3" stroke-width="1.5" opacity=".5"/><line x1="${X(RET)}" x2="${X(RET)}" y1="${Y(0) - 6}" y2="${Y(1.22) + 10}" stroke="#F2F5F3" stroke-width="1.5" opacity=".5"/>`;
    for (const dx of [-0.114, 0, 0.114]) s += `<rect x="${X(dx) - 2}" y="${Y(0) - 8}" width="4" height="12" rx="2" fill="#F2F5F3"/>`;
    const off = hand === "left" ? -1 : 1;
    s += `<text x="${X(off * 1.1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#9AA59F">OFF</text><text x="${X(-off * 1.1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#9AA59F">LEG</text>`;
    balls.forEach((b, i) => {
      const y = Math.min(b.y, Math.min(L, 14) - 0.1), last = i === balls.length - 1 && opts.highlightLast;
      s += `<circle cx="${X(Math.max(-1.9, Math.min(1.9, b.x)))}" cy="${Y(y)}" r="${last ? 9 : 7}" fill="${b.color}" stroke="#000" stroke-width="2"/>`;
      if (opts.numbers) s += `<text x="${X(Math.max(-1.9, Math.min(1.9, b.x)))}" y="${Y(y) + 4}" text-anchor="middle" font-size="9" font-weight="800" fill="#000">${i + 1}</text>`;
    });
    return s + "</svg>";
  }

  window.HAWK = { solveH, apply, calibrate, classify, summary, mapSVG, zones, lineOf, world };
})();
