import { test } from "node:test";
import assert from "node:assert/strict";
import { sendCompletion, completionPath, completionPresentation } from "./transaction-completion.mjs";

const send = { id: "one", sender: "wallet", network: "testnet", status: "waiting", route: "claimable", amount: "5", asset: "XLM", contact: "person@example.com" };
test("confirmed waiting transfer retains claim link only in memory, not in URL", () => {
  const result = sendCompletion({send, claimLink: "/claim/one#private.token"}, "wallet", "testnet");
  assert.equal(result.claimLink, "/claim/one#private.token");
  assert.equal(completionPath(result.id, result.network), "/wallet/complete/one");
  assert.equal(completionPath("tx-abc", "mainnet"), "/wallet/complete/tx-abc?n=mainnet");
  assert.equal(completionPresentation(result.status, result.kind).tone, "waiting");
});
test("unconfirmed or wrong wallet or network never opens a completion", () => {
  for (const result of [null, {notSubmitted:true}, {send:{...send,status:"unverified"}}, {send:{...send,sender:"other"}}, {send:{...send,network:"mainnet"}}]) assert.equal(sendCompletion(result,"wallet","testnet"),null);
});
test("direct and claimed payments never expose a private claim link", () => {
  for (const status of ["landed", "claimed", "returned", "cancelled", "expired"]) {
    const result = sendCompletion({send:{...send,status},claimLink:"/claim/one#private.token"}, "wallet","testnet");
    assert.equal(result.claimLink,undefined);
    assert.equal(result.email,undefined);
  }
  assert.equal(sendCompletion({send,claimLink:"https://wrong.example/claim/one#secret"},"wallet","testnet").claimLink,undefined);
});
test("only delivered, claimed or a completed swap has a success outcome", () => {
  for (const status of ["waiting","returned","cancelled","expired","failed","unverified"]) assert.notEqual(completionPresentation(status,"send").tone,"success");
  assert.equal(completionPresentation("landed","send").tone,"success");
  assert.equal(completionPresentation("claimed","send").tone,"success");
  assert.equal(completionPresentation("done","swap").tone,"success");
  assert.notEqual(completionPresentation("done","send").tone,"success");
});
