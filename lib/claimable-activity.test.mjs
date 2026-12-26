import {test} from "node:test";
import assert from "node:assert/strict";
import {claimableDirection} from "./claimable-activity.mjs";
test("claimable direction is relative to each wallet and does not imply a credit",()=>{
 const op={source_account:"sender",claimants:[{destination:"recipient",predicate:{abs_before:"2027-01-01T00:00:00Z"}},{destination:"sender",predicate:{not:{abs_before:"2027-01-01T00:00:00Z"}}}]};
 assert.equal(claimableDirection(op,"sender").sign,"-");
 assert.equal(claimableDirection(op,"recipient").kind,"receive");
 assert.equal(claimableDirection(op,"recipient").sign,"");
 assert.equal(claimableDirection(op,"unrelated"),null);
});
