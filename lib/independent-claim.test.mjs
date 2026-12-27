import test from "node:test";
import assert from "node:assert/strict";
import * as S from "@stellar/stellar-sdk";
import {issueClaimGrant,authorizeAndSignTestnetClaim} from "../experiments/managed-signer/authorize.mjs";
const escrow=S.Keypair.random(),authority=S.Keypair.random(),sender=S.Keypair.random().publicKey(),recipient=S.Keypair.random().publicKey();
const record={id:"test123",network:"testnet",status:"waiting",sender,destination:escrow.publicKey(),asset:"XLM",amount:"1",balanceId:"00000000"+"01".repeat(32),createTx:"ab".repeat(32),expiresAt:new Date(Math.floor(Date.now()/1000)*1000+60000).toISOString()};
const balance={id:record.balanceId,asset:"native",amount:"1.0000000",claimants:[{destination:record.destination,predicate:{abs_before:record.expiresAt}},{destination:sender,predicate:{not:{abs_before:record.expiresAt}}}]};
const tx=new S.TransactionBuilder(new S.Account(record.destination,"1"),{fee:"100",networkPassphrase:S.Networks.TESTNET}).addOperation(S.Operation.claimClaimableBalance({balanceId:record.balanceId})).addOperation(S.Operation.payment({destination:recipient,asset:S.Asset.native(),amount:"1"})).setTimeout(30).build();
const grant=await issueClaimGrant({id:record.id,depositHash:record.createTx,balanceId:record.balanceId,recipient,txHash:Buffer.from(tx.hash()).toString("hex"),jti:"cd".repeat(32)},bytes=>authority.sign(bytes));
const request={...grant,xdr:tx.toXDR()};
function fixture(){
  let claimed=false,calls=0;
  return {count:()=>calls,dependencies:{authority:authority.publicKey(),readTransfer:async()=>record,readClaimable:async()=>balance,
    claimOnce:async()=>{if(claimed)return false;claimed=true;return true;},signer:{publicKey:escrow.publicKey(),keyVersion:"projects/test/locations/global/keyRings/test/cryptoKeys/escrow/cryptoKeyVersions/1",accessToken:"mock",
    fetcher:async(_,options)=>{calls++;return {ok:true,json:async()=>({signature:Buffer.from(escrow.sign(Buffer.from(JSON.parse(options.body).data,"base64"))).toString("base64")})};}}}};
}
test("separate recipient authority, immutable record, live balance and replay gate precede KMS",async()=>{
  const {dependencies,count}=fixture();
  const xdr=await authorizeAndSignTestnetClaim(request,dependencies);
  assert.equal(count(),1);const signed=S.TransactionBuilder.fromXDR(xdr,S.Networks.TESTNET);assert(escrow.verify(signed.hash(),signed.signatures[0].signature));
  await assert.rejects(authorizeAndSignTestnetClaim(request,dependencies),/already authorized/);assert.equal(count(),1);
});
test("tampered recipient, signature, transaction, deposit, or balance cannot call KMS",async()=>{
  for(const [patch,dep] of [[{grant:{...grant.grant,recipient:sender}},{}],[{signature:Buffer.alloc(64).toString("base64")},{}],
    [{xdr:new S.TransactionBuilder(new S.Account(record.destination,"2"),{fee:"100",networkPassphrase:S.Networks.TESTNET}).addOperation(S.Operation.payment({destination:recipient,asset:S.Asset.native(),amount:"1"})).setTimeout(30).build().toXDR()},{}],
    [{},{readTransfer:async()=>({...record,createTx:"33".repeat(32)})}],
    [{},{readClaimable:async()=>({...balance,amount:"2"})}],
    [{},{readClaimable:async()=>({...balance,claimants:[{...balance.claimants[0],predicate:{unconditional:true}},balance.claimants[1]]})}]]){
    const {dependencies,count}=fixture();await assert.rejects(authorizeAndSignTestnetClaim({...request,...patch},{...dependencies,...dep}));assert.equal(count(),0);
  }
});
