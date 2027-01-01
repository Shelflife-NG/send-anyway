import { test } from "node:test";
import assert from "node:assert/strict";
import { receiptImageModel } from "./receipt-image.mjs";
const record={kind:"send",status:"waiting",amount:"0.0000001",asset:"USDC",network:"testnet",from:"GABCDE…12345",to:"private@example.com",createdAt:"2026-12-30T08:00:00Z",checkedAt:"2026-12-30T08:01:00Z",txHash:"a".repeat(64),claimToken:"secret",claimLink:"https://example.com/claim/id#secret",note:"private note"};
test("PNG model preserves exact amount, status, network, and public verification only",()=>{
  const model=receiptImageModel(record,"https://example.com/receipt/id");
  assert.equal(model.amount,"0.0000001 USDC");
  assert.match(model.status,/Not paid/);assert.match(model.note,/not received/);
  assert(!model.rows.some(r=>r[0]==="To" || r[0]==="From"));
  assert.equal(model.rows.find(r=>r[0]==="Network")[1],"Stellar Testnet");
  assert.equal(model.rows.find(r=>r[0]==="Funding transaction")[1],record.txHash);
  const json=JSON.stringify(model);
  for(const v of ["secret","private note","private@example.com","/claim/"])assert(!json.includes(v));
});
test("only verified completed statuses get a success tone",()=>{
  for(const status of ["waiting","unverified","expired","returned","cancelled","failed"])assert.notEqual(receiptImageModel({...record,status},"https://example.com/receipt/id").tone,"success");
  assert.equal(receiptImageModel({...record,status:"claimed"},"https://example.com/receipt/id").tone,"success");
});

test("Mainnet export shows confirmed accounting without private information",()=>{
  const model=receiptImageModel({...record,network:"mainnet",status:"claimed",activationDeposit:"1.50007",activationUsed:"0",activationRefund:"1.50003",settlementNetworkFee:"0.00004",sendNetworkFee:"0.00003"},"https://example.com/receipt/id?n=mainnet&token=secret#secret");
  assert.equal(model.documentTitle,"Transaction receipt");
  assert.equal(model.url,"https://example.com/receipt/id?n=mainnet");
  assert.equal(model.rows.find(r=>r[0]==="Wallet reserve used")[1],"0 XLM");
  assert.equal(model.rows.find(r=>r[0]==="Refund to sender")[1],"1.50003 XLM");
  assert.equal(model.rows.find(r=>r[0]==="Claim network fee")[1],"0.00004 XLM");
  assert.equal(receiptImageModel(record,"https://example.com/claim/id#secret").url,"");
  assert(!JSON.stringify(model).includes("private"));
  assert(!receiptImageModel({...record,activationRefund:"1.5"}, "https://example.com/receipt/id").rows.some(r=>r[0]==="Refund to sender"));
});
