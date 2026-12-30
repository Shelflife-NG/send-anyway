import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/design-system.css", import.meta.url), "utf8");
const overlay = css.slice(css.indexOf("/* Shared overlay hierarchy:"), css.indexOf(".drawer :is(input,select,textarea,button,a)"));
const mobile = overlay.slice(overlay.indexOf("@media(max-width:767px)"));
const declarations = (source, selector) => {
  const start = source.indexOf(selector + "{");
  assert.notEqual(start, -1, "Missing overlay selector: " + selector);
  return Object.fromEntries(source.slice(start + selector.length + 1, source.indexOf("}", start)).split(";").filter(Boolean).map(entry => {
    const colon = entry.indexOf(":");
    return [entry.slice(0, colon).trim(), entry.slice(colon + 1).trim()];
  }));
};
const nav = "body:has(.wallet-bottom-nav) .toast-stack,body:has(.dev-bottom-nav) .toast-stack";
const modal = 'body:has([aria-modal="true"]) .toast-stack,body:has(dialog[open]) .toast-stack';

test("mobile wallet and developer toasts use only the bottom anchor", () => {
  const rule = declarations(mobile, nav);
  assert.equal(rule.top, "auto");
  assert.match(rule.bottom, /82px.*safe-area-inset-bottom/);
});

test("open dialogs override mobile navigation and anchor toasts only to the top", () => {
  assert.ok(mobile.indexOf(modal) > mobile.indexOf(nav));
  for (const source of [overlay, mobile]) {
    const rule = declarations(source, modal);
    assert.match(rule.top, /12px.*safe-area-inset-top/);
    assert.equal(rule.bottom, "auto");
  }
});

test("toast stack stays content-sized rather than stretching across the viewport", () => {
  const rule = declarations(overlay, ".toast-stack");
  assert.equal(rule.height, "max-content");
  assert.equal(rule["align-content"], "start");
});
