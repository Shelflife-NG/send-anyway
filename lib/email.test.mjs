import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isEmail, escapeHtml, reminderTime, claimEmailText, parseSender, sendPulsePayload, codeEmail, claimEmailHtml } from "./email-core.mjs";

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
  for (const raw of [
    "SendPulse rejected: account not activated",
    "SendPulse: bad request Resend: Email limit reached for today.",
    "SendPulse: Email limit reached for today. Resend: daily quota reached.",
  ]) {
    const plain = plainEmailError(raw, "Then ask for a new code.");
    assert.match(plain, /We could not send the email/);
    assert.doesNotMatch(plain, /SendPulse|Resend|limit|sender|activated/i);
  }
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

test("code email copies as six digits, no spaces, one code per part", () => {
  for (const kind of ["claim", "sign-in"]) {
    const mail = codeEmail("482913", kind, "https://anyway.treshtech.dev");
    assert.equal(mail.subject, `482913 is your Anyway ${kind} verification code`);
    assert.ok(mail.text.startsWith(`Your Anyway ${kind} verification code is 482913.`));
    assert.equal(mail.text.split("482913").length - 1, 1);
    assert.equal(mail.html.split("482913").length - 1, 1);
    assert.doesNotMatch(mail.html, /4 8 2 9 1 3/);
    assert.match(mail.html, /letter-spacing:0/);
    assert.match(mail.html, /user-select:all/);
  }
});


test("claim, reminder and verification share the approved brand and safe links", () => {
  const send={amount:"12.50",asset:"USDC",network:"testnet",note:'<img src=x onerror="alert(1)">',expiresAt:"2026-12-30T00:00:00Z"};
  const link="https://preview.vercel.app/claim/1#secret";
  for(const reminder of [false,true]){
    const html=claimEmailHtml(send,link,reminder);
    assert.match(html,/anyway-app-icon\.png\?v=efdf0c15/);
    assert.match(html,/#ebd272/);
    assert.ok(html.includes(link));
    assert.ok(html.includes("Testnet payment"));
    assert.doesNotMatch(html,/<img src=x/);
    assert.match(html,/&lt;img/);
  }
  assert.doesNotMatch(claimEmailHtml({...send,network:"mainnet"},link),/Testnet payment/);
  for(const kind of ["claim","sign-in"]){
    const html=codeEmail("482913",kind,"https://preview.vercel.app").html;
    assert.match(html,/https:\/\/anyway.treshtech.dev\/anyway-app-icon\.png\?v=efdf0c15/);
    assert.match(html,/#ebd272/);
    assert.doesNotMatch(html,/preview.vercel.app/);
  }
});

// Older authority builds still reference the legacy URL. It must serve the same approved artwork.
test("legacy email logo matches the current app icon byte for byte", () => {
  const current = readFileSync(new URL("../public/anyway-app-icon.png", import.meta.url));
  const legacy = readFileSync(new URL("../public/anyway-logo.png", import.meta.url));
  assert.ok(current.equals(legacy), "Email logo must match the current brand asset");
});
