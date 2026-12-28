const globals = names => Object.fromEntries(names.map(name => [name, "readonly"]));
const rules = { "no-undef": "error", "no-unused-vars": "error" };
const moduleOptions = { ecmaVersion: "latest", sourceType: "module" };
const browser = globals([
  "AbortController", "AbortSignal", "Blob", "BroadcastChannel", "CSS", "CustomEvent",
  "DOMParser", "Event", "FileReader", "Headers", "Image", "KeyboardEvent", "MouseEvent",
  "Node", "PointerEvent", "Request", "Response", "TextDecoder", "TextEncoder", "URL",
  "URLSearchParams", "XMLSerializer", "atob", "btoa", "caches", "cancelAnimationFrame",
  "cancelIdleCallback", "clearInterval", "clearTimeout", "console", "crypto", "devicePixelRatio",
  "document", "fetch", "globalThis", "indexedDB", "innerHeight", "innerWidth", "localStorage",
  "location", "matchMedia", "navigator", "performance", "queueMicrotask", "requestAnimationFrame",
  "requestIdleCallback", "screen", "self", "setInterval", "setTimeout", "structuredClone", "window",
]);
const worker = globals([
  "AbortController", "AbortSignal", "Blob", "BroadcastChannel", "CustomEvent", "Event", "Headers",
  "Request", "Response", "TextDecoder", "TextEncoder", "URL", "URLSearchParams", "atob", "btoa",
  "caches", "console", "crypto", "fetch", "globalThis", "indexedDB", "location", "navigator",
  "performance", "queueMicrotask", "self", "setInterval", "setTimeout", "structuredClone",
]);
const testAndTools = globals([
  ...new Set([...Object.keys(browser), ...Object.keys(worker), "Buffer", "process", "setImmediate"]),
]);

export default [
  { files: ["js/**/*.js"], languageOptions: { ...moduleOptions, globals: browser }, rules },
  { files: ["sw.js"], languageOptions: { ...moduleOptions, globals: worker }, rules },
  { files: ["tests/**/*.mjs", "scripts/**/*.mjs", "eslint.config.mjs"], languageOptions: { ...moduleOptions, globals: testAndTools }, rules },
];
