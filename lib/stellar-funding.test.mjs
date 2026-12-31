import test from "node:test";
import assert from "node:assert/strict";
import {xlmFunding,fundingMessage} from "./stellar-funding.mjs";
const acct=(balance,extras={})=>({balances:[{asset_type:"native",balance,selling_liabilities:"0"}],subentry_count:1,...extras});
test("exact fee available at the classic minimum",()=>{const a=xlmFunding(acct("1.5000100"));assert.equal(a.ready,true);assert.equal(a.available,0.00001);});
test("USDC alone cannot cover a network fee",()=>{const a=xlmFunding(acct("1.5000000"));assert.equal(a.ready,false);assert.equal(a.shortfall,0.00001);assert.match(fundingMessage(a),/Add at least 0.00001 XLM/);});
test("reserves and native transfer amount are separate",()=>{const a=xlmFunding(acct("3.0000100"),{xlmAmount:1,additionalReserves:1});assert.equal(a.ready,true);assert.equal(a.required,1.50001);});
test("sponsored entries, liabilities, and changed base reserve are accounted for",()=>{const a=xlmFunding({balances:[{asset_type:"native",balance:"3",selling_liabilities:"0.5"}],subentry_count:1,num_sponsored:1},{baseReserveStroops:10_000_000,additionalReserves:1});assert.equal(a.available,.5);assert.equal(a.shortfall,.50001);});
test("under-reserved account needs both the deficit and the fee",()=>{const a=xlmFunding(acct("1.4"));assert.equal(a.ready,false);assert.equal(a.shortfall,.10001);});

test("large balance one-stroop shortfall remains exact",()=>{const r=xlmFunding(acct("922337203685.4775806"),{baseReserveStroops:1,feeStroops:0,xlmAmount:"922337203685.4775804"});assert.equal(r.ready,false);assert.equal(r.shortfallText,"0.0000001");assert.match(fundingMessage(r),/0.0000001 XLM/);});
