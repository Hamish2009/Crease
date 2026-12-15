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
    el.innerHTML = `<div style="position:relative;border-radius:18px;overflow:hidden;background:radial-gradient(ellipse at 50% 30%,#1b2420,#070908);touch-action:none">
      <canvas style="display:block;width:100%;aspect-ratio:4/5"></canvas>
      <div class="r3lab" style="position:absolute;left:12px;top:10px;font-weight:800;font-size:12px;letter-spacing:.1em;color:#8A8F98">3D REPLAY · DRAG TO SPIN</div>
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
      const dist = 3.4 + cz2, s = (cv.height * 1.05) / dist;
      return [cv.width / 2 + cx * s, cv.height * 0.5 + (cy + 0.45) * s * 0.95, s];
    };
    const draw = () => {
      const f = W3[i], d = window.devicePixelRatio || 1; g.clearRect(0, 0, cv.width, cv.height);
      // ground grid and a crease line
      g.lineWidth = 1 * d;
      for (let k = -3; k <= 3; k++) { g.strokeStyle = k === 0 ? "#2c3a33" : "#18201c"; let a = proj([k * 0.5, floor, -1.5]), b = proj([k * 0.5, floor, 1.5]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); a = proj([-1.5, floor, k * 0.5]); b = proj([1.5, floor, k * 0.5]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3 * d; let a = proj([-1.3, floor, 0.3]), b = proj([1.3, floor, 0.3]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      // bowling hand path so far
      g.lineWidth = 4 * d; g.lineCap = "round";
      for (let k = Math.max(1, i - 40); k <= i; k++) { const p0 = proj(W3[k - 1][wrist]), p1 = proj(W3[k][wrist]); g.strokeStyle = `rgba(200,240,49,${0.15 + 0.75 * (1 - (i - k) / 40)})`; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
      // bones, back to front so near limbs draw on top
      const bones = BONES.map(([u, v]) => ({ u, v, z: (proj(f[u])[2] + proj(f[v])[2]) / 2 })).sort((x, y) => x.z - y.z);
      for (const { u, v } of bones) { const p = proj(f[u]), q = proj(f[v]), hot = arm.includes(u) && arm.includes(v); g.strokeStyle = hot ? LIME : INK; g.lineWidth = (hot ? 9 : 7) * d * Math.min(1.3, p[2] / 220); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
      const hd = proj(f[0]), nk = proj([(f[11][0] + f[12][0]) / 2, (f[11][1] + f[12][1]) / 2, (f[11][2] + f[12][2]) / 2]);
      g.strokeStyle = INK; g.lineWidth = 7 * d; g.beginPath(); g.moveTo(nk[0], nk[1]); g.lineTo(hd[0], hd[1]); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(hd[0], hd[1], 0.11 * hd[2], 0, 7); g.fill();
      for (const j of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { const p = proj(f[j]); g.fillStyle = arm.includes(j) ? LIME : "#9aa59f"; g.beginPath(); g.arc(p[0], p[1], 5 * d, 0, 7); g.fill(); }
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
