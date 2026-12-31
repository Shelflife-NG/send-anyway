// Actual built Next.js route handlers and SDK; isolated disk + local mock
// Horizon. No live account, wallet funds, Neon, or mail provider is used.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp,readFile,writeFile,symlink,copyFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve,join } from "node:path";
import { spawn } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import * as Stellar from "@stellar/stellar-sdk";
import ts from "typescript";
const dir=await mkdtemp(join(tmpdir(),"anyway-api-qa-"));
const root=process.cwd(), sender=Stellar.Keypair.random(),receiver=Stellar.Keypair.random(),other=Stellar.Keypair.random(),issuer=Stellar.Keypair.random();
const feeSender=Stellar.Keypair.random(),feeSponsor=Stellar.Keypair.random();let feeBroadcasts=0;
const wallet=sender.publicKey(),destination=receiver.publicKey(),otherAddress=other.publicKey(),known=new Map();
const checks=[];
const reply=(res,status,obj)=>{res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(obj));};
const horizon=createServer((req,res)=>{
 const path=new URL(req.url,"http://localhost").pathname;
 if(path==="/transactions"&&req.method==="POST"){
   let body="";req.on("data",chunk=>body+=chunk);req.on("end",()=>{
     try {
       const bump=Stellar.TransactionBuilder.fromXDR(new URLSearchParams(body).get("tx"),Stellar.Networks.TESTNET);
       assert.equal(bump.feeSource,feeSponsor.publicKey());
       assert.equal(bump.innerTransaction.source,feeSender.publicKey());
       assert(Number(bump.fee)<=2000);
       assert(bump.signatures.some(sig=>feeSponsor.verify(bump.hash(),sig.signature)));
       feeBroadcasts++;reply(res,200,{hash:Buffer.from(bump.hash()).toString("hex")});
     }catch(e){reply(res,400,{error:String(e)});}
   });return;
 }

 if(path.startsWith("/accounts/")){
  const address=path.split("/")[2];
  if(address===otherAddress)return reply(res,404,{status:404,title:"Resource Missing"});
  return reply(res,200,{id:address,account_id:address,sequence:"100",balances:[{asset_type:"native",balance:address===feeSender.publicKey()?"1.5000000":"100.0000000",selling_liabilities:"0"},{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:issuer.publicKey(),balance:"10.0000000",selling_liabilities:"0"}],subentry_count:1,num_sponsoring:0,num_sponsored:0,data_attr:{},_links:{}});
 }
 if(path.startsWith("/transactions/")){
  const hash=path.split("/")[2],record=known.get(hash);
  if(!record)return reply(res,404,{status:404});
  if(path.endsWith("/operations"))return reply(res,200,{_embedded:{records:[record.op]},_links:{}});
  return reply(res,200,{hash,successful:true,source_account:wallet,created_at:record.at,_links:{}});
 }
 return reply(res,404,{status:404});
});
await new Promise(r=>horizon.listen(0,"127.0.0.1",r));
const portServer=createServer();await new Promise(r=>portServer.listen(0,"127.0.0.1",r));const port=portServer.address().port;await new Promise(r=>portServer.close(r));
const base="http://127.0.0.1:"+port;
let child,log="";
try {
 for(const item of [".next","node_modules"])await symlink(resolve(root,item),join(dir,item),"dir");
 for(const item of ["package.json","next.config.mjs"])await copyFile(resolve(root,item),join(dir,item));
 child=spawn(process.execPath,[resolve(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p",String(port)],{cwd:dir,env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",ANYWAY_LOCAL_QA:"1",ANYWAY_LOCAL_QA_HORIZON:"http://127.0.0.1:"+horizon.address().port,TEST_ISSUER_SECRET:issuer.secret(),TESTNET_FEE_SPONSOR_SECRET:feeSponsor.secret(),CLAIM_VAULT_KEY:randomBytes(32).toString("hex"),WEBHOOK_SECRET:randomBytes(32).toString("hex"),NEXT_PUBLIC_BASE_URL:base},stdio:["ignore","pipe","pipe"]});
 child.stdout.on("data",d=>log+=d);child.stderr.on("data",d=>log+=d);
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));if(i===59)throw Error("Server failed to start");}
 async function req(path,body,headers={},method){const r=await fetch(base+path,{method:method||(body?"POST":"GET"),headers:{"content-type":"application/json",...headers},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),headers:r.headers};}
 async function check(name,fn){await fn();checks.push(name);console.log("PASS",name);}
 const proof=(key)=>{const tx=new Stellar.TransactionBuilder(new Stellar.Account(key.publicKey(),"0"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.manageData({name:"anyway-owner-session",value:String(Date.now())})).setTimeout(180).build();tx.sign(key);return tx.toXDR();};
 let cookie,auth,secret,keyId,sdk;
 await check("public wallet directory rate limits before upstream work",async()=>{
   for(let i=0;i<60;i++)assert.equal((await req("/api/wallets")).status,503); // no project ID in isolated server
   const limited=await req("/api/wallets");assert.equal(limited.status,429);assert.equal(limited.headers.get("retry-after"),"60");
 });
 await check("issuer-only and no-store",async()=>{const r=await req("/api/sends?issuerOnly=1");assert.equal(r.status,200);assert.equal(r.data.issuer,issuer.publicKey());assert.match(r.headers.get("cache-control"),/no-store/);assert.equal(r.data.sends,undefined);});
 await check("destination check: valid, unready, unsupported asset, bad key",async()=>{assert.equal((await req("/api/check",{destination,asset:"USDC",network:"testnet"})).data.route,"direct");assert.equal((await req("/api/check",{destination:otherAddress,asset:"USDC",network:"testnet"})).data.route,"claimable");assert.equal((await req("/api/check",{destination:otherAddress,asset:"USDC",network:"testnet",directOnly:true})).data.route,"blocked");assert.equal((await req("/api/check",{destination:otherAddress,asset:"XLM",network:"testnet",directOnly:true})).data.route,"activate");assert.equal((await req("/api/check",{destination,asset:"BAD",network:"testnet"})).status,400);assert.equal((await req("/api/check",{destination,asset:"USDC"},{"x-api-key":"bad"})).status,401);});
 await check("wallet signature, HTTP-only session, matching owner, unauthenticated denied",async()=>{assert.equal((await req("/api/keys")).status,401);assert.equal((await req("/api/owner-session",{owner:wallet,network:"testnet",proofXdr:proof(other),cookie:true})).status,401);const r=await req("/api/owner-session",{owner:wallet,network:"testnet",proofXdr:proof(sender),cookie:true});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.token,undefined);assert.match(r.headers.get("set-cookie"),/HttpOnly/i);cookie=r.headers.get("set-cookie").split(";")[0];auth={cookie,"x-anyway-owner-token":"cookie-session:"+wallet};assert.equal((await req("/api/keys",null,auth)).status,200);assert.equal((await req("/api/keys",null,{cookie,"x-anyway-owner-token":"cookie-session:"+otherAddress})).status,401);});
 await check("create real API key and run SDK",async()=>{const r=await req("/api/keys",{name:"Integration smoke"},auth);assert.equal(r.status,200,JSON.stringify(r.data));secret=r.data.secret;const listing=await req("/api/keys",null,auth);assert(!JSON.stringify(listing.data).includes(secret));keyId=listing.data.keys[0].id;const source=await readFile(resolve(root,"lib/sdk.ts"),"utf8");const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;const {Anyway}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));sdk=new Anyway(secret,base);assert.equal((await sdk.check(destination)).route,"direct");});
 function payment(i){const hash=i.toString(16).padStart(64,"0"),at=new Date(Date.now()-i*1000).toISOString();known.set(hash,{at,op:{type:"payment",source_account:wallet,from:wallet,to:destination,asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:issuer.publicKey(),amount:"4.2500000"}});return {id:"qa-send-"+i,amount:"4.25",asset:"USDC",issuer:issuer.publicKey(),destination,contact:destination,note:"QA",route:"direct",status:"landed",createdAt:at,expiresAt:new Date(Date.now()+86400000).toISOString(),createTx:hash,network:"testnet",sender:wallet};}
 const rows=[payment(1),payment(2),payment(3)];
 await check("SDK record signed-transaction fixture, validate issuer/amount, prevent duplicate IDs and hashes",async()=>{await assert.rejects(sdk.recordSend({record:{...rows[0],amount:"4.26"}}));await assert.rejects(sdk.recordSend({record:{...rows[0],issuer:otherAddress}}));for(const r of rows)assert.equal((await sdk.recordSend({record:r})).send.status,"landed");assert.equal((await sdk.recordSend({record:rows[0]})).send.id,rows[0].id);await assert.rejects(sdk.recordSend({record:{...rows[0],id:"duplicate99"}}));});
 await check("SDK pagination and scoped public reads",async()=>{const a=await sdk.listSendsPage({limit:2,network:"testnet"});assert.equal(a.sends.length,2);assert(a.nextCursor);const b=await sdk.listSendsPage({limit:2,network:"testnet",cursor:a.nextCursor});assert.equal(b.sends.length,1);assert(!b.nextCursor);assert.equal(new Set([...a.sends,...b.sends].map(r=>r.id)).size,3);assert.equal((await req("/api/sends?sender="+otherAddress)).data.sends.length,0);assert.equal((await req("/api/sends?sender="+wallet)).data.sends[0].masked,true);assert.equal((await sdk.getSend(rows[0].id)).send.note,"QA");});
 await check("server filters, receiver ownership, aggregate all records",async()=>{assert.equal((await req("/api/sends?sender="+wallet+"&status=waiting")).data.sends.length,0);assert.equal((await req("/api/sends?sender="+wallet+"&status=landed&limit=1")).data.sends.length,1);assert.equal((await req("/api/receivers")).status,401);const r=await req("/api/receivers?network=testnet",null,auth);assert.equal(r.status,200);assert.equal(r.data.receivers[0].count,3);assert.equal(r.data.receivers[0].totals.USDC,"12.75");});
 await check("reject unverified personal data and unauthorized jobs",async()=>{assert.equal((await req("/api/users",{email:"audit@example.test",publicKey:wallet,consentPromo:true})).status,403);assert.equal((await req("/api/jobs")).status,401);assert.equal((await req("/api/health")).status,503);});
 await check("reject an unapproved sponsor transaction",async()=>{const tx=new Stellar.TransactionBuilder(new Stellar.Account(wallet,"0"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.PUBLIC}).addOperation(Stellar.Operation.payment({destination,asset:Stellar.Asset.native(),amount:"1"})).setTimeout(180).build();tx.sign(sender);assert.equal((await req("/api/sponsor",{action:"submit",network:"mainnet",xdr:tx.toXDR()})).status,403);});
 await check("receipt verifies stored send and fake activity rejected",async()=>{const receipt=(await req("/api/receipt/"+rows[0].id)).data.receipt;assert.equal(receipt.amount,"4.25");assert.equal(receipt.status,"landed");assert.equal(receipt.receivingWallet,destination);assert.equal((await req("/api/activity",{wallet,kind:"wallet",title:"fake"})).status,400);assert.equal((await req("/api/activity",{wallet,kind:"swap",txHash:rows[0].createTx,amount:"9999"})).status,400);assert.equal((await req("/api/receipt/missing")).status,404);});
 await check("webhook settings validation, no secret echo, scoped revoke",async()=>{assert.equal((await req("/api/dev-config",{owner:wallet,webhookUrl:"https://127.0.0.1/"},auth)).status,400);const r=await req("/api/dev-config",{owner:wallet,webhookUrl:"https://example.com/webhook",webhookSecret:"example-qa-only-secret"},auth);assert.equal(r.status,200,JSON.stringify(r.data));assert(!JSON.stringify(r.data).includes("example-qa-only-secret"));assert.equal((await req("/api/keys",{action:"revoke",id:keyId},auth)).status,200);await assert.rejects(sdk.check(destination));});
 await check("reject a one-stroop mismatch that floating point previously accepted",async()=>{
   const amount="922337203685.4775806",mismatch="922337203685.4775807";
   assert.equal(Number(amount),Number(mismatch));
   const tx=new Stellar.TransactionBuilder(new Stellar.Account(wallet,"99"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.payment({destination,asset:new Stellar.Asset("USDC",issuer.publicKey()),amount})).setTimeout(900).build();tx.sign(sender);
   const record={...rows[0],id:"precision-qa",amount:mismatch,createTx:Buffer.from(tx.hash()).toString("hex")};
   const r=await req("/api/transfer-intents",{action:"prepare",signedXdr:tx.toXDR(),capability:randomBytes(32).toString("base64url"),payload:{record}});
   assert.equal(r.status,503);
 });
 await check("signed durable intent before broadcast, recover same transfer only",async()=>{
   const tx=new Stellar.TransactionBuilder(new Stellar.Account(wallet,"100"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.payment({destination,asset:new Stellar.Asset("USDC",issuer.publicKey()),amount:"4.25"})).setTimeout(900).build();tx.sign(sender);
   const hash=Buffer.from(tx.hash()).toString("hex"),capability=randomBytes(32).toString("base64url");
   const r={...rows[0],id:"journal-qa",createTx:hash};
   const intent={action:"prepare",signedXdr:tx.toXDR(),capability,payload:{record:r}};
   assert.equal((await req("/api/transfer-intents",{...intent,payload:{record:{...r,amount:"75"}}})).status,503);
   assert.equal((await req("/api/transfer-intents",intent)).status,200);
   assert.equal((await req("/api/transfer-intents",{action:"recover",id:r.id,capability:"wrong"})).status,404);
   assert.equal((await req("/api/transfer-intents",{action:"recover",id:r.id,capability})).status,202);
   known.set(hash,{at:r.createdAt,op:{type:"payment",source_account:wallet,from:wallet,to:destination,asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:issuer.publicKey(),amount:"4.2500000"}});
   const saved=await req("/api/transfer-intents",{action:"recover",id:r.id,capability});assert.equal(saved.status,200,JSON.stringify(saved.data));assert.equal(saved.data.send.createTx,hash);
   assert.equal((await req("/api/transfer-intents",{action:"recover",id:r.id,capability})).data.send.id,r.id);
 });
 await check("XLM activation direct journal validates starting balance and on-chain recipient",async()=>{
   const tx=new Stellar.TransactionBuilder(new Stellar.Account(wallet,"101"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.createAccount({destination:otherAddress,startingBalance:"2"})).setTimeout(900).build();tx.sign(sender);
   const hash=Buffer.from(tx.hash()).toString("hex"),capability=randomBytes(32).toString("base64url");
   const r={...rows[0],id:"activation-qa",amount:"2",asset:"XLM",issuer:"native",destination:otherAddress,contact:otherAddress,createTx:hash};
   const intent={action:"prepare",signedXdr:tx.toXDR(),capability,payload:{record:r}};
   assert.equal((await req("/api/transfer-intents",{...intent,payload:{record:{...r,amount:"3"}}})).status,503);
   assert.equal((await req("/api/transfer-intents",intent)).status,200);
   known.set(hash,{at:r.createdAt,op:{type:"create_account",source_account:wallet,funder:wallet,account:otherAddress,starting_balance:"2.0000000"}});
   const saved=await req("/api/transfer-intents",{action:"recover",id:r.id,capability});assert.equal(saved.status,200,JSON.stringify(saved.data));assert.equal(saved.data.send.status,"landed");
 });
 await check("fraud policy enforced by deployed routes; no email provider bypass",async()=>{
   const token=randomBytes(32).toString("base64url"), now=new Date();
   const waiting={...rows[0],id:"fraud-qa",contact:"receiver@example.test",route:"claimable",status:"waiting",expiresAt:new Date(now.getTime()+3600000).toISOString(),createTx:"f".repeat(64),claimTokenHash:createHash("sha256").update(token).digest("hex"),escrowSecretEnc:"fixture-never-decrypted"};
   const file=join(dir,"data","store.json");const store=JSON.parse(await readFile(file,"utf8"));store.sends.push(waiting);await writeFile(file,JSON.stringify(store));
   for(const action of ["cancel","edit-email"])assert.equal((await req("/api/sends/fraud-qa",{action,email:"attacker@example.test"})).status,409);
   assert.equal((await req("/api/claim",{action:"execute",id:waiting.id,token,destination})).status,403);
   assert.equal((await req("/api/claim",{action:"otp-send",id:waiting.id,token})).status,501);
   const pendingReceipt=(await req("/api/receipt/fraud-qa")).data.receipt;assert.equal(pendingReceipt.status,"unverified");assert.equal(pendingReceipt.receivingWallet,"");
   assert.equal((await req("/api/transfer-intents",{action:"prepare",payload:{record:{...waiting,network:"mainnet"}}})).status,403);
   assert.equal((await req("/api/sponsor",{action:"submit-sponsored",network:"mainnet"})).status,403);
 });
 await check("server-owned testnet email escrow binds recipient and signed payment",async()=>{
   const r={...rows[0],id:"escrow-qa",route:"claimable",status:"waiting",contact:"recipient@example.test",expiresAt:new Date(Date.now()+86400000).toISOString()};
   assert.equal((await req("/api/transfer-intents",{action:"escrow-prepare",...r,network:"mainnet"})).status,403);
   const res=await req("/api/transfer-intents",{action:"escrow-prepare",...r});assert.equal(res.status,200,JSON.stringify(res.data));
   assert.deepEqual(Object.keys(res.data).sort(),["destination","ticket"]);r.destination=res.data.destination;
   const before=Stellar.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(Date.parse(r.expiresAt)/1000)));
   const tx=new Stellar.TransactionBuilder(new Stellar.Account(wallet,"102"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.createClaimableBalance({asset:new Stellar.Asset("USDC",issuer.publicKey()),amount:r.amount,claimants:[new Stellar.Claimant(r.destination,before),new Stellar.Claimant(wallet,Stellar.Claimant.predicateNot(before))]})).setTimeout(180).build();tx.sign(sender);
   const payload={record:r,claimToken:randomBytes(32).toString("base64url"),escrowTicket:res.data.ticket};
   const intent={action:"prepare",signedXdr:tx.toXDR(),capability:randomBytes(32).toString("base64url"),payload};
   for(const bad of [{...payload,record:{...r,contact:"attacker@example.test"}},{...payload,escrowTicket:"invalid"},{...payload,escrowSecret:sender.secret()}])assert.equal((await req("/api/transfer-intents",{...intent,payload:bad})).status,503);
   assert.equal((await req("/api/transfer-intents",intent)).status,200);
 });
 await check("ordinary fee sponsorship is disabled even with a signed journal",async()=>{
   const feeWallet=feeSender.publicKey();
   assert.equal((await req("/api/sponsor",{action:"status",network:"testnet"})).data.directFeeAvailable,false);
   const tx=new Stellar.TransactionBuilder(new Stellar.Account(feeWallet,"100"),{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET}).addOperation(Stellar.Operation.payment({destination,asset:new Stellar.Asset("USDC",issuer.publicKey()),amount:"4.25"})).setTimeout(180).build();tx.sign(feeSender);
   const record={...rows[0],id:"fee-cover-qa",sender:feeWallet,createTx:Buffer.from(tx.hash()).toString("hex")};
   const capability=randomBytes(32).toString("base64url");
   const body={action:"submit-direct-fee",network:"testnet",xdr:tx.toXDR(),id:record.id,capability};
   assert.equal((await req("/api/sponsor",{...body,network:"mainnet"})).status,403);
   assert.equal((await req("/api/sponsor",body)).status,403);
   assert.equal((await req("/api/transfer-intents",{action:"prepare",signedXdr:tx.toXDR(),capability,payload:{record}})).status,200);
   assert.equal((await req("/api/sponsor",{...body,capability:"wrong"})).status,403);
   const covered=await req("/api/sponsor",body);assert.equal(covered.status,403,JSON.stringify(covered.data));assert.equal(feeBroadcasts,0);
   assert.equal((await req("/api/sponsor",body)).status,403);assert.equal(feeBroadcasts,0);
 });
 await check("logout clears cookie",async()=>{const r=await req("/api/owner-session",null,{},"DELETE");assert.match(r.headers.get("set-cookie"),/Max-Age=0/i);});
 console.log(JSON.stringify({passed:checks.length,checks},null,2));
} catch(e){console.error(e.message);console.error(log.slice(-2500));process.exitCode=1;}finally{if(child){child.kill();await new Promise(r=>child.once("exit",r));}await new Promise(r=>horizon.close(r));await rm(dir,{recursive:true,force:true});}
