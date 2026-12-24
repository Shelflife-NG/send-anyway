import test from "node:test";
import assert from "node:assert/strict";
import { isEmail, escapeHtml, reminderTime, claimEmailText } from "./email-core.mjs";

test("email check", () => {
  assert.equal(isEmail("ada@example.com"), true);
  assert.equal(isEmail("GABC"), false);
});

test("html escape", () => {
  assert.equal(escapeHtml('<b>"x"</b>'), "&lt;b&gt;&quot;x&quot;&lt;/b&gt;");
});

test("reminder one day before expiry", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(reminderTime("2026-12-30T00:00:00Z", now), "2026-12-29T00:00:00.000Z");
});

test("reminder one hour before short expiry", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(reminderTime("2026-12-23T03:00:00Z", now), "2026-12-23T02:00:00.000Z");
});

test("claim email text has amount and link", () => {
  const text = claimEmailText({ amount: "40", asset: "USDC (test)", note: "Rent", expiresAt: "2026-12-30T00:00:00Z" }, "https://example.com/claim/1#secret");
  assert.match(text, /40 USDC/);
  assert.match(text, /claim\/1#secret/);
});
