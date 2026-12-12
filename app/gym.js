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
          ["Wrist roller or plate pinch", 3, 20, 40, "secs", "Stronger forearms for bat control."]]]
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
  // Season phases (periodisation). Each one changes how much you do, not what you do.
  const PHASES = {
    prep: { name: "Preparatory", short: "Prep", color: "#6EA8FF", when: "Off-season, 3+ months out",
      blurb: "Build your base. Full sets, push the reps up week by week and get strong.", perWeek: 3,
      tip: "This is where you get fitter and stronger. Go up in reps or weight most weeks." },
    pre: { name: "Pre-competition", short: "Pre-comp", color: "#F5C451", when: "The 6 to 8 weeks before the season",
      blurb: "Turn strength into speed. Fewer reps, every one fast and powerful.", perWeek: 3,
      tip: "Lower reps, full rest, move fast. Quality beats tiredness now." },
    comp: { name: "Competition", short: "In season", color: "#46D17A", when: "During the season",
      blurb: "Keep what you built. One less set, and stay fresh for games.", perWeek: 2,
      tip: "Stop a couple of reps before you're spent. No gym the day before a game." },
    trans: { name: "Transition", short: "Transition", color: "#B48CFF", when: "Straight after the season, 2 to 4 weeks",
      blurb: "Rest and recharge. Light sessions, play other sports and let niggles heal.", perWeek: 1,
      tip: "Keep it light and fun. You'll come back fresher for the next preparatory phase." }
  };
  function adjust(ex, phase) { // returns the exercise as it should be done in this phase
    const [n, sets, lo, hi, unit, cue] = ex;
    if (phase === "pre" && !unit.startsWith("mins")) return [n, sets, lo, Math.max(lo, Math.round((lo + hi) / 2)), unit, cue];
    if (phase === "comp") return [n, Math.max(1, sets - 1), lo, hi, unit, cue];
    if (phase === "trans") return [n, Math.min(sets, 2), lo, Math.max(lo, Math.round((lo + hi) / 2)), unit, cue];
    return ex;
  }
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
  return { PLANS, PHASES, adjust, suggest, unitShort, isTime, isDist };
})();
