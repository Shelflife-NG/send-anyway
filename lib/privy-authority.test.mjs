import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import * as S from "@stellar/stellar-sdk";
import {privyConfig,signPrivyTestnetClaim} from "../services/email-authority/privy-sign.mjs";
const setup=()=>{
  const escrow=S.Keypair.random(),recipient=S.Keypair.random(),other=S.Keypair.random();
  const key=generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({type:"pkcs8",format:"der"}).toString("base64");
  const config=privyConfig({PRIVY_APP_ID:"app-fixture",PRIVY_APP_SECRET:"secret-fixture",PRIVY_WALLET_ID:"wallet-fixture",PRIVY_AUTHORIZATION_KEY:key});
  const record={network:"testnet",status:"waiting",destination:escrow.publicKey(),asset:"XLM",amount:"1.25",balanceId:"00000000"+"aa".repeat(32),expiresAt:new Date(Date.now()+120000).toISOString()};
  const build=(to,amount)=>new S.TransactionBuilder(new S.Account(escrow.publicKey(),"5"),{fee:S.BASE_FEE,networkPassphrase:S.Networks.TESTNET})
    .addOperation(S.Operation.claimClaimableBalance({balanceId:record.balanceId})).addOperation(S.Operation.payment({destination:to,asset:S.Asset.native(),amount})).setTimeout(30).build();
  const input={xdr:build(recipient.publicKey(),"1.25").toXDR(),record,recipient:recipient.publicKey(),grantExpiresAt:new Date(Date.now()+60000).toISOString()};
  return {escrow,recipient,other,config,record,build,input};
};
test("Privy adapter refuses malformed, unauthorized or cross-network XDR before provider invocation",async()=>{
  const {escrow,other,config,record,build,input}=setup();let calls=0;
  const options={publicKey:escrow.publicKey(),config,fetcher:async()=>{calls++;throw Error("Should not call provider");}};
  await assert.rejects(signPrivyTestnetClaim({...input,record:{...record,network:"mainnet"}},options));
  await assert.rejects(signPrivyTestnetClaim({...input,xdr:build(other.publicKey(),"1.25").toXDR()},options));
  await assert.rejects(signPrivyTestnetClaim({...input,xdr:build(input.recipient,"2").toXDR()},options));
  await assert.rejects(signPrivyTestnetClaim({...input,grantExpiresAt:new Date(Date.now()-10000).toISOString()},options));
  assert.equal(calls,0);
});
test("Privy response for another wallet or encoding never becomes a signed transaction",async()=>{
  const {escrow,other,config,input}=setup();
  const fetcher=async(_,opts)=>({ok:true,json:async()=>({method:"raw_sign",data:{encoding:"hex",signature:"0x"+Buffer.from(other.sign(Buffer.from(JSON.parse(opts.body).params.hash.slice(2),"hex"))).toString("hex")}})});
  await assert.rejects(signPrivyTestnetClaim(input,{publicKey:escrow.publicKey(),config,fetcher}),/Invalid signer signature/);
  await assert.rejects(signPrivyTestnetClaim(input,{publicKey:escrow.publicKey(),config,fetcher:async()=>({ok:false})}),/unavailable/);
});
