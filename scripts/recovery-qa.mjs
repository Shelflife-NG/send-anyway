// Explicit opt-in. Isolated build, disposable Stellar Testnet keys; no
// production database, mail, existing balance or real funds touched.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {mkdtemp,symlink,copyFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {randomBytes,createHash} from "node:crypto";
import * as S from "@stellar/stellar-sdk";
if(process.env.RUN_TESTNET_QA!=="1")throw Error("Opt in with RUN_TESTNET_QA=1");
const root=process.cwd(),dir=await mkdtemp(join(tmpdir(),"anyway-recovery-"));
const sender=S.Keypair.random(),recipient=S.Keypair.random(),dest=recipient.publicKey(),wallet=sender.publicKey(),pass=S.Networks.TESTNET,h=new S.Horizon.Server("https://horizon-testnet.stellar.org"),base="http://127.0.0.1:3219";
let child;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function req(path,body){const res=await fetch(base+path,{method:body?"POST":"GET",headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json()};}
try{
 await symlink(resolve(root,"node_modules"),join(dir,"node_modules"));await symlink(resolve(root,".next"),join(dir,".next"));await copyFile(resolve(root,"package.json"),join(dir,"package.json"));await copyFile(resolve(root,"next.config.mjs"),join(dir,"next.config.mjs"));
 child=spawn(process.execPath,[resolve(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p","3219"],{cwd:dir,env:{...Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(https?_proxy|no_proxy|all_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|NODE_USE_ENV_PROXY)$/i.test(k))),PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",ANYWAY_LOCAL_QA:"1",TEST_ISSUER_SECRET:sender.secret(),CLAIM_VAULT_KEY:randomBytes(32).toString("hex"),WEBHOOK_SECRET:randomBytes(32).toString("hex"),NEXT_PUBLIC_BASE_URL:base},stdio:"ignore"});
 for(let i=0;i<40;i++){try{if((await req("/api/sends?issuerOnly=1")).status===200)break;}catch{}await pause(300);}
 execFileSync("curl",["-fsS","--max-time","45","https://friendbot.stellar.org?addr="+wallet],{stdio:"ignore"});
 await h.loadAccount(wallet);
 const expiry=new Date(Math.floor(Date.now()/1000)*1000+3600000),predicate=S.Claimant.predicateBeforeAbsoluteTime(String(expiry.getTime()/1000));
 const asset=new S.Asset("USDC",wallet),make=async()=>new S.TransactionBuilder(await h.loadAccount(wallet),{fee:S.BASE_FEE,networkPassphrase:pass}).addOperation(S.Operation.createClaimableBalance({asset,amount:"1",claimants:[new S.Claimant(dest,predicate),new S.Claimant(wallet,S.Claimant.predicateNot(predicate))]})).setTimeout(120).build();
 // Old unrecorded transfer: direct claimable payment to unactivated address.
 const legacy=await make();legacy.sign(sender);const legacyResult=await h.submitTransaction(legacy);
 const balanceId=S.getClaimableBalanceIdFromResult(S.xdr.TransactionResult.fromXdr(legacyResult.result_xdr,"base64"),0);
 let r=await req("/api/address-claims?wallet="+dest+"&network=testnet");assert.equal(r.status,200,JSON.stringify(r.data));assert(r.data.claims.some(c=>c.balanceId===balanceId));console.log("PASS discover incoming USDC for unactivated recipient");
 const proof=new S.TransactionBuilder(new S.Account(dest,"0"),{fee:S.BASE_FEE,networkPassphrase:pass}).addOperation(S.Operation.manageData({name:"sa-recover",value:createHash("sha256").update(balanceId).digest("hex")})).setTimeout(180).build();proof.sign(recipient);
 r=await req("/api/address-claims",{wallet:dest,network:"testnet",balanceId,proofXdr:proof.toXDR()});assert.equal(r.status,200,JSON.stringify(r.data));const recoveredId=r.data.id;assert.equal((await req("/api/sends/"+recoveredId)).data.send.destination,dest);console.log("PASS recipient-signed recovery records real historical balance");
 // Journal records intent before a new payment is actually broadcast.
 const tx=await make();tx.sign(sender);const id=randomBytes(12).toString("hex"),capability=randomBytes(32).toString("base64url"),hash=Buffer.from(tx.hash()).toString("hex");
 const record={id,amount:"1",asset:"USDC",issuer:wallet,destination:dest,contact:dest,note:"",route:"claimable",status:"waiting",createdAt:new Date().toISOString(),expiresAt:expiry.toISOString(),network:"testnet",sender:wallet};
 r=await req("/api/transfer-intents",{action:"prepare",signedXdr:tx.toXDR(),capability,payload:{record}});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.hash,hash);
 r=await req("/api/transfer-intents",{action:"recover",id,capability});assert.equal(r.status,202);
 await h.submitTransaction(tx);
 r=await req("/api/transfer-intents",{action:"recover",id,capability});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.send.createTx,hash);assert(r.data.send.balanceId);assert.equal((await req("/api/transfer-intents",{action:"recover",id,capability})).data.send.id,id);console.log("PASS journal survives separate requests; confirmed live transfer recorded once");
 // Actually activate recipient and claim the historically missing payment.
 r=await req("/api/sponsor",{destination:dest,network:"testnet",asset:"USDC"});assert.equal(r.status,200,JSON.stringify(r.data));const setup=S.TransactionBuilder.fromXDR(r.data.xdr,pass);setup.sign(recipient);
 r=await req("/api/sponsor",{action:"submit",network:"testnet",xdr:setup.toXDR(),setupGrant:r.data.setupGrant});assert.equal(r.status,200,JSON.stringify(r.data));
 const claim=new S.TransactionBuilder(await h.loadAccount(dest),{fee:S.BASE_FEE,networkPassphrase:pass}).addOperation(S.Operation.claimClaimableBalance({balanceId})).setTimeout(120).build();claim.sign(recipient);
 r=await req("/api/sponsor",{action:"feebump",network:"testnet",sendId:recoveredId,xdr:claim.toXDR()});assert.equal(r.status,200,JSON.stringify(r.data));
 r=await req("/api/sends/"+recoveredId,{action:"claimed",claimTx:r.data.hash,destination:dest});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.send.status,"claimed");const a=await h.loadAccount(dest);assert.equal(Number(a.balances.find(b=>b.asset_code==="USDC"&&b.asset_issuer===wallet)?.balance),1);console.log("PASS unactivated recipient funded and actual recovered USDC claimed");
}finally{if(child){child.kill("SIGTERM");await pause(400);}await rm(dir,{recursive:true,force:true});}
