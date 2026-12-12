// Find the ball just after release and work out how fast it's moving, from small grey frames.
// Uses three-frame differencing (what moved in this frame but wasn't there before or after),
// keeps small blobs away from the bowler's body, then finds the straightest, steadiest line through them.

// grays: Uint8Array[] (w*h each), ts: seconds, boxes: [{x0,y0,x1,y1}] per frame (bowler, in px) or null,
// from: index of the release frame, dir: +1 if the ball goes right, -1 left, 0 unknown.
export function trackBall(grays, ts, w, h, boxes, from, dir, opts = {}) {
  const thr = opts.thr || 28, maxArea = opts.maxArea || Math.max(12, (w * h) / 800), minArea = opts.minArea || 2;
  const cands = [];
  for (let i = Math.max(1, from); i < grays.length - 1; i++) {
    if (ts[i] - ts[from] > (opts.window || 0.35)) break;
    const a = grays[i - 1], b = grays[i], c = grays[i + 1], box = boxes[i];
    const on = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = y * w + x;
      if (box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1) continue;
      const d1 = Math.abs(b[k] - a[k]), d2 = Math.abs(b[k] - c[k]);
      if (d1 > thr && d2 > thr) on[k] = 1;
    }
    // connected blobs
    const seen = new Uint8Array(w * h), stack = [];
    for (let k = 0; k < on.length; k++) {
      if (!on[k] || seen[k]) continue;
      let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; stack.push(k); seen[k] = 1;
      while (stack.length) {
        const q = stack.pop(), qx = q % w, qy = (q / w) | 0; n++; sx += qx; sy += qy;
        if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
        if (n > maxArea * 3) { stack.length = 0; break; }
        for (const nb of [q - 1, q + 1, q - w, q + w]) if (nb >= 0 && nb < on.length && on[nb] && !seen[nb]) { seen[nb] = 1; stack.push(nb); }
      }
      if (n < minArea || n > maxArea) continue;
      const long = Math.max(x1 - x0, y1 - y0) + 1, short = Math.min(x1 - x0, y1 - y0) + 1;
      if (long > (opts.maxLong || Math.max(6, Math.sqrt(maxArea) * 4))) continue; // too big to be a ball (even a blurred one)
      cands.push({ i, t: ts[i], x: sx / n, y: sy / n, n, ratio: long / short });
      if (cands.length > 400) break;
    }
  }
  // The ball starts in the bowler's hand at release: use that as one extra (weaker) point, so a fast ball
  // seen in only two frames (normal-speed video) can still be timed.
  const anc = opts.anchor ? { i: -1, t: opts.anchor.t, x: opts.anchor.x, y: opts.anchor.y, n: 0, anchor: true } : null;
  if (anc) cands.push(anc);
  // A spot the player tapped: the line must go through it, and it counts as a real sighting.
  const seed = opts.seed ? { i: -2, t: opts.seed.t, x: opts.seed.x, y: opts.seed.y, n: 1, seed: true } : null;
  if (seed) cands.push(seed);
  // RANSAC: straight line at a steady speed through candidates from different frames.
  const tol = opts.tol || Math.max(2.5, h * 0.012);
  let best = null;
  for (let p = 0; p < cands.length; p++) for (let q = p + 1; q < cands.length; q++) {
    const A = cands[p], B = cands[q]; if (A.i === B.i) continue;
    const dt = B.t - A.t; if (Math.abs(dt) < 1e-4) continue;
    const vx = (B.x - A.x) / dt, vy = (B.y - A.y) / dt;
    if (dir && Math.sign(vx) !== dir) continue;
    if (Math.abs(vy) > Math.abs(vx) * 1.2) continue; // a bowled ball travels mostly sideways across a side-on shot
    const used = new Map();
    for (const C of cands) {
      const ex = A.x + vx * (C.t - A.t), ey = A.y + vy * (C.t - A.t);
      const e = Math.hypot(C.x - ex, C.y - ey);
      if (e < tol && (!used.has(C.i) || used.get(C.i).e > e)) used.set(C.i, { C, e });
    }
    const pts = [...used.values()].map((u) => u.C).sort((a, b) => a.t - b.t);
    if (seed && !pts.includes(seed)) continue;
    const real = pts.filter((c) => !c.anchor).length;
    if (pts.length < 3 || real < 2) continue;
    const score = pts.length - [...used.values()].reduce((s, u) => s + u.e / tol, 0) * 0.3;
    if (!best || score > best.score) best = { score, pts };
  }
  if (!best) return null;
  // least-squares fit through the inliers (the hand point only helps if there are just two ball sightings)
  const realPts = best.pts.filter((p) => !p.anchor), anchored = realPts.length < 3;
  const P = anchored ? best.pts : realPts, n = P.length, mt = P.reduce((s, p) => s + p.t, 0) / n;
  const mx = P.reduce((s, p) => s + p.x, 0) / n, my = P.reduce((s, p) => s + p.y, 0) / n;
  const stt = P.reduce((s, p) => s + (p.t - mt) ** 2, 0) || 1e-9;
  const vx = P.reduce((s, p) => s + (p.t - mt) * (p.x - mx), 0) / stt, vy = P.reduce((s, p) => s + (p.t - mt) * (p.y - my), 0) / stt;
  const frames = new Set(realPts.map((p) => p.i)).size;
  return { vx, vy, speedPx: Math.hypot(vx, vy), points: realPts.map((p) => ({ t: p.t, x: p.x, y: p.y })), frames, anchored };
}
