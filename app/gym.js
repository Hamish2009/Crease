// Crease gym plans: three sessions a week per goal, built for cricketers.
// Each exercise: [name, sets, lowReps, highReps, unit, cue]. unit: "reps", "reps/side", "secs", "secs/side" or "metres".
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
  const isTime = (u) => u.startsWith("secs");
  const isDist = (u) => u === "metres";
  const unitShort = (u) => (isTime(u) ? "s" : isDist(u) ? "m" : "reps") + (u.endsWith("/side") ? " each side" : "");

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
  return { PLANS, suggest, unitShort, isTime, isDist };
})();
