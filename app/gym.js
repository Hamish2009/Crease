// Crease gym plans: three sessions a week per goal, built for cricketers.
// Each exercise: [name, sets, lowReps, highReps, unit, cue]. unit: "reps", "reps/side", "secs", "secs/side", "mins" or "metres".
// Progression ("double progression"): add reps until every set hits the top of the range, then add a little weight and start again at the bottom.
window.GYM = (() => {
  const PLANS = {
    faster: {
      name: "Bowl faster", color: "#FF7A59",
      blurb: "Leg drive, a strong front-leg brace and fast hips. Plus the work that keeps quicks on the park.",
      workouts: {
        A: ["Power legs", [
          ["Goblet squat", 3, 8, 12, "reps", "Chest up, sit between your heels, drive up hard."],
          ["Dumbbell Romanian deadlift", 3, 8, 12, "reps", "Soft knees, push hips back, flat back."],
          ["Med-ball rotational throw", 3, 5, 8, "reps/side", "Throw into a wall from your back hip, like your bowling action."],
          ["Single-leg glute bridge", 3, 10, 15, "reps/side", "Squeeze at the top for a second."],
          ["Side plank", 3, 20, 40, "secs/side", "Straight line from head to heels."]]],
        B: ["Upper body and pop", [
          ["Drop landing (front-leg brace)", 3, 4, 6, "reps/side", "Step off a low box, land on one leg with a firm knee and freeze. Trains your front-leg brace."],
          ["Squat jump", 3, 4, 6, "reps", "Land softly and quietly. Quality over quantity."],
          ["Reverse lunge", 3, 8, 12, "reps/side", "Step back, back knee nearly touches, drive through the front heel."],
          ["Push-up", 3, 8, 15, "reps", "Body in one line. Go to your knees if form breaks."],
          ["One-arm dumbbell row", 3, 8, 12, "reps/side", "Pull the elbow to your hip, don't twist."],
          ["Pallof press", 3, 10, 12, "reps/side", "Band at chest height, press out and resist the twist."]]],
        C: ["Bowler armour", [
          ["Copenhagen plank (knee)", 3, 15, 30, "secs/side", "Top knee on a bench, lift your hips. Protects the groin."],
          ["Single-leg calf raise", 3, 10, 15, "reps/side", "Slow down, pause at the top."],
          ["Assisted Nordic curl", 3, 4, 6, "reps", "Partner holds your ankles, lower as slowly as you can."],
          ["Band external rotation", 3, 12, 15, "reps/side", "Elbow tucked at your side. Shoulder health for bowlers."],
          ["Dead bug", 3, 8, 12, "reps/side", "Lower back pressed into the floor the whole time."]]]
      }
    },
    sixes: {
      name: "Hit sixes", color: "#C8F031",
      blurb: "Rotational power, grip and a strong base so the ball goes further.",
      workouts: {
        A: ["Rotate and drive", [
          ["Goblet squat", 3, 8, 12, "reps", "Chest up, drive up fast."],
          ["Med-ball rotational throw", 3, 5, 8, "reps/side", "Load the back hip, throw through like a pull shot."],
          ["Push-up", 3, 8, 15, "reps", "Body in one line."],
          ["One-arm dumbbell row", 3, 8, 12, "reps/side", "Elbow to hip."],
          ["Pallof press", 3, 10, 12, "reps/side", "Resist the twist."]]],
        B: ["Base and grip", [
          ["Dumbbell Romanian deadlift", 3, 8, 12, "reps", "Hips back, flat back."],
          ["Lateral lunge", 3, 8, 10, "reps/side", "Sit into the hip, keep the other leg straight."],
          ["Med-ball slam", 3, 6, 10, "reps", "Reach tall, slam hard, hinge to pick it up."],
          ["Half-kneeling band chop", 3, 10, 12, "reps/side", "High to low, turn through your trunk."],
          ["Farmer carry", 3, 20, 40, "metres", "Heavy dumbbells, walk tall, tight grip."]]],
        C: ["Explosive", [
          ["Broad jump", 3, 3, 5, "reps", "Swing the arms, land and stick it."],
          ["Split squat", 3, 8, 12, "reps/side", "Front knee tracks over toes."],
          ["Band pull-apart", 3, 12, 20, "reps", "Squeeze the shoulder blades together."],
          ["Plank", 3, 30, 45, "secs", "Squeeze glutes, don't sag."],
          ["Dead hang", 3, 20, 40, "secs", "Hang from a bar. Stronger grip for bat control."]]]
      }
    },
    durable: {
      name: "Injury-proof", color: "#6EA8FF",
      blurb: "For every player. Strong hamstrings, groin, calves, shoulders and trunk, the areas cricketers hurt most.",
      workouts: {
        A: ["Lower body armour", [
          ["Assisted Nordic curl", 3, 4, 6, "reps", "Lower slowly, catch yourself with your hands."],
          ["Copenhagen plank (knee)", 3, 15, 30, "secs/side", "Hips up, straight line."],
          ["Single-leg calf raise", 3, 10, 15, "reps/side", "Full range, slow down."],
          ["Single-leg glute bridge", 3, 10, 15, "reps/side", "Squeeze at the top."],
          ["Side plank", 3, 20, 40, "secs/side", "Stack your hips."]]],
        B: ["Shoulders and trunk", [
          ["Band external rotation", 3, 12, 15, "reps/side", "Elbow tucked in."],
          ["Band pull-apart", 3, 12, 20, "reps", "Shoulder blades back and down."],
          ["Push-up", 3, 8, 15, "reps", "Body in one line."],
          ["Dead bug", 3, 8, 12, "reps/side", "Back flat to the floor."],
          ["Bird dog", 3, 8, 12, "reps/side", "Opposite arm and leg, don't rock."]]],
        C: ["Move well", [
          ["Goblet squat", 3, 8, 12, "reps", "Slow on the way down."],
          ["Reverse lunge", 3, 8, 12, "reps/side", "Control the step back."],
          ["Lateral lunge", 3, 8, 10, "reps/side", "Sit into the hip."],
          ["Pallof press", 3, 10, 12, "reps/side", "Resist the twist."],
          ["Farmer carry", 3, 20, 40, "metres", "Walk tall."]]]
      }
    }
  };
  PLANS.fitness = {
    name: "Fitness", color: "#F5C451",
    blurb: "Running between wickets, repeat sprints and an engine that lasts all day in the field. No gym needed, just a bit of grass.",
    workouts: {
      A: ["Speed between wickets", [
        ["Sprint starts (20 m)", 4, 4, 6, "reps", "From a batting stance, explode out. Walk back to rest."],
        ["Run a three (three 20 m lengths)", 3, 2, 4, "reps", "Turn low and fast, bat hand reaching for the crease. Rest 1 minute."],
        ["Lateral shuffle", 3, 15, 30, "secs", "Low and quick, like moving in the field. Don't cross your feet."],
        ["A-skips", 3, 20, 30, "metres", "Knee up, quick foot strike under your hip."],
        ["Plank", 3, 30, 45, "secs", "Squeeze glutes, don't sag."]]],
      B: ["Repeat sprints", [
        ["30 m sprints", 2, 5, 8, "reps", "Flat out, walk back slowly as your rest."],
        ["Field and throw shuttles", 3, 4, 6, "reps", "Sprint 15 m, pick up, turn and pretend to throw. Jog back."],
        ["Burpees", 3, 6, 10, "reps", "Steady rhythm, land softly."],
        ["Mountain climbers", 3, 20, 40, "secs", "Hips low, knees drive fast."]]],
      C: ["Engine", [
        ["Tempo runs (100 m)", 1, 6, 10, "reps", "Run 100 m at about 70%, walk 50 m, go again."],
        ["Skipping (rope or pretend)", 3, 60, 120, "secs", "Light on your toes. Good for footwork too."],
        ["Bear crawl", 3, 10, 20, "metres", "Knees just off the ground, back flat."],
        ["Side plank", 3, 20, 40, "secs/side", "Straight line from head to heels."]]]
    }
  };
  // Aerobic: long, steady work at a pace where you can still talk. Builds the engine for long days in the field and bowling spells.
  PLANS.aero = {
    name: "Aerobic", color: "#4FD1C5",
    blurb: "Steady, longer work at a pace where you can still talk. Builds the engine for a full day in the field and long spells, and helps you recover between sprints.",
    workouts: {
      A: ["Steady run", [
        ["Easy run (talking pace)", 1, 15, 30, "mins", "You should be able to talk in full sentences. If you can't, slow down."],
        ["Strides (80 m)", 1, 4, 6, "reps", "Smooth and relaxed at about 80%, walk back."],
        ["Single-leg calf raise", 2, 10, 15, "reps/side", "Strong calves for lots of running."]]],
      B: ["Mixed cardio", [
        ["Bike, swim or brisk walk", 1, 20, 40, "mins", "Anything that keeps you moving at an easy pace. Gives your legs a break from running."],
        ["Skipping (rope or pretend)", 3, 60, 120, "secs", "Light on your toes."],
        ["Dead bug", 2, 8, 12, "reps/side", "Lower back pressed into the floor."]]],
      C: ["Long intervals", [
        ["4-minute runs, 2 minutes walk", 1, 3, 5, "reps", "Comfortably hard, about 7 out of 10. Same pace every rep."],
        ["Tempo runs (100 m)", 1, 4, 6, "reps", "About 70%, walk 50 m between."],
        ["Side plank", 2, 20, 40, "secs/side", "Straight line from head to heels."]]]
    }
  };
  // Anaerobic: short, flat-out efforts with full rest. Builds sprint speed and the ability to repeat it.
  PLANS.ana = {
    name: "Anaerobic", color: "#E05AA8",
    blurb: "Short, flat-out efforts with rest in between. Builds the speed for quick singles, chasing to the rope and fast bowling, and the ability to do it again and again.",
    workouts: {
      A: ["Flat-out sprints", [
        ["10 m acceleration", 4, 4, 6, "reps", "Explode from a batting or fielding stance. Full rest, about 45 seconds."],
        ["40 m sprints", 1, 4, 6, "reps", "Flat out. Walk back and rest 1 to 2 minutes so every rep is fast."],
        ["Squat jump", 3, 4, 6, "reps", "Land softly, jump again."]]],
      B: ["Repeat efforts", [
        ["Shuttle 5-10-5", 4, 3, 5, "reps", "Low turns, touch the line. Rest 30 seconds between, 2 minutes between sets."],
        ["Hill or stair sprints (10 seconds)", 1, 6, 10, "reps", "Drive your knees. Walk down as your rest."],
        ["Burpees", 3, 6, 10, "reps", "Fast but controlled."]]],
      C: ["Bowler's spell", [
        ["Run-up sprints (full run-up length)", 1, 6, 12, "reps", "Run your run-up at match pace, like an over. Walk back as your rest."],
        ["30 seconds on, 30 seconds off", 1, 6, 10, "reps", "Hard running, high knees or a bike for 30 seconds, then rest 30."],
        ["Mountain climbers", 3, 20, 40, "secs", "Hips low, knees drive fast."]]]
    }
  };
  // Explosive power (Premium): jumps, throws and sprints, often paired with a strength move first ("contrast" training).
  // Low reps, full rest, every rep as fast as possible. Made for juniors: bodyweight and light loads, landing well comes first.
  PLANS.power = {
    name: "Explosive power", color: "#FF4D6D", premium: true,
    blurb: "Jump higher, throw harder, get off the mark faster. Short, sharp sets where every rep is flat out, with full rest between.",
    workouts: {
      A: ["Jump and sprint", [
        ["Goblet squat, then straight into squat jumps", 4, 4, 6, "reps", "Do the squats steady, then jump straight away. Same number of jumps. Rest 2 minutes."],
        ["Broad jump (stick the landing)", 4, 3, 5, "reps", "Swing your arms, jump far, land soft and hold it for 2 seconds."],
        ["10 m sprint from a lying start", 4, 3, 4, "reps", "Pop up and go. Walk back slowly, every rep flat out."],
        ["Dead bug", 2, 8, 12, "reps/side", "Lower back pressed into the floor."]]],
      B: ["Throw and push", [
        ["Push-up, then straight into a med-ball chest pass", 4, 4, 6, "reps", "Do the push-ups, stand up, then throw the ball into a wall as hard as you can."],
        ["Med-ball rotational throw", 4, 4, 6, "reps/side", "Load the back hip, whip the hips, then the arms. Like your bowling action."],
        ["Med-ball overhead slam", 3, 5, 8, "reps", "Reach tall, then slam it down with your whole body."],
        ["Band external rotation", 2, 12, 15, "reps/side", "Elbow tucked at your side. Shoulder armour."]]],
      C: ["Bounce and react", [
        ["Pogo hops", 3, 15, 20, "reps", "Stiff ankles, quick little bounces, spend as little time on the ground as you can."],
        ["Lateral bound (stick it)", 3, 4, 6, "reps/side", "Jump sideways off one leg, land on the other and hold it."],
        ["Single-leg hop and hold", 3, 3, 5, "reps/side", "Hop forward, land on the same leg, knee over toes."],
        ["Reaction sprint (partner points, you go)", 4, 3, 5, "reps", "React as fast as you can to a clap or point. 5 to 10 m."]]]
    }
  };
  // Flexibility finisher on every session: bowlers get tight in the hips, hamstrings, upper back and shoulders.
  const FLEX = {
    A: [["Kneeling hip flexor stretch", 2, 30, 45, "secs/side", "Flexibility: squeeze your back glute and lean forward gently. Bowlers get tight here."],
        ["Lying hamstring stretch (band or towel)", 2, 30, 45, "secs/side", "Flexibility: leg straight, pull gently. Breathe out and let it relax."]],
    B: [["Open book (thoracic rotation)", 2, 8, 10, "reps/side", "Flexibility: lie on your side, knees bent, rotate your top arm open and follow it with your eyes."],
        ["Thread the needle", 2, 30, 45, "secs/side", "Flexibility: opens the upper back and back of the shoulder. Keeps the bowling shoulder healthy."]],
    C: [["90/90 hip switches", 2, 6, 8, "reps/side", "Flexibility: sit tall, rotate both knees side to side. Hips open for a big front-leg brace."],
        ["Wall calf and ankle stretch", 2, 30, 45, "secs/side", "Flexibility: knee towards the wall, heel down. Helps shins and landing."]],
  };
  for (const p of Object.values(PLANS)) for (const [k, w] of Object.entries(p.workouts || {})) {
    const add = (FLEX[k] || FLEX.A).filter((f) => !w[1].some((ex) => ex[0] === f[0]));
    w[1].push(...add);
  }
  // The primer: a short, sharp session the day before a game. Wakes the body up without making you tired.
  PLANS.primer = {
    name: "Elite game primer", color: "#FFD23F", hidden: true,
    blurb: "What the pros do the day before a game: loosen up, switch the fast muscles on, then stop while you feel electric. 20 minutes.",
    workouts: {
      P: ["Elite game primer", [
        ["World's greatest stretch", 1, 4, 5, "reps/side", "1. FLEXIBILITY. Lunge, elbow to the instep, then rotate and reach to the sky. Opens hips, hamstrings and upper back."],
        ["Kneeling hip flexor stretch", 1, 30, 30, "secs/side", "Squeeze your back glute and lean forward gently. Bowlers get tight here."],
        ["Open book (upper-back rotation)", 1, 8, 8, "reps/side", "Lie on your side, knees bent, open your top arm all the way over. Frees up your bowling action."],
        ["90/90 hip switches", 1, 6, 8, "reps/side", "Sit with both knees bent at 90 degrees, then rotate both knees to the other side. Tall chest. Unlocks the hips for your delivery stride."],
        ["Ankle rocks (knee to wall)", 1, 10, 10, "reps/side", "Foot a hand-width from a wall, drive the knee forward over the toes, heel down. Stiff ankles leak pace."],
        ["Adductor rock-backs", 1, 8, 8, "reps/side", "On hands and knees, one leg straight out to the side, rock your hips back slowly. Protects the groin."],
        ["Leg swings, front and side", 1, 10, 10, "reps/side", "Loose and easy, a little higher each swing."],
        ["Pogo hops", 2, 10, 10, "reps", "2. SWITCH ON. Light and bouncy, like the ground is hot."],
        ["Squat jump", 2, 3, 3, "reps", "3. POWER. Three perfect jumps. Full reset between. Stop while they're still explosive."],
        ["Med-ball rotational throw", 2, 3, 3, "reps/side", "Snappy and crisp. Quality only."],
        ["Flying 10 m sprints at 90%", 1, 3, 3, "reps", "4. SPEED. Build up over 10 m, then fly through 10 m. Fast but relaxed. Full walk back."],
        ["Calm finish: 5 slow breaths", 1, 5, 5, "reps", "5. LOCK IN. Breathe in for 4, out for 6. Picture your first ball tomorrow."]]]
    }
  };
  // Plan the week: game day, the primer the day before, recovery after, and gym days spread out between.
  function weekPlan(perWeek, phase, gameDay, trainDays = [], skills = 0) { // days 0 = Monday .. 6 = Sunday
    const games = gameDay !== null && (phase === "pre" || phase === "comp"), days = Array.from({ length: 7 }, () => ({ kind: "rest" }));
    const g = ((gameDay % 7) + 7) % 7;
    for (const d of trainDays) if (d >= 0 && d <= 6) days[d] = { kind: "train" };
    if (games) { days[g] = { kind: "game" }; days[(g + 6) % 7] = { kind: "primer" }; if (phase === "comp") days[(g + 1) % 7] = { kind: "recover" }; }
    const dist = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 7 - d); };
    const taken = games ? [g] : [], out = [];
    // Gym goes on rest days first, spread out. Only if there aren't enough does it double up with team training.
    const pick = (pool) => {
      while (out.length < perWeek && pool.length) {
        let best = pool[0], bs = -1;
        for (const i of pool) { const all = taken.concat(out), s = all.length ? Math.min(...all.map((j) => dist(i, j))) : 7 - i; if (s > bs) { bs = s; best = i; } }
        out.push(best); pool.splice(pool.indexOf(best), 1);
      }
    };
    pick(days.map((d, i) => (d.kind === "rest" ? i : -1)).filter((i) => i >= 0));
    pick(days.map((d, i) => (d.kind === "train" ? i : -1)).filter((i) => i >= 0));
    for (const i of out) days[i] = { kind: days[i].kind === "train" ? "double" : "gym" };
    // A skills day (bowling or batting) gets its own day, never the day after a gym session if it can help it,
    // so quicks don't bowl hard on heavy legs. Always leaves at least one full rest day.
    if (skills && phase !== "trans") {
      const free = days.map((d, i) => (d.kind === "rest" ? i : -1)).filter((i) => i >= 0);
      if (free.length > 1) {
        const afterGym = (i) => ["gym", "double"].includes(days[(i + 6) % 7].kind);
        const best = free.find((i) => !afterGym(i) && !(games && (i === (g + 6) % 7))) ?? free.find((i) => !afterGym(i)) ?? free[0];
        days[best] = { kind: "skills" }; taken.push(best);
      }
    }
    // Conditioning: running keeps bowlers match-fit; off-feet (bike or swim) builds fitness without pounding backs and shins.
    const nC = { prep: 2, pre: 2, comp: 1, trans: 1 }[phase] || 1, cs = [];
    const freeC = days.map((d, i) => (d.kind === "rest" ? i : -1)).filter((i) => i >= 0);
    while (cs.length < nC && freeC.length > 1) { // always leave at least one full rest day
      let best = freeC[0], bs = -1;
      for (const i of freeC) { const all = taken.concat(out, cs), s = all.length ? Math.min(...all.map((j) => dist(i, j))) : 7 - i; if (s > bs) { bs = s; best = i; } }
      cs.push(best); freeC.splice(freeC.indexOf(best), 1);
    }
    cs.sort((a, b) => a - b).forEach((i, k) => (days[i] = { kind: phase === "trans" || k % 2 === 1 ? "offfeet" : "run" }));
    // A packed week: the day after the game becomes an easy bike or swim (great for recovery anyway).
    if (cs.length < nC && games && phase === "comp") days[(g + 1) % 7] = { kind: "offfeet" };
    return days;
  }
  // Conditioning sessions by phase.
  const COND = {
    run: {
      prep: ["Aerobic base run", ["20 to 25 minutes easy running (you can still talk)", "Then 6 × 100 m strides at 80%, walk back", "Grass or a track, not concrete if you can"]],
      pre: ["Repeat sprints", ["Warm up 10 minutes", "3 sets of 6 × 22 m (one pitch length) at full pace, 20 seconds rest between", "3 minutes rest between sets. This is what a long spell feels like"]],
      comp: ["Match-fit top-up", ["Warm up 5 minutes", "6 × 40 m at 90%, full walk back", "Keep it short. You want to feel fast, not tired"]],
      trans: ["Easy run", ["15 to 20 minutes easy, or skip it and play another sport"]]
    },
    offfeet: {
      prep: ["Bike or swim intervals", ["Bike, swim or rower: 5 minutes easy", "8 × 1 minute hard, 1 minute easy", "5 minutes easy to finish. Big fitness, no pounding on your back or shins"]],
      pre: ["Off-feet power intervals", ["Bike or rower: 5 minutes easy", "10 × 30 seconds flat out, 30 seconds easy", "Saves your legs for bowling while you get fitter"]],
      comp: ["Recovery spin or swim", ["20 minutes easy on the bike or in the pool", "Should feel like it loosened you up, not worked you"]],
      trans: ["Other sports", ["30 to 40 minutes of anything fun: swim, surf, bike, footy, tennis", "Move, but give cricket muscles a break"]]
    }
  };
  // Season phases (periodisation). Each one changes how much you do, not what you do.
  const PHASES = {
    prep: { name: "Off-season", short: "Off-season", color: "#6EA8FF", when: "3+ months before the season",
      blurb: "Build your base. Full sets, push the reps up week by week and get strong.", perWeek: 3,
      tip: "This is where you get fitter and stronger. Go up in reps or weight most weeks." },
    pre: { name: "Pre-season", short: "Pre-season", color: "#F5C451", when: "The 6 to 8 weeks before the season",
      blurb: "Turn strength into speed. Fewer reps, every one fast and powerful.", perWeek: 3,
      tip: "Lower reps, full rest, move fast. Quality beats tiredness now." },
    comp: { name: "In season", short: "In season", color: "#46D17A", when: "During the season",
      blurb: "Keep what you built. One less set, and stay fresh for games.", perWeek: 2,
      tip: "Stop a couple of reps before you're spent. No gym the day before a game." },
    trans: { name: "Season break", short: "Break", color: "#B48CFF", when: "Straight after the season, 2 to 4 weeks",
      blurb: "Rest and recharge. Light sessions, play other sports and let niggles heal.", perWeek: 1,
      tip: "Keep it light and fun. You'll come back fresher for the next off-season." }
  };
  function adjust(ex, phase) { // returns the exercise as it should be done in this phase
    const [n, sets, lo, hi, unit, cue] = ex;
    if (phase === "pre" && !unit.startsWith("mins")) return [n, sets, lo, Math.max(lo, Math.round((lo + hi) / 2)), unit, cue];
    if (phase === "comp") return [n, Math.max(1, sets - 1), lo, hi, unit, cue];
    if (phase === "trans") return [n, Math.min(sets, 2), lo, Math.max(lo, Math.round((lo + hi) / 2)), unit, cue];
    return ex;
  }
  // Rest between sets, the way strength coaches set it: full rest for anything fast, so every rep stays fast;
  // 90 s for the big lifts; short rest for core, carries and small "armour" work.
  const FAST = /jump|throw|slam|sprint|bound|hop|pogo|landing|broad|start|clean|snatch|med-ball|med ball/i;
  const BIG = /squat|deadlift|lunge|step-up|hip thrust|row|push-up|press|pull-up|chin-up|nordic|bench|split|trap bar|carry/i;
  function restFor(ex, phase) {
    const [n, , , , unit, cue] = ex;
    if (unit.startsWith("mins") || /^Flexibility|stretch|breath/i.test((cue || "") + " " + n)) return 0;
    if (FAST.test(n)) return phase === "pre" ? 150 : 120;
    if (BIG.test(n)) return phase === "comp" ? 75 : 90;
    return 45;
  }
  const restLabel = (s) => (s >= 120 ? `${Math.round(s / 30) / 2} min` : `${s} s`).replace(".5 min", "½ min");
  // RAMP warm-up (raise, activate, mobilise, potentiate): about 5 minutes before every session.
  const WARMUP = ["2 min easy jog, skips or bike to get warm", "World's greatest stretch: 3 each side", "Glute bridge × 10 and band walks × 10 each way", "Leg swings × 10 each way, arm circles × 10", "3 fast build-ups: pogo hops × 10 or 2 easy jumps"];
  const isTime = (u) => u.startsWith("secs") || u.startsWith("mins");
  const isDist = (u) => u === "metres";
  const unitShort = (u) => (u.startsWith("mins") ? "min" : isTime(u) ? "s" : isDist(u) ? "m" : "reps") + (u.endsWith("/side") ? " each side" : "");

  // What to aim for today, based on the last time this exercise was done.
  function suggest(ex, last) {
    const [, sets, lo, hi, unit] = ex;
    if (!last || !last.reps || !last.reps.length) return { text: `Start easy: ${sets} × ${lo} ${unitShort(unit)}. Learn the movement first.`, target: lo };
    const reps = last.reps.map(Number).filter((n) => n > 0);
    const kg = Number(last.kg) || 0;
    const hitTop = reps.length >= sets && reps.every((r) => r >= hi);
    if (hitTop) {
      if (isTime(unit) || isDist(unit)) return { text: `You hit ${hi} every set. Make it harder: a harder version, or hold some weight.`, target: lo, up: true };
      return { text: kg > 0 ? `You hit ${hi} every set. Add a little weight (1 to 2.5 kg) and go back to ${lo}.` : `You hit ${hi} every set. Hold a light weight or slow the lowering down, and go back to ${lo}.`, target: lo, up: true };
    }
    const best = Math.min(hi, Math.max(...reps, 0) + 1);
    return { text: `Last time ${reps.join(", ")}${kg ? " at " + kg + " kg" : ""}. Beat it: aim for ${best} ${unitShort(unit)} a set.`, target: best };
  }
  // No gym? Swap anything that needs gym kit for a version you can do at home or at the park. Sets and reps stay the same.
  const HOME = {
    "Goblet squat": ["Bodyweight squat (3 seconds down)", "No weights: slow on the way down, drive up fast. Hold a full backpack to make it harder."],
    "Dumbbell Romanian deadlift": ["Single-leg Romanian deadlift", "Bodyweight or hold a backpack. Hips back, flat back, reach for the floor."],
    "Med-ball rotational throw": ["Rotational throw at a wall (footy or ball)", "No med-ball? Throw a footy or old ball hard into a wall from your back hip."],
    "One-arm dumbbell row": ["Backpack row", "Fill a backpack with books. Elbow to hip, don't twist."],
    "Pallof press": ["Plank shoulder taps", "No band? High plank, tap opposite shoulder, keep your hips still."],
    "Band external rotation": ["Side-lying external rotation (water bottle)", "Lie on your side, elbow tucked, rotate a full water bottle up slowly."],
    "Med-ball slam": ["Squat thrust", "Drop to a plank, jump your feet back in, stand up tall. Fast and sharp."],
    "Half-kneeling band chop": ["Half-kneeling woodchop (water bottle)", "Hold a water bottle in both hands, high to low across your body."],
    "Farmer carry": ["Suitcase carry (heavy backpack or bags)", "Carry something heavy in one hand, walk tall, don't lean. Swap hands."],
    "Band pull-apart": ["Prone Y-T-W raises", "Lie face down, lift your arms into a Y, T then W. Squeeze the shoulder blades."],
    "Dead hang": ["Towel wring and squeeze", "Wring a wet towel hard both ways, then squeeze a tennis ball."],
    "Assisted Nordic curl": ["Nordic curl (feet under the couch)", "Hook your heels under a couch or get someone to hold them. Lower slowly."],
    "Copenhagen plank (knee)": ["Copenhagen plank (knee on a chair)", "Top knee on a chair or couch, lift your hips."],
    "Push-up, then straight into a med-ball chest pass": ["Push-up, then straight into a clap push-up", "No med-ball? Normal push-up, then explode up off the floor."],
    "Med-ball overhead slam": ["Squat thrust to jump", "Drop, kick back, jump in, jump up. Fast."],
    "Goblet squat, then straight into squat jumps": ["Squat, then straight into squat jumps", "Slow bodyweight squat, then explode up. Land softly."],
  };
  const atHome = (ex) => { const h = HOME[ex[0]]; return h ? [h[0], ex[1], ex[2], ex[3], ex[4], h[1]] : ex; };
  const needsGym = (name) => !!HOME[name];
  // Sore spots (personalised plans): swap moves that load that area for gentler ones. Sets and reps stay the same.
  const GB = ["Glute bridge (explosive up)", "Drive your hips up fast, lower slowly."];
  const SORE = {
    back: { name: "Back", map: {
      "Dumbbell Romanian deadlift": ["Glute bridge", "Feet flat, squeeze your glutes, keep your ribs down."],
      "Med-ball rotational throw": ["Pallof press", "Resist the twist. Keep your back still and strong."],
      "Med-ball slam": ["Dead bug", "Lower back stays on the floor the whole time."],
      "Med-ball overhead slam": ["Dead bug", "Lower back stays on the floor the whole time."],
      "Burpees": ["Mountain climbers (slow)", "Hips level, no sagging."],
      "Half-kneeling band chop": ["Pallof press", "Resist the twist. Keep your back still."],
    } },
    shoulder: { name: "Shoulder", map: {
      "Push-up": ["Incline push-up (hands on a bench)", "Easier on the shoulder. Body in one line."],
      "Push-up, then straight into a med-ball chest pass": ["Incline push-up (hands on a bench)", "Easier on the shoulder. Body in one line."],
      "Med-ball slam": ["Squat jump", "Land softly and quietly."],
      "Med-ball overhead slam": ["Squat jump", "Land softly and quietly."],
      "Burpees": ["Fast step-ups", "Drive up tall, step down under control."],
      "Bear crawl": ["Dead bug", "Lower back stays on the floor."],
      "Mountain climbers": ["High knees", "Tall chest, quick feet."],
    } },
    knee: { name: "Knee", map: {
      "Squat jump": GB, "Broad jump": GB, "Broad jump (stick the landing)": GB, "Lateral bound (stick it)": GB, "Single-leg hop and hold": ["Single-leg balance", "Stand tall on one leg. Eyes closed to make it harder."],
      "Goblet squat": ["Box squat (sit to a bench)", "Sit back to the bench, stand up. Only go as low as feels fine."],
      "Goblet squat, then straight into squat jumps": ["Box squat (sit to a bench)", "Controlled down, stand up fast."],
      "Reverse lunge": ["Single-leg glute bridge", "Squeeze at the top for a second."], "Split squat": ["Single-leg glute bridge", "Squeeze at the top for a second."],
      "Lateral lunge": ["Side-lying leg raise", "Slow up, slow down."], "Pogo hops": ["Seated calf raise", "Full range, pause at the top."], "Burpees": ["Plank shoulder taps", "Hips still."],
    } },
    ankle: { name: "Ankle", map: {
      "Pogo hops": ["Seated calf raise", "Full range, pause at the top."], "Skipping (rope or pretend)": ["Easy bike", "Steady, no pain."],
      "Squat jump": GB, "Broad jump": GB, "Broad jump (stick the landing)": GB, "Lateral bound (stick it)": GB,
      "Single-leg hop and hold": ["Single-leg balance", "Stand tall on one leg. Eyes closed to make it harder."],
      "Lateral shuffle": ["Side-lying leg raise", "Slow up, slow down."], "A-skips": ["Tall marching", "Slow and tall, no bouncing."],
      "Sprint starts (20 m)": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."], "Run-up sprints (full run-up length)": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."],
      "Hill or stair sprints (10 seconds)": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."], "Flying 10 m sprints at 90%": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."],
      "Shuttle 5-10-5": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."], "Reaction sprint (partner points, you go)": ["Bike sprints (10 seconds)", "Hard for 10, easy to recover."],
      "Burpees": ["Plank shoulder taps", "Hips still."],
    } },
    hammy: { name: "Hamstring or groin", map: {
      "Assisted Nordic curl": ["Glute bridge", "Feet flat, squeeze your glutes."], "Dumbbell Romanian deadlift": ["Glute bridge", "Feet flat, squeeze your glutes."],
      "Copenhagen plank (knee)": ["Side plank", "Straight line from head to heels."], "Lateral lunge": ["Glute bridge", "Feet flat, squeeze your glutes."],
      "Sprint starts (20 m)": ["Strides at 70%", "Smooth and relaxed, nowhere near flat out."], "Flying 10 m sprints at 90%": ["Strides at 70%", "Smooth and relaxed."],
      "Run-up sprints (full run-up length)": ["Strides at 70%", "Smooth and relaxed."], "Hill or stair sprints (10 seconds)": ["Strides at 70%", "Smooth and relaxed."],
      "Reaction sprint (partner points, you go)": ["Strides at 70%", "Smooth and relaxed."], "Shuttle 5-10-5": ["Strides at 70%", "Smooth and relaxed."],
    } },
  };
  const easeSore = (ex, areas) => { for (const a of areas || []) { const m = SORE[a] && SORE[a].map[ex[0]]; if (m) return [m[0], ex[1], ex[2], ex[3], ex[4], m[1]]; } return ex; };
  const HOWTO = {"Goblet squat": ["Hold a dumbbell at your chest, feet shoulder-width.", "Sit down between your heels, chest up, knees out over toes.", "Go as low as you can with a flat back, then drive up through your whole foot."], "Dumbbell Romanian deadlift": ["Stand tall, dumbbells in front of your thighs, soft knees.", "Push your hips back and slide the weights down your legs. Back stays flat.", "Stop when you feel a big hamstring stretch, then squeeze your glutes to stand."], "Med-ball rotational throw": ["Stand side-on to a wall, ball at your back hip.", "Turn your back foot and hips first, then chest, then arms.", "Throw it hard into the wall, catch, reset. Both sides."], "Single-leg glute bridge": ["Lie on your back, one foot flat, other leg straight up.", "Push through the heel and lift your hips till your body's in a line.", "Squeeze for a second at the top, lower slowly. Hips stay level."], "Side plank": ["Lie on your side, elbow under your shoulder, feet stacked.", "Lift your hips so you're straight from head to heels.", "Hold still and breathe. Don't let your hips sag."], "Kneeling hip flexor stretch": ["Kneel on one knee, other foot in front.", "Squeeze the glute of the down leg and tuck your hips under.", "Lean forward a little till you feel it at the front of the hip. Hold, breathe."], "Lying hamstring stretch (band or towel)": ["Lie on your back, loop a band or towel round one foot.", "Keep the leg straight and pull it up gently.", "Stop at a strong stretch, not pain. Hold and breathe."], "Squat jump": ["Feet shoulder-width, sit into a quarter squat.", "Swing your arms and jump as high as you can.", "Land softly through your toes into the same squat. Reset each rep."], "Reverse lunge": ["Stand tall, step one foot back.", "Drop the back knee towards the floor, front shin stays upright.", "Push through the front heel to stand back up. Swap legs."], "Push-up": ["Hands just wider than shoulders, body in one straight line.", "Lower your chest to just off the floor, elbows at about 45 degrees.", "Push the floor away. Too hard? Do them with hands on a bench."], "One-arm dumbbell row": ["One hand and knee on a bench, back flat.", "Pull the dumbbell up to your hip, elbow close to your side.", "Lower it slowly all the way. Don't twist your body."], "Pallof press": ["Stand side-on to a band anchored at chest height, hands at your chest.", "Press your hands straight out in front.", "Don't let the band twist you. Hold 2 seconds, bring it back."], "Open book (thoracic rotation)": ["Lie on your side, knees bent up, arms straight out in front.", "Keep your knees down and open your top arm across to the other side.", "Follow your hand with your eyes, breathe out, come back slowly."], "Thread the needle": ["On hands and knees, hands under shoulders.", "Slide one arm under your body along the floor until that shoulder and the side of your head rest down.", "Breathe out and sink into it. Hold, then swap sides."], "Copenhagen plank (knee)": ["Side plank with your top knee resting on a bench.", "Lift your hips so your body's straight. Bottom leg can hang.", "Hold. Feel it on the inside of the top leg (groin)."], "Single-leg calf raise": ["Stand on one foot on a step, heel hanging off. Hold something for balance.", "Rise up as high as you can onto your toes.", "Lower slowly till your heel drops below the step."], "Assisted Nordic curl": ["Kneel on a mat, someone holds your ankles (or hook them under a couch).", "Keep your hips straight and lower your body forward as slowly as you can.", "Catch yourself with your hands, push back up. Go slow on the way down."], "Band external rotation": ["Band at elbow height, elbow tucked to your side, bent at 90 degrees.", "Rotate your forearm out, away from your belly.", "Elbow stays glued to your side. Slow back in."], "Dead bug": ["Lie on your back, arms up, knees bent at 90 degrees above your hips.", "Push your lower back into the floor.", "Lower one arm and the opposite leg slowly, then swap. Back never lifts."], "90/90 hip switches": ["Sit with both knees bent at 90 degrees, both to one side.", "Keep your feet on the floor and rotate your knees to the other side.", "Sit tall. Slow and controlled."], "Wall calf and ankle stretch": ["Hands on a wall, one foot back, heel down.", "Lean in till you feel the calf.", "Then bend the back knee a little to stretch lower down. Hold each."], "Lateral lunge": ["Feet wide, toes forward.", "Sit back into one hip, that knee bends, other leg stays straight.", "Push back to the middle. Chest up, heels down."], "Med-ball slam": ["Ball overhead, up on your toes.", "Slam it into the ground as hard as you can, hinging at the hips.", "Catch it on the bounce or pick it up with a flat back."], "Half-kneeling band chop": ["Kneel on one knee, band anchored high on the down-knee side.", "Pull the band down and across your body to the other hip.", "Keep your hips still and your chest tall. Control it back."], "Farmer carry": ["Pick up a heavy dumbbell in each hand.", "Stand tall, shoulders back, and walk slowly.", "Don't lean or let your shoulders round."], "Broad jump": ["Feet hip-width, swing your arms back and sit your hips back.", "Jump forward as far as you can.", "Land softly on both feet and hold it. Walk back, reset."], "Split squat": ["One foot forward, one back, like a big stride.", "Drop the back knee straight down towards the floor.", "Push through the front foot to come up. Do all reps, then swap."], "Band pull-apart": ["Hold a band in front of you at shoulder height, arms straight.", "Pull it apart till it touches your chest.", "Squeeze your shoulder blades, then slowly back in."], "Plank": ["Forearms on the floor, elbows under shoulders.", "Body straight from head to heels, squeeze glutes and stomach.", "Hold and breathe. Stop when your hips start dropping."], "Dead hang": ["Grab a bar with both hands, shoulder-width.", "Hang with straight arms, feet off the ground.", "Squeeze the bar hard and hold. No bar? Do towel wring and squeeze."], "Bird dog": ["On hands and knees, back flat.", "Reach one arm forward and the opposite leg back.", "Hold 2 seconds without wobbling, then swap."], "Sprint starts (20 m)": ["Start side-on or in a split stance.", "Drive hard for the first few steps, pushing the ground back.", "Stay low, then rise up by 10 m. Walk back, full rest."], "Run a three (three 20 m lengths)": ["Start at a line like you're running between wickets.", "Sprint 20 m, turn low and fast, sprint back, turn, sprint again.", "Turn on the outside foot, ground the bat-hand side. Full rest after."], "Lateral shuffle": ["Get low, feet wide, chest up.", "Shuffle sideways fast without crossing your feet.", "Stay low the whole time. Change direction on a line."], "A-skips": ["Skip forward, driving one knee up to hip height.", "Strike the ground under your hips with the other foot.", "Arms swing with your legs. Quick and tall."], "30 m sprints": ["Start from a standing split stance.", "Accelerate hard, then hold top speed.", "Walk back slowly. Full rest between each."], "Field and throw shuttles": ["Set a ball 15 m away.", "Sprint, pick it up cleanly, set your feet and throw at a target.", "Walk back to start. Quality over speed."], "Burpees": ["From standing, squat and put your hands down.", "Jump your feet back to a push-up position, then jump them back in.", "Stand up and jump. Keep moving."], "Mountain climbers": ["Start in a push-up position.", "Drive one knee to your chest, then swap fast.", "Hips stay level. Keep a fast rhythm."], "Tempo runs (100 m)": ["Run 100 m at about 70% pace, smooth and relaxed.", "Walk back to recover.", "You should be able to keep the same speed every rep."], "Skipping (rope or pretend)": ["Light on your toes, small jumps.", "Turn the rope with your wrists, not your arms.", "Keep a steady rhythm. No rope? Just do the jumps."], "Bear crawl": ["On hands and feet, knees just off the ground.", "Crawl forward moving opposite hand and foot.", "Back flat, hips low. Slow and controlled."], "Easy run (talking pace)": ["Run at a pace where you could chat.", "Relaxed shoulders, short quick steps.", "If you can't talk, slow down."], "Strides (80 m)": ["Build up over the first 30 m.", "Hold about 85% speed, smooth and relaxed.", "Ease off over the last 10 m. Walk back."], "Bike, swim or brisk walk": ["Pick whichever feels easiest on your body today.", "Keep it steady, at a pace you could talk at.", "Easy is the point. It helps you recover."], "4-minute runs, 2 minutes walk": ["Run for 4 minutes at a steady, firm pace.", "Walk for 2 minutes to recover.", "Keep every run at about the same pace."], "10 m acceleration": ["Start in a split stance, weight on the front foot.", "Drive hard for 10 m, big arm swing.", "Walk back. Full rest every rep."], "40 m sprints": ["Build to top speed by 20 m.", "Hold it, relaxed face and shoulders.", "Walk back. Full rest."], "Shuttle 5-10-5": ["Start in the middle of three cones 5 m apart.", "Sprint 5 m right, touch the line, sprint 10 m left, touch, sprint 5 m back.", "Stay low on the turns."], "Hill or stair sprints (10 seconds)": ["Find a hill or stairs.", "Sprint up hard for 10 seconds, driving your knees.", "Walk back down slowly. That's your rest."], "Run-up sprints (full run-up length)": ["Mark out your full run-up.", "Sprint through it at full intensity with good rhythm.", "Walk back. Full rest each time."], "30 seconds on, 30 seconds off": ["Go hard for 30 seconds (run, bike or skip).", "Rest or walk for 30 seconds.", "Keep every hard bit the same effort."], "Goblet squat, then straight into squat jumps": ["Do your goblet squats with good form.", "Put the weight down and go straight into squat jumps.", "Land softly every jump. Rest fully after."], "Broad jump (stick the landing)": ["Swing your arms and jump forward as far as you can.", "Land on both feet, knees bent, and freeze.", "Hold the landing for 2 seconds. Knees out, not in."], "10 m sprint from a lying start": ["Lie face down at the line.", "On go, get up as fast as you can and sprint 10 m.", "Walk back. Full rest."], "Push-up, then straight into a med-ball chest pass": ["Do your push-ups with good form.", "Stand up and throw a med ball hard from your chest into a wall.", "Catch it and go again. Fast and explosive."], "Med-ball overhead slam": ["Lift the ball overhead, up on your toes.", "Slam it down as hard as you can.", "Pick it up with a flat back. Reset each rep."], "Pogo hops": ["Stand tall, small knee bend.", "Bounce off the balls of your feet, quick and stiff.", "Spend as little time on the ground as you can."], "Lateral bound (stick it)": ["Stand on one leg.", "Jump sideways onto the other leg as far as you can.", "Land softly and hold it 2 seconds. Knee stays over your toes."], "Single-leg hop and hold": ["Stand on one leg.", "Hop forward a short way and land on the same leg.", "Freeze for 2 seconds. Knee in line with your toes."], "Reaction sprint (partner points, you go)": ["Get in an athletic stance facing a partner.", "They point a direction, you sprint 5 m that way.", "React as fast as you can. Full rest."], "World's greatest stretch": ["Step into a big lunge.", "Put both hands down inside your front foot, then rotate your inside arm up to the sky.", "Hold a breath, swap sides."], "Open book (upper-back rotation)": ["Lie on your side, knees bent up, arms straight out in front.", "Keep your knees down and open your top arm across to the other side.", "Follow your hand with your eyes, breathe out, come back slowly."], "Ankle rocks (knee to wall)": ["Face a wall, one foot a hand's length away.", "Push your knee forward to touch the wall, heel stays down.", "Rock back and forth. Move your foot back as it gets easier."], "Adductor rock-backs": ["On hands and knees, one leg straight out to the side.", "Rock your hips back towards your heel.", "Feel it on the inside of the straight leg. Rock slowly."], "Leg swings, front and side": ["Hold a wall for balance.", "Swing one leg forward and back, then side to side.", "Start small and get bigger. Stay tall."], "Flying 10 m sprints at 90%": ["Build up over 20 m.", "Run the next 10 m at about 90%, relaxed and fast.", "Ease off and walk back."], "Drop landing (front-leg brace)": ["Stand on a low box or step, about knee height or lower.", "Step off and land on one leg, knee firm and in line with your toes, like your front foot landing when you bowl.", "Freeze for 2 seconds without wobbling. Step back up. Start low and go higher as it gets easy."], "Calm finish: 5 slow breaths": ["Lie or sit down.", "Breathe in through your nose for 4, out through your mouth for 6.", "Five slow breaths. You're done."]};
  const howTo = (name) => HOWTO[name] || null;
  return { PLANS, PHASES, COND, SORE, easeSore, howTo, adjust, restFor, restLabel, WARMUP, weekPlan, suggest, unitShort, isTime, isDist, atHome, needsGym };
})();
