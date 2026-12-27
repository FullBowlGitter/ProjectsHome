import { D } from "./model.js";

export const PLANS = { Blank: [], "Full body": ["Squat", "Bench press", "Bent-over row", "Overhead press", "Romanian deadlift"], Push: ["Bench press", "Overhead press", "Incline dumbbell press", "Triceps pushdown"], Pull: ["Deadlift", "Lat pulldown", "Seated row", "Biceps curl"], Legs: ["Squat", "Leg press", "Romanian deadlift", "Calf raise"] };

let setsCache = null;
export const invalidateSets = () => { setsCache = null; };
export const setCount = value => {
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
};

export const workoutSets = workout => {
  const output = [];
  (workout.session || []).forEach(exercise => (exercise.sets || []).forEach(set => output.push({ n: exercise.n, r: +set.r || 0, w: +set.w || 0, d: workout.date || "" })));
  if (!workout.session && workout.exercise && +workout.weight > 0 && +workout.reps > 0) {
    const count = setCount(workout.sets);
    for (let index = 0; index < count; index++) output.push({ n: workout.exercise, r: +workout.reps, w: +workout.weight, d: workout.date || "" });
  }
  return output;
};

export const routineLogSets = log => {
  const output = [];
  log.ex.forEach(exercise => {
    const sets = exercise.sets && exercise.sets.length ? exercise.sets : Array.from({ length: setCount(exercise.s) }, () => exercise);
    sets.forEach(set => output.push({ n: exercise.n, r: +set.r || 0, w: +set.w || 0, d: log.d || "" }));
  });
  return output;
};

export const allSets = () => {
  if (setsCache) return setsCache;
  const output = [];
  D.workouts.forEach(workout => output.push(...workoutSets(workout)));
  (D.routines || []).forEach(routine => (routine.log || []).forEach(log => output.push(...routineLogSets(log))));
  return setsCache = output.filter(set => set.w > 0 && set.r > 0);
};

export const sessionVolume = exercises => (exercises || []).reduce((sum, exercise) => sum + (exercise.sets || []).reduce((total, set) => total + (+set.r || 0) * (+set.w || 0), 0), 0);
export const prsOf = name => {
  const records = {};
  allSets().filter(set => set.n === name).forEach(set => {
    if (!records[set.r] || set.w > records[set.r].w) records[set.r] = { w: set.w, d: set.d };
  });
  return records;
};
export const exNames = () => [...new Set(allSets().map(set => set.n))].sort();
export const lastSets = name => {
  const entries = allSets().filter(set => set.n === name).sort((a, b) => a.d.localeCompare(b.d));
  return entries.length ? entries.filter(set => set.d === entries[entries.length - 1].d) : null;
};
export const prLine = (name, maximum) => {
  const records = prsOf(name), keys = Object.keys(records).map(Number).sort((a, b) => a - b);
  return keys.slice(0, maximum || 99).map(key => key + " × " + records[key].w + " kg").join(" · ");
};
