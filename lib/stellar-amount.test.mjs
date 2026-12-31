import test from "node:test";
import assert from "node:assert/strict";
import {parseStellarAmount,sameStellarAmount,formatStroops,hasTrustlineCapacity,MAX_STELLAR_STROOPS} from "./stellar-amount.mjs";
import {validTransferAmount,receiverTotals} from "./transfer-rules.mjs";
test("Stellar protocol bounds, seven decimals and input types",()=>{
  assert.equal(parseStellarAmount("922337203685.4775807"),MAX_STELLAR_STROOPS);
  assert.equal(parseStellarAmount("0.0000001"),1n);
  assert.equal(parseStellarAmount(".1"),1000000n);
  assert.equal(parseStellarAmount("1.25"),12500000n);
  assert.equal(parseStellarAmount(1.25),12500000n);
  for(const value of ["922337203685.4775808","922337203686","1.00000001","1e2","-1","",null,true,[],{},Infinity,922337203685.4776,"9".repeat(1000)])assert.equal(parseStellarAmount(value),null,String(value));
  assert.equal(validTransferAmount("0"),false);
});
test("one-stroop collisions, invalid values and canonical comparison",()=>{
  const a="922337203685.4775806",b="922337203685.4775807";
  assert.equal(Number(a),Number(b)); // reproduces the old comparison defect
  assert.equal(sameStellarAmount(a,b),false);
  assert.equal(sameStellarAmount("1","1.0000000"),true);
  assert.equal(sameStellarAmount("bad","bad"),false);
  assert.equal(sameStellarAmount("0","0"),false);
});
test("receiver totals accumulate exactly without int64 aggregate overflow",()=>{
  const row=amount=>({contact:"a",asset:"USDC",amount,createdAt:"2026-01-01",status:"landed"});
  assert.deepEqual(receiverTotals([row("0.1"),row("0.2")])[0].totals,{USDC:"0.3"});
  assert.deepEqual(receiverTotals([row("922337203685.4775807"),row("922337203685.4775807"),row("0.0000001")])[0].totals,{USDC:"1844674407370.9551615"});
  assert.equal(formatStroops(MAX_STELLAR_STROOPS),"922337203685.4775807");
});
test("trustline capacity includes buying liabilities, exact one-stroop boundary and authorization",()=>{
  const trust={limit:"922337203685.4775807",balance:"922337203685.4775805",buying_liabilities:"0.0000001",is_authorized:true};
  assert.equal(hasTrustlineCapacity(trust,"0.0000001"),true);
  assert.equal(hasTrustlineCapacity(trust,"0.0000002"),false);
  assert.equal(hasTrustlineCapacity({...trust,is_authorized:false},"0.0000001"),false);
  assert.equal(hasTrustlineCapacity({...trust,balance:"bad"},"0.0000001"),false);
});
