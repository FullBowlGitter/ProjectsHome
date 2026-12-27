import { lastSets, workoutSets, routineLogSets } from "./fitness.js";

export const buildWorkoutForm = (existing, routine) => {
  const value = existing ? (routine || { title: existing.exercise, notes: "", ex: existing.session || [] }) : routine;
  if (!value) return null;
  const legacySets = +existing?.sets, legacyCount = Number.isFinite(legacySets) ? Math.max(1, Math.floor(legacySets)) : 1;
  const legacySession = existing && !existing.session && existing.exercise && +existing.weight > 0 && +existing.reps > 0 ? [{
    n: existing.exercise, note: "", sets: Array.from({ length: legacyCount }, () => ({ r: existing.reps, w: existing.weight })),
  }] : [];
  const model = (existing ? (existing.session || legacySession) : value.ex).map(exercise => ({
    n: exercise.n,
    plan: existing ? ((routine?.ex || []).find(item => item.n === exercise.n)?.note || "") : (exercise.note || ""),
    note: existing ? (exercise.note || "") : "",
    sets: (exercise.sets || (lastSets(exercise.n) || Array.from({ length: Math.max(1, +exercise.s || 1) }, () => ({ r: exercise.r, w: exercise.w })))).map(set => ({ r: set.r, w: set.w })),
  }));
  return { x: value, model, title: existing ? existing.exercise : value.title };
};

export const exerciseHistory = (workouts, routines, name) => {
  const logged = workouts.map(workout => ({
    id: workout.id,
    routine: workout.routine || "",
    date: workout.date || "",
    sets: workoutSets(workout).filter(set => set.n === name),
  })).filter(row => row.sets.length);
  const legacy = (routines || []).flatMap(routine => (routine.log || []).map(log => ({
    id: "",
    routine: "",
    date: log.d || "",
    sets: routineLogSets(log).filter(set => set.n === name),
  }))).filter(row => row.sets.length);
  return [...logged, ...legacy].sort((a, b) => b.date.localeCompare(a.date));
};
