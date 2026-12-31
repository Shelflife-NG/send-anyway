import { test } from "node:test";
import assert from "node:assert/strict";
import { validTransferAmount, validRecipient, expiryMinutesAllowed, sameNetwork, receiverTotals } from "./transfer-rules.mjs";
test("explicit positive amounts, at most seven decimal places", () => {
  for (const amount of ["0", "", "-1", "NaN", "1e3", "3.12345678", "Infinity"]) assert.equal(validTransferAmount(amount), false, amount);
  for (const amount of ["1", "1.0000001", "0.1", "40.00"]) assert.equal(validTransferAmount(amount), true, amount);
});
test("recipient email must be valid and confirmed", () => {
  assert.equal(validRecipient("ada@example.test", "Ada@example.test"), true);
  assert.equal(validRecipient("ada@example.test", "abc@example.test"), false);
  assert.equal(validRecipient("ada@", "ada@"), false);
  assert.equal(validRecipient("wrong", "wrong"), false);
});
test("expiry options and network boundaries", () => {
  for (const expiry of ["2880","10080","43200"]) assert.equal(expiryMinutesAllowed(expiry),true);
  assert.equal(expiryMinutesAllowed("0"),false);
  assert.equal(sameNetwork({network:"mainnet"},"testnet"),false);
  assert.equal(sameNetwork({network:"testnet"},"testnet"),true);
  assert.equal(sameNetwork({},"testnet"),false);
});
test("receiver totals preserve asset units, latest date and waiting count", () => {
  const rows = receiverTotals([
    {contact:"a",asset:"USDC",amount:"10",createdAt:"2026-01-01",status:"waiting"},
    {contact:"a",asset:"XLM",amount:"20",createdAt:"2026-01-02",status:"landed"},
    {contact:"a",asset:"USDC",amount:"2",createdAt:"2026-01-03",status:"claimed"},
  ]);
  assert.deepEqual(rows[0].totals,{USDC:"12",XLM:"20"});
  assert.equal(rows[0].last,"2026-01-03");
  assert.equal(rows[0].waiting,1);
});
