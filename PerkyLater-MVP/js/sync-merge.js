const clone = value => structuredClone(value);
const isRecord = value => !!value && typeof value === "object" && !Array.isArray(value);
const own = (object, key) => Object.hasOwn(object, key);
const setOwn = (object, key, value) => {
  if (key === "__proto__") Object.defineProperty(object, key, { value, writable: true, enumerable: true, configurable: true });
  else object[key] = value;
};

export const syncEqual = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => syncEqual(value, b[index]));
  }
  const aKeys = Object.keys(a), bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && aKeys.every(key => own(b, key) && syncEqual(a[key], b[key]));
};

const token = value => typeof value + ":" + JSON.stringify(value);
const tokens = values => new Set(values.map(token));
const sameTokens = (a, b) => a.size === b.size && [...a].every(value => b.has(value));

export function mergeSnapshots(base, local, remote, resolver = null) {
  const conflicts = [];
  const conflict = (path, baseValue, localValue, remoteValue) => {
    const detail = { path: [...path], base: clone(baseValue), local: clone(localValue), remote: clone(remoteValue) };
    conflicts.push(detail);
    if (resolver) {
      const resolved = resolver(detail);
      if (resolved?.resolved) return clone(resolved.value);
    }
    return clone(localValue);
  };

  const mergeArray = (baseValue, localValue, remoteValue, path) => {
    if (!Array.isArray(baseValue) || !Array.isArray(localValue) || !Array.isArray(remoteValue)) return conflict(path, baseValue, localValue, remoteValue);
    const arrays = [baseValue, localValue, remoteValue];
    if (arrays.every(array => array.every(value => value === null || typeof value !== "object"))) {
      const [baseTokens, localTokens, remoteTokens] = arrays.map(tokens);
      if (sameTokens(baseTokens, localTokens) && sameTokens(baseTokens, remoteTokens)) return conflict(path, baseValue, localValue, remoteValue);
      const removed = new Set([...baseTokens].filter(value => !localTokens.has(value) || !remoteTokens.has(value)));
      const localAdded = new Set([...localTokens].filter(value => !baseTokens.has(value)));
      const remoteAdded = new Set([...remoteTokens].filter(value => !baseTokens.has(value)));
      const output = [], seen = new Set(), values = new Map();
      arrays.forEach(array => array.forEach(value => values.set(token(value), value)));
      const push = value => {
        const key = token(value);
        if (removed.has(key) || seen.has(key)) return;
        seen.add(key); output.push(clone(values.get(key)));
      };
      baseValue.forEach(push);
      localValue.filter(value => localAdded.has(token(value))).forEach(push);
      remoteValue.filter(value => remoteAdded.has(token(value))).forEach(push);
      return output;
    }

    const maps = arrays.map(array => {
      const map = new Map();
      for (const value of array) {
        if (!isRecord(value) || typeof value.id !== "string" || map.has(value.id)) return null;
        map.set(value.id, value);
      }
      return map;
    });
    if (maps.some(map => map === null)) return conflict(path, baseValue, localValue, remoteValue);
    const [baseMap, localMap, remoteMap] = maps, merged = new Map();
    const ids = new Set([...localMap.keys(), ...remoteMap.keys(), ...baseMap.keys()]);
    ids.forEach(id => {
      const value = mergeValue(baseMap.get(id), localMap.get(id), remoteMap.get(id), [...path, id]);
      if (value !== undefined) merged.set(id, value);
    });
    const output = [], seen = new Set();
    maps.forEach(map => map.forEach((value, id) => {
      if (merged.has(id) && !seen.has(id)) { seen.add(id); output.push(merged.get(id)); }
    }));
    return output;
  };

  const mergeObject = (baseValue, localValue, remoteValue, path) => {
    if (!isRecord(baseValue) || !isRecord(localValue) || !isRecord(remoteValue)) return conflict(path, baseValue, localValue, remoteValue);
    const output = {}, keys = new Set([...Object.keys(baseValue), ...Object.keys(localValue), ...Object.keys(remoteValue)]);
    keys.forEach(key => {
      const value = mergeValue(baseValue[key], localValue[key], remoteValue[key], [...path, key]);
      if (value !== undefined) setOwn(output, key, value);
    });
    return output;
  };

  function mergeValue(baseValue, localValue, remoteValue, path) {
    if (syncEqual(localValue, remoteValue)) return clone(localValue);
    if (syncEqual(localValue, baseValue)) return clone(remoteValue);
    if (syncEqual(remoteValue, baseValue)) return clone(localValue);
    if (arraysAreValues(baseValue, localValue, remoteValue)) return mergeArray(baseValue, localValue, remoteValue, path);
    if (isRecord(baseValue) && isRecord(localValue) && isRecord(remoteValue)) return mergeObject(baseValue, localValue, remoteValue, path);
    return conflict(path, baseValue, localValue, remoteValue);
  }

  const arraysAreValues = (a, b, c) => Array.isArray(a) || Array.isArray(b) || Array.isArray(c);
  return { data: mergeValue(base, local, remote, []), conflicts };
}
