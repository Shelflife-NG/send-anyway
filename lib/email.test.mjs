import test from "node:test";
import assert from "node:assert/strict";
import { isEmail, escapeHtml, reminderTime, claimEmailText, parseSender, sendPulsePayload } from "./email-core.mjs";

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

test("sender parse for SendPulse", () => {
  assert.deepEqual(parseSender("Anyway <no-reply@sendanyway.treshtech.dev>"), {
    name: "Anyway",
    email: "no-reply@sendanyway.treshtech.dev",
  });
  assert.deepEqual(parseSender("no-reply@sendanyway.treshtech.dev"), {
    email: "no-reply@sendanyway.treshtech.dev",
  });
});

test("resend gets fresh idempotency keys", async () => {
  const { claimEmailKeys, plainEmailError } = await import("./email-core.mjs");
  assert.deepEqual(claimEmailKeys("abc"), { claim: "claim-abc", reminder: "reminder-abc" });
  assert.notEqual(claimEmailKeys("abc", "try2").claim, claimEmailKeys("abc").claim);
  assert.match(plainEmailError("SendPulse rejected: account not activated"), /not approved/);
  assert.doesNotMatch(plainEmailError("SendPulse: SendPulse rejected (400): bad request Resend: Email limit reached for today."), /both senders/);
  assert.match(plainEmailError("SendPulse: Email limit reached for today. Resend: daily quota reached."), /both senders/);
  assert.match(plainEmailError("SendPulse: SendPulse rejected the send (403): account not activated. Resend: Email limit reached for today. Resend said (429): daily quota.", "Then ask for a new code."), /not approved/);
});

test("sendpulse payload base64 html and sender object", () => {
  const payload = sendPulsePayload(
    { to: "bola@example.com", subject: "Hi", html: "<p>Hello</p>", text: "Hello" },
    "Anyway <no-reply@anyway.treshtech.dev>",
  );
  assert.equal(Buffer.from(payload.email.html, "base64").toString("utf8"), "<p>Hello</p>");
  assert.deepEqual(payload.email.from, { name: "Anyway", email: "no-reply@anyway.treshtech.dev" });
  assert.deepEqual(payload.email.to, [{ email: "bola@example.com" }]);
  assert.equal(payload.email.text, "Hello");
});
