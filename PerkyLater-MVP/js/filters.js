const selectedValues = value => Array.isArray(value) ? value : (value ? [value] : []);

export const toggleListFilter = (state, key, value) => {
  if (!key) return;
  state.f = state.f || {};
  const current = selectedValues(state.f[key]);
  state.f[key] = value === "" ? [] : current.includes(value) ? current.filter(item => item !== value) : [...current, value];
  return state.f[key];
};

export const toggleListFilterTarget = (state, target) => toggleListFilter(state, target?.dataset?.lvf, target?.dataset?.tv);
