import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODE_RESEND_SECONDS, CODE_WINDOW_SECONDS, CLAIM_CODE_LIMIT, SIGNIN_CODE_LIMIT, codeSendRetryAfter, codeRetryDelay, createCodeRequestGate, remainingCodeSeconds } from "./email-code-policy.mjs";

function fakeLimiter(now) {
  const map = new Map();
  return async (key, limit, ms) => {
    let bucket = map.get(key);
    if (!bucket || now() >= bucket.end) { bucket = { count: 0, end: now() + ms }; map.set(key, bucket); }
    return ++bucket.count > limit;
  };
}
test("server rejects immediate retries without consuming the long-window quota", async () => {
  let time = 0; const limited = fakeLimiter(() => time);
  assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), 0);
  for (let i = 0; i < 20; i++) assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), CODE_RESEND_SECONDS);
  time += 60000;
  assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), 0);
  time += 60000;
  assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), 0);
  time += 60000;
  assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), CODE_WINDOW_SECONDS);
  assert.equal(await codeSendRetryAfter(limited, "claim:b", CLAIM_CODE_LIMIT), 0);
  time = 600000;
  assert.equal(await codeSendRetryAfter(limited, "claim:a", CLAIM_CODE_LIMIT), 0);
});

test("wallet sign-in is limited to five requests per ten minutes", async () => {
  let time = 0; const limited = fakeLimiter(() => time);
  for (let i = 0; i < SIGNIN_CODE_LIMIT; i++, time += 60000) assert.equal(await codeSendRetryAfter(limited, "signin-email:a", SIGNIN_CODE_LIMIT), 0);
  assert.equal(await codeSendRetryAfter(limited, "signin-email:a", SIGNIN_CODE_LIMIT), CODE_WINDOW_SECONDS);
  assert.equal(await codeSendRetryAfter(limited, "signin-email:b", SIGNIN_CODE_LIMIT), 0);
});

test("client gate prevents simultaneous requests and double-taps", () => {
  let time = 10000; const gate = createCodeRequestGate(() => time);
  assert.equal(gate.begin(), true);
  assert.equal(gate.begin(), false);
  const deadline = gate.finish();
  assert.equal(remainingCodeSeconds(deadline, time), 60);
  time += 59999;
  assert.equal(gate.begin(), false);
  time += 1;
  assert.equal(gate.begin(), true);
  assert.equal(remainingCodeSeconds(gate.finish(600), time), 600);
});
test("valid Retry-After is honored and invalid values use the standard cooldown", () => {
  for (const value of [null, "", "-1", "Infinity", "9999", "wrong"]) assert.equal(codeRetryDelay(value), 60);
  assert.equal(codeRetryDelay("600"), 600);
});

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
test("all email verification screens use the resend control and clear old input on success", () => {
  const wallet = read("../app/wallet/wallet-app.tsx"), claim = read("../app/claim/[id]/page.tsx");
  assert.equal((wallet.match(/<EmailCodeResend/g) || []).length, 2);
  assert.equal((claim.match(/<EmailCodeResend/g) || []).length, 1);
  assert.match(wallet, /setSigninCode\(""\); setSigninState\("sent"\)/);
  assert.match(claim, /setOtp\(""\); setOtpState\("sent"\)/);
  for (const source of [wallet, claim]) {
    assert.match(source, /codeRetryDelay\(res.headers.get\("Retry-After"\)\)/);
    assert.match(source, /hadCode \? "sent" :/);
  }
});
test("API limits apply before managed and legacy claim delivery and keep verification rate limits", () => {
  const claim = read("../app/api/claim/route.ts"), wallet = read("../app/api/wallet-link/route.ts");
  assert.ok(claim.indexOf("codeSendRetryAfter(rateLimited") < claim.indexOf("if(managedEscrowAddress"));
  assert.match(claim, /codeSendRetryAfter\(rateLimited, "claim-otp-send:" \+ send.id, CLAIM_CODE_LIMIT\)/);
  assert.match(claim, /body.action === "otp-verify" && await rateLimited/);
  assert.match(wallet, /codeSendRetryAfter\(rateLimited, `signin-email:\$\{email\}`, SIGNIN_CODE_LIMIT\)/);
  assert.match(wallet, /signin-verify-email:/);
  for (const source of [claim, wallet]) assert.match(source, /"Retry-After": String\(retryAfter\)/);
});
