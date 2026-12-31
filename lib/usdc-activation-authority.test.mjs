import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import * as S from "@stellar/stellar-sdk";
import {createAuthority} from "../services/email-authority/authority.mjs";
import {activationDepositOperations,validateActivationSettlementXdr} from "../services/email-authority/activation-protocol.mjs";

for(const scenario of ["fresh","ready","partial"])test("sender-funded managed USDC "+scenario+" automatically refunds unused allowance",async()=>{
 const db=new PGlite();
 await db.exec(await readFile(new URL("../services/email-authority/schema.sql",import.meta.url),"utf8"));
 const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+(i?"$"+i:"")+v,""),values)).rows;
 const sender=S.Keypair.random(),escrow=S.Keypair.random(),recipient=S.Keypair.random(),issuer=S.Keypair.random().publicKey();
 const expiresAt=new Date(Math.floor(Date.now()/1000)*1000+600000).toISOString();
 const input={id:"activation-test",network:"testnet",sender:sender.publicKey(),contact:"recipient@example.test",asset:"USDC",amount:"20",expiresAt};
 const ids=["00000000"+"aa".repeat(32),"00000000"+"bb".repeat(32)];
 const result=S.xdr.TransactionResult.fromXdr(new S.xdr.TransactionResult({feeCharged:S.xdr.Int64.fromString("200"),result:S.xdr.TransactionResultResult.txSuccess(
  [0xaa,0xbb].map(n=>S.xdr.OperationResult.opInner(S.xdr.OperationResultTr.createClaimableBalance(S.xdr.CreateClaimableBalanceResult.createClaimableBalanceSuccess(S.xdr.ClaimableBalanceId.claimableBalanceIdTypeV0(Buffer.alloc(32,n)))))) ),ext:S.xdr.TransactionResultExt.v0()}).toXDR("base64"),"base64").toXDR("base64");
 const native=balance=>({asset_type:"native",balance,selling_liabilities:"0"});
 const trust={asset_code:"USDC",asset_issuer:issuer,asset_type:"credit_alphanum4",balance:"0",limit:"100000",buying_liabilities:"0",is_authorized:true};
 let depositHash="",payoutHash="",code="",submits=0,signs=0;
 const chain={
  loadAccount:async address=>{
   if(address===recipient.publicKey()&&scenario==="fresh")throw Object.assign(Error("missing"),{response:{status:404}});
   const recipientAccount=address===recipient.publicKey();
   return Object.assign(new S.Account(address,"12"),{account_id:address,balances:recipientAccount?(scenario==="ready"?[native("1.5"),trust]:[native("1")]):[native("100"),trust],subentry_count:recipientAccount&&scenario==="partial"?0:1});
  },
  ledgers:()=>({order:()=>({limit:()=>({call:async()=>({records:[{base_reserve_in_stroops:5000000}]})})})}),
  transactions:()=>({transaction:id=>({call:async()=>{
    if(id===depositHash)return {hash:id,successful:true,source_account:sender.publicKey(),result_xdr:result};
    if(id===payoutHash)return {hash:id,successful:true};
    throw Object.assign(Error("missing"),{response:{status:404}});
   }})}),
  claimableBalances:()=>({claimableBalance:id=>({call:async()=>{
    if(!ids.includes(id))throw Error("Unknown balance");
    return {id,asset:id===ids[0]?"USDC:"+issuer:"native",amount:id===ids[0]?"20":"1.50007",claimants:[{destination:escrow.publicKey(),predicate:{abs_before:expiresAt}},{destination:sender.publicKey(),predicate:{not:{abs_before:expiresAt}}}]};
   }})}),
  submitTransaction:async tx=>{
    submits++;payoutHash=Buffer.from(tx.hash()).toString("hex");
    assert(escrow.verify(tx.hash(),tx.signatures.at(-1).signature));
    assert.equal(tx.operations.at(-2).destination,recipient.publicKey());
    assert.equal(tx.operations.at(-2).amount,"20.0000000");
    assert.equal(tx.operations.at(-1).destination,sender.publicKey());
    assert.equal(tx.operations.at(-1).amount,scenario==="ready"?"1.5000300":scenario==="fresh"?"0.0000100":"1.0000100");
    throw Error("lost response after successful settlement");
  },
 };
 const action=createAuthority({sql,chain,escrow:escrow.publicKey(),issuer,secret:"test-only",enableActivation:true,sendCode:async(_,v)=>{code=v},sign:async args=>{signs++;const {tx}=validateActivationSettlementXdr(args);tx.sign(escrow);return tx.toXDR();}});
 try{
  const reservation=await action({action:"reserve",...input});
  assert.equal(reservation.activationDeposit,"1.50007");
  const record={...input,destination:reservation.destination,issuer,status:"waiting",activationDeposit:reservation.activationDeposit,claimFeeAllowance:reservation.claimFeeAllowance};
  const builder=new S.TransactionBuilder(new S.Account(sender.publicKey(),"1"),{fee:"100",networkPassphrase:S.Networks.TESTNET}).addMemo(S.Memo.hash(reservation.memoHash));
  for(const op of activationDepositOperations(record))builder.addOperation(op);
  const deposit=builder.setTimeout(120).build();deposit.sign(sender);
  depositHash=Buffer.from(deposit.hash()).toString("hex");
  await action({action:"bind",id:input.id,ticket:reservation.ticket,record,xdr:deposit.toXDR()});
  const token="a".repeat(43);
  const registered=await action({action:"register",id:input.id,ticket:reservation.ticket,record:{...record,createTx:depositHash},claimToken:token});
  assert.equal(registered.balanceId,ids[0]);assert.equal(registered.activationBalanceId,ids[1]);
  await action({action:"otp-send",id:input.id,token});
  const {grant}=await action({action:"otp-verify",id:input.id,token,code});
  const body={id:input.id,token,grant,destination:recipient.publicKey()};
  const prepared=await action({...body,action:"activation-prepare"});
  assert.equal(prepared.requiresRecipientSignature,scenario!=="ready");
  const payout=S.TransactionBuilder.fromXDR(prepared.xdr,S.Networks.TESTNET);
  if(prepared.requiresRecipientSignature)payout.sign(recipient);
  await assert.rejects(action({...body,action:"execute",xdr:payout.toXDR()}),/lost response/);
  const confirmed=await action({...body,action:"execute",xdr:payout.toXDR()});
  assert.equal(confirmed.hash,payoutHash);assert.equal(submits,1);assert.equal(signs,1);
  assert.equal((await action({action:"status",id:input.id})).settled,true);
 }finally{await db.close();}
});
