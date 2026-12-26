import test from "node:test";
import assert from "node:assert/strict";
import { senderActionError, requiresEmailGrant, liveEmailBlocked } from "./fraud-policy.mjs";
const now=Date.parse("2026-12-26T12:00:00Z");
const send={status:"waiting",contact:"receiver@example.test",expiresAt:new Date(now+3600000).toISOString()};
test("sender cannot cancel or replace a recipient before or after expiry",()=>{
  for(const t of [now,now+7200000]) for(const action of ["cancel","edit-email"]) assert(senderActionError(send,action,t));
});
test("resend fixed recipient only, cannot disrupt an active verified grant, expired or settled sends",()=>{
  assert.equal(senderActionError(send,"resend",now),"");
  assert(senderActionError({...send,otpVerifiedAt:new Date(now).toISOString(),otpExpiresAt:new Date(now+600000).toISOString()},"resend",now));
  assert(senderActionError(send,"resend",now+3600000));
  assert(senderActionError({...send,status:"claimed"},"resend",now));
  assert(senderActionError({...send,expiresAt:"bad"},"resend",now));
});
test("email grant required regardless of provider; live email disabled but direct addresses and test remain",()=>{
  assert(requiresEmailGrant(send));
  assert(!requiresEmailGrant({contact:"GABC"}));
  assert(liveEmailBlocked("mainnet",send.contact));
  assert(!liveEmailBlocked("testnet",send.contact));
  assert(!liveEmailBlocked("mainnet","GABC"));
});
