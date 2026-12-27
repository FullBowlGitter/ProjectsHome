import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const blocks = new Map();
for (const match of css.matchAll(/(?:^|\n)(:root(?:\.dk)?(?:\[data-pal="[^"]+"\])?)\{([^}]*)\}/g)) {
  const values = {};
  for (const declaration of match[2].matchAll(/(--[\w-]+):([^;]+)/g)) values[declaration[1]] = declaration[2].trim();
  blocks.set(match[1], values);
}

const palettes = ["Indigo Brew", "Matcha Cafe", "Sunset Arcade", "Midnight Mocha", "Solarized"];
const failures = [];
let checks = 0;
let minimumText = Infinity, minimumUI = Infinity;

function resolve(value, variables, seen = new Set()) {
  const text = String(value ?? "").trim();
  const reference = text.match(/^var\((--[\w-]+)\)$/);
  if (!reference) return text;
  if (seen.has(reference[1])) throw new Error(`Circular color token: ${reference[1]}`);
  const next = new Set(seen).add(reference[1]);
  return resolve(variables[reference[1]], variables, next);
}

function color(value, variables) {
  const text = resolve(value, variables);
  const hex = text.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    let value = hex[1];
    if (value.length === 3) value = [...value].map(part => part + part).join("");
    return { rgb: [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16)), alpha: 1 };
  }
  const functional = text.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (functional) return { rgb: functional.slice(1, 4).map(Number), alpha: Number(functional[4] ?? 1) };
  throw new Error(`Unsupported color: ${text}`);
}

function composite(foreground, background) {
  const alpha = foreground.alpha + background.alpha * (1 - foreground.alpha);
  return {
    rgb: foreground.rgb.map((channel, index) => (channel * foreground.alpha + background.rgb[index] * background.alpha * (1 - foreground.alpha)) / alpha),
    alpha,
  };
}

function mix(foreground, background, amount) {
  return {
    rgb: foreground.rgb.map((channel, index) => channel * amount + background.rgb[index] * (1 - amount)),
    alpha: 1,
  };
}

function luminance(value) {
  const channels = value.rgb.map(channel => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const first = luminance(a), second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

for (const palette of palettes) {
  for (const dark of [false, true]) {
    const mode = dark ? "Dark" : "Light";
    const selector = dark ? ":root.dk" : ":root";
    const paletteSelector = `${selector}[data-pal="${palette}"]`;
    const variables = { ...blocks.get(selector), ...blocks.get(paletteSelector) };
    const theme = `${mode} / ${palette}`;
    const value = name => color(variables[name], variables);
    const check = (label, foreground, background, threshold = 4.5) => {
      checks++;
      try {
        const ratio = contrast(foreground, background);
        if (threshold === 4.5) minimumText = Math.min(minimumText, ratio);
        else minimumUI = Math.min(minimumUI, ratio);
        if (ratio + 1e-9 < threshold) failures.push(`${theme}: ${label} ${ratio.toFixed(2)}:1 (requires ${threshold}:1)`);
      } catch (error) {
        failures.push(`${theme}: ${label}: ${error.message}`);
      }
    };
    const card = value("--card"), bg = value("--bg"), soft = value("--soft");
    check("body text on card", value("--ink"), card);
    check("body text on background", value("--ink"), bg);
    check("body text on soft", value("--ink"), soft);
    check("muted text on card", value("--mute"), card);
    check("muted text on background", value("--mute"), bg);
    check("muted text on soft", value("--mute"), soft);
    check("accent on card", value("--acc"), card);
    check("accent on background", value("--acc"), bg);
    check("accent on soft", value("--acc"), soft);
    check("warning on card", value("--warn"), card);
    check("amber on card", value("--am"), card);
    for (const priority of ["ess", "imp", "opt", "msc"]) {
      const tint = composite(value(`--p-${priority}-bg`), card);
      check(`${priority} text on tint`, value(`--p-${priority}`), tint);
      check(`${priority} filled foreground`, value(`--p-${priority}-ink`), value(`--p-${priority}`));
    }
    check("selected chip foreground", value("--accink"), value("--acc"));
    check("gradient foreground on h1", value("--gradink"), value("--h1"));
    check("gradient foreground on h2", value("--gradink"), value("--h2"));
    check("completed habit foreground", value("--g-ink"), value("--g"));
    check("overdue foreground", value("--ess-ink"), value("--p-ess"));
    check("done foreground", value("--done-ink"), mix(color("#2f9e5a", variables), card, 0.16));
    check("streak foreground", value("--streak-ink"), mix(color("#f97316", variables), card, 0.18));
    check("hot streak foreground", value("--streak-hot-ink"), mix(color("#eab308", variables), card, 0.22));
    const heroShade = color("rgba(0,0,0,.28)", variables), gradientMid = mix(value("--h1"), value("--h2"), 0.5);
    check("hero chip on h1", value("--gradink"), composite(heroShade, value("--h1")));
    check("hero chip on h2", value("--gradink"), composite(heroShade, value("--h2")));
    check("gradient foreground on midpoint", value("--gradink"), gradientMid);
    check("hero chip on gradient midpoint", value("--gradink"), composite(heroShade, gradientMid));
    check("switch track boundary", value("--grey"), card, 3);
    check("switch knob boundary", value("--accink"), value("--grey"), 3);
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`Contrast failed: ${failures.length} finding(s) across ${checks} checks.`);
  process.exitCode = 1;
} else {
  console.log(`Contrast passed: ${palettes.length * 2} themes, ${checks} checks; lowest text ratio ${minimumText.toFixed(2)}:1, lowest UI ratio ${minimumUI.toFixed(2)}:1.`);
}
