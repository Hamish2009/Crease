// Crease bowling analysis: runs pose tracking on the phone. The video never leaves the device.
// Uses MediaPipe Pose Landmarker (33 body points per frame), then finds front-foot landing and release.
import { trackBall } from "./ball.js?v=119";
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODELS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", // fast: used to scan the whole clip
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task", // more accurate: used around the delivery
};
const L = { nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
const landmarkers = {};
let lastTs = 0; // body tracking needs timestamps that only ever go up, across every clip analysed

async function getLandmarker(kind = "lite") {
  if (landmarkers[kind]) return landmarkers[kind];
  const { FilesetResolver, PoseLandmarker } = await import(MP + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(MP + "/wasm");
  const make = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODELS[kind], delegate }, runningMode: "VIDEO", numPoses: 3, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  if (!ios) { try { landmarkers[kind] = await timeout(make("GPU"), 10000); return landmarkers[kind]; } catch (e) { /* fall back to CPU */ } }
  landmarkers[kind] = await make("CPU"); // iPhones are more reliable on CPU
  return landmarkers[kind];
}

const seek = (v, t) => new Promise((res) => { let done = false; const on = () => { if (done) return; done = true; v.removeEventListener("seeked", on); res(); }; v.addEventListener("seeked", on); setTimeout(on, 1500); v.currentTime = t; });
function angle(a, b, c) { // angle at b, in degrees, using x/y (image is not square, so scale x by aspect)
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...v1) * Math.hypot(...v2); if (!d) return null;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
}

// The clip's real frame rate (phones film at 30, 60, 120 or 240), read while it plays for a moment.
function frameRate(v) {
  return new Promise((res) => {
    if (!("requestVideoFrameCallback" in HTMLVideoElement.prototype)) return res(30);
    const ts = []; let done = false;
    const finish = () => {
      if (done) return; done = true; try { v.pause(); } catch (e) {}
      const d = []; for (let i = 1; i < ts.length; i++) { const x = ts[i] - ts[i - 1]; if (x > 0.0005) d.push(x); }
      d.sort((a, b) => a - b);
      const one = d[Math.floor(d.length / 4)];
      res(one ? Math.max(15, Math.min(240, Math.round(1 / one))) : 30);
    };
    const cb = (now, m) => { ts.push(m.mediaTime); if (ts.length >= 16) finish(); else v.requestVideoFrameCallback(cb); };
    try { v.requestVideoFrameCallback(cb); v.currentTime = 0; v.play().catch(finish); } catch (e) { finish(); }
    setTimeout(finish, 1500);
  });
}
// Take the wobble out of the tracking: each point becomes the middle value of itself and its neighbours.
// The raw points are kept (f.raw) for finding the highest point of the bowling hand.
function smooth(frames) {
  const ps = frames.map((f) => f.p);
  frames.forEach((f, i) => {
    if (!f.p) return;
    f.raw = f.p;
    const a = ps[i - 1], b = ps[i + 1];
    if (!a || !b) return;
    f.p = f.p.map((q, j) => {
      const med = (k) => [a[j][k], q[k], b[j][k]].sort((x, y) => x - y)[1];
      return { x: med("x"), y: med("y"), vis: Math.min(q.vis, Math.max(a[j].vis, b[j].vis)) };
    });
  });
}

