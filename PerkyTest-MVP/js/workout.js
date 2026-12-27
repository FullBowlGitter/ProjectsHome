import { lastSets } from "./fitness.js";

export const buildWorkoutForm = (existing, routine) => {
  const value = existing ? (routine || { title: existing.exercise, notes: "", ex: existing.session || [] }) : routine;
  if (!value) return null;
  const model = (existing ? (existing.session || []) : value.ex).map(exercise => ({
    n: exercise.n,
    plan: existing ? ((routine?.ex || []).find(item => item.n === exercise.n)?.note || "") : (exercise.note || ""),
    note: existing ? (exercise.note || "") : "",
    sets: (exercise.sets || (lastSets(exercise.n) || Array.from({ length: Math.max(1, +exercise.s || 1) }, () => ({ r: exercise.r, w: exercise.w })))).map(set => ({ r: set.r, w: set.w })),
  }));
  return { x: value, model, title: existing ? existing.exercise : value.title };
};
