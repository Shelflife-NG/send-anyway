import test from "node:test";
import assert from "node:assert/strict";
import { receiptPresentation,formatReceiptAmount,shouldPollReceipt } from "./receipt-presentation.mjs";
test("only verified payment and swap statuses are positive",()=>{
  for(const s of ["claimed","landed"]) assert.equal(receiptPresentation(s,"send").tone,"success");
  assert.equal(receiptPresentation("done","swap").tone,"success");
  for(const s of ["waiting","expired","returned","cancelled","failed","unverified","done","unknown"]) {
    assert.notEqual(receiptPresentation(s,"send").tone,"success");
  }
});
test("funding hash is never labelled a recipient payment",()=>{
  for(const s of ["waiting","expired"]) {
    assert.match(receiptPresentation(s,"send").label,/Not paid/);
    assert.equal(receiptPresentation(s,"send").transaction,"Funding transaction");
  }
});
test("receipt amounts preserve all Stellar precision",()=>{
  assert.equal(formatReceiptAmount("0.0000001"),"0.0000001");
  assert.equal(formatReceiptAmount("1000.1234567"),"1,000.1234567");
  assert.equal(formatReceiptAmount("922337203685.4775807"),"922,337,203,685.4775807");
  assert.equal(formatReceiptAmount("30.0000000"),"30");
});
test("expired receipts continue checking for a later return",()=>{
  for(const s of ["waiting","expired","unverified"]) assert(shouldPollReceipt(s));
  for(const s of ["landed","claimed","returned","cancelled","done","failed"]) assert(!shouldPollReceipt(s));
});
