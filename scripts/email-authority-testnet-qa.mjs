// Real Stellar Testnet deposits and atomic payouts. Privy and delivery are
// simulated with ephemeral Testnet-only keys and a controlled in-memory inbox.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import * as S from "@stellar/stellar-sdk";
import {buildWorker} from "../services/email-authority/worker.mjs";
import {generateKeyPairSync,verify} from "node:crypto";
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
const auth=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const env={AUTHORITY_NETWORK:"testnet",AUTHORITY_API_TOKEN:"t".repeat(43),AUTHORITY_OTP_KEY:"o".repeat(43),AUTHORITY_DATABASE_URL:"postgresql://fixture",AUTHORITY_RESEND_KEY:"re_fixture",AUTHORITY_EMAIL_FROM:"qa@example.test",AUTHORITY_ESCROW_PUBLIC_KEY:escrow.publicKey(),AUTHORITY_USDC_ISSUER:issuer.publicKey(),PRIVY_APP_ID:"app-fixture",PRIVY_APP_SECRET:"secret-fixture",PRIVY_WALLET_ID:"wallet-fixture",PRIVY_AUTHORIZATION_KEY:"wallet-auth:"+auth.privateKey.export({format:"der",type:"pkcs8"}).toString("base64")};
const worker=buildWorker({makeSql:()=>sql,makeChain:()=>chain,fetcher:async(url,opts)=>{
  const body=JSON.parse(opts.body);
  if(url==="https://api.resend.com/emails"){assert.equal(body.to[0],"qa@example.test");code=body.text.match(/\b[0-9]{6}\b/)[0];return {ok:true};}
  assert.equal(url,"https://api.privy.io/v1/wallets/wallet-fixture/raw_sign");signs++;
  const headers=Object.fromEntries(["privy-app-id","privy-idempotency-key","privy-request-expiry"].map(k=>[k,opts.headers[k]]));
  assert(verify("sha256",Buffer.from(JSON.stringify({body,headers,method:"POST",url,version:1})),auth.publicKey,Buffer.from(opts.headers["privy-authorization-signature"],"base64")));
  return {ok:true,json:async()=>({method:"raw_sign",data:{encoding:"hex",signature:"0x"+Buffer.from(escrow.sign(Buffer.from(body.params.hash.slice(2),"hex"))).toString("hex")}})};
}});
const authority=async body=>{const response=await worker.fetch(new Request("https://qa.invalid/action",{method:"POST",headers:{authorization:"Bearer "+env.AUTHORITY_API_TOKEN,"content-type":"application/json"},body:JSON.stringify(body)}),env);if(!response.ok)throw Error("Worker rejected "+body.action);return response.json();};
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

