// Shared core for Node or Workers. All durable state is in the independent database.
import {authorityNetwork} from "./networks.mjs";
import {sameStellarAmount,hasTrustlineCapacity,parseStellarAmount} from "../../lib/stellar-amount.mjs";
import {randomBytes,randomInt,createHmac} from "node:crypto";
import * as S from "@stellar/stellar-sdk";
import {reservation,validateDepositXdr,verifyDeposit,validateResendProof,hash,equal,tokenShape} from "./validation.mjs";
import {quoteActivationAllowance} from "../../lib/activation-deposit.mjs";
import {validateActivationDepositXdr,extractActivationBalanceIds,activationSettlementOperations,validateActivationSettlementXdr} from "./activation-protocol.mjs";
import {verifyLiveBalance} from "../../experiments/managed-signer/authorize.mjs";
export function createAuthority({sql,chain,escrow,issuer,secret,sendCode,sign,network="testnet",allowNew=true,enableActivation=false,now=()=>Date.now()}){
  const {passphrase}=authorityNetwork(network);
  const random=()=>randomBytes(32).toString("base64url");
  const otpHash=(id,code)=>createHmac("sha256",secret).update(id+":"+code).digest("hex");
  async function row(id){
    const r=(await sql`select *,expires_at as "expiresAt", balance_id as "balanceId",bound_hash as "createTx" from email_escrows where id=${id} and network=${network}`)[0];
    if(!r)throw Error("Payment not found.");
    return {...r,expiresAt:new Date(r.expiresAt).toISOString(),status:"waiting",activationDeposit:r.activation_deposit||undefined,claimFeeAllowance:r.claim_fee_allowance||undefined,activationBalanceId:r.activation_balance_id||undefined};
  }
  async function authorized(body){
    const r=await row(body.id);
    if(!r.balance_id||!tokenShape(body.token)||!equal(r.claim_token_hash,hash(body.token)))throw Error("Invalid claim link.");
    return r;
  }
  async function lock(){
    const holder=random();
    const result=await sql`insert into authority_locks(key,holder,expires_at) values(${network+':payout'},${holder},now()+interval '3 minutes')
      on conflict(key) do update set holder=excluded.holder,expires_at=excluded.expires_at where authority_locks.expires_at<now() returning holder`;
    if(!result.length)throw Error("Claim processing is busy; retry shortly.");
    return ()=>sql`delete from authority_locks where key=${network+':payout'} and holder=${holder}`;
  }
  async function confirmed(hashValue){
    try{const tx=await chain.transactions().transaction(hashValue).call();return tx.successful===true;}
    catch(e){if(e?.response?.status===404)return false;throw e;}
  }
  async function verifyWaitingActivation(r){
    verifyLiveBalance(r,await chain.claimableBalances().claimableBalance(r.balanceId).call(),now(),network);
    verifyLiveBalance({...r,asset:"XLM",issuer:"native",amount:r.activationDeposit,balanceId:r.activationBalanceId},
      await chain.claimableBalances().claimableBalance(r.activationBalanceId).call(),now(),network);
  }
  async function activationContext(r,recipient){
    await verifyWaitingActivation(r);
    let account=null;
    try{account=await chain.loadAccount(recipient);}catch(e){if(e?.response?.status!==404)throw e;}
    const latest=await chain.ledgers().order("desc").limit(1).call();
    const baseReserveStroops=String(latest.records[0]?.base_reserve_in_stroops??"");
    const source=await chain.loadAccount(escrow);
    const ctx={record:r,recipient,account,baseReserveStroops};
    const {operations,plan}=activationSettlementOperations(ctx);
    return {ctx,source,operations,plan};
  }
  return async function action(body){
    if(body.network!==undefined&&body.network!==network)throw Error("Authority network mismatch.");
    if(body.action==="reserve"){
      if(!allowNew)throw Error("New transfers are disabled.");
      const r=reservation(body,escrow,issuer,now(),network),ticket=random(),ticketHash=hash(ticket);
      // Fail before deposit if the independently controlled payout account
      // cannot hold the asset or pay minimum fees. No sender money is locked.
      const account=await chain.loadAccount(escrow),latest=await chain.ledgers().order("desc").limit(1).call();
      const rawReserve=String(latest.records[0]?.base_reserve_in_stroops??"");
      const entries=2+Number(account.subentry_count||0)+Number(account.num_sponsoring||0)-Number(account.num_sponsored||0);
      const native=account.balances?.find(b=>b.asset_type==="native");
      const balance=parseStellarAmount(native?.balance),liabilities=parseStellarAmount(native?.selling_liabilities??"0");
      if(!/^\d{1,19}$/.test(rawReserve)||BigInt(rawReserve)<=0n||!Number.isSafeInteger(entries)||entries<0||balance===null||liabilities===null||balance-liabilities-BigInt(rawReserve)*BigInt(entries)<10_000n)throw Error("Claim service fees are not funded.");
      if(r.asset==="USDC"){
        const trust=account.balances.find(b=>b.asset_code==="USDC"&&b.asset_issuer===issuer);
        if(!hasTrustlineCapacity(trust,r.amount))throw Error("Claim service cannot hold USDC.");
      }
      const quote=enableActivation&&r.asset==="USDC"?quoteActivationAllowance(rawReserve):null;
      if(quote){
        await sql`insert into email_escrows(id,network,sender,contact,destination,asset,issuer,amount,expires_at,ticket_hash,activation_deposit,claim_fee_allowance)
          values(${r.id},${network},${r.sender},${r.contact},${r.destination},${r.asset},${r.issuer},${r.amount},${r.expiresAt},${ticketHash},${quote.activationDeposit},${quote.claimFeeAllowance})`;
      }else{
        await sql`insert into email_escrows(id,network,sender,contact,destination,asset,issuer,amount,expires_at,ticket_hash)
          values(${r.id},${network},${r.sender},${r.contact},${r.destination},${r.asset},${r.issuer},${r.amount},${r.expiresAt},${ticketHash})`;
      }
      return {destination:escrow,ticket:"managed-v1:"+ticket,memoHash:ticketHash,...(quote||{})};
    }
    if(body.action==="bind"||body.action==="register"){
      const r=await row(body.id);
      const ticket=String(body.ticket||"").replace(/^managed-v1:/,"");
      if(!tokenShape(ticket)||!equal(r.ticket_hash,hash(ticket)))throw Error("Invalid reservation.");
      for(const k of ["network","sender","contact","destination","asset","issuer"])
        if(body.record?.[k]!==r[k])throw Error("Reservation details changed.");
      if(!sameStellarAmount(body.record?.amount,r.amount)||Math.floor(Date.parse(body.record?.expiresAt)/1000)!==Date.parse(r.expiresAt)/1000)throw Error("Reservation details changed.");
      if(r.activationDeposit?(!sameStellarAmount(body.record?.activationDeposit,r.activationDeposit)||!sameStellarAmount(body.record?.claimFeeAllowance,r.claimFeeAllowance)):Boolean(body.record?.activationDeposit||body.record?.claimFeeAllowance))throw Error("Activation quote changed.");
      if(body.action==="bind"){
        if(Date.parse(r.expiresAt)<=now())throw Error("Reservation expired.");
        const approved=r.activationDeposit?validateActivationDepositXdr({record:r,ticketHash:r.ticket_hash,xdr:body.xdr,now:now()}):validateDepositXdr(r,r.ticket_hash,body.xdr,network);
        const rows=await sql`update email_escrows set bound_hash=${approved} where id=${r.id} and (bound_hash is null or bound_hash=${approved}) returning id`;
        if(!rows.length)throw Error("Reservation already bound.");
        return {ok:true,hash:approved};
      }
      if(!r.bound_hash||body.record?.createTx!==r.bound_hash||!tokenShape(body.claimToken))throw Error("Deposit not approved.");
      if(r.balance_id){
        if(!equal(r.claim_token_hash,hash(body.claimToken)))throw Error("Claim token changed.");
        return {ok:true,balanceId:r.balance_id,...(r.activationBalanceId?{activationBalanceId:r.activationBalanceId}:{})};
      }
      if(r.activationDeposit){
        const tx=await chain.transactions().transaction(r.bound_hash).call();
        if(!tx.successful||tx.hash!==r.bound_hash||tx.source_account!==r.sender)throw Error("Deposit not confirmed.");
        const {paymentBalanceId,activationBalanceId}=extractActivationBalanceIds(tx.result_xdr);
        await verifyWaitingActivation({...r,balanceId:paymentBalanceId,activationBalanceId});
        const result=await sql`update email_escrows set balance_id=${paymentBalanceId},activation_balance_id=${activationBalanceId},claim_token_hash=${hash(body.claimToken)}
          where id=${r.id} and balance_id is null returning id`;
        if(!result.length)throw Error("Payment registration is concurrent. Retry.");
        return {ok:true,balanceId:paymentBalanceId,activationBalanceId};
      }
      const balanceId=await verifyDeposit(r,r.bound_hash,chain,network);
      const result=await sql`update email_escrows set balance_id=${balanceId},claim_token_hash=${hash(body.claimToken)}
        where id=${r.id} and balance_id is null returning id`;
      if(!result.length)throw Error("Payment registration is concurrent. Retry.");
      return {ok:true,balanceId};
    }
    if(body.action==="rotate"){
      const r=await row(body.id);
      if(!r.balance_id||!tokenShape(body.newToken)||Date.parse(r.expiresAt)<=now())throw Error("This claim cannot be resent.");
      const proof=validateResendProof(r,body.proofXdr,now(),network);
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
    if(!["execute","activation-prepare"].includes(body.action))throw Error("Unknown action.");
    if(body.action==="activation-prepare"&&!r.activationDeposit)throw Error("No activation deposit for this payment.");
    if(!S.StrKey.isValidEd25519PublicKey(body.destination)||body.destination===escrow||!tokenShape(body.grant)||!equal(r.grant_hash,hash(body.grant)))throw Error("Verify your email first.");
    const release=await lock();
    try{
      const current=await authorized(body);
      if(!equal(current.grant_hash,hash(body.grant)))throw Error("Grant changed.");
      if(current.payout_hash){
        if(current.payout_recipient!==body.destination)throw Error("A different payout is already pending.");
        if(!await confirmed(current.payout_hash)){
          if(!current.payout_xdr||Date.parse(current.payout_valid_until)<=now())throw Error("Payout needs ledger reconciliation; do not send again.");
          const result=await chain.submitTransaction(S.TransactionBuilder.fromXDR(current.payout_xdr,passphrase));
          if(result.hash!==current.payout_hash)throw Error("Unexpected payout hash.");
        }
        await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
        return {ok:true,hash:current.payout_hash,destination:body.destination};
      }
      if(Date.parse(current.grant_expires_at)<=now())throw Error("Verification expired.");
      if(current.activationDeposit){
        const {ctx,source,operations,plan}=await activationContext(current,body.destination);
        const deadline=Math.floor(Math.min(Date.parse(current.expiresAt),Date.parse(current.grant_expires_at),now()+60000)/1000);
        if(deadline<=now()/1000)throw Error("Verification expired.");
        const build=maxTime=>{const builder=new S.TransactionBuilder(source,{fee:"100",networkPassphrase:passphrase});
          for(const op of operations)builder.addOperation(op);return builder.setTimebounds(0,maxTime).build();};
        if(body.action==="activation-prepare"){
          const tx=build(deadline);
          return {ok:true,xdr:tx.toXDR(),requiresRecipientSignature:plan.requiresRecipientSignature,activationUsed:plan.activationUsed,refundToSender:plan.refundToSender,settlementFee:plan.settlementFee};
        }
        const input={...ctx,xdr:body.xdr,grantExpiresAt:new Date(current.grant_expires_at).toISOString(),now:now()};
        const {tx}=validateActivationSettlementXdr(input);
        const expected=build(Number(tx.timeBounds.maxTime));
        if(!Buffer.from(tx.hash()).equals(Buffer.from(expected.hash())))throw Error("Settlement changed; prepare again.");
        const signed=await sign(input);
        const txHash=Buffer.from(tx.hash()).toString("hex");
        const journal=await sql`update email_escrows set payout_hash=${txHash},payout_recipient=${body.destination},
          payout_xdr=${signed},payout_valid_until=${new Date(Number(tx.timeBounds.maxTime)*1000).toISOString()} where id=${r.id} and payout_hash is null and grant_hash=${hash(body.grant)} returning id`;
        if(!journal.length)throw Error("Payout already pending.");
        const result=await chain.submitTransaction(S.TransactionBuilder.fromXDR(signed,passphrase));
        if(result.hash!==txHash)throw Error("Unexpected payout hash.");
        await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
        return {ok:true,hash:txHash,destination:body.destination,activationUsed:plan.activationUsed,refundToSender:plan.refundToSender,settlementFee:plan.settlementFee};
      }
      verifyLiveBalance(current,await chain.claimableBalances().claimableBalance(current.balance_id).call(),now(),network);
      const asset=current.asset==="XLM"?S.Asset.native():new S.Asset("USDC",current.issuer);
      // Check recipient before journaling any signed payout. A missing account
      // or insufficient trustline must not trap a valid claim in a failed XDR.
      let receiver;
      try {receiver=await chain.loadAccount(body.destination);}
      catch(e){if(e?.response?.status!==404)throw e;}
      let payout;
      if(!receiver){
        if(current.asset!=="XLM")throw Error("Activate the recipient wallet and enable USDC first.");
        const latest=await chain.ledgers().order("desc").limit(1).call();
        const reserve=String(latest.records[0]?.base_reserve_in_stroops??"");
        const amount=parseStellarAmount(current.amount);
        if(!/^\d{1,19}$/.test(reserve)||BigInt(reserve)<=0n||amount===null||amount<2n*BigInt(reserve))throw Error("Amount is below the minimum account reserve.");
        // The claim itself funds the new account; no separate sponsorship.
        payout=S.Operation.createAccount({destination:body.destination,startingBalance:current.amount});
      }else{
        payout=S.Operation.payment({destination:body.destination,asset,amount:current.amount});
      }
      if(current.asset==="USDC"){
        const trust=receiver.balances?.find(b=>b.asset_code==="USDC"&&b.asset_issuer===current.issuer);
        if(!hasTrustlineCapacity(trust,current.amount))throw Error("Recipient cannot receive USDC yet.");
      }
      const account=await chain.loadAccount(escrow);
      const deadline=Math.floor(Math.min(Date.parse(current.expiresAt),Date.parse(current.grant_expires_at),now()+60000)/1000);
      if(deadline<=now()/1000)throw Error("Verification expired.");
      const tx=new S.TransactionBuilder(account,{fee:S.BASE_FEE,networkPassphrase:passphrase})
        .addOperation(S.Operation.claimClaimableBalance({balanceId:current.balance_id}))
        .addOperation(payout)
        .setTimebounds(0,deadline).build();
      const signed=await sign({xdr:tx.toXDR(),record:current,recipient:body.destination,grantExpiresAt:new Date(current.grant_expires_at).toISOString()});
      const txHash=Buffer.from(tx.hash()).toString("hex");
      // Durable exact envelope before broadcast. Retries never create a second payout.
      const journal=await sql`update email_escrows set payout_hash=${txHash},payout_recipient=${body.destination},
        payout_xdr=${signed},payout_valid_until=${new Date(deadline*1000).toISOString()} where id=${r.id} and payout_hash is null and grant_hash=${hash(body.grant)} returning id`;
      if(!journal.length)throw Error("Payout already pending.");
      const submitted=await chain.submitTransaction(S.TransactionBuilder.fromXDR(signed,passphrase));
      if(submitted.hash!==txHash)throw Error("Unexpected payout hash.");
      await sql`update email_escrows set settled_at=now(),payout_xdr=null where id=${r.id}`;
      return {ok:true,hash:txHash,destination:body.destination};
    }finally{await release();}
  };
}
