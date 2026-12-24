import test from "node:test";
import assert from "node:assert/strict";
import { isEmail, escapeHtml, reminderTime, claimEmailText, parseSender, brevoCanSchedule } from "./email-core.mjs";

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

test("sender parse for Brevo", () => {
  assert.deepEqual(parseSender("Anyway <no-reply@sendanyway.treshtech.dev>"), {
    name: "Anyway",
    email: "no-reply@sendanyway.treshtech.dev",
  });
  assert.deepEqual(parseSender("no-reply@sendanyway.treshtech.dev"), {
    email: "no-reply@sendanyway.treshtech.dev",
  });
});

test("Brevo schedule window is 72 hours", () => {
  const now = Date.parse("2026-12-24T00:00:00Z");
  assert.equal(brevoCanSchedule("2026-12-26T00:00:00Z", now), true);
  assert.equal(brevoCanSchedule("2026-12-30T00:00:00Z", now), false);
});

test("resend gets fresh idempotency keys", async () => {
  const { claimEmailKeys, plainEmailError } = await import("./email-core.mjs");
  assert.deepEqual(claimEmailKeys("abc"), { claim: "claim-abc", reminder: "reminder-abc" });
  assert.notEqual(claimEmailKeys("abc", "try2").claim, claimEmailKeys("abc").claim);
  assert.match(plainEmailError("Brevo rejected: account not activated"), /not activated/);
  assert.match(plainEmailError("Brevo rejected (401): unrecognised IP address", "Then ask for a new code."), /Authorized IPs/);
  assert.doesNotMatch(plainEmailError("Brevo: Brevo rejected (400): bad request Resend: Email limit reached for today."), /both senders/);
  assert.match(plainEmailError("Brevo: Email limit reached for today. Resend: daily quota reached."), /both senders/);
  assert.match(plainEmailError("Brevo: Brevo rejected the send (403): Unable to send email. Your SMTP account is not yet activated. Resend: Email limit reached for today. Resend said (429): daily quota.", "Then ask for a new code."), /not activated/);
});
