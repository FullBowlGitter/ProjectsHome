export const storageMock = (initial = {}) => {
  const values = new Map(Object.entries(initial));
  let writes = 0;
  return {
    values,
    get writes() { return writes; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { writes++; values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
};
