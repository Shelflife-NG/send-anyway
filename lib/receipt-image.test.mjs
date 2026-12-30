import { test } from "node:test";
import assert from "node:assert/strict";
import { receiptImageModel } from "./receipt-image.mjs";
const record={kind:"send",status:"waiting",amount:"0.0000001",asset:"USDC",network:"testnet",from:"GABCDE…12345",to:"private@example.com",createdAt:"2026-12-30T08:00:00Z",checkedAt:"2026-12-30T08:01:00Z",txHash:"a".repeat(64),claimToken:"secret",claimLink:"https://example.com/claim/id#secret",note:"private note"};
test("PNG model preserves exact amount, status, network, and public verification only",()=>{
  const model=receiptImageModel(record,"https://example.com/receipt/id");
  assert.equal(model.amount,"0.0000001 USDC");
  assert.match(model.status,/Not paid/);assert.match(model.warning,/not received/);
  assert.equal(model.rows.find(r=>r[0]==="To")[1],"p***@example.com");
  assert.match(model.rows.find(r=>r[0]==="Network")[1],/no real value/);
  assert.equal(model.rows.find(r=>r[0]==="Funding transaction")[1],record.txHash);
  const json=JSON.stringify(model);
  for(const v of ["secret","private note","private@example.com","/claim/"])assert(!json.includes(v));
});
test("only verified completed statuses get a success tone",()=>{
  for(const status of ["waiting","unverified","expired","returned","cancelled","failed"])assert.notEqual(receiptImageModel({...record,status},"https://example.com/receipt/id").tone,"success");
  assert.equal(receiptImageModel({...record,status:"claimed"},"https://example.com/receipt/id").tone,"success");
});
