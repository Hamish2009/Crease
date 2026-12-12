// "Who do you play like?" Matches a clip's numbers to a well-known playing style.
// The targets are Crease's own picture of each style, not measurements of the real players.
(() => {
  // keys: rel = release height (share of height), knee = front knee at landing (deg), brace = knee bend after landing (deg),
  // trunk = lean at release (deg), runup = run-up speed (km/h, optional)
  const PACE = [
    { name: "Pat Cummins", arm: "right", style: "Tall and upright", t: { rel: 1.16, knee: 165, brace: 6, trunk: 22, runup: 20 },
      what: "Known for a tall, upright action with a firm front leg and a high release. It repeats ball after ball, which is why it's so accurate at pace.",
      drills: [["Wall brace drill", "Walk in, plant your front foot on a line and freeze in your release position for 2 seconds with the front leg firm.", "3 × 8", "nets"],
               ["Tall-release towel", "Hold a towel like a ball and go through your action, snapping it as high above your head as you can.", "2 × 10", "nets"],
               ["Single-leg RDL", "Slow and controlled, on your front leg. Builds the strength to stay braced.", "3 × 8 each leg", "gym"]] },
    { name: "Josh Hazlewood", arm: "right", style: "Smooth rhythm", t: { rel: 1.14, knee: 162, brace: 8, trunk: 18, runup: 18 },
      what: "Known for a smooth, unhurried run-up and a high, repeatable release. Hits the same length again and again.",
      drills: [["Rhythm run-ups", "Mark your run-up and bowl at 80% with the same rhythm every ball. Count your strides out loud.", "2 × 6 balls", "nets"],
               ["Target bowling", "Put a marker on a good length outside off and try to hit it six times in a row.", "3 × 6 balls", "nets"],
               ["Plank with reach", "Plank, then reach one arm forward without your hips twisting.", "3 × 30 s", "gym"]] },
    { name: "Mitchell Starc", arm: "left", style: "Tall left-armer", t: { rel: 1.15, knee: 160, brace: 10, trunk: 32, runup: 22 },
      what: "Known for a long, fast run-up, long levers and a high release that gets the ball swinging and bouncing.",
      drills: [["Run-up build", "Start slow and build smoothly so your fastest strides are the last three into the crease.", "6 balls", "nets"],
               ["Front-leg block", "From 3 steps, land on a long, straight front leg and stop over it, like hitting a wall.", "3 short + 6 full balls", "nets"],
               ["Med ball side throws", "Side-on to a wall, turn hips then shoulders and throw hard.", "3 × 6 each side", "gym"]] },
    { name: "Shaheen Afridi", arm: "left", style: "Tall swing bowler", t: { rel: 1.13, knee: 162, brace: 9, trunk: 26, runup: 21 },
      what: "Known for a tall left-arm action and swinging the new ball back into right-handers.",
      drills: [["Seam-up wrist", "Bowl with the seam pointing straight to slip. Wrist behind the ball.", "2 × 6 balls", "nets"],
               ["Front-leg block", "From 3 steps, land on a long, straight front leg and stop over it.", "3 short + 6 full balls", "nets"],
               ["Broad jumps", "Jump forward as far as you can, land softly, reset.", "3 × 5", "gym"]] },
    { name: "Jasprit Bumrah", arm: "right", style: "Short run, fast arm", t: { rel: 1.08, knee: 170, brace: 3, trunk: 38, runup: 13 },
      what: "Known for a short run-up, a very straight front leg and a lightning-fast arm. Proves you don't need a long run to bowl fast.",
      drills: [["Short run-up power", "Bowl off 5 steps but at full effort. Speed comes from a firm front leg and fast arm.", "2 × 6 balls", "nets"],
               ["Towel whips", "Go through your action with a towel and make it snap at the front. Fast arm, relaxed grip.", "2 × 10", "nets"],
               ["Single-leg hops", "Hop on your front leg, stick the landing, knee firm.", "3 × 6 each leg", "gym"]] },
    { name: "Dale Steyn", arm: "right", style: "Explosive and skiddy", t: { rel: 1.07, knee: 158, brace: 10, trunk: 30, runup: 24 },
      what: "Known for an explosive, aggressive run-up and a skiddy ball that hurries batters. Huge energy through the crease.",
      drills: [["Run-up build", "Build speed so the last three strides are your fastest.", "6 balls", "nets"],
               ["Bound into the crease", "Practise a strong, balanced jump into your delivery stride and land on line.", "2 × 6", "nets"],
               ["Sprint starts", "Sprint 20 m flat out from a standing start.", "6 × 20 m", "gym"]] },
    { name: "Ellyse Perry", arm: "right", style: "Strong all-round action", t: { rel: 1.12, knee: 160, brace: 9, trunk: 24, runup: 18 },
      what: "Known for a strong, balanced action, a good run-up and hitting the pitch hard. A great model for all-rounders.",
      drills: [["Rhythm run-ups", "Same rhythm every ball at 80%. Count your strides.", "2 × 6 balls", "nets"],
               ["Hit the deck", "Aim to hit a marker on a good length hard, chest driving through.", "2 × 6 balls", "nets"],
               ["Goblet squat", "Chest up, sit between your heels.", "3 × 8", "gym"]] },
    { name: "Lasith Malinga", arm: "right", style: "Round-arm slinger", t: { rel: 0.98, knee: 160, brace: 10, trunk: 45, runup: 20 },
      what: "Famous for a low, round-arm sling and deadly yorkers. A one-off action. If you sling it, focus on accuracy, not copying the action.",
      drills: [["Yorker practice", "Put a shoe at the base of the stumps and aim at it.", "3 × 6 balls", "nets"],
               ["Seam-up wrist", "Wrist behind the ball so it doesn't spray.", "2 × 6 balls", "nets"],
               ["Side plank", "Straight line, head to heels. Protects your side for slinging.", "3 × 30 s each side", "gym"]] },
  ];
  const SPIN = [
    { name: "Nathan Lyon", arm: "right", style: "High, upright off-spin", t: { rel: 1.12, knee: 155, brace: 10, trunk: 15 },
      what: "Known for an upright action, a high release and lots of over-spin, which gets bounce and dip.",
      drills: [["Over the top", "Bowl with your arm brushing your ear. Get the ball to dip and kick.", "2 × 6 balls", "nets"],
               ["Pivot and spin", "Stand on your front foot and practise spinning hard over a braced leg.", "3 × 10", "nets"],
               ["Plank", "Squeeze glutes, don't sag.", "3 × 30 s", "gym"]] },
    { name: "Rashid Khan", arm: "right", style: "Quick-armed wrist spin", t: { rel: 1.02, knee: 150, brace: 14, trunk: 25 },
      what: "Known for a fast arm and quick, flat wrist-spin that's hard to pick and hard to hit.",
      drills: [["Quick-arm spin", "Bowl at a quicker pace while still ripping the ball. Arm speed is your weapon.", "2 × 6 balls", "nets"],
               ["Wrist flicks", "Flick a ball from hand to hand, spinning it as hard as you can.", "3 × 20", "nets"],
               ["Med ball side throws", "Turn hips then shoulders, throw hard.", "3 × 6 each side", "gym"]] },
    { name: "Ravindra Jadeja", arm: "left", style: "Quick, accurate left-arm spin", t: { rel: 1.05, knee: 152, brace: 12, trunk: 18 },
      what: "Known for a short, quick run-up and relentless accuracy, ball after ball on the stumps.",
      drills: [["Six in a row", "Aim at a marker on off stump. Can you hit it six balls in a row?", "3 × 6 balls", "nets"],
               ["Quick-arm spin", "Bowl a touch quicker with the same spin.", "2 × 6 balls", "nets"],
               ["Lateral shuffle", "Low and quick, like moving in the field.", "3 × 20 s", "gym"]] },
  ];
  // batting: bob = head movement (share of height), over = head over front knee (gap), knee = front knee (deg), stride (share of height), lift (share of height)
  const BAT = [
    { name: "Steve Smith", style: "Still head, plays late", t: { bob: 0.03, over: 0.05, knee: 160, stride: 0.28, lift: 0.22 },
      what: "Known for lots of movement before the ball, then a dead-still head and playing the ball very late.",
      drills: [["Head-still throwdowns", "Partner watches your head. Keep it still as you hit. Freeze at contact.", "3 × 10 balls", "nets"],
               ["Late-play drill", "Let the ball come right under your eyes before you hit it.", "2 × 12 balls", "nets"],
               ["Single-leg balance", "Stand on your front leg in your stance for 30 seconds.", "3 × 30 s each leg", "gym"]] },
    { name: "Virat Kohli", style: "Strong front-foot driver", t: { bob: 0.04, over: 0.04, knee: 150, stride: 0.42, lift: 0.28 },
      what: "Known for a big, balanced stride, head over the ball and powerful driving through the off side.",
      drills: [["Cone drive drill", "Drive throwdowns between two cones at mid-off and cover. Head over the front knee.", "3 × 10 balls", "nets"],
               ["Big stride", "Mark a spot a full stride out and step to it every ball.", "2 × 12 balls", "nets"],
               ["Split squat", "Back foot on a bench, front shin vertical.", "3 × 8 each leg", "gym"]] },
    { name: "Joe Root", style: "Soft hands, compact", t: { bob: 0.04, over: 0.06, knee: 158, stride: 0.3, lift: 0.18 },
      what: "Known for a compact, efficient technique, soft hands and working the ball into gaps.",
      drills: [["Soft-hands drill", "Let the ball hit the bat and drop at your feet. Loose bottom hand.", "3 × 10 balls", "nets"],
               ["Gap finding", "Place two cones as a gap. Try to run the ball through it.", "2 × 12 balls", "nets"],
               ["Plank", "Squeeze glutes, don't sag.", "3 × 30 s", "gym"]] },
    { name: "Travis Head", style: "High backlift, attacking", t: { bob: 0.06, over: 0.08, knee: 160, stride: 0.32, lift: 0.36 },
      what: "Known for a high backlift and a fast, attacking game, punishing anything short or wide.",
      drills: [["High backlift swings", "Shadow bat with a high backlift and a full swing. Balance at the finish.", "3 × 10", "nets"],
               ["Cut and pull", "Throwdowns short and wide. Pick length early and commit.", "2 × 12 balls", "nets"],
               ["Med ball side throws", "Turn hips then shoulders, throw hard.", "3 × 6 each side", "gym"]] },
    { name: "Beth Mooney", style: "Calm and consistent", t: { bob: 0.035, over: 0.06, knee: 160, stride: 0.3, lift: 0.2 },
      what: "Known for a calm, simple technique and building innings, scoring all around the ground.",
      drills: [["All-around throwdowns", "Partner feeds to different lines. Hit each one into a different part of the ground.", "3 × 10 balls", "nets"],
               ["Head-still throwdowns", "Keep your head still and freeze at contact.", "2 × 10 balls", "nets"],
               ["Lateral shuffle", "Low and quick, like moving your feet to the ball.", "3 × 20 s", "gym"]] },
  ];
  const sc = { rel: 0.06, knee: 8, brace: 6, trunk: 10, runup: 5, bob: 0.02, over: 0.04, stride: 0.07, lift: 0.08 }; // how much each difference counts
  function match(kind, raw, opts = {}, extra = {}) {
    if (!raw) return null;
    const me = kind === "bat" ? { bob: raw.bob, over: raw.headOver, knee: raw.knee, stride: raw.stride, lift: raw.lift }
      : { rel: raw.relRatio, knee: raw.kneeFfc, brace: raw.collapse, trunk: raw.trunk, runup: extra.runup };
    let pool = kind === "bat" ? BAT : opts.style === "spin" ? SPIN : PACE;
    if (kind !== "bat") { const same = pool.filter((p) => p.arm === (opts.arm === "left" ? "left" : "right")); if (same.length) pool = same; }
    const scored = pool.map((p) => {
      let d = 0, n = 0; const gaps = [];
      for (const [k, target] of Object.entries(p.t)) {
        const v = me[k]; if (v === null || v === undefined || isNaN(v)) continue;
        const z = (v - target) / sc[k]; d += z * z; n++; gaps.push({ k, v, target, z });
      }
      return { p, d: n ? Math.sqrt(d / n) : 99, gaps };
    }).sort((a, b) => a.d - b.d);
    const best = scored[0]; if (!best || best.d === 99) return null;
    const similarity = Math.max(35, Math.min(97, Math.round(100 - best.d * 18)));
    // the two biggest gaps are what to work on to move towards that style
    const label = { rel: "Release height", knee: "Front knee", brace: "Front-leg brace", trunk: "Side lean", runup: "Run-up speed", bob: "Head movement", over: "Head over front knee", stride: "Stride", lift: "Backlift" };
    const fmt = (k, v) => (k === "rel" || k === "stride" || k === "lift" ? Math.round(v * 100) + "% of height" : k === "bob" || k === "over" ? Math.round(v * 100) + "%" : k === "runup" ? Math.round(v) + " km/h" : Math.round(v) + "°");
    const work = best.gaps.filter((g) => Math.abs(g.z) > 1).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 2)
      .map((g) => ({ k: label[g.k], you: fmt(g.k, g.v), style: fmt(g.k, g.target) }));
    return { name: best.p.name, style: best.p.style, what: best.p.what, drills: best.p.drills, similarity, work, runnerUp: scored[1] ? scored[1].p.name : null };
  }
  window.PROS = { match };
})();
