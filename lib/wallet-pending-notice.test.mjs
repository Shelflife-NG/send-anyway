import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wallet = readFileSync(new URL("../app/wallet/wallet-app.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/design-system.css", import.meta.url), "utf8");

test("outgoing waiting transfers use an Activity indicator instead of a Home card", () => {
  assert.doesNotMatch(wallet, /Transfers waiting to be claimed/);
  assert.equal((wallet.match(/className="wallet-nav-pending-dot"/g) || []).length, 2);
  assert.match(wallet, /item\.id === "activity" && hasWaitingTransfers/);
  assert.match(wallet, /id==="activity"&&hasWaitingTransfers/);
  assert.match(wallet, /if \(next === "activity" && tab !== "activity"\) setActivityFilter\("all"\)/);
  assert.match(css, /\.wallet-nav-pending-dot\{position:absolute/);
});

test("waiting status is loaded separately from recent history and scoped to sender", () => {
  assert.match(wallet, /useSends\(\{ enabled: Boolean\(wallet\) && modeReady, pageSize: 15, status: "waiting" \}\)/);
  assert.match(wallet, /waitingSends\.some\(\(send: any\) => send\.sender === wallet && send\.status === "waiting"\)/);
  assert.match(wallet, /activityFilter==="waiting"&&hasMoreWaiting\)moreWaiting\(\)/);
  assert.match(wallet, /refreshSends\(\); refreshActivity\(\); refreshWaiting\(\)/);
});

test("unconfirmed submission recovery and incoming claim links remain visible", () => {
  assert.match(wallet, /Transfer pending confirmation/);
  assert.match(wallet, /Check transfer status/);
  assert.match(wallet, /Payments waiting to be claimed/);
  assert.match(wallet, /id==="receive"&&incomingClaims.length>0/);
  assert.match(wallet, /Waiting to be claimed/);
  assert.match(wallet, /openIncomingClaim\(claim\)/);
  assert.doesNotMatch(wallet, /className="wallet-waiting"/);
});
