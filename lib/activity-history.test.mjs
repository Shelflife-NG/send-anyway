import {test} from "node:test";
import assert from "node:assert/strict";
import {walletHistoryOperations,mergeHistory} from "./activity-history.mjs";
test("wallet setup and claim markers cannot hide payment operations in a settlement",()=>{
  const ops=[{id:"1",type:"change_trust",transaction_hash:"h"},{id:"2",type:"claim_claimable_balance",transaction_hash:"h"},{id:"3",type:"payment",to:"wallet",from:"escrow",transaction_hash:"h"},{id:"4",type:"payment",to:"wallet",from:"escrow",transaction_hash:"h"}];
  assert.deepEqual(walletHistoryOperations(ops,"wallet").map(o=>o.id),["1","3","4"]);
  assert.equal(walletHistoryOperations([ops[1]],"wallet").length,1);
});
test("pagination deduplicates by operation and refresh preserves previously loaded rows",()=>{
  assert.deepEqual(mergeHistory([{id:"a",status:"waiting"},{id:"b"}],[{id:"a",status:"claimed"},{id:"c"}]),[{id:"a",status:"claimed"},{id:"b"},{id:"c"}]);
});
