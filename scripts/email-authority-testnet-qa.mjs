// Real Stellar Testnet deposits and atomic payouts. KMS and delivery are
// simulated with ephemeral Testnet-only keys and a controlled in-memory inbox.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import * as S from "@stellar/stellar-sdk";
import {createAuthority} from "../services/email-authority/server.mjs";
import {signTestnetClaim} from "../experiments/managed-signer/sign.mjs";
const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
const keys=Array.from({length:4},()=>S.Keypair.random());
const [sender,escrow,recipient,issuer]=keys;
const asset=new S.Asset("USDC",issuer.publicKey());
async function activate(key){await chain.friendbot(key.publicKey()).call();return chain.loadAccount(key.publicKey());}
async function build(key,ops,memo){
  const b=new S.TransactionBuilder(await chain.loadAccount(key.publicKey()),{fee:S.BASE_FEE,networkPassphrase:S.Networks.TESTNET});
  if(memo)b.addMemo(memo);for(const op of ops)b.addOperation(op);const tx=b.setTimeout(120).build();tx.sign(key);return tx;
}
async function submit(key,ops){return chain.submitTransaction(await build(key,ops));}
console.log("Funding independent Testnet accounts...");
for(const key of keys)await activate(key);
for(const key of [sender,escrow,recipient])await submit(key,[S.Operation.changeTrust({asset,limit:"1000000"})]);
await submit(issuer,[S.Operation.payment({destination:sender.publicKey(),asset,amount:"10"})]);
const db=new PGlite();
await db.exec(await readFile(new URL("../services/email-authority/schema.sql",import.meta.url),"utf8"));
const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+(i?"$"+i:"")+v,""),values)).rows;
let code="",signs=0;
const authority=createAuthority({sql,chain,escrow:escrow.publicKey(),issuer:issuer.publicKey(),secret:"only-testnet-qa-ephemeral-secret",sendCode:async(address,value)=>{assert.equal(address,"qa@example.test");code=value;},
sign:async args=>{signs++;return signTestnetClaim(args,{publicKey:escrow.publicKey(),keyVersion:"projects/test/locations/global/keyRings/test/cryptoKeys/test/cryptoKeyVersions/1",accessToken:"test-mock",fetcher:async(_,opts)=>({ok:true,json:async()=>({signature:Buffer.from(escrow.sign(Buffer.from(JSON.parse(opts.body).data,"base64"))).toString("base64")})})});}});
try{
 for(const [i,a,coin] of [[1,S.Asset.native(),"XLM"],[2,asset,"USDC"]]){
   const id="live-testnet-qa-"+i,expiresAt=new Date(Math.floor(Date.now()/1000)*1000+3600000).toISOString(),amount="1.25";
   const record={id,network:"testnet",sender:sender.publicKey(),contact:"qa@example.test",asset:coin,amount,expiresAt,issuer:coin==="XLM"?"native":issuer.publicKey()};
   const reserved=await authority({action:"reserve",...record});record.destination=reserved.destination;
   const before=S.Claimant.predicateBeforeAbsoluteTime(String(Date.parse(expiresAt)/1000));
   const deposit=await build(sender,[S.Operation.createClaimableBalance({asset:a,amount,claimants:[new S.Claimant(reserved.destination,before),new S.Claimant(sender.publicKey(),S.Claimant.predicateNot(before))]})],S.Memo.hash(reserved.memoHash));
   const b=await authority({action:"bind",id,ticket:reserved.ticket,record,xdr:deposit.toXDR()});
   const created=await chain.submitTransaction(deposit);assert.equal(created.hash,b.hash);
   const token=String(i).repeat(43);
   record.createTx=created.hash;
   const registered=await authority({action:"register",id,ticket:reserved.ticket,record,claimToken:token});
   const claim={id,token,destination:recipient.publicKey()};
   await authority({action:"otp-send",...claim});
   const {grant}=await authority({action:"otp-verify",...claim,code});
   const payout=await authority({action:"execute",...claim,grant});
   const verified=await chain.transactions().transaction(payout.hash).call();assert(verified.successful);
   const ops=await chain.operations().forTransaction(payout.hash).limit(10).call();
   assert.equal(ops.records[0].balance_id,registered.balanceId);assert.equal(ops.records[1].to,recipient.publicKey());assert.equal(Number(ops.records[1].amount),Number(amount));
   const repeat=await authority({action:"execute",...claim,grant});assert.equal(repeat.hash,payout.hash);
   console.log(coin,"deposit",created.hash,"payout",payout.hash);
 }
 assert.equal(signs,2);
}finally{await db.close();}
