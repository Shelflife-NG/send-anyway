import test from "node:test";
import assert from "node:assert/strict";
import { quoteActivationDeposit, planActivationSettlement } from "./activation-deposit.mjs";
import { parseStellarAmount } from "./stellar-amount.mjs";

const issuer = "fixture-issuer";
const readyTrust = { asset_type:"credit_alphanum4", asset_code:"USDC", asset_issuer:issuer, limit:"10000", balance:"100", buying_liabilities:"0", is_authorized:true };
const native = (balance, selling_liabilities="0") => ({asset_type:"native", balance, selling_liabilities});
const account = (balance, fields={}) => ({balances:[native(balance)],subentry_count:0,num_sponsoring:0,num_sponsored:0,...fields});
const input = {issuer,usdcAmount:"20",activationDeposit:"1.5",baseReserveStroops:5000000};
const plan = (acct, overrides={}) => planActivationSettlement({...input,account:acct,...overrides});

test("quote follows the current ledger reserve, and distinguishes temporary waiting balance reserve",()=>{
  assert.deepEqual(quoteActivationDeposit(5000000),{activationDeposit:"1.5",additionalClaimableReserve:"1"});
  assert.deepEqual(quoteActivationDeposit("6000000"),{activationDeposit:"1.8",additionalClaimableReserve:"1.2"});
  for(const r of [0,-1,NaN,1.5,"x",null,1e20]) assert.throws(()=>quoteActivationDeposit(r));
});
test("USDC-ready wallet receives full USDC and sender gets all activation XLM back",()=>{
  assert.deepEqual(plan(account("1.5",{subentry_count:1,balances:[native("1.5"),readyTrust]})),{setup:"none",requiresRecipientSignature:false,activationUsed:"0",refundToSender:"1.5"});
});
test("fresh wallet uses only deposit-funded account and trustline reserves",()=>{
  assert.deepEqual(plan(null),{setup:"create-account-and-trustline",requiresRecipientSignature:true,activationUsed:"1.5",refundToSender:"0"});
});
test("existing account without trustline spends only exact funding shortfall; unused deposit refunded",()=>{
  assert.deepEqual(plan(account("1")),{setup:"trustline",requiresRecipientSignature:true,activationUsed:"0.5",refundToSender:"1"});
  assert.equal(plan(account("1.4999999")).activationUsed,"0.0000001");
  assert.equal(plan(account("1.5")).refundToSender,"1.5");
  assert.equal(plan(account("2",{balances:[native("2","0.7000001")]})).activationUsed,"0.2000001");
  assert.equal(plan(account("1",{num_sponsored:2})).activationUsed,"0");
  assert.equal(plan(account("1.5",{subentry_count:2})).activationUsed,"1");
});
test("rejects unverified or blocked wallets, wrong issuer, changed reserve and insufficient trust capacity",()=>{
  assert.throws(()=>plan(undefined));
  assert.throws(()=>plan({}));
  assert.throws(()=>plan(null,{baseReserveStroops:5000001}));
  assert.throws(()=>plan(account("1",{subentry_count:"NaN"})));
  for(const trust of [{...readyTrust,is_authorized:false},{...readyTrust,is_authorized:undefined},{...readyTrust,limit:"119.9999999"},{...readyTrust,buying_liabilities:"9999"}]){
    assert.throws(()=>plan(account("1.5",{balances:[native("1.5"),trust]})));
  }
  const wrong=plan(account("2",{subentry_count:1,balances:[native("2"),{...readyTrust,asset_issuer:"different"}]}));
  assert.equal(wrong.setup,"trustline");
  assert.equal(wrong.refundToSender,"1.5");
});
test("all settlement cases conserve the sender's activation deposit to the stroop",()=>{
  for(const acct of [null,account("1"),account("1.4999999"),account("5"),account("1.5",{balances:[native("1.5"),readyTrust]})]){
    const p=plan(acct);
    assert.equal(parseStellarAmount(p.activationUsed)+parseStellarAmount(p.refundToSender),parseStellarAmount(input.activationDeposit));
  }
});

test("claim fee is covered by allowance, remainder is refunded",async()=>{
  const {quoteActivationAllowance}=await import("./activation-deposit.mjs");
  const q=quoteActivationAllowance(5000000);
  assert.equal(q.activationDeposit,"1.50007");
  const ready=plan(account("1.5",{balances:[native("1.5"),readyTrust]}),q);
  assert.equal(ready.settlementFee,"0.00004");assert.equal(ready.refundToSender,"1.50003");
  const fresh=plan(null,q);
  assert.equal(fresh.settlementFee,"0.00006");assert.equal(fresh.refundToSender,"0.00001");
  assert.equal(parseStellarAmount(fresh.activationUsed)+parseStellarAmount(fresh.refundToSender)+parseStellarAmount(fresh.settlementFee),parseStellarAmount(q.activationDeposit));
});
