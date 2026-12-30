import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const ui = readFileSync(new URL("../js/ui.js", import.meta.url), "utf8");
const views = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
const rule = selector => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`(?:^|\\n)${escaped}\\{([^}]*)\\}`))?.[1] || "";
};

test("audited controls have 44px targets and modal FAB is unreachable", () => {
  for (const selector of ["button", ".chip", ".cltog", ".grip", ".mchip", ".pbtn"]) {
    const body = rule(selector);
    assert.ok(body, selector);
    assert.match(body, /min-width:44px/, selector);
    assert.match(body, /min-height:44px/, selector);
  }
  assert.match(rule("details summary"), /min-height:44px/);
  assert.match(rule("details.grp summary"), /min-width:44px/);
  assert.match(rule("details.grp summary"), /min-height:44px/);
  assert.match(rule(".sw"), /min-width:46px/);
  assert.match(rule(".sw"), /min-height:26px/);
  assert.match(rule(".sw::before"), /inset:-9px 0/);
  assert.equal(26 + 2 * 9, 44);
  assert.match(rule(".grid"), /repeat\(7,minmax\(44px,1fr\)\)/);
  assert.match(rule(".grid"), /overflow-x:auto/);
  assert.match(rule(".sheet-back"), /min-height:44px/);
  assert.match(ui, /data-sheet-back/);
  const modalFab = rule("body.sh #fab");
  assert.match(modalFab, /visibility:hidden/);
  assert.match(modalFab, /pointer-events:none/);
  assert.match(modalFab, /z-index:var\(--z-nav\)/);
  assert.match(css, /\.clr:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px\}/);
});

test("specific form-control rules preserve the 16px text minimum (PL-010)", () => {
  for (const selector of ["input,select,textarea", ".bar-row select", ".sbox input", ".dd summary", ".cl-add-input"]) {
    const sizes = [...rule(selector).matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map(match => Number(match[1]));
    assert.ok(sizes.length, `${selector} declares a form-control font size`);
    for (const size of sizes) assert.ok(size >= 16, `${selector} uses ${size}px`);
  }
});

test("semantic foreground tokens replace hardcoded filled-control text", () => {
  assert.match(rule(".chip.on"), /color:var\(--accink\)/);
  assert.match(rule(".d.hdone"), /color:var\(--g-ink\)/);
  assert.match(rule(".pill.ov"), /color:var\(--ess-ink\)/);
  assert.match(rule(".pill.done"), /color:var\(--done-ink\)/);
  assert.match(rule(".pri"), /color:var\(--gradink\)/);
  assert.match(rule(".pill.streak"), /color:var\(--streak-ink\)/);
  assert.match(rule(".pill.streak.hot"), /color:var\(--streak-hot-ink\)/);
});

test("static inline layouts and magic layers are removed", () => {
  assert.doesNotMatch(ui, /style="/);
  assert.doesNotMatch(ui, /desc\.style\.borderColor/);
  assert.equal([...ui.matchAll(/modalOpened\(\);document\.body\.append/g)].length, 3);
  for (const line of views.split("\n").filter(line => line.includes('style="'))) {
    assert.ok(line.includes('style="--'), line);
  }
  assert.doesNotMatch(css, /z-index:\d/);
  for (const token of ["content", "sticky", "nav", "sheet", "fab", "toast", "fx", "recovery", "modal"]) {
    assert.ok(css.includes(`--z-${token}:`), token);
  }
  assert.match(rule("#askov"), /z-index:var\(--z-modal\)/);
  assert.match(rule("#rec"), /z-index:var\(--z-recovery\)/);
  const importantLines = css.split("\n").filter(line => line.includes("!important"));
  assert.equal(importantLines.length, 1);
  assert.ok(importantLines[0].includes("prefers-reduced-motion:reduce"));
  assert.doesNotMatch(views, /class="chip" style=/);
  assert.doesNotMatch(views, /<a(?![^>]*class="[^"]*action-link)[^>]*href=/);
});
