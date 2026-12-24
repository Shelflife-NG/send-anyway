import * as S from "@stellar/stellar-sdk";
import crypto from "crypto";
const BASE="http://localhost:3210";
const horizon=new S.Horizon.Server("https://horizon-testnet.stellar.org");
const pass=S.Networks.TESTNET;
const j=async(r)=>{const d=await r.json().catch(()=>({}));return{status:r.status,data:d}};
const post=async(path,body,headers={})=>j(await fetch(BASE+path,{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)}));
const get=async(path,headers={})=>j(await fetch(BASE+path,{headers}));
function assert(c,m){if(!c)throw new Error("ASSERT "+m);console.log("ok",m)}
const sender=S.Keypair.random(), receiver=S.Keypair.random();
await fetch(`https://friendbot.stellar.org?addr=${sender.publicKey()}`);
await fetch(`https://friendbot.stellar.org?addr=${receiver.publicKey()}`);
let r=await get("/api/sends"); assert(r.data.sends.length===0,"public sends empty");
const issuer=r.data.issuer; const asset=new S.Asset("USDC",issuer);
// sponsor setup sender+receiver
for(const kp of [sender,receiver]){
  r=await post("/api/sponsor",{destination:kp.publicKey(),asset:"USDC",network:"testnet"});
  assert(r.data.xdr,"sponsor xdr "+kp.publicKey().slice(0,6));
  const tx=S.TransactionBuilder.fromXDR(r.data.xdr,pass); tx.sign(kp);
  r=await post("/api/sponsor",{action:"submit",xdr:tx.toXDR(),network:"testnet"});
  assert(r.data.hash,"sponsor submit");
}
r=await post("/api/test-funds",{destination:sender.publicKey()}); assert(r.status===200,"test funds");
// owner session proof (account seq 0 builder like UI)
async function proof(kp,name,value){
  const tx=new S.TransactionBuilder(new S.Account(kp.publicKey(),"0"),{fee:S.BASE_FEE,networkPassphrase:pass})
    .addOperation(S.Operation.manageData({name,value})).setTimeout(180).build();
  tx.sign(kp); return tx.toXDR();
}
r=await post("/api/owner-session",{owner:sender.publicKey(),network:"testnet",proofXdr:await proof(sender,"anyway-owner-session",String(Date.now()))});
assert(r.data.token,"owner session"); const token=r.data.token;
const auth={"x-anyway-owner-token":token};
r=await get("/api/keys"); assert(r.status===401,"keys no auth 401");
r=await post("/api/keys",{name:"E2E"},auth); assert(r.data.secret,"key create"); const apiKey=r.data.secret; const keyId=r.data.key.id;
r=await post("/api/check",{destination:receiver.publicKey(),asset:"USDC",network:"testnet"},{"x-api-key":"anyway_wrong"});
assert(r.status===401,"wrong key check 401");
r=await post("/api/check",{destination:receiver.publicKey(),asset:"USDC",network:"testnet"},{"x-api-key":apiKey});
assert(r.data.route==="direct","check direct with key");
// dev config own resend (fake) + webhook to live receiver (exists check only there) -> use example invalid to see retry log? use https://sendanyway.treshtech.dev/api/webhook-receiver
r=await post("/api/dev-config",{owner:sender.publicKey(),network:"testnet",emailFrom:"claims@example.com",resendKey:"re_fake_e2e",webhookUrl:"https://sendanyway.treshtech.dev/api/webhook-receiver",webhookSecret:"e2e-webhook-secret"},auth);
assert(r.data.ok && r.data.config.hasResendKey,"dev config save with session");
r=await get("/api/dev-config",auth); assert(r.data.config.emailFrom==="claims@example.com","dev config read auth");
r=await get("/api/dev-config"); assert(r.status===401,"dev config no auth 401");

