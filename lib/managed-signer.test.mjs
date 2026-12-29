import test from "node:test";
import assert from "node:assert/strict";
import * as S from "@stellar/stellar-sdk";
import {signTestnetClaim} from "../experiments/managed-signer/sign.mjs";
const escrow=S.Keypair.random(), recipient=S.Keypair.random().publicKey(), balanceId="00000000"+"01".repeat(32);
const record={network:"testnet",status:"waiting",destination:escrow.publicKey(),asset:"XLM",amount:"1",balanceId,expiresAt:new Date(Date.now()+600000).toISOString()};
const build=(amount="1",dest=recipient,extra=false)=>{
 const b=new S.TransactionBuilder(new S.Account(escrow.publicKey(),"1"),{fee:"100",networkPassphrase:S.Networks.TESTNET})
 .addOperation(S.Operation.claimClaimableBalance({balanceId})).addOperation(S.Operation.payment({destination:dest,asset:S.Asset.native(),amount}));
 if(extra)b.addOperation(S.Operation.payment({destination:dest,asset:S.Asset.native(),amount:"1"}));
 return b.setTimeout(60).build().toXDR();
};
const cfg={keyVersion:"projects/test/locations/global/keyRings/test/cryptoKeys/escrow/cryptoKeyVersions/1",publicKey:escrow.publicKey(),accessToken:"mock",fetcher:async (_,options)=>({ok:true,json:async()=>({signature:Buffer.from(escrow.sign(Buffer.from(JSON.parse(options.body).data,"base64"))).toString("base64")})})};
const input={xdr:build(),record,recipient,grantExpiresAt:new Date(Date.now()+600000).toISOString()};
test("managed signer verifies KMS signature and attaches it to approved testnet claim",async()=>{
 const tx=S.TransactionBuilder.fromXDR(await signTestnetClaim(input,cfg),S.Networks.TESTNET);
 assert.equal(tx.signatures.length,1);
 assert(escrow.verify(tx.hash(),tx.signatures[0].signature));
});
test("managed signer refuses extra operations, incorrect amount, recipient, expired grant and mainnet",async()=>{
 for(const patch of [{xdr:build("2")},{xdr:build("1",S.Keypair.random().publicKey())},{xdr:build("1",recipient,true)},{grantExpiresAt:new Date(0).toISOString()},{record:{...record,network:"mainnet"}}])await assert.rejects(signTestnetClaim({...input,...patch},cfg));
 await assert.rejects(signTestnetClaim(input,{...cfg,fetcher:async()=>({ok:true,json:async()=>({signature:Buffer.alloc(64).toString("base64")})})}));
});
