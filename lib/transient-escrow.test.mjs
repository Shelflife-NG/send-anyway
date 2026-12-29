import test from "node:test";
import assert from "node:assert/strict";
import * as Stellar from "@stellar/stellar-sdk";
import { transientEscrowClaim } from "./transient-escrow.ts";
const sponsor=Stellar.Keypair.random().publicKey(),escrow=Stellar.Keypair.random().publicKey(),destination=Stellar.Keypair.random().publicKey();
const args={sponsorAccount:new Stellar.Account(sponsor,"1"),sponsor,escrow,destination,asset:new Stellar.Asset("USDC",Stellar.Keypair.random().publicKey()),amount:"5",balanceId:"00000000"+"ab".repeat(32),expiresAt:new Date(Date.now()+60000).toISOString(),network:"testnet"};
test("transient escrow builds atomic reserve, claim, payment, and close",()=>{
 const tx=transientEscrowClaim(args);
 assert.deepEqual(tx.operations.map(op=>op.type),["beginSponsoringFutureReserves","createAccount","changeTrust","endSponsoringFutureReserves","claimClaimableBalance","payment","changeTrust","accountMerge"]);
 assert.equal(tx.operations[5].source,escrow);
 assert.equal(tx.operations[5].destination,destination);
 assert.equal(tx.operations[7].destination,sponsor);
});
test("transient escrow rejects Live, expired, and overlapping accounts",()=>{
 for(const change of [{network:"mainnet"},{expiresAt:new Date(0).toISOString()},{destination:escrow},{amount:"0"},{balanceId:"bogus"}])
  assert.throws(()=>transientEscrowClaim({...args,...change}));
});
