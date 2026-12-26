import { test } from "node:test";
import assert from "node:assert";
import { routeDecision, isExpired, nextStatus, validAmount } from "./logic.mjs";

test("no account routes claimable", () => {
  assert.equal(routeDecision({ accountExists: false, hasTrustline: false }).route, "claimable");
});
test("no trustline routes claimable", () => {
  assert.equal(routeDecision({ accountExists: true, hasTrustline: false }).route, "claimable");
});
test("ready routes direct", () => {
  assert.equal(routeDecision({ accountExists: true, hasTrustline: true }).route, "direct");
});
test("expiry only while waiting", () => {
  assert.equal(isExpired({ status: "waiting", expiresAt: "2020-01-01" }), true);
  assert.equal(isExpired({ status: "claimed", expiresAt: "2020-01-01" }), false);
});
test("status transitions guard", () => {
  assert.equal(nextStatus({ status: "waiting" }, "claimed"), "claimed");
  assert.throws(() => nextStatus({ status: "claimed" }, "returned"));
});
test("amount bounds", () => {
  assert.equal(validAmount("25"), true);
  assert.equal(validAmount("0"), false);
  assert.equal(validAmount("abc"), false);
});

test("direct-only destination check never recommends a claim", () => {
  assert.equal(routeDecision({accountExists:false,hasTrustline:false},true).route,"blocked");
  assert.equal(routeDecision({accountExists:true,hasTrustline:false},true).route,"blocked");
  assert.equal(routeDecision({accountExists:true,hasTrustline:true},true).route,"direct");
});
