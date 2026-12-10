// Crease bowling analysis: runs pose tracking on the phone. The video never leaves the device.
// Uses MediaPipe Pose Landmarker (33 body points per frame), then finds front-foot landing and release.
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const L = { nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
let landmarker = null;
let lastTs = 0; // body tracking needs timestamps that only ever go up, across every clip analysed

async function getLandmarker() {
  if (landmarker) return landmarker;
  const { FilesetResolver, PoseLandmarker } = await import(MP + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(MP + "/wasm");
  const make = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numPoses: 3, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  if (!ios) { try { landmarker = await timeout(make("GPU"), 10000); return landmarker; } catch (e) { /* fall back to CPU */ } }
  landmarker = await make("CPU"); // iPhones are more reliable on CPU
  return landmarker;
}

const seek = (v, t) => new Promise((res) => { let done = false; const on = () => { if (done) return; done = true; v.removeEventListener("seeked", on); res(); }; v.addEventListener("seeked", on); setTimeout(on, 1500); v.currentTime = t; });
function angle(a, b, c) { // angle at b, in degrees, using x/y (image is not square, so scale x by aspect)
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...v1) * Math.hypot(...v2); if (!d) return null;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
}

// Read the clip frame by frame and track the body. opts: { arm: "right" | "left" }
export async function analyse(file, opts, progress) {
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
  const grab = async (t) => {
    await seek(v, t); lastTs += 34;
    const r = lm.detectForVideo(v, lastTs);
    const poses = (r.landmarks || []).map(norm);
    if (poses.length > 1 && !picked && opts.pickPerson) {
      picked = true;
      const idx = await opts.pickPerson(await pickImage(v, poses, W, H), poses.length);
      ref = hip(poses[Math.max(0, Math.min(poses.length - 1, idx))]);
    }
    const p = choose(poses);
    if (p) ref = hip(p);
    return p ? { t, p, ref: { ...ref } } : { t, p: null };
  };
  // Pass 1: quick scan of the whole clip at 12 frames a second to find roughly when the ball is released.
  const wr = opts.arm !== "left" ? L.rWr : L.lWr, sh = opts.arm !== "left" ? L.rSh : L.lSh;
  let tr = null, best = Infinity, seen = 0, trAny = null, bestAny = Infinity;
  const track = [];
  for (let t = 0; t < dur; t += 1 / 12) {
    const f = await grab(t);
    if (f.p) {
      seen++; track.push({ t, ref: f.ref });
      const w = f.p[wr];
      if (w.vis > 0.2 && w.y < f.p[sh].y && w.y < best) { best = w.y; tr = t; }
      if (w.y < bestAny) { bestAny = w.y; trAny = t; }
    }
    progress("Finding your delivery…", 0.05 + 0.45 * (t / dur));
  }
  if (seen < 3) { cleanup(); throw new Error("Couldn't spot a person in this clip. The bowler needs to be big enough in the frame, ideally filling about half the height, with nothing blocking them."); }
  if (tr === null) tr = trAny; // arm never clearly above the shoulder: use the highest point of the wrist instead
  if (tr === null) { cleanup(); throw new Error("Couldn't find your release. Make sure your bowling arm is in the shot, and check you picked the right arm."); }
  // Start pass 2 from where the bowler was just before that moment.
  { const t0 = Math.max(0, tr - 0.7); const k = track.filter((x) => x.t <= t0 + 0.05).pop() || track[0]; ref = k ? { ...k.ref } : ref; }
  // Pass 2: 30 frames a second, only around the delivery (0.7 s before to 0.3 s after).
  const frames = [], t0 = Math.max(0, tr - 0.7), t1 = Math.min(dur, tr + 0.3);
  for (let t = t0; t <= t1; t += 1 / 30) {
    frames.push(await grab(t));
    progress("Measuring your action…", 0.5 + 0.45 * ((t - t0) / (t1 - t0 || 1)));
  }
  progress("Measuring…", 0.95);
  const res = measure(frames, opts, W, H);
  if (res.error) { cleanup(); throw new Error(res.error); }
  res.image = await snapshot(v, frames[res.releaseIdx], res, W, H, opts);
  cleanup();
  return res;
}

function measure(frames, opts, W, H) {
  const right = opts.arm !== "left";
  const wr = right ? L.rWr : L.lWr, sh = right ? L.rSh : L.lSh;
  const fHip = right ? L.lHip : L.rHip, fKn = right ? L.lKn : L.rKn, fAn = right ? L.lAn : L.rAn; // front leg = opposite side to the bowling arm
  const ok = frames.filter((f) => f.p);
  if (ok.length < 10) return { error: "Couldn't see your whole body. Film side-on with your head and feet in the shot." };

  // Release: bowling wrist at its highest point (smallest y) while above the shoulder.
  let releaseIdx = -1, best = Infinity;
  frames.forEach((f, i) => { if (!f.p) return; const w = f.p[wr]; if (w.vis > 0.2 && w.y < best) { best = w.y; releaseIdx = i; } });
  if (releaseIdx < 0) return { error: "Couldn't find your release. Make sure your bowling arm is in the shot, and check you picked the right arm." };

  // Front-foot landing: in the 0.5 s before release, the first frame where the front ankle reaches the ground (near its lowest point).
  const win = frames.slice(Math.max(0, releaseIdx - 15), releaseIdx + 1).map((f, k) => ({ f, i: Math.max(0, releaseIdx - 15) + k })).filter((x) => x.f.p);
  const groundY = Math.max(...win.map((x) => x.f.p[fAn].y));
  const ffc = (win.find((x) => x.f.p[fAn].y >= groundY - 0.015) || win[0]).i;

  const R = frames[releaseIdx].p, F = frames[ffc].p;
  const kneeFfc = angle(F[fHip], F[fKn], F[fAn]), kneeRel = angle(R[fHip], R[fKn], R[fAn]);
  const collapse = kneeFfc !== null && kneeRel !== null ? Math.round(kneeFfc - kneeRel) : null; // + means the knee bent more after landing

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
  if (kneeFfc !== null) metrics.push({ k: "Front knee at landing", v: Math.round(kneeFfc) + "°", note: "180° is dead straight", grade: kneeFfc >= 155 ? "good" : kneeFfc >= 140 ? "ok" : "work" });
  if (collapse !== null) metrics.push({ k: "Front-leg brace", v: collapse <= 5 ? "Braced" : collapse + "° bend", note: "How much the knee gives way from landing to release", grade: collapse <= 10 ? "good" : collapse <= 25 ? "ok" : "work" });
  if (relRatio) metrics.push({ k: "Release height", v: relM ? relM.toFixed(2) + " m" : Math.round(relRatio * 100) + "% of height", note: relM ? "Estimate from your height" : "Add your height for metres", grade: relRatio >= 1.12 ? "good" : relRatio >= 1.02 ? "ok" : "work" });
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
  if (collapse !== null && collapse > 10) tips.push(["Brace that front leg", "Your front knee gives way after landing, which leaks pace. A firm front leg turns your run-up speed into ball speed.", D.brace]);
  if (kneeFfc !== null && kneeFfc < 145) tips.push(["Land taller", "You're landing with a bent knee. Aim to hit the crease with the front leg nearly straight, heel first, and keep it firm.", D.land]);
  if (headOff !== null && headOff >= 0.2) tips.push(["Get your head forward", "At release your head is well behind your front foot. Getting your chest and head moving forward over the front leg helps pace and accuracy.", D.head]);
  if (relRatio && relRatio < 1.02) tips.push(["Get up taller at release", "Your hand is releasing fairly low. Reach up tall with the bowling arm and pull the front arm down hard to your hip.", D.high]);
  if (trunk > 50) tips.push(["Ease the side bend", "You're leaning a long way at release. Big side bends are hard on a young bowler's lower back, so stay a bit more upright and run it past your coach.", D.bend]);
  if (!tips.length) tips.push(["Solid action", "Nothing big stood out on this clip. Check it holds up when you're tired.", D.solid]);

  return { releaseIdx, ffcIdx: ffc, metrics, tips: tips.slice(0, 3), fps: 30 };
}

// A still with each detected person numbered, so the player can tap which one is the bowler.
async function pickImage(v, poses, W, H) {
  const c = document.createElement("canvas"), sc = Math.min(1, 720 / Math.max(W, H));
  c.width = Math.round(W * sc); c.height = Math.round(H * sc);
  const g = c.getContext("2d"); g.drawImage(v, 0, 0, c.width, c.height);
  const cols = ["#C8F031", "#6EA8FF", "#FF7A59", "nets"];
  poses.forEach((p, i) => {
    const P = p.map((q) => ({ x: q.x * H / W * c.width, y: q.y * c.height }));
    g.strokeStyle = cols[i % 3]; g.lineWidth = Math.max(3, c.width / 180); g.lineCap = "round";
    for (const [a, b] of [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16]]) { g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
    const r = Math.max(16, c.width / 30), x = P[0].x, y = Math.max(r + 2, P[0].y - r * 2.2);
    g.fillStyle = cols[i % 3]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = "#000"; g.font = `800 ${Math.round(r * 1.2)}px Inter, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1), x, y + 1);
  });
  return c.toDataURL("image/jpeg", 0.85);
}

async function snapshot(v, frame, res, W, H, opts) {
  await seek(v, frame.t);
  const c = document.createElement("canvas"), sc = Math.min(1, 720 / Math.max(W, H));
  c.width = Math.round(W * sc); c.height = Math.round(H * sc);
  const g = c.getContext("2d"); g.drawImage(v, 0, 0, c.width, c.height);
  const P = frame.p.map((q) => ({ x: q.x * H / W * c.width, y: q.y * c.height }));
  const bones = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
  g.lineWidth = Math.max(3, c.width / 160); g.lineCap = "round";
  const right = opts.arm !== "left", hot = new Set(right ? [[23, 25], [25, 27], [12, 14], [14, 16]].map(String) : [[24, 26], [26, 28], [11, 13], [13, 15]].map(String));
  for (const [a, b] of bones) { g.strokeStyle = hot.has(String([a, b])) ? "#C8F031" : "rgba(242,245,243,.85)"; g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
  g.fillStyle = "#C8F031"; for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { g.beginPath(); g.arc(P[i].x, P[i].y, g.lineWidth * 1.3, 0, 7); g.fill(); }
  return c.toDataURL("image/jpeg", 0.85);
}

export function preload() { getLandmarker().catch(() => {}); }
window.Analyse = { analyse, preload };