async function makeSend(contact,amount){
  const escrow=S.Keypair.random();
  const acct=await horizon.loadAccount(sender.publicKey());
  const expires=new Date(Date.now()+7*864e5);
  const tx=new S.TransactionBuilder(acct,{fee:S.BASE_FEE,networkPassphrase:pass})
    .addOperation(S.Operation.createClaimableBalance({asset,amount,claimants:[
      new S.Claimant(escrow.publicKey(),S.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expires/1000)))),
      new S.Claimant(sender.publicKey(),S.Claimant.predicateNot(S.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expires/1000))))),
    ]})).setTimeout(180).build();
  tx.sign(sender);
  const res=await horizon.submitTransaction(tx);
  const balanceId=S.getClaimableBalanceIdFromResult(S.xdr.TransactionResult.fromXdr(res.result_xdr,"base64"),0);
  const id=crypto.randomBytes(6).toString("hex");
  const record={id,amount,asset:"USDC",issuer,destination:escrow.publicKey(),contact,note:"e2e",route:"claimable",status:"waiting",createdAt:new Date().toISOString(),expiresAt:expires.toISOString(),createTx:res.hash,balanceId,network:"testnet",sender:sender.publicKey()};
  const claimToken=crypto.randomBytes(32).toString("base64url");
  const packed=Buffer.from(JSON.stringify(record)).toString("base64url");
  const claimLink=`/claim/${id}#${claimToken}.${packed}`;
  return {escrow,record,claimToken,claimLink};
}
// send 1 via API key -> own resend attempted (fake -> failed), webhook dev target
const s1=await makeSend("receiver-e2e@example.com","3");
r=await post("/api/sends",{record:s1.record,claimLink:s1.claimLink,escrowSecret:s1.escrow.secret(),claimToken:s1.claimToken},{"x-api-key":apiKey});
assert(r.data.send?.id===s1.record.id,"record via api key "+JSON.stringify(r.data).slice(0,200));
console.log("emailStatus",r.data.send.emailStatus,"viaApi",r.data.send.viaApi);
assert(r.data.send.viaApi===true,"viaApi tagged");
assert(r.data.send.emailStatus==="failed","own resend attempted and failed with fake key");
// privacy
r=await get(`/api/sends?sender=${sender.publicKey()}`);
assert(r.data.sends.length>=1 && r.data.sends[0].contact.includes("***"),"masked sender list");
r=await get(`/api/sends/${s1.record.id}`);
assert(r.data.send.contact.includes("***") && !r.data.send.note,"masked single");
r=await get(`/api/sends/${s1.record.id}`,{"x-claim-token":s1.claimToken});
assert(r.data.send.contact==="receiver-e2e@example.com","claim token full view");
r=await get("/api/sends",{"x-api-key":apiKey});
assert(r.data.sends.some(s=>s.id===s1.record.id && s.contact==="receiver-e2e@example.com"),"api key full list");
console.log("webhooks",r.data.webhooks.slice(0,3));
// claim fresh escrow first try (OTP: creds exist fake, otpVerified required -> execute should 403 first)
r=await post("/api/claim",{action:"execute",id:s1.record.id,token:s1.claimToken,destination:receiver.publicKey()});
assert(r.status===403,"otp gate with dev creds: "+JSON.stringify(r.data));
// remove dev resend by saving empty? blank keeps. Use second send wallet route (no api key) for claim proof
const s2=await makeSend("receiver2-e2e@example.com","2");
r=await post("/api/sends",{record:s2.record,claimLink:s2.claimLink,escrowSecret:s2.escrow.secret(),claimToken:s2.claimToken});
assert(r.data.send?.id===s2.record.id,"record wallet send");
console.log("wallet emailStatus",r.data.send.emailStatus);
r=await post("/api/claim",{action:"execute",id:s2.record.id,token:s2.claimToken,destination:receiver.publicKey()});
assert(r.data.ok && r.data.hash,"claim fresh escrow first try "+JSON.stringify(r.data));
const recvAcct=await horizon.loadAccount(receiver.publicKey());
console.log("receiver USDC",recvAcct.balances.find(b=>b.asset_code==="USDC")?.balance);
// send 3 edit-email + resend + cancel proofs
const s3=await makeSend("wrong-e2e@example.com","1");
r=await post("/api/sends",{record:s3.record,claimLink:s3.claimLink,escrowSecret:s3.escrow.secret(),claimToken:s3.claimToken});
assert(r.data.send?.id===s3.record.id,"record s3");
r=await post(`/api/sends/${s3.record.id}`,{action:"edit-email",email:"right-e2e@example.com",proofXdr:await proof(sender,"sa-action",`edit-email:${s3.record.id}`)});
assert(r.data.send?.contact==="right-e2e@example.com" && r.data.claimLink,"edit-email proof "+JSON.stringify(r.data).slice(0,200));
const newToken=r.data.claimLink.split("#")[1].split(".")[0];
r=await post("/api/claim",{action:"execute",id:s3.record.id,token:s3.claimToken,destination:receiver.publicKey()});
assert(r.status===400,"old token dead");
r=await post(`/api/sends/${s3.record.id}`,{action:"cancel",proofXdr:await proof(sender,"sa-action",`cancel:${s3.record.id}`)});
assert(r.data.send?.status==="cancelled","cancel proof refund "+JSON.stringify(r.data).slice(0,200));
// webhook receiver HMAC
const payload=JSON.stringify({event:"send.claimed",sendId:"x"});
const sig=crypto.createHmac("sha256",process.env.WEBHOOK_SECRET||"send-anyway-local-webhook-secret").update(payload).digest("hex");
let wr=await fetch(BASE+"/api/webhook-receiver",{method:"POST",headers:{"content-type":"application/json","x-anyway-signature":"bad"},body:payload});
assert(wr.status===401,"webhook bad sig 401");
wr=await fetch(BASE+"/api/webhook-receiver",{method:"POST",headers:{"content-type":"application/json","x-anyway-signature":sig},body:payload});
assert(wr.status===200,"webhook good sig 200");
// revoke key then auth fails
r=await post("/api/keys",{action:"revoke",id:keyId},auth); assert(r.data.ok,"revoke key");
r=await get("/api/sends",{"x-api-key":apiKey}); assert(r.status===401,"revoked key 401");
console.log("E2E ALL PASS sender",sender.publicKey());
