// Deploy this as a separate private service, with its own database and IAM.
// The app receives no escrow private key, KMS access token, or OTP hash.
import {createServer} from "node:http";
import {randomBytes,randomInt,createHmac} from "node:crypto";
import {neon} from "@neondatabase/serverless";
import * as S from "@stellar/stellar-sdk";
import {reservation,validateDepositXdr,verifyDeposit,validateResendProof,hash,equal,tokenShape} from "./validation.mjs";
import {signTestnetClaim} from "../../experiments/managed-signer/sign.mjs";
import {verifyLiveBalance} from "../../experiments/managed-signer/authorize.mjs";
const env=process.env;
export function createAuthority({sql,chain,escrow,issuer,secret,sendCode,sign,now=()=>Date.now()}){
  const random=()=>randomBytes(32).toString("base64url");
  const otpHash=(id,code)=>createHmac("sha256",secret).update(id+":"+code).digest("hex");
  async function row(id){
    const r=(await sql`select *,expires_at as "expiresAt", balance_id as "balanceId",bound_hash as "createTx" from email_escrows where id=${id}`)[0];
    if(!r)throw Error("Payment not found.");
    return {...r,expiresAt:new Date(r.expiresAt).toISOString(),status:"waiting"};
  }
  async function authorized(body){
    const r=await row(body.id);
    if(!r.balance_id||!tokenShape(body.token)||!equal(r.claim_token_hash,hash(body.token)))throw Error("Invalid claim link.");
    return r;
  }
  async function lock(){
    const holder=random();
    const result=await sql`insert into authority_locks(key,holder,expires_at) values('payout',${holder},now()+interval '3 minutes')
      on conflict(key) do update set holder=excluded.holder,expires_at=excluded.expires_at where authority_locks.expires_at<now() returning holder`;
    if(!result.length)throw Error("Claim processing is busy; retry shortly.");
    return ()=>sql`delete from authority_locks where key='payout' and holder=${holder}`;
  }
  async function confirmed(hashValue){
    try{const tx=await chain.transactions().transaction(hashValue).call();return tx.successful===true;}
    catch(e){if(e?.response?.status===404)return false;throw e;}
  }
  return async function action(body){
    if(body.action==="reserve"){
      const r=reservation(body,escrow,issuer,now()),ticket=random(),ticketHash=hash(ticket);
      // Fail before deposit if the independently controlled payout account
      // cannot hold the asset or pay minimum fees. No sender money is locked.
      const account=await chain.loadAccount(escrow),latest=await chain.ledgers().order("desc").limit(1).call();
      const baseReserve=Number(latest.records[0]?.base_reserve_in_stroops)/1e7;
      const native=account.balances?.find(b=>b.asset_type==="native");
      const minimum=baseReserve*(2+Number(account.subentry_count||0)+Number(account.num_sponsoring||0)-Number(account.num_sponsored||0));
      if(!Number.isFinite(baseReserve)||baseReserve<=0||!native||Number(native.balance)-Number(native.selling_liabilities||0)-minimum<0.001)throw Error("Claim service fees are not funded.");
      if(r.asset==="USDC"){
        const trust=account.balances.find(b=>b.asset_code==="USDC"&&b.asset_issuer===issuer);
        if(!trust||trust.is_authorized===false||Number(trust.limit)-Number(trust.balance)-Number(trust.buying_liabilities||0)<Number(r.amount))throw Error("Claim service cannot hold USDC.");
      }
      await sql`insert into email_escrows(id,network,sender,contact,destination,asset,issuer,amount,expires_at,ticket_hash)
        values(${r.id},'testnet',${r.sender},${r.contact},${r.destination},${r.asset},${r.issuer},${r.amount},${r.expiresAt},${ticketHash})`;
      return {destination:escrow,ticket:"managed-v1:"+ticket,memoHash:ticketHash};
    }
    if(body.action==="bind"||body.action==="register"){
      const r=await row(body.id);
      const ticket=String(body.ticket||"").replace(/^managed-v1:/,"");
      if(!tokenShape(ticket)||!equal(r.ticket_hash,hash(ticket)))throw Error("Invalid reservation.");
      for(const k of ["network","sender","contact","destination","asset","issuer"])
        if(body.record?.[k]!==r[k])throw Error("Reservation details changed.");
      if(Number(body.record?.amount)!==Number(r.amount)||Math.floor(Date.parse(body.record?.expiresAt)/1000)!==Date.parse(r.expiresAt)/1000)throw Error("Reservation details changed.");
      if(body.action==="bind"){
        if(Date.parse(r.expiresAt)<=now())throw Error("Reservation expired.");
        const approved=validateDepositXdr(r,r.ticket_hash,body.xdr);
        const rows=await sql`update email_escrows set bound_hash=${approved} where id=${r.id} and (bound_hash is null or bound_hash=${approved}) returning id`;
        if(!rows.length)throw Error("Reservation already bound.");
        return {ok:true,hash:approved};
      }
      if(!r.bound_hash||body.record?.createTx!==r.bound_hash||!tokenShape(body.claimToken))throw Error("Deposit not approved.");
      if(r.balance_id){
        if(!equal(r.claim_token_hash,hash(body.claimToken)))throw Error("Claim token changed.");
        return {ok:true,balanceId:r.balance_id};
      }
      const balanceId=await verifyDeposit(r,r.bound_hash,chain);
      const result=await sql`update email_escrows set balance_id=${balanceId},claim_token_hash=${hash(body.claimToken)}
        where id=${r.id} and balance_id is null returning id`;
      if(!result.length)throw Error("Payment registration is concurrent. Retry.");
      return {ok:true,balanceId};
    }
    if(body.action==="rotate"){
      const r=await row(body.id);
      if(!r.balance_id||!tokenShape(body.newToken)||Date.parse(r.expiresAt)<=now())throw Error("This claim cannot be resent.");
      const proof=validateResendProof(r,body.proofXdr,now());
      // The app cannot change the recipient or rotate a live OTP grant.
      const changed=await sql`with consumed as (
        insert into authority_resend_proofs(proof_hash) values(${proof}) on conflict do nothing returning proof_hash
      ) update email_escrows set claim_token_hash=${hash(body.newToken)},otp_hash=null,otp_expires_at=null,
        grant_hash=null,grant_expires_at=null where id=${r.id} and payout_hash is null
        and (grant_expires_at is null or grant_expires_at<=now()) and exists(select 1 from consumed) returning id`;
      if(!changed.length)throw Error("Resend approval is stale or a claim is in progress.");
      return {ok:true};
    }
    if(body.action==="status"){
      const r=await row(body.id);
      if(!r.payout_hash)return {pending:false};
      const settled=Boolean(r.settled_at)||await confirmed(r.payout_hash);
      if(settled&&!r.settled_at)await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
      return {pending:!settled,hash:r.payout_hash,destination:r.payout_recipient,settled};
    }
    const r=await authorized(body);
    if(body.action==="execute"&&r.settled_at){
      if(body.destination!==r.payout_recipient||!equal(r.grant_hash,hash(String(body.grant||""))))throw Error("Claim already completed.");
      return {ok:true,hash:r.payout_hash,destination:r.payout_recipient};
    }
    if(Date.parse(r.expiresAt)<=now()||r.settled_at)throw Error("Claim window is closed.");
    if(body.action==="otp-send"){
      const code=String(randomInt(100000,1000000));
      const updated=await sql`update email_escrows set otp_hash=${otpHash(r.id,code)},otp_expires_at=now()+interval '10 minutes',otp_sent_at=now(),
        otp_attempts=0,otp_send_count=otp_send_count+1,grant_hash=null,grant_expires_at=null
        where id=${r.id} and payout_hash is null and (otp_sent_at is null or otp_sent_at<now()-interval '1 minute')
        and (grant_expires_at is null or grant_expires_at<now()) and otp_send_count<20 returning id`;
      if(!updated.length)throw Error("Wait before requesting another code or complete your current claim.");
      await sendCode(r.contact,code);
      return {ok:true,emailConfigured:true};
    }
    if(body.action==="otp-verify"){
      const grant=random();
      // A conditional UPDATE consumes exactly one correct, unexpired OTP.
      const match=await sql`update email_escrows set grant_hash=${hash(grant)},grant_expires_at=now()+interval '10 minutes',otp_hash=null,otp_expires_at=null
        where id=${r.id} and otp_hash=${otpHash(r.id,String(body.code||""))} and otp_expires_at>now() and otp_attempts<6 returning id`;
      if(!match.length){await sql`update email_escrows set otp_attempts=otp_attempts+1 where id=${r.id} and otp_hash is not null`;throw Error("Code is incorrect or expired.");}
      return {ok:true,grant};
    }
    if(body.action!=="execute")throw Error("Unknown action.");
    if(!S.StrKey.isValidEd25519PublicKey(body.destination)||body.destination===escrow||!tokenShape(body.grant)||!equal(r.grant_hash,hash(body.grant)))throw Error("Verify your email first.");
    const release=await lock();
    try{
      const current=await authorized(body);
      if(!equal(current.grant_hash,hash(body.grant)))throw Error("Grant changed.");
      if(current.payout_hash){
        if(current.payout_recipient!==body.destination)throw Error("A different payout is already pending.");
        if(!await confirmed(current.payout_hash)){
          if(!current.payout_xdr||Date.parse(current.payout_valid_until)<=now())throw Error("Payout needs ledger reconciliation; do not send again.");
          const result=await chain.submitTransaction(S.TransactionBuilder.fromXDR(current.payout_xdr,S.Networks.TESTNET));
          if(result.hash!==current.payout_hash)throw Error("Unexpected payout hash.");
        }
        await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
        return {ok:true,hash:current.payout_hash,destination:body.destination};
      }
      if(Date.parse(current.grant_expires_at)<=now())throw Error("Verification expired.");
      verifyLiveBalance(current,await chain.claimableBalances().claimableBalance(current.balance_id).call(),now());
      const asset=current.asset==="XLM"?S.Asset.native():new S.Asset("USDC",current.issuer);
      const account=await chain.loadAccount(escrow);
      const deadline=Math.floor(Math.min(Date.parse(current.expiresAt),Date.parse(current.grant_expires_at),now()+60000)/1000);
      if(deadline<=now()/1000)throw Error("Verification expired.");
      const tx=new S.TransactionBuilder(account,{fee:S.BASE_FEE,networkPassphrase:S.Networks.TESTNET})
        .addOperation(S.Operation.claimClaimableBalance({balanceId:current.balance_id}))
        .addOperation(S.Operation.payment({destination:body.destination,asset,amount:current.amount}))
        .setTimebounds(0,deadline).build();
      const signed=await sign({xdr:tx.toXDR(),record:current,recipient:body.destination,grantExpiresAt:new Date(current.grant_expires_at).toISOString()});
      const txHash=Buffer.from(tx.hash()).toString("hex");
      // Durable exact envelope before broadcast. Retries never create a second payout.
      const journal=await sql`update email_escrows set payout_hash=${txHash},payout_recipient=${body.destination},
        payout_xdr=${signed},payout_valid_until=${new Date(deadline*1000).toISOString()} where id=${r.id} and payout_hash is null and grant_hash=${hash(body.grant)} returning id`;
      if(!journal.length)throw Error("Payout already pending.");
      const submitted=await chain.submitTransaction(S.TransactionBuilder.fromXDR(signed,S.Networks.TESTNET));
      if(submitted.hash!==txHash)throw Error("Unexpected payout hash.");
      await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
      return {ok:true,hash:txHash,destination:body.destination};
    }finally{await release();}
  };
}
async function metadataToken(){
  const response=await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",{headers:{"Metadata-Flavor":"Google"},signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error("Workload identity unavailable.");
  return (await response.json()).access_token;
}
export function start(){
  const required=["AUTHORITY_DATABASE_URL","AUTHORITY_API_TOKEN","AUTHORITY_OTP_KEY","AUTHORITY_ESCROW_PUBLIC_KEY","AUTHORITY_KMS_KEY_VERSION","AUTHORITY_RESEND_KEY","AUTHORITY_EMAIL_FROM"];
  if(required.some(k=>!env[k])||env.AUTHORITY_API_TOKEN.length<43||env.AUTHORITY_OTP_KEY.length<43||!S.StrKey.isValidEd25519PublicKey(env.AUTHORITY_ESCROW_PUBLIC_KEY))throw Error("Authority environment configuration is incomplete.");
  const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
  const action=createAuthority({sql:neon(env.AUTHORITY_DATABASE_URL),chain,escrow:env.AUTHORITY_ESCROW_PUBLIC_KEY,issuer:env.AUTHORITY_USDC_ISSUER,secret:env.AUTHORITY_OTP_KEY,
    sendCode:async(email,code)=>{
      const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+env.AUTHORITY_RESEND_KEY,"content-type":"application/json"},
        body:JSON.stringify({from:env.AUTHORITY_EMAIL_FROM,to:[email],subject:"Your Anyway claim code",text:"Your Anyway claim code is "+code+". It expires in 10 minutes. Never share this code."}),signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error("Email delivery failed.");
    },
    sign:async input=>signTestnetClaim(input,{keyVersion:env.AUTHORITY_KMS_KEY_VERSION,publicKey:env.AUTHORITY_ESCROW_PUBLIC_KEY,accessToken:await metadataToken()})
  });
  const server=createServer(async(req,res)=>{
    res.setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");
    function reply(status,data){res.writeHead(status);res.end(JSON.stringify(data));}
    if(req.method==="GET"&&req.url==="/health")return reply(200,{status:"ok",network:"testnet"});
    if(req.method!=="POST"||req.url!=="/action"||!equal(req.headers.authorization,"Bearer "+env.AUTHORITY_API_TOKEN))return reply(401,{error:"Unauthorized."});
    try{
      let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>65536){reply(413,{error:"Request too large."});req.destroy();return;}}
      return reply(200,await action(JSON.parse(raw)));
    }catch(e){return reply(400,{error:"Claim authority could not confirm the operation. Check the original payment before retrying."});}
  });
  server.listen(Number(env.PORT||8080),"0.0.0.0");return server;
}
if(process.argv[1]&&import.meta.url===new URL("file://"+process.argv[1]).href)start();