// Read the clip frame by frame and track the body. opts: { arm: "right" | "left" }
// Wrapper: turns crashes with no message (common on iPhones when memory runs out) into something we can read,
// and says which step it was on.
let stage = "starting";
export async function analyse(file, opts, progress) {
  stage = "starting";
  const prog = (msg, f) => { stage = msg; progress(msg, f); };
  try { return await analyseInner(file, opts, prog); }
  catch (e) {
    const m = e && e.message ? e.message : String(e || "");
    if (/^(Couldn't|Keep clips|That clip|That video|Body tracking|Make sure)/.test(m)) throw e; // already a friendly message
    throw new Error(`Something went wrong at "${String(stage).replace(/…$/, "")}". ${/memory|abort|wasm|OOM/i.test(m) ? "Your phone ran out of memory: close other apps, use a shorter clip (just the run-up and delivery) and try again." : "Try a shorter clip, or close the app fully and try again."} (Details: ${m.slice(0, 140) || "no message"})`);
  }
}
async function analyseInner(file, opts, progress) {
  progress("Loading body tracking (first time can take a minute)…", 0.02);
  const lm = await Promise.race([getLandmarker(), new Promise((_, rej) => setTimeout(() => rej(new Error("Body tracking didn't load. Check your internet, close the app fully and try again.")), 90000))]);
  progress("Opening your video…", 0.04);
  const url = URL.createObjectURL(file);
  // iPhones only load video frames for a video that is on the page and has been "played" once.
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.preload = "auto";
  v.style.cssText = "position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(v); v.src = url; v.load();
  const cleanup = () => { try { v.pause(); v.remove(); } catch (e) {} URL.revokeObjectURL(url); };
  try {
    await Promise.race([
      new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("Couldn't open that video. Try a clip filmed on your phone's camera.")); }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("That video took too long to open. Try a shorter clip.")), 20000))]);
    try { await v.play(); v.pause(); } catch (e) { /* some browsers block this; seeking still works */ }
  } catch (e) { cleanup(); throw e; }
  const fps = await frameRate(v);
  const dur = v.duration;
  if (!isFinite(dur) || dur < 0.5) { cleanup(); throw new Error("That clip is too short."); }
  if (dur > 20) { cleanup(); throw new Error("Keep clips under 20 seconds: just the run-up and delivery. Trim it in Photos first."); }
  const W = v.videoWidth, H = v.videoHeight;
  // Several people can be in shot (batter, umpire). We follow one person: the bowler.
  const norm = (p) => p.map((q) => ({ x: q.x * W / H, y: q.y, vis: q.visibility ?? 1 })); // x scaled so angles are true
  const hip = (p) => ({ x: (p[L.lHip].x + p[L.rHip].x) / 2, y: (p[L.lHip].y + p[L.rHip].y) / 2 });
  let ref = null, picked = false;
  const choose = (poses) => {
    if (!poses.length) return null;
    if (!ref) return poses[0];
    let bestP = null, bd = Infinity;
    for (const p of poses) { const h = hip(p), d = Math.hypot(h.x - ref.x, h.y - ref.y); if (d < bd) { bd = d; bestP = p; } }
    return bd < 0.35 ? bestP : null; // too far from where the bowler was: treat as not seen
  };
  let det = lm, cap = null;
  // The speed check films the whole pitch, so the ball is smaller: use a bigger grey copy.
  const gs = (opts.mode === "speed" ? 540 : 360) / Math.min(W, H), gw = Math.round(W * gs), gh = Math.round(H * gs);
  const gc = document.createElement("canvas"); gc.width = gw; gc.height = gh; const gx = gc.getContext("2d", { willReadFrequently: true });
  const grey = () => { gx.drawImage(v, 0, 0, gw, gh); const d = gx.getImageData(0, 0, gw, gh).data, g = new Uint8Array(gw * gh); for (let k = 0, j = 0; k < g.length; k++, j += 4) g[k] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; };
  // Filmed through a net: run a median filter over each frame first, so net strands don't confuse the body tracker.
  const nsc = Math.min(1, 640 / Math.max(W, H)), nw = Math.round(W * nsc), nh = Math.round(H * nsc);
  const ncv = opts.net ? document.createElement("canvas") : null; if (ncv) { ncv.width = nw; ncv.height = nh; }
  const nctx = ncv ? ncv.getContext("2d", { willReadFrequently: true }) : null, ntmp = ncv ? new Uint8ClampedArray(nw * nh * 4) : null;
  const m5 = (a, b, c, d, e) => { let t; if (a > b) { t = a; a = b; b = t; } if (d > e) { t = d; d = e; e = t; } if (a > d) { t = a; a = d; d = t; t = b; b = e; e = t; } if (c > b) { if (b < d) return c < d ? c : d; return b < e ? b : e; } if (c < d) return b < d ? b : d; return c < e ? c : e; };
  const denetFrame = () => { nctx.drawImage(v, 0, 0, nw, nh); const id = nctx.getImageData(0, 0, nw, nh), d = id.data, t2 = ntmp;
    for (let pass = 0; pass < 2; pass++) { const S = pass ? t2 : d, D = pass ? d : t2, st = pass ? nw * 4 : 4, lim = pass ? nh : nw;
      for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const o = (y * nw + x) * 4, q = pass ? y : x;
        const a = q > 1 ? -2 : -q, b = q > 0 ? -1 : 0, c = q < lim - 1 ? 1 : 0, e = q < lim - 2 ? 2 : c;
        for (let ch = 0; ch < 3; ch++) D[o + ch] = m5(S[o + a * st + ch], S[o + b * st + ch], S[o + ch], S[o + c * st + ch], S[o + e * st + ch]);
        D[o + 3] = 255; } }
    nctx.putImageData(id, 0, 0); return ncv; };
  const grab = async (t) => {
    await seek(v, t); lastTs += 34;
    if (cap) cap.push(grey());
    const r = det.detectForVideo(opts.net ? denetFrame() : v, lastTs);
    const poses = (r.landmarks || []).map(norm);
    if (poses.length > 1 && !picked && opts.pickPerson) {
      picked = true;
      const idx = await opts.pickPerson(await pickImage(v, poses, W, H), poses.length);
      ref = hip(poses[Math.max(0, Math.min(poses.length - 1, idx))]);
    }
    const p = choose(poses);
    if (p) ref = hip(p);
    // 3D: metres, centred on the hips (for the 3D replay). Falls back to a flat copy of the 2D points.
    let w3 = null;
    if (p) { const k = poses.indexOf(p), wl = r.worldLandmarks && r.worldLandmarks[k], raw = r.landmarks && r.landmarks[k];
      if (wl && wl.length >= 33) w3 = wl.map((q) => [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)]);
      else if (raw && raw.length >= 33) { const hx = (raw[23].x + raw[24].x) / 2, hy = (raw[23].y + raw[24].y) / 2, sc = 1.7 / Math.max(0.2, Math.abs(((raw[27].y + raw[28].y) / 2) - ((raw[11].y + raw[12].y) / 2)) * 1.35);
        w3 = raw.map((q) => [+(((q.x - hx) * W / H) * sc).toFixed(3), +((q.y - hy) * sc).toFixed(3), +((q.z || 0) * sc * 0.5).toFixed(3)]); } }
    return p ? { t, p, ref: { ...ref }, w3 } : { t, p: null };
  };
  // Pass 1: quick scan of the whole clip at 12 frames a second to find the key moment
  // (bowling: release, when the bowling hand is highest; batting: top of the backlift, when the hands are highest).
  const bat = opts.mode === "bat", spd = opts.mode === "speed"; // speed: just find release and track the ball down the pitch
  const wr = opts.arm !== "left" ? L.rWr : L.lWr, sh = opts.arm !== "left" ? L.rSh : L.lSh;
  const keyPt = (p) => bat ? { y: (p[L.lWr].y + p[L.rWr].y) / 2, vis: Math.min(p[L.lWr].vis, p[L.rWr].vis), above: (p[L.lWr].y + p[L.rWr].y) / 2 < (p[L.lHip].y + p[L.rHip].y) / 2 } : { y: p[wr].y, vis: p[wr].vis, above: p[wr].y < p[sh].y };
  let tr = null, best = Infinity, seen = 0, trAny = null, bestAny = Infinity;
  const track = [];
  // Clips off YouTube or a highlights package often cut between cameras. A cut makes the body tracker lose the
  // player, so find the cuts (the whole picture changes at once) and only use the longest shot with the player in it.
  const tc = document.createElement("canvas"); tc.width = 32; tc.height = 18; const tg = tc.getContext("2d", { willReadFrequently: true });
  const tiny = () => { tg.drawImage(v, 0, 0, 32, 18); return tg.getImageData(0, 0, 32, 18).data; };
  let prevTiny = null, seg = 0; const scan = [], segStart = [0];
  for (let t = 0; t < dur; t += 1 / 12) {
    const f = await grab(t);
    try { const d = tiny(); if (prevTiny) { let sum = 0; for (let k = 0; k < d.length; k += 4) sum += Math.abs(d[k] - prevTiny[k]) + Math.abs(d[k + 1] - prevTiny[k + 1]) + Math.abs(d[k + 2] - prevTiny[k + 2]); if (sum / (d.length / 4) / 3 > 25) { seg++; segStart.push(t); ref = null; } } prevTiny = d; } catch (e) {}
    if (f.p) { seen++; track.push({ t, ref: f.ref }); scan.push({ t, seg, w: keyPt(f.p) }); }
    progress(bat ? "Finding your shot…" : "Finding your delivery…", 0.05 + 0.45 * (t / dur));
  }
  // Keep the shot (between cuts) where the player was seen most.
  const counts = {}; for (const x of scan) counts[x.seg] = (counts[x.seg] || 0) + 1;
  const useSeg = +(Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 0);
  const segT0 = segStart[useSeg] || 0, segT1 = segStart[useSeg + 1] !== undefined ? segStart[useSeg + 1] - 1 / 24 : dur;
  for (const x of scan) { if (x.seg !== useSeg) continue; const w = x.w;
    if (w.vis > 0.2 && w.above && w.y < best) { best = w.y; tr = x.t; }
    if (w.y < bestAny) { bestAny = w.y; trAny = x.t; } }
  if (segStart.length > 1) seen = counts[useSeg] || 0;
  if (seen < 3) { cleanup(); throw new Error("Couldn't spot a person in this clip. You need to be big enough in the frame, ideally filling about half the height, with nothing blocking them."); }
  if (tr === null) tr = trAny; // arm never clearly above the shoulder: use the highest point of the wrist instead
  if (tr === null) { cleanup(); throw new Error(bat ? "Couldn't find your shot. Make sure your hands and bat are in the shot." : "Couldn't find your release. Make sure your bowling arm is in the shot, and check you picked the right arm."); }
  // Run-up pass: the 3 seconds before the delivery stride at 30 frames a second (quick model), for stride rhythm,
  // speeding up or slowing down, and whether the bowler jumps (bounds) into the crease or runs straight through.
  let runF = [];
  if (!bat && !spd) try {
    const r0 = Math.max(segT0, tr - 3.2), r1 = Math.max(0, tr - 0.65);
    if (r1 - r0 >= 0.8) {
      const k0 = track.filter((x) => x.t <= r0 + 0.05).pop() || track[0]; if (k0) ref = { ...k0.ref };
      const rs = Math.max(1 / Math.min(fps, 30), (r1 - r0) / 80);
      for (let t = r0; t <= r1 + 1e-6; t += rs) { runF.push(await grab(t)); progress("Studying your run-up…", 0.5 + 0.08 * ((t - r0) / (r1 - r0))); }
    }
  } catch (e) { runF = []; /* run-up is a bonus */ }
  // Start pass 2 from where the bowler was just before that moment.
  { const t0 = Math.max(segT0, tr - (opts.mode === "bat" ? 0.4 : 0.7)); const inSeg = track.filter((x) => x.t >= segT0 - 0.01 && x.t <= segT1 + 0.01); const k = inSeg.filter((x) => x.t <= t0 + 0.05).pop() || inSeg[0]; ref = k ? { ...k.ref } : ref; }
  // Pass 2: only around the key moment, at the clip's own frame rate (up to 120 a second) with the more accurate model.
  // A fast arm moves a long way between frames, so more frames means a truer release and landing.
  progress("Loading the detailed tracker…", 0.5);
  try { det = await Promise.race([getLandmarker("full"), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 45000))]); } catch (e) { det = lm; }
  const frames = [], t0 = Math.max(segT0, tr - (bat ? 0.4 : spd ? 0.5 : 0.7)), t1 = Math.min(segT1, tr + (bat ? 1.4 : spd ? 0.75 : 0.45));
  const step = Math.max(1 / Math.min(fps, 120), (t1 - t0) / 90); // at most about 90 frames, so phones stay quick
  if (!bat) cap = []; // small grey copies of each frame, to find the ball after release
  for (let t = t0; t <= t1 + 1e-6; t += step) {
    try { frames.push(await grab(t)); }
    catch (e) { if (det === lm) throw e; det = lm; frames.length = 0; if (cap) cap.length = 0; t = t0 - step; continue; } // detailed tracker failed (often memory): redo with the quick one
    progress(bat ? "Measuring your shot…" : spd ? "Following the ball…" : "Measuring your action…", 0.5 + 0.45 * ((t - t0) / (t1 - t0 || 1)));
  }
  progress("Measuring…", 0.95);
  smooth(frames);
  const res = bat ? measureBat(frames, opts) : measure(frames, opts, W, H);
  if (!res.error) { res.fps = Math.round(1 / step); res.model = det === lm ? "lite" : "full"; try { res.tRelease = frames[res.releaseIdx].t; } catch (e) {}
    try { const f3 = frames.filter((f) => f.w3); if (f3.length >= 8) res.pose3d = { t: f3.map((f) => +f.t.toFixed(3)), w: f3.map((f) => f.w3), tRel: res.tRelease, arm: opts.arm || "right", mode: opts.mode || "bowl" }; } catch (e) {} }
  if (!res.error && !bat) { progress("Tracking the ball…", 0.96); try { Object.assign(res, speeds(frames, res, opts, cap, gw, gh, 1 / step, runF)); } catch (e) { if (spd) res.error = "Couldn't track the ball in this clip."; } }
  if (spd && !res.error && !res.ballKmh && !res.retryBall) res.error = "Couldn't find the ball after it left the hand.";
  if (res.error) { cleanup(); throw new Error(res.error); }
  if (res.runup) { // run-up fixes join the action fixes in "What to work on"
    const real = res.runup.tips.filter((t) => t[0] !== "Good run-up");
    if (real.length) { res.tips = res.tips.filter((t) => t[0] !== "Solid action").concat(real).slice(0, 4); }
  }
  try { res.image = await snapshot(v, frames[res.releaseIdx], res, W, H, opts); } catch (e) { res.image = ""; }
  if (bat) try { res.contact = await contactFrames(v, frames, res.releaseIdx, W, H, dur); } catch (e) { /* contact point is a bonus */ }
  cleanup();
  return res;
}

