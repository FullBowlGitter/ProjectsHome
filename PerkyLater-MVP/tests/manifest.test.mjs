import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("static install colors use the approved default light background (PL-014)", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.background_color, "#f3f2fb");
  assert.equal(manifest.theme_color, "#f3f2fb");
  assert.match(read("styles.css"), /--bg:#f3f2fb/);
});

test("media-specific browser theme colors retain distinct light and dark surfaces (PL-014)", () => {
  const html = read("index.html");
  assert.match(html, /<meta name="theme-color" content="#f3f2fb" media="\(prefers-color-scheme: light\)">/);
  assert.match(html, /<meta name="theme-color" content="#0e0d1a" media="\(prefers-color-scheme: dark\)">/);
});
