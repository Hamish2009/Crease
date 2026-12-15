// 3D replay of a bowling action from the body tracking: drag to spin, play in slow motion, see the bowling hand's path.
(function () {
  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [27, 29], [24, 26], [26, 28], [28, 32], [28, 30]];
  const LIME = "#C8F031", INK = "#F2F5F3", MUT = "#56605a";
  function mount(el, P) {
    const arm = P.arm === "left" ? [11, 13, 15] : [12, 14, 16], wrist = arm[2];
    const N = P.t.length, relI = Math.max(0, P.t.findIndex((t) => t >= (P.tRel ?? P.t[(N / 2) | 0])));
    // Smooth the 3D points a little over time (tracking is jittery in depth).
    const W3 = P.w.map((f, i) => f.map((p, j) => { const a = P.w[Math.max(0, i - 1)][j], b = P.w[Math.min(N - 1, i + 1)][j]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4]; }));
    // Put the feet on the ground: lowest foot over the whole clip = floor.
    let floor = -Infinity; for (const f of W3) for (const j of [27, 28, 29, 30, 31, 32]) floor = Math.max(floor, f[j][1]);
    el.innerHTML = `<div style="position:relative;border-radius:18px;overflow:hidden;background:#8fc3ea;touch-action:none">
      <canvas style="display:block;width:100%;aspect-ratio:4/5"></canvas>
      <div class="r3lab" style="position:absolute;left:12px;top:10px;font-weight:800;font-size:12px;letter-spacing:.1em;color:#0b2a40;background:rgba(255,255,255,.7);border-radius:10px;padding:3px 8px">3D REPLAY · DRAG TO SPIN</div>
      <div class="r3rel" style="position:absolute;right:12px;top:8px;font-weight:900;font-size:14px;color:#000;background:${LIME};border-radius:12px;padding:4px 10px;display:none">RELEASE</div></div>
      <input class="r3scrub" type="range" min="0" max="${N - 1}" value="0" aria-label="Scrub through the action" style="width:100%;accent-color:${LIME};margin:10px 0 4px">
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
        <button class="btn ghost r3play" style="min-height:44px;padding:0">▶ Play</button><button class="btn ghost r3spd" style="min-height:44px;padding:0">Slow-mo</button>
        <button class="btn ghost r3rl" style="min-height:44px;padding:0">Release</button><button class="btn ghost r3view" style="min-height:44px;padding:0">Side view</button></div>`;
    const cv = el.querySelector("canvas"), g = cv.getContext("2d"), scrub = el.querySelector(".r3scrub");
    let yaw = -1.1, pitch = 0.18, i = 0, playing = false, slow = true, last = 0, raf = 0, views = [["Side view", -Math.PI / 2], ["Front view", 0], ["Behind", Math.PI], ["3/4 view", -1.1]], vi = 0;
    const size = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); };
    const proj = (p) => { // rotate around vertical axis (yaw), tilt (pitch), then perspective
      const x = p[0], y = p[1] - floor, z = p[2];
      const cx = x * Math.cos(yaw) - z * Math.sin(yaw), cz = x * Math.sin(yaw) + z * Math.cos(yaw);
      const cy = y * Math.cos(pitch) - cz * Math.sin(pitch), cz2 = y * Math.sin(pitch) + cz * Math.cos(pitch);
      const dist = 4.2 + cz2, s = (cv.height * 1.15) / dist;
      return [cv.width / 2 + cx * s, cv.height * 0.42 + (cy + 0.45) * s * 0.95, dist > 0.15 ? s : -1];
    };
    // Lay out a cricket pitch around the bowler: run direction from the hips, crease at the front foot at release.
    const mid = (f, a2, b2) => [(f[a2][0] + f[b2][0]) / 2, (f[a2][1] + f[b2][1]) / 2, (f[a2][2] + f[b2][2]) / 2];
    const h0 = mid(W3[0], 23, 24), h1 = mid(W3[N - 1], 23, 24);
    let ux = h1[0] - h0[0], uz = h1[2] - h0[2]; const ul = Math.hypot(ux, uz); if (ul < 0.25) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const px = -uz, pz = ux; // sideways
    const fr = W3[relI], dot = (p) => p[0] * ux + p[2] * uz, front = dot(fr[27]) > dot(fr[28]) ? fr[27] : fr[28];
    const side = Math.sign(((fr[wrist][0] - mid(fr, 23, 24)[0]) * px + (fr[wrist][2] - mid(fr, 23, 24)[2]) * pz) || 1);
    const at = (along, across, y = floor) => [front[0] + ux * along + px * across, y, front[2] + uz * along + pz * across];
    const sx = 0.38 * side; // stumps sit just to the bowling-arm side of the bowler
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
      for (let k = Math.max(1, i - 40); k <= i; k++) { const p0 = proj(W3[k - 1][wrist]), p1 = proj(W3[k][wrist]); g.strokeStyle = `rgba(200,240,49,${0.2 + 0.75 * (1 - (i - k) / 40)})`; g.lineWidth = 5 * d; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
      // the bowler in whites: torso, then limbs back to front, then head
      const sh = [proj(f[11]), proj(f[12]), proj(f[24]), proj(f[23])];
      g.fillStyle = "#f4f1e8"; g.strokeStyle = "#a9a493"; g.lineWidth = 2 * d; g.beginPath(); sh.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke();
      const bones = BONES.filter(([u, v]) => !((u === 11 && v === 12) || (u === 23 && v === 24) || (u === 11 && v === 23) || (u === 12 && v === 24)))
        .map(([u, v]) => ({ u, v, z: (proj(f[u])[2] + proj(f[v])[2]) / 2 })).sort((x, y) => x.z - y.z);
      for (const { u, v } of bones) {
        const p = proj(f[u]), q = proj(f[v]), hot = arm.includes(u) && arm.includes(v), w = (u >= 23 ? 0.11 : 0.085) * Math.min(p[2], q[2]);
        g.strokeStyle = "#8d8878"; g.lineWidth = w + 3 * d; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
        g.strokeStyle = hot ? "#e9f7b8" : "#f4f1e8"; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
      }
      for (const j of [27, 28]) { const p = proj(f[j]); g.fillStyle = "#2b2b2b"; g.beginPath(); g.arc(p[0], p[1], 0.05 * p[2], 0, 7); g.fill(); }
      const wp = proj(f[wrist]); g.fillStyle = "#d8b08c"; g.beginPath(); g.arc(wp[0], wp[1], 0.045 * wp[2], 0, 7); g.fill();
      if (Math.abs(i - relI) <= 2) { g.fillStyle = "#c0262d"; g.beginPath(); g.arc(wp[0], wp[1] - 0.05 * wp[2], 0.036 * wp[2], 0, 7); g.fill(); }
      const hd = proj(f[0]), nk = proj(mid(f, 11, 12));
      g.strokeStyle = "#d8b08c"; g.lineWidth = 0.08 * hd[2]; g.beginPath(); g.moveTo(nk[0], nk[1]); g.lineTo(hd[0], hd[1]); g.stroke();
      g.fillStyle = "#d8b08c"; g.beginPath(); g.arc(hd[0], hd[1], 0.11 * hd[2], 0, 7); g.fill();
      g.fillStyle = "#14294d"; g.beginPath(); g.arc(hd[0], hd[1] - 0.02 * hd[2], 0.115 * hd[2], Math.PI * 1.05, Math.PI * 1.95); g.fill(); // cap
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