// ---------- batting ----------
// Filmed side-on from the off side. Top of backlift = hands highest; contact = hands lowest soon after.
// Front-on batting: the camera can't see depth, so only judge what front-on shows well:
// head still, head level, head drifting sideways, and backlift. Everything else needs a side-on clip.
function measureBatFront(frames, ok, top, hit, bob, hC, lift) {
  const C = frames[hit].p;
  const tilt = (a) => { const l = a[7] || a[L.lSh], r = a[8] || a[L.rSh]; return Math.abs(Math.atan2(r.y - l.y, Math.abs(r.x - l.x) || 1e-6) * 180 / Math.PI); };
  const tiltC = tilt(C);
  let xmin = Infinity, xmax = -Infinity;
  for (let i = top; i <= hit; i++) if (frames[i].p) { const x = frames[i].p[L.nose].x; xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
  const sway = hC > 0 ? (xmax - xmin) / hC : null;
  const metrics = [];
  if (bob !== null) metrics.push({ k: "Head still (up and down)", v: bob < 0.05 ? "Very still" : bob < 0.09 ? "Bit of movement" : "Moving a lot", note: "From the top of your backlift to contact", grade: bob < 0.05 ? "good" : bob < 0.09 ? "ok" : "work" });
  if (sway !== null) metrics.push({ k: "Head falling sideways", v: sway < 0.06 ? "No" : sway < 0.12 ? "A little" : "Yes", note: "Side-to-side head movement into the shot", grade: sway < 0.06 ? "good" : sway < 0.12 ? "ok" : "work" });
  metrics.push({ k: "Eyes level at contact", v: tiltC < 8 ? "Level" : tiltC < 16 ? "Slight tilt" : "Tilted", note: Math.round(tiltC) + "° off level", grade: tiltC < 8 ? "good" : tiltC < 16 ? "ok" : "work" });
  if (lift !== null) metrics.push({ k: "Backlift height", v: lift >= 0.3 ? "High" : lift >= 0.15 ? "Medium" : "Low", note: "How high your hands get before the downswing", grade: lift >= 0.3 ? "good" : lift >= 0.15 ? "ok" : "work" });
  const tips = [];
  const still = [["Mirror shadow batting", "Shadow bat facing a mirror. Your eyes should stay level and your head shouldn't drift from trigger to contact.", "3 × 10", "nets"], ["Single-leg balance", "Stand on your front leg in your stance for 30 seconds. Steadier legs mean a steadier head.", "3 × 30 s each leg", "gym"]];
  if ((bob !== null && bob >= 0.07) || (sway !== null && sway >= 0.08)) tips.push(["Keep your head still", "Your head moves as you play the shot, which makes it harder to judge line and length.", still]);
  if (tiltC >= 12) tips.push(["Keep your eyes level", "Your head tilts at contact. Level eyes help you judge the ball better.", [["Eyes-level throwdowns", "Underarm feeds. Hold your finish for 2 seconds and check your eyes are level.", "2 × 12", "nets"]]]);
  tips.push(["Film side-on next", "This clip is front-on, so Crease checked your head. For contact point, stride and head over the front knee, film from side-on, level with you, about 5 metres away.", [["Side-on clip", "Set your phone square on the off side, level with the crease, with your whole body and bat in shot.", "1 clip", "nets"]]]);
  return { releaseIdx: hit, metrics, tips: tips.slice(0, 3), title: "Front-on view", view: "front", raw: { bob, sway, tilt: tiltC, lift } };
}

function measureBat(frames, opts) {
  const right = opts.arm !== "left"; // right-handed batter: left side faces the bowler
  const fHip = right ? L.lHip : L.rHip, fKn = right ? L.lKn : L.rKn, fAn = right ? L.lAn : L.rAn, bAn = right ? L.rAn : L.lAn;
  const ok = frames.filter((f) => f.p);
  if (ok.length < 10) return { error: "Lost track of the batter around the shot. This happens when the camera cuts, someone walks in front, or there's netting in the way. Use one continuous side-on shot with the whole body and bat in it." };
  const hands = (p) => (p[L.lWr].y + p[L.rWr].y) / 2;
  let top = -1, ty = Infinity;
  frames.forEach((f, i) => { if (f.p && hands(f.p) < ty) { ty = hands(f.p); top = i; } });
  let hit = -1, hy = -Infinity;
  const tTop = frames[top].t; frames.forEach((f, i) => { if (f.p && i > top && f.t <= tTop + 0.7 && hands(f.p) > hy) { hy = hands(f.p); hit = i; } });
  if (top < 0 || hit < 0) return { error: "Couldn't find your shot. Make sure the whole swing of the bat is in the clip." };
  const T = frames[top].p, C = frames[hit].p;
  // Side-on, the shoulders line up one behind the other; front-on they're spread across the picture.
  const spreads = ok.map((f) => { const a = f.p, h = Math.max(a[L.lAn].y, a[L.rAn].y) - a[L.nose].y; return h > 0 ? Math.abs(a[L.lSh].x - a[L.rSh].x) / h : 0; }).sort((a, b) => a - b);
  const frontOn = spreads[spreads.length >> 1] > 0.28;
  const bodyH = (a) => { const ankle = Math.max(a[L.lAn].y, a[L.rAn].y), headTop = a[L.nose].y - (ankle - a[L.nose].y) * 0.06; return ankle - headTop; };
  const hC = bodyH(C), hT = bodyH(T);
  // Head stillness: how much the head moves up/down from the top of the backlift to contact.
  let ymin = Infinity, ymax = -Infinity;
  for (let i = top; i <= hit; i++) if (frames[i].p) { const y = frames[i].p[L.nose].y; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  const bob = hC > 0 ? (ymax - ymin) / hC : null;
  const headOver = hC > 0 ? Math.abs(C[L.nose].x - C[fKn].x) / hC : null;
  const knee = angle(C[fHip], C[fKn], C[fAn]);
  const stride = hC > 0 ? Math.abs(C[fAn].x - C[bAn].x) / hC : null;
  const lift = hT > 0 ? ((T[L.lHip].y + T[L.rHip].y) / 2 - hands(T)) / hT : null;

  if (frontOn) return measureBatFront(frames, ok, top, hit, bob, hC, lift);
  const metrics = [];
  if (bob !== null) metrics.push({ k: "Head still", v: bob < 0.05 ? "Very still" : bob < 0.09 ? "Bit of movement" : "Moving a lot", note: "From the top of your backlift to contact", grade: bob < 0.05 ? "good" : bob < 0.09 ? "ok" : "work" });
  if (headOver !== null) metrics.push({ k: "Head over front knee", v: headOver < 0.08 ? "Yes" : headOver < 0.15 ? "Close" : "Behind it", note: "At contact", grade: headOver < 0.08 ? "good" : headOver < 0.15 ? "ok" : "work" });
  if (knee !== null) metrics.push({ k: "Front knee at contact", v: Math.round(knee) + "°", note: "Bent knee gets you forward to the ball", grade: knee <= 165 ? "good" : knee <= 172 ? "ok" : "work" });
  if (stride !== null) metrics.push({ k: "Stride", v: Math.round(stride * 100) + "% of height", note: "Gap between your feet at contact", grade: stride >= 0.35 ? "good" : stride >= 0.25 ? "ok" : "work" });
  if (lift !== null) metrics.push({ k: "Backlift height", v: lift >= 0.3 ? "High" : lift >= 0.15 ? "Medium" : "Low", note: "How high your hands get before the downswing", grade: lift >= 0.3 ? "good" : lift >= 0.15 ? "ok" : "work" });

  const D = {
    still: [["Mirror shadow batting", "Shadow bat in front of a mirror. Watch that your eyes stay level from trigger to contact.", "3 × 10", "nets"],
            ["Drop-ball drill", "Partner drops a ball from shoulder height. Stride and play it with your head still and over it.", "2 × 12", "nets"],
            ["Single-leg balance", "Stand on your front leg in your batting stance for 30 seconds. Steadier legs mean a steadier head.", "3 × 30 s each leg", "gym"]],
    over: [["Cone at the knee", "Put a cone where your front foot lands. At contact, your nose should be over your front knee.", "2 × 12 throwdowns", "nets"],
           ["Freeze at contact", "Play a drive and freeze for 2 seconds at contact. Check your head is over the ball.", "3 × 8", "nets"]],
    knee: [["Lunge drives", "Shadow drives where you bend the front knee into a lunge and get your weight forward.", "3 × 10", "nets"],
           ["Reverse lunge", "Builds the leg strength to get low and forward.", "3 × 8 each leg", "gym"]],
    stride: [["Stride to the marker", "Put a marker a good stride in front of your crease. Shadow bat stepping to it on every ball.", "3 × 10", "nets"],
             ["Lateral lunge", "Mobility and strength to make bigger strides comfortable.", "3 × 8 each side", "gym"]],
    lift: [["Backlift check", "In front of a mirror, pick the bat up so your hands are around your back hip with the face open. Hold, then play.", "3 × 10", "nets"],
           ["Throwdowns with a full swing", "Underarm feeds. Focus on a full, relaxed backlift before every shot.", "2 × 12", "nets"]],
    solid: [["Same shot, quicker balls", "Repeat the clip against faster throwdowns and see if your head stays as still.", "2 × 12", "nets"]]
  };
  const tips = [];
  if (bob !== null && bob >= 0.07) tips.push(["Keep your head still", "Your head moves a fair bit as you play the shot, which makes it harder to judge the ball.", D.still]);
  if (headOver !== null && headOver >= 0.15) tips.push(["Get your head over the ball", "At contact your head is behind your front knee, so the ball's more likely to go in the air.", D.over]);
  if (knee !== null && knee > 172) tips.push(["Bend into it", "Your front leg is nearly locked at contact. Bending the knee gets your weight forward into the shot.", D.knee]);
  if (stride !== null && stride < 0.25) tips.push(["Bigger stride", "You're not getting far forward. A bigger stride gets you closer to the pitch of the ball.", D.stride]);
  if (lift !== null && lift < 0.15) tips.push(["Higher backlift", "Your hands stay low before the downswing, which limits power.", D.lift]);
  if (!tips.length) tips.push(["Solid shot", "Nothing big stood out on this clip.", D.solid]);
  return { releaseIdx: hit, metrics, tips: tips.slice(0, 3), title: "At contact", raw: { bob, headOver, knee, stride, lift } };
}

function measure(frames, opts, W, H) {
  const right = opts.arm !== "left";
  const wr = right ? L.rWr : L.lWr, sh = right ? L.rSh : L.lSh;
  const fHip = right ? L.lHip : L.rHip, fKn = right ? L.lKn : L.rKn, fAn = right ? L.lAn : L.rAn; // front leg = opposite side to the bowling arm
  const ok = frames.filter((f) => f.p);
  if (ok.length < 10) return { error: "Couldn't see your whole body. Film side-on with your head and feet in the shot." };

  // Release: bowling wrist at its highest point (smallest y) while above the shoulder.
  let releaseIdx = -1, best = Infinity;
  frames.forEach((f, i) => { if (!f.p) return; const w = (f.raw || f.p)[wr]; if (w.vis > 0.3 && w.y < best) { best = w.y; releaseIdx = i; } });
  if (releaseIdx < 0) frames.forEach((f, i) => { if (!f.p) return; const w = (f.raw || f.p)[wr]; if (w.y < best) { best = w.y; releaseIdx = i; } });
  if (releaseIdx < 0) return { error: "Couldn't find your release. Make sure your bowling arm is in the shot, and check you picked the right arm." };
  const tRel = frames[releaseIdx].t;

  // Front-foot landing: the moment the front foot comes down for the last time before release (within 0.6 s).
  // Uses the lower of the heel and ankle, and the start of the final run of frames with that foot on the ground.
  const fHeel = right ? 29 : 30;
  const footY = (p) => Math.max(p[fAn].y, p[fHeel] ? p[fHeel].y : 0);
  const win = frames.map((f, i) => ({ f, i })).filter((x) => x.f.p && x.i <= releaseIdx && x.f.t >= tRel - 0.6);
  if (win.length < 3) return { error: "Couldn't see your front foot land. Film side-on with your feet in the shot, and start filming earlier in your run-up." };
  const groundY = Math.max(...win.map((x) => footY(x.f.p)));
  const tol = 0.012;
  let k = win.length - 1; while (k > 0 && footY(win[k].f.p) < groundY - tol) k--; // last frame on the ground
  while (k > 0 && footY(win[k - 1].f.p) >= groundY - tol) k--;                    // back to when it landed
  const ffc = win[k].i;

  const R = frames[releaseIdx].p, F = frames[ffc].p;
  const kneeAt = (p) => angle(p[fHip], p[fKn], p[fAn]);
  const kneeFfc = kneeAt(F);
  // Brace: how far the knee bends between landing and release (its most-bent point, not just at release).
  let kneeMin = null; for (let i = ffc; i <= releaseIdx; i++) { const p = frames[i].p; if (!p || p[fKn].vis < 0.3) continue; const a = kneeAt(p); if (a !== null && (kneeMin === null || a < kneeMin)) kneeMin = a; }
  const collapse = kneeFfc !== null && kneeMin !== null ? Math.max(0, Math.round(kneeFfc - kneeMin)) : null; // + means the knee bent more after landing

  // Release height as a share of standing height (ankle to top of head ~ nose height + 6%).
  const ankleY = R[fAn].y, headTop = R[L.nose].y - (ankleY - R[L.nose].y) * 0.06;
  const bodyH = ankleY - headTop;
  const relRatio = bodyH > 0 ? (ankleY - R[wr].y) / bodyH : null;
  const heightCm = Number(opts.heightCm) || null;
  const relM = relRatio && heightCm ? Math.round(relRatio * heightCm) / 100 : null;

  // Head over the front foot at release (sideways distance, as a share of height).
  const headOff = bodyH > 0 ? Math.abs(R[L.nose].x - R[fAn].x) / bodyH : null;
  // Trunk angle from vertical at release (shoulder midpoint to hip midpoint).
  const shM = { x: (R[L.lSh].x + R[L.rSh].x) / 2, y: (R[L.lSh].y + R[L.rSh].y) / 2 }, hipM = { x: (R[L.lHip].x + R[L.rHip].x) / 2, y: (R[L.lHip].y + R[L.rHip].y) / 2 };
  const trunk = Math.round(Math.atan2(Math.abs(shM.x - hipM.x), Math.abs(hipM.y - shM.y)) * 180 / Math.PI);

  const metrics = [];
  const spin = opts.style === "spin"; // spinners land softer, release lower and rely less on a rigid brace
  const K = spin ? { kG: 145, kO: 130, cG: 15, cO: 30, rG: 1.05, rO: 0.95 } : { kG: 155, kO: 140, cG: 10, cO: 25, rG: 1.12, rO: 1.02 };
  if (kneeFfc !== null) metrics.push({ k: "Front knee at landing", v: Math.round(kneeFfc) + "°", note: "180° is dead straight", grade: kneeFfc >= K.kG ? "good" : kneeFfc >= K.kO ? "ok" : "work" });
  if (collapse !== null) metrics.push({ k: "Front-leg brace", v: collapse <= 5 ? "Braced" : collapse + "° bend", note: "How much the knee gives way from landing to release", grade: collapse <= K.cG ? "good" : collapse <= K.cO ? "ok" : "work" });
  if (relRatio) metrics.push({ k: "Release height", v: relM ? relM.toFixed(2) + " m" : Math.round(relRatio * 100) + "% of height", note: relM ? "Estimate from your height" : "Add your height for metres", grade: relRatio >= K.rG ? "good" : relRatio >= K.rO ? "ok" : "work" });
  if (headOff !== null) metrics.push({ k: "Head over front foot", v: headOff < 0.12 ? "Yes" : headOff < 0.2 ? "Close" : "Behind it", note: "Forward and back, at release. Film front-on to check falling away sideways", grade: headOff < 0.12 ? "good" : headOff < 0.2 ? "ok" : "work" });
  metrics.push({ k: "Trunk lean at release", v: trunk + "°", note: "From upright", grade: trunk <= 35 ? "good" : trunk <= 50 ? "ok" : "work" });

  const D = {
    brace: [["Wall brace drill", "Walk in, plant your front foot on a line and freeze in your release position for 2 seconds with the front leg firm.", "3 × 8", "nets"],
            ["3-step bowling", "Short 3-step approach. Only focus: land on a firm front leg and bowl up and over it.", "2 × 6 balls", "nets"],
            ["Split squat hold", "Hold the bottom of a split squat. Builds the strength to stop the knee collapsing.", "3 × 20 s each leg", "gym"]],
    land: [["Front-foot target", "Put a cone or towel where your front foot lands. Hit it heel first with the leg nearly straight.", "2 × 6 balls", "nets"],
           ["Bound and stick", "From your bound, land on your front leg and freeze for 2 seconds without wobbling.", "3 × 5", "nets"]],
    head: [["Eyes on the target", "Put a towel on a good length. Keep your eyes level and locked on it until the ball has gone.", "2 × 6 balls", "nets"],
           ["Chest-over-knee freeze", "Slow walk-through and freeze just after release with your chest and head over your front knee.", "3 × 5", "nets"],
           ["Tall walk-throughs", "Walk through your action at half pace, staying tall with your head still and moving towards the target.", "2 × 8", "nets"]],
    high: [["Reach-tall walk-throughs", "Walk through your action reaching up high with the bowling arm while pulling the front arm down to your hip.", "3 × 8", "nets"],
           ["Front-arm band pull", "Band anchored in front, at head height. Pull the front arm down hard to your hip, like your action.", "3 × 10", "gym"],
           ["Kneeling bowling", "Bowl from one knee to a partner, focusing on a high, straight arm at release.", "2 × 6", "nets"]],
    bend: [["Upright release", "Bowl at 70% with your chest staying more upright through release. Film it to compare.", "2 × 6 balls", "nets"],
           ["Side plank", "Builds the side trunk strength that protects your back.", "3 × 20 to 30 s each side", "gym"],
           ["Pallof press", "Band at chest height, press out and resist the twist.", "3 × 10 each side", "gym"]],
    solid: [["Same action, tired", "Bowl 6 balls at 80%, then 6 flat out late in your session. Film both and compare.", "1 × 12 balls", "nets"]]
  };
  const tips = [];
  if (collapse !== null && collapse > K.cG) tips.push(["Brace that front leg", spin ? "Your front knee gives way a lot after landing. A firmer front leg gives you something to spin over, for more drip and bounce." : "Your front knee gives way after landing, which leaks pace. A firm front leg turns your run-up speed into ball speed.", D.brace]);
  if (kneeFfc !== null && kneeFfc < K.kO) tips.push(["Land taller", "You're landing with a bent knee. Aim to hit the crease with the front leg nearly straight, heel first, and keep it firm.", D.land]);
  if (headOff !== null && headOff >= 0.2) tips.push(["Get your head forward", "At release your head is well behind your front foot. Getting your chest and head moving forward over the front leg helps pace and accuracy.", D.head]);
  if (relRatio && relRatio < K.rO) tips.push(["Get up taller at release", spin ? "Your hand is releasing low. A higher release gives you more dip and bounce." : "Your hand is releasing fairly low. Reach up tall with the bowling arm and pull the front arm down hard to your hip.", D.high]);
  if (!spin && trunk > 50) tips.push(["Ease the side bend", "You're leaning a long way at release. Big side bends are hard on a young bowler's lower back, so stay a bit more upright and run it past your coach.", D.bend]);
  if (!tips.length) tips.push(["Solid action", "Nothing big stood out on this clip. Check it holds up when you're tired.", D.solid]);

  const seen = frames.filter((f) => f.p).length / frames.length;
  return { releaseIdx, ffcIdx: ffc, metrics, tips: tips.slice(0, 3), raw: { relRatio, kneeFfc, collapse, headOff, trunk }, confidence: seen > 0.85 && R[fKn].vis > 0.5 && R[wr].vis > 0.5 ? "high" : seen > 0.6 ? "medium" : "low" };
}

// ---------- speed: run-up, arm, hand and ball ----------
// Body sizes come from the player's height: hip-to-ankle is about 49% of standing height.
function speeds(frames, res, opts, grays, gw, gh, fps, runF = []) {
  const out = { speeds: [] };
  const right = opts.arm !== "left", wr = right ? L.rWr : L.lWr, sh = right ? L.rSh : L.lSh;
  const ok = frames.map((f, i) => ({ f, i })).filter((x) => x.f.p);
  const legs = [];
  for (const { f } of ok) for (const [h, k, a] of [[L.lHip, L.lKn, L.lAn], [L.rHip, L.rKn, L.rAn]]) {
    const p = f.p; if (p[h].vis < 0.5 || p[k].vis < 0.5 || p[a].vis < 0.5) continue;
    legs.push(Math.hypot(p[h].x - p[k].x, p[h].y - p[k].y) + Math.hypot(p[k].x - p[a].x, p[k].y - p[a].y));
  }
  if (legs.length < 4) return out;
  legs.sort((a, b) => a - b);
  const leg = legs[Math.floor(legs.length * 0.75)]; // straighter legs read longer, so lean to the top end
  const heightM = Number(opts.heightCm) > 100 ? Number(opts.heightCm) / 100 : 1.7;
  const mPerU = heightM / (leg / 0.49); // metres per unit (a unit = the video's height)
  const kmh = (u) => Math.round(u * mPerU * 3.6);
  const rel = res.releaseIdx, tRel = frames[rel].t, ffc = res.ffcIdx, tFfc = frames[ffc].t;
  const slope = (pts) => { const n = pts.length; if (n < 3) return null; const mt = pts.reduce((s, p) => s + p[0], 0) / n, mv = pts.reduce((s, p) => s + p[1], 0) / n; const stt = pts.reduce((s, p) => s + (p[0] - mt) ** 2, 0); return stt ? pts.reduce((s, p) => s + (p[0] - mt) * (p[1] - mv), 0) / stt : null; };
  // Run-up speed: how fast the hips travel in the 0.3 s before the front foot lands.
  const hx = ok.filter(({ f }) => f.t >= tFfc - 0.3 && f.t <= tFfc).map(({ f }) => [f.t, (f.p[L.lHip].x + f.p[L.rHip].x) / 2]);
  const vHip = slope(hx), dir = vHip ? Math.sign(vHip) : 0;
  // Arm speed (degrees a second) and hand speed, around release. Uses the unsmoothed points.
  const near = ok.filter(({ f }) => f.t >= tRel - 0.15 && f.t <= tRel + 0.06);
  let armMax = 0, handMax = 0;
  for (let j = 1; j < near.length - 1; j++) {
    const a = near[j - 1].f, b = near[j + 1].f, pa = a.raw || a.p, pb = b.raw || b.p, dt = b.t - a.t; if (dt <= 0) continue;
    if (pa[wr].vis < 0.3 || pb[wr].vis < 0.3) continue;
    const ang = (p) => Math.atan2(p[wr].y - p[sh].y, p[wr].x - p[sh].x);
    let d = ang(pb) - ang(pa); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    armMax = Math.max(armMax, Math.abs(d) / dt * 180 / Math.PI);
    handMax = Math.max(handMax, Math.hypot(pb[wr].x - pa[wr].x, pb[wr].y - pa[wr].y) / dt);
  }
  // Ball speed: find the ball in the frames after release and time it.
  let ball = null;
  if (grays && grays.length === frames.length) {
    const pxPerU = gh, mPerPx = mPerU / pxPerU, ballPx = 0.072 / mPerPx, streak = 40 / fps / mPerPx;
    const boxes = frames.map((f) => {
      if (!f.p) return null;
      const xs = f.p.map((q) => q.x * pxPerU), ys = f.p.map((q) => q.y * pxPerU), pad = (leg / 0.49) * pxPerU * 0.06;
      return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
    });
    const rp = frames[rel].raw || frames[rel].p, hand = rp && rp[wr].vis > 0.3 ? { x: rp[wr].x * pxPerU, y: rp[wr].y * pxPerU, t: tRel } : null;
    const base = { maxArea: Math.max(12, ballPx * (ballPx + streak) * 1.5), maxLong: ballPx + streak + 6, minArea: Math.max(2, Math.round(ballPx * ballPx * 0.25)), window: opts.mode === "speed" ? 0.7 : 0.4, anchor: hand };
    let tr = trackBall(grays, frames.map((f) => f.t), gw, gh, boxes, rel, dir, base);
    if (!tr) tr = trackBall(grays, frames.map((f) => f.t), gw, gh, boxes, rel, dir, { ...base, thr: 16 }); // low-contrast ball (blur, bright sky)
    // If the ball wasn't found, the player can tap it in one frame and we try again around that spot.
    out.retryBall = (vx, vy, t) => { // vx, vy: 0..1 of the video picture; t: seconds
      const seed = { x: vx * gw, y: vy * gh, t };
      let r2 = trackBall(grays, frames.map((f) => f.t), gw, gh, boxes, rel, 0, { ...base, thr: 16, seed });
      if (r2) { const v = r2.speedPx * mPerPx * 3.6; if (v >= 40 && v <= 170) return { kmh: Math.round(v), how: "tracked", path: r2.points.map((p) => ({ x: p.x / gw, y: p.y / gh })) }; }
      if (hand && t > tRel + 0.01) { // two points: the hand at release and the tap
        const v = Math.hypot(seed.x - hand.x, seed.y - hand.y) / (t - tRel) * mPerPx * 3.6;
        if (v >= 40 && v <= 175) return { kmh: Math.round(v), how: "two points", path: [{ x: seed.x / gw, y: seed.y / gh }] };
      }
      return null;
    };
    out.twoTaps = (a, b) => { // two taps on the ball: {x, y (0..1), t}
      const dt = Math.abs(b.t - a.t); if (dt < 0.004) return null;
      const v = Math.hypot((b.x - a.x) * gw, (b.y - a.y) * gh) / dt * mPerPx * 3.6;
      return v >= 40 && v <= 175 ? Math.round(v) : null;
    };
    out.tRel = tRel;
    if (tr) {
      const v = tr.speedPx * mPerPx * 3.6;
      if (v >= 40 && v <= 170 && tr.frames >= (tr.anchored ? 2 : 3)) ball = { kmh: Math.round(v), frames: tr.frames, path: tr.points.map((p) => ({ x: p.x / gw, y: p.y / gh })) };
    }
  }
  const noH = !(Number(opts.heightCm) > 100);
  if (ball) { out.ballKmh = ball.kmh; out.ballPath = ball.path; out.speeds.push({ k: "Ball speed", v: `about ${ball.kmh} km/h`, note: `Ball found in ${ball.frames} frames after release (orange dots)${noH ? ". Add your height for a truer number" : ""}` }); }
  else out.speeds.push({ k: "Ball speed", v: "Not found", note: "Couldn't spot the ball after release. Use plain background, good light and slo-mo, or use the speed check" });
  if (handMax) out.speeds.push({ k: "Hand speed at release", v: `${kmh(handMax)} km/h`, note: "How fast your bowling hand is moving" });
  if (armMax) out.speeds.push({ k: "Arm speed", v: `${Math.round(armMax / 10) * 10}°/s`, note: fps < 50 ? "How fast your arm swings over. Slo-mo gives a much truer number" : "How fast your arm swings over" });
  out.rawSpeed = { ball: ball ? ball.kmh : null, runup: vHip ? kmh(Math.abs(vHip)) : null, hand: handMax ? kmh(handMax) : null };
  if (vHip) out.speeds.push({ k: "Run-up speed", v: `${kmh(Math.abs(vHip))} km/h`, note: "Your speed coming into the crease" });
  try { const ru = runup(runF, frames, res, opts, mPerU, leg); if (ru) out.runup = ru; } catch (e) { /* run-up is a bonus */ }
  return out;
}

// ---------- run-up breakdown ----------
// Uses the run-up frames plus the delivery frames up to front-foot landing.
// Speed profile from the hips, foot strikes from each ankle's lowest points, and a jump (bound) if both feet are off the ground.
function runup(runF, frames, res, opts, mPerU, leg) {
  const all = runF.concat(frames.slice(0, res.ffcIdx + 1)).filter((f) => f.p);
  if (all.length < 12) return null;
  const t0 = all[0].t, tF = frames[res.ffcIdx].t;
  if (tF - t0 < 1.0) return null; // not enough run-up in the clip
  const hipX = (p) => (p[L.lHip].x + p[L.rHip].x) / 2, hipY = (p) => (p[L.lHip].y + p[L.rHip].y) / 2;
  const kmhAt = (a, b) => { const pts = all.filter((f) => f.t >= a && f.t <= b); if (pts.length < 3) return null; const n = pts.length, mt = pts.reduce((s, f) => s + f.t, 0) / n, mx = pts.reduce((s, f) => s + hipX(f.p), 0) / n; let num = 0, den = 0; for (const f of pts) { num += (f.t - mt) * (hipX(f.p) - mx); den += (f.t - mt) ** 2; } return den ? Math.abs(num / den) * mPerU * 3.6 : null; };
  // Ground level and foot strikes (each ankle's local lowest point while near the ground).
  const ys = []; for (const f of all) for (const a of [L.lAn, L.rAn]) if (f.p[a].vis > 0.3) ys.push(f.p[a].y);
  if (ys.length < 10) return null;
  ys.sort((a, b) => a - b); const ground = ys[Math.floor(ys.length * 0.92)], tol = leg * 0.06;
  const strikes = [];
  for (const a of [L.lAn, L.rAn]) {
    for (let i = 1; i < all.length - 1; i++) {
      const y = all[i].p[a].y; if (all[i].p[a].vis < 0.3 || y < ground - tol) continue;
      if (y >= all[i - 1].p[a].y && y > all[i + 1].p[a].y - 1e-4 && (all[i - 1].p[a].y < y || all[i + 1].p[a].y < y) && all[i].t < tF - 0.02) {
        // first frame of this contact
        let j = i; while (j > 0 && all[j - 1].p[a].y >= ground - tol) j--;
        const t = all[j].t; if (!strikes.some((s) => Math.abs(s.t - t) < 0.12)) strikes.push({ t, foot: a });
      }
    }
  }
  strikes.sort((a, b) => a.t - b.t);
  const steps = []; for (let i = 1; i < strikes.length; i++) { const d = strikes[i].t - strikes[i - 1].t; if (d > 0.15 && d < 0.6) steps.push(d); }
  // Jump / bound: the longest stretch before landing where both ankles are clearly off the ground.
  let flight = 0, fStart = null, best = 0, bestEnd = null;
  for (const f of all.filter((f) => f.t >= tF - 0.9)) {
    const up = f.p[L.lAn].y < ground - tol * 1.4 && f.p[L.rAn].y < ground - tol * 1.4;
    if (up) { if (fStart === null) fStart = f.t; flight = f.t - fStart; if (flight > best) { best = flight; bestEnd = f.t; } } else fStart = null;
  }
  const bodyU = leg / 0.49;
  let bound = null;
  if (best >= 0.1) { // a real jump, not just running
    const pre = all.filter((f) => f.t >= bestEnd - best - 0.35 && f.t < bestEnd - best).map((f) => hipY(f.p));
    const top = Math.min(...all.filter((f) => f.t >= bestEnd - best && f.t <= bestEnd).map((f) => hipY(f.p)));
    const rise = pre.length ? (pre.reduce((a, b) => a + b, 0) / pre.length - top) / bodyU : 0;
    bound = { secs: best, rise: Math.max(0, rise) };
  }
  // Speeds: early run-up, last half second before the gather, and at landing.
  const tGather = bound ? bestEnd - bound.secs : tF - 0.3;
  const early = kmhAt(t0, Math.min(t0 + 0.8, tGather - 0.6)), late = kmhAt(tGather - 0.5, tGather), atF = kmhAt(tF - 0.15, tF);
  const metrics = [], tips = [];
  const D = {
    build: [["Run-through build-ups", "Mark 3 cones over your run-up. Jog to the first, stride to the second, near-sprint through the third. Feel the speed build all the way.", "4 runs", "nets"],
            ["Accelerations (20 m)", "Start slow and build smoothly to 90% by the end. No sudden bursts.", "5 × 20 m", "gym"]],
    keep: [["Run straight through", "Bowl off your full run-up with one focus: no slowing down in your last 3 strides. Drive through the crease.", "2 × 6 balls", "nets"],
           ["Skip into the crease", "Walk 4 steps, then skip into your delivery stride and bowl. Teaches you to carry speed into the gather.", "2 × 6 balls", "nets"]],
    rhythm: [["Metronome run-ups", "Count your strides out loud, the same count every time, until your run-up feels like a beat.", "6 run-ups", "nets"],
             ["Marker run-up", "Put a marker where your 3rd-last stride should land. Hit it every time without looking down.", "2 × 6 balls", "nets"]],
    bound: [["Bound and stick", "From 3 steps, bound into your delivery stride and freeze on your back foot. Stay tall and balanced.", "3 × 5", "nets"],
            ["Low hurdle bounds", "Bound over a low cone, landing back foot then front foot, like your gather. Keep it low and forward.", "3 × 5", "nets"]],
    smooth: [["Same run-up, tired", "Film your run-up at the end of a session and compare the strides with when you're fresh.", "1 film", "nets"]]
  };
  if (early && late) {
    const chg = (late - early) / early;
    metrics.push({ k: "Run-up build", v: chg > 0.08 ? "Speeding up" : chg < -0.08 ? "Slowing down" : "Steady", note: `About ${Math.round(early)} km/h early, ${Math.round(late)} km/h in your last strides`, grade: chg > 0.05 ? "good" : chg > -0.08 ? "ok" : "work" });
    if (chg < -0.08) tips.push(["Build all the way in", "You slow down in your last few strides. The best quicks are at their fastest just before they gather, so the speed goes into the ball.", D.build]);
  }
  if (late && atF) {
    const kept = Math.min(1.2, atF / late);
    metrics.push({ k: "Speed carried into the crease", v: Math.round(kept * 100) + "%", note: "How much run-up speed you still have when your front foot lands", grade: kept >= 0.8 ? "good" : kept >= 0.65 ? "ok" : "work" });
    if (kept < 0.65) tips.push(["Carry your speed through", bound ? "You lose a lot of speed in your jump. Keep the bound low and forward, not up." : "You lose a lot of speed at the crease. Drive through instead of putting the brakes on.", D.keep]);
  }
  if (steps.length >= 3) {
    const m = steps.reduce((a, b) => a + b, 0) / steps.length, sd = Math.sqrt(steps.reduce((a, b) => a + (b - m) ** 2, 0) / steps.length), cv = sd / m;
    metrics.push({ k: "Stride rhythm", v: cv < 0.1 ? "Smooth" : cv < 0.18 ? "A bit uneven" : "Choppy", note: `${steps.length + 1} strides seen, about ${(1 / m).toFixed(1)} a second`, grade: cv < 0.1 ? "good" : cv < 0.18 ? "ok" : "work" });
    if (cv >= 0.18) tips.push(["Smooth out your rhythm", "Your strides change length and timing a lot. A smooth, repeatable run-up makes your action more consistent.", D.rhythm]);
  }
  if (bound) {
    metrics.push({ k: "Into the crease", v: "Jump (bound)", note: `In the air about ${bound.secs.toFixed(2)} s, hips rise ${Math.round(bound.rise * 100)}% of your height`, grade: bound.rise <= 0.08 ? "good" : bound.rise <= 0.13 ? "ok" : "work" });
    if (bound.rise > 0.13) tips.push(["Lower, longer bound", "Your jump goes quite high. A lower bound that travels forward keeps more of your speed.", D.bound]);
  } else {
    metrics.push({ k: "Into the crease", v: "Runs straight in", note: "No jump. That's fine if you keep your speed. Plenty of quicks run straight through", grade: "good" });
  }
  if (!tips.length) tips.push(["Good run-up", "Your run-up builds well and carries speed into the crease. Check it holds up when you're tired.", D.smooth]);
  return { metrics, tips: tips.slice(0, 2), raw: { early, late, atF, bound: bound ? bound.rise : null, strides: steps.length + 1 } };
}

// A still with each detected person numbered, so the player can tap which one is the bowler.
async function pickImage(v, poses, W, H) {
  const c = document.createElement("canvas"), sc = Math.min(1, 1440 / Math.max(W, H));
  c.width = Math.round(W * sc); c.height = Math.round(H * sc);
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(v, 0, 0, c.width, c.height);
  const cols = ["#C8F031", "#6EA8FF", "#FF7A59", "nets"];
  poses.forEach((p, i) => {
    const P = p.map((q) => ({ x: q.x * H / W * c.width, y: q.y * c.height }));
    g.strokeStyle = cols[i % 3]; g.lineWidth = Math.max(3, c.width / 180); g.lineCap = "round";
    for (const [a, b] of [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16]]) { g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
    const r = Math.max(16, c.width / 30), x = P[0].x, y = Math.max(r + 2, P[0].y - r * 2.2);
    g.fillStyle = cols[i % 3]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = "#000"; g.font = `800 ${Math.round(r * 1.2)}px Inter, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1), x, y + 1);
  });
  return c.toDataURL("image/jpeg", 0.9);
}

async function snapshot(v, frame, res, W, H, opts) {
  await seek(v, frame.t);
  const c = document.createElement("canvas"), sc = Math.min(1, 1440 / Math.max(W, H));
  c.width = Math.round(W * sc); c.height = Math.round(H * sc);
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(v, 0, 0, c.width, c.height);
  const src = frame.raw || frame.p; // the unsmoothed points line up with this exact frame
  const P = src.map((q) => ({ x: q.x * H / W * c.width, y: q.y * c.height, vis: q.vis }));
  const bones = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
  g.lineWidth = Math.max(3, c.width / 160); g.lineCap = "round";
  const right = opts.arm !== "left", hot = new Set(opts.mode === "bat" ? (right ? [[23, 25], [25, 27], [11, 13], [13, 15], [12, 14], [14, 16]] : [[24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16]]).map(String) : right ? [[23, 25], [25, 27], [12, 14], [14, 16]].map(String) : [[24, 26], [26, 28], [11, 13], [13, 15]].map(String));
  for (const [a, b] of bones) { if (P[a].vis < 0.35 || P[b].vis < 0.35) continue; g.strokeStyle = hot.has(String([a, b])) ? "#C8F031" : "rgba(242,245,243,.85)"; g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
  g.fillStyle = "#C8F031"; for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { if (P[i].vis < 0.35) continue; g.beginPath(); g.arc(P[i].x, P[i].y, g.lineWidth * 1.3, 0, 7); g.fill(); }
  if (res.ballPath && res.ballPath.length) { // where the ball was found after release
    g.fillStyle = "#FF7A59"; g.strokeStyle = "#000"; g.lineWidth = 2;
    for (const b of res.ballPath) { const x = b.x * c.width, y = b.y * c.height; g.beginPath(); g.arc(x, y, Math.max(5, c.width / 90), 0, 7); g.fill(); g.stroke(); }
  }
  return c.toDataURL("image/jpeg", 0.9);
}

// Plain frames around contact, with where the feet, knees, hips and head are, so the batter can pick the
// exact contact frame and tap the ball. Points are 0..1 of the picture's width and height.
async function contactFrames(v, frames, hit, W, H, dur) {
  // Every frame of the clip (30 a second), up to 5 seconds around the shot, so the batter can stop on the exact
  // moment the bat meets the ball. Body points come from the nearest analysed frame.
  const posed = frames.filter((f) => f.p); if (!posed.length) return null;
  const tH = frames[hit].t, span = Math.min(dur || 5, 5), tA = Math.max(0, Math.min((dur || tH + 2.5) - span, tH - span / 2)), times = [];
  for (let t = tA; t <= tA + span + 1e-6 && t < (dur || Infinity); t += 1 / 30) times.push(t);
  const sc = Math.min(1, 480 / Math.max(W, H)), c = document.createElement("canvas");
  c.width = Math.round(W * sc); c.height = Math.round(H * sc); const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  const out = []; let start = 0, bestD = Infinity;
  for (const t of times) {
    await seek(v, t); g.drawImage(v, 0, 0, c.width, c.height);
    let pf = posed[0]; for (const f of posed) if (Math.abs(f.t - t) < Math.abs(pf.t - t)) pf = f;
    const src = pf.raw || pf.p, pt = (j) => ({ x: +(src[j].x * H / W).toFixed(4), y: +src[j].y.toFixed(4), vis: +(src[j].vis || 0).toFixed(2) });
    const pts = {}; for (const [k, j] of Object.entries(L)) pts[k] = pt(j);
    if (Math.abs(t - tH) < bestD) { bestD = Math.abs(t - tH); start = out.length; }
    out.push({ t: +t.toFixed(3), img: c.toDataURL("image/jpeg", 0.72), pts });
  }
  return { aspect: W / H, frames: out, start };
}

// Ball finder for the contact point: a general object detector looking for a "sports ball" in a zoomed-in
// crop around the batter's legs and hands (a cricket ball is tiny in the full frame). Returns the frame and
// spot where the ball is closest to the bat, or null if it can't find one with any confidence.
let ballDet = null;
async function getBallDetector() {
  if (ballDet) return ballDet;
  const { FilesetResolver, ObjectDetector } = await import(MP + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(MP + "/wasm");
  ballDet = await ObjectDetector.createFromOptions(files, { baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite" }, runningMode: "IMAGE", scoreThreshold: 0.12, maxResults: 5, categoryAllowlist: ["sports ball"] });
  return ballDet;
}
// Fast balls are a blurry streak, not a round ball, so look for that first: something that suddenly appears
// (brighter or redder than the frames either side), white or red, off the batter's body, close to the bat.
// The body is masked out using the tracked joints, so white sleeves and pads don't count.
async function findStreak(C, arm) {
  const right = arm !== "left", n = C.frames.length; if (n < 3) return null;
  const tS = C.frames[C.start || 0].t, near = (k) => Math.abs(C.frames[k].t - tS) <= 0.7;
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  const first = await load(C.frames[0].img), W = Math.min(360, first.naturalWidth), H = Math.round(W * first.naturalHeight / first.naturalWidth);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d", { willReadFrequently: true });
  const px = []; for (let k = 0; k < n; k++) { if (!(near(k) || near(Math.max(0, k - 1)) || near(Math.min(n - 1, k + 1)))) { px.push(null); continue; } g.drawImage(await load(C.frames[k].img), 0, 0, W, H); px.push(g.getImageData(0, 0, W, H).data); }
  const distSeg = (x, y, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(x - (a.x + vx * t), y - (a.y + vy * t)); };
  const hits = [];
  for (let k = 1; k < n - 1; k++) {
    if (!near(k) || !px[k - 1] || !px[k] || !px[k + 1]) continue;
    const P = C.frames[k].pts, toPx = (q) => ({ x: q.x * W, y: q.y * H });
    const J = {}; for (const key in P) J[key] = toPx(P[key]);
    const ankY = Math.max(J.lAn.y, J.rAn.y), bodyH = (ankY - J.nose.y) * 1.06; if (!(bodyH > 20)) continue;
    const hands = { x: (J.lWr.x + J.rWr.x) / 2, y: (J.lWr.y + J.rWr.y) / 2 }, front = right ? J.lAn : J.rAn, fKn = right ? J.lKn : J.rKn;
    const batEnd = { x: hands.x + (fKn.x - hands.x) * 1.3, y: hands.y + (fKn.y - hands.y) * 1.3 };
    const limbs = [[J.lSh, J.lEl], [J.lEl, J.lWr], [J.rSh, J.rEl], [J.rEl, J.rWr], [J.lHip, J.lKn], [J.lKn, J.lAn], [J.rHip, J.rKn], [J.rKn, J.rAn], [J.lSh, J.lHip], [J.rSh, J.rHip], [J.lSh, J.rSh], [J.lHip, J.rHip]];
    const armR = bodyH * 0.055, legR = bodyH * 0.075, headR = bodyH * 0.09;
    const A = px[k - 1], B = px[k], D = px[k + 1], mask = new Uint8Array(W * H);
    const x0 = Math.max(0, Math.floor(Math.min(hands.x, batEnd.x, front.x) - bodyH * 0.45)), x1 = Math.min(W - 1, Math.ceil(Math.max(hands.x, batEnd.x, front.x) + bodyH * 0.45));
    const y0 = Math.max(0, Math.floor(hands.y - bodyH * 0.25)), y1 = Math.min(H - 1, Math.ceil(ankY + bodyH * 0.05));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const o = (y * W + x) * 4, r = B[o], gg = B[o + 1], b = B[o + 2];
      const dA = Math.abs(r - A[o]) + Math.abs(gg - A[o + 1]) + Math.abs(b - A[o + 2]), dD = Math.abs(r - D[o]) + Math.abs(gg - D[o + 1]) + Math.abs(b - D[o + 2]);
      if (Math.min(dA, dD) < 60) continue;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), white = mx > 150 && mx - mn < 70, red = r > 110 && r > gg * 1.6 && r > b * 1.4;
      if (!white && !red) continue;
      if (Math.hypot(x - J.nose.x, y - J.nose.y) < headR) continue;
      let body = false; for (let li = 0; li < limbs.length && !body; li++) body = distSeg(x, y, limbs[li][0], limbs[li][1]) < (li < 4 ? armR : legR);
      if (body) continue;
      mask[y * W + x] = 1;
    }
    // connected blobs
    const seen = new Uint8Array(W * H), stack = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const id = y * W + x; if (!mask[id] || seen[id]) continue;
      let cnt = 0, sx = 0, sy = 0, minx = x, maxx = x, miny = y, maxy = y; stack.push(id); seen[id] = 1;
      while (stack.length) { const c = stack.pop(), cx = c % W, cy = (c / W) | 0; cnt++; sx += cx; sy += cy; if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
        for (const nb of [c - 1, c + 1, c - W, c + W]) if (nb >= 0 && nb < W * H && mask[nb] && !seen[nb]) { seen[nb] = 1; stack.push(nb); } }
      const long = Math.max(maxx - minx, maxy - miny) + 1;
      if (cnt < 3 || cnt > bodyH * bodyH * 0.02 || long > bodyH * 0.4) continue;
      const cx = sx / cnt, cy = sy / cnt, nearBat = distSeg(cx, cy, hands, batEnd) / bodyH;
      if (nearBat > 0.22) continue;
      hits.push({ k, x: cx / W, y: cy / H, near: nearBat, size: cnt });
    }
  }
  if (!hits.length) return null;
  // A real ball shows up in neighbouring frames too, moving; a one-off flicker doesn't.
  for (const h of hits) h.support = hits.filter((o) => Math.abs(o.k - h.k) === 1 && Math.hypot((o.x - h.x) * C.aspect, o.y - h.y) < 0.25).length;
  hits.sort((a, b) => (b.support > 0) - (a.support > 0) || a.near - b.near);
  const best = hits[0];
  return { i: best.k, x: best.x, y: best.y, how: "streak", conf: best.support > 0 ? "ok" : "low" };
}
export async function findBall(C, arm) {
  try { const s = await findStreak(C, arm); if (s && s.conf === "ok") return s; } catch (e) {}
  const det = await getBallDetector(), right = arm !== "left", A = C.aspect, hits = [];
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  const cv = document.createElement("canvas"); cv.width = cv.height = 384; const g = cv.getContext("2d");
  const tS = C.frames[C.start || 0].t;
  for (let k = 0; k < C.frames.length; k++) {
    if (Math.abs(C.frames[k].t - tS) > 0.7) continue;
    const fr = C.frames[k], P = fr.pts, im = await load(fr.img), W = im.naturalWidth, H = im.naturalHeight;
    const front = right ? P.lAn : P.rAn, ankleY = Math.max(P.lAn.y, P.rAn.y), bodyH = (ankleY - P.nose.y) * 1.06;
    if (!(bodyH > 0.15)) continue;
    const side = Math.min(H, bodyH * H * 1.1), cx = ((P.lWr.x + P.rWr.x) / 2 + front.x) / 2 * W, cy = ((P.lKn.y + P.rKn.y) / 2) * H;
    const x0 = Math.max(0, Math.min(W - side, cx - side / 2)), y0 = Math.max(0, Math.min(H - side, cy - side / 2));
    g.drawImage(im, x0, y0, side, side, 0, 0, 384, 384);
    const r = det.detect(cv);
    for (const d of r.detections || []) { const b = d.boundingBox, sc = (d.categories[0] || {}).score || 0;
      if (b.width > 384 * 0.25) continue; // a "ball" that big is a helmet or a knee
      hits.push({ k, sc, x: (x0 + (b.originX + b.width / 2) * side / 384) / W, y: (y0 + (b.originY + b.height / 2) * side / 384) / H }); }
  }
  if (!hits.length) return null;
  // Contact: the ball nearest the bat, which runs from the hands down towards the front foot.
  const near = (h) => { const P = C.frames[h.k].pts, hx = (P.lWr.x + P.rWr.x) / 2, hy = (P.lWr.y + P.rWr.y) / 2, f = right ? P.lAn : P.rAn;
    const vx = f.x - hx, vy = f.y - hy, t = Math.max(0, Math.min(1, ((h.x - hx) * vx + (h.y - hy) * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot((h.x - (hx + vx * t)) * A, h.y - (hy + vy * t)); };
  hits.sort((a, b) => near(a) - near(b) - (b.sc - a.sc) * 0.05);
  const best = hits[0];
  return near(best) < 0.12 ? { i: best.k, x: best.x, y: best.y, score: best.sc } : null;
}

export function preload() { getLandmarker("lite").then(() => getLandmarker("full")).catch(() => {}); }
window.Analyse = { analyse, preload, findBall };
