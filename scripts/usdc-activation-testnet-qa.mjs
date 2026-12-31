// Real Stellar Testnet only. All keys are newly generated and discarded;
// Friendbot/test issuer provide disposable test assets, never Mainnet funds.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import * as S from "@stellar/stellar-sdk";
import {createAuthority} from "../services/email-authority/authority.mjs";
import {activationDepositOperations,validateActivationSettlementXdr,expiredActivationReturnOperations} from "../services/email-authority/activation-protocol.mjs";
import {parseStellarAmount} from "../lib/stellar-amount.mjs";
const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
const passphrase=S.Networks.TESTNET;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sender=S.Keypair.random(),escrow=S.Keypair.random(),issuer=S.Keypair.random(),fresh=S.Keypair.random(),ready=S.Keypair.random(),partial=S.Keypair.random();
const asset=new S.Asset("USDC",issuer.publicKey());
async function account(address){for(let i=0;i<15;i++){try{return await chain.loadAccount(address);}catch(e){if(i===14)throw e;await sleep(1500);}}}
async function fund(key){
 const r=await fetch("https://friendbot.stellar.org/?addr="+encodeURIComponent(key.publicKey()),{signal:AbortSignal.timeout(25000)});
 if(!r.ok&&r.status!==400)throw Error("Friendbot unavailable: "+r.status);
 await account(key.publicKey());
}
async function submit(key,ops){
 const a=await account(key.publicKey());
 const b=new S.TransactionBuilder(a,{fee:"100",networkPassphrase:passphrase});
 for(const op of ops)b.addOperation(op);
 const tx=b.setTimeout(120).build();tx.sign(key);
 return chain.submitTransaction(tx);
}
const db=new PGlite();
try{
 await db.exec(await readFile(new URL("../services/email-authority/schema.sql",import.meta.url),"utf8"));
 const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+(i?"$"+i:"")+v,""),values)).rows;
 for(const k of [sender,escrow,issuer,ready])await fund(k);
 for(const k of [sender,escrow,ready])await submit(k,[S.Operation.changeTrust({asset})]);
 await submit(issuer,[S.Operation.payment({destination:sender.publicKey(),asset,amount:"100"})]);
 await submit(sender,[S.Operation.createAccount({destination:partial.publicKey(),startingBalance:"1"})]);
 let code="";
 const action=createAuthority({sql,chain,escrow:escrow.publicKey(),issuer:issuer.publicKey(),secret:"testnet-only",enableActivation:true,
  sendCode:async(_,v)=>{code=v},sign:async args=>{const {tx}=validateActivationSettlementXdr(args);tx.sign(escrow);return tx.toXDR();}});
 for(const [scenario,to] of [["ready",ready],["fresh",fresh],["partial",partial]]){
  const expiresAt=new Date(Math.floor(Date.now()/1000)*1000+600000).toISOString();
  const input={id:"testnet-"+scenario,network:"testnet",sender:sender.publicKey(),contact:"recipient@example.test",asset:"USDC",amount:"20",expiresAt};
  const quote=await action({action:"reserve",...input});
  const record={...input,destination:quote.destination,issuer:issuer.publicKey(),status:"waiting",activationDeposit:quote.activationDeposit,claimFeeAllowance:quote.claimFeeAllowance};
  const b=new S.TransactionBuilder(await account(sender.publicKey()),{fee:"100",networkPassphrase:passphrase}).addMemo(S.Memo.hash(quote.memoHash));
  for(const op of activationDepositOperations(record))b.addOperation(op);
  const deposit=b.setTimeout(120).build();deposit.sign(sender);
  await action({action:"bind",id:input.id,ticket:quote.ticket,record,xdr:deposit.toXDR()});
  const submitted=await chain.submitTransaction(deposit);
  const token=Buffer.from(S.Keypair.random().rawSecretKey()).toString("base64url");
  const registered=await action({action:"register",id:input.id,ticket:quote.ticket,record:{...record,createTx:submitted.hash},claimToken:token});
  await action({action:"otp-send",id:input.id,token});
  const {grant}=await action({action:"otp-verify",id:input.id,token,code});
  const body={id:input.id,token,grant,destination:to.publicKey()};
  const prepared=await action({...body,action:"activation-prepare"});
  const payout=S.TransactionBuilder.fromXDR(prepared.xdr,passphrase);
  if(prepared.requiresRecipientSignature)payout.sign(to);
  const settled=await action({...body,action:"execute",xdr:payout.toXDR()});
  const ledgerTx=await chain.transactions().transaction(settled.hash).call();
  assert.equal(ledgerTx.successful,true);
  const ops=(await chain.operations().forTransaction(settled.hash).limit(50).call()).records;
  const payment=ops.at(-2),refund=ops.at(-1);
  assert.equal(payment.to,to.publicKey()); assert.equal(payment.amount,"20.0000000"); assert.equal(payment.asset_issuer,issuer.publicKey());
  assert.equal(refund.to,sender.publicKey());assert.equal(refund.asset_type,"native");assert.equal(parseStellarAmount(refund.amount),parseStellarAmount(prepared.refundToSender));
  assert.equal(BigInt(ledgerTx.fee_charged),parseStellarAmount(prepared.settlementFee));
  assert.equal(parseStellarAmount(prepared.activationUsed)+parseStellarAmount(refund.amount)+BigInt(ledgerTx.fee_charged),parseStellarAmount(quote.activationDeposit));
  const recipient=await account(to.publicKey());
  assert.equal(recipient.balances.find(b=>b.asset_code==="USDC"&&b.asset_issuer===issuer.publicKey()).balance,"20.0000000");
  for(const id of [registered.balanceId,registered.activationBalanceId])await assert.rejects(chain.claimableBalances().claimableBalance(id).call(),e=>e?.response?.status===404);
  assert.equal((await action({...body,action:"execute",xdr:payout.toXDR()})).hash,settled.hash);
  console.log(JSON.stringify({scenario,network:"testnet",deposit:submitted.hash,settlement:settled.hash,activationUsed:prepared.activationUsed,refund:prepared.refundToSender,fee:prepared.settlementFee,status:"passed"}));
 }
 const expiresAt=new Date(Math.floor(Date.now()/1000)*1000+90000).toISOString();
 const input={id:"testnet-expiry",network:"testnet",sender:sender.publicKey(),contact:"recipient@example.test",asset:"USDC",amount:"5",expiresAt};
 const quote=await action({action:"reserve",...input});
 const record={...input,destination:quote.destination,issuer:issuer.publicKey(),status:"waiting",activationDeposit:quote.activationDeposit,claimFeeAllowance:quote.claimFeeAllowance};
 const b=new S.TransactionBuilder(await account(sender.publicKey()),{fee:"100",networkPassphrase:passphrase}).addMemo(S.Memo.hash(quote.memoHash));
 for(const op of activationDepositOperations(record))b.addOperation(op);
 const deposit=b.setTimeout(60).build();deposit.sign(sender);
 await action({action:"bind",id:input.id,ticket:quote.ticket,record,xdr:deposit.toXDR()});
 const sent=await chain.submitTransaction(deposit),token=Buffer.from(S.Keypair.random().rawSecretKey()).toString("base64url");
 const ids=await action({action:"register",id:input.id,ticket:quote.ticket,record:{...record,createTx:sent.hash},claimToken:token});
 await sleep(Math.max(0,Date.parse(expiresAt)-Date.now()+8000));
 const returned=await submit(sender,expiredActivationReturnOperations({...record,balanceId:ids.balanceId,activationBalanceId:ids.activationBalanceId}));
 const tx=await chain.transactions().transaction(returned.hash).call();assert.equal(tx.successful,true);
 for(const id of [ids.balanceId,ids.activationBalanceId])await assert.rejects(chain.claimableBalances().claimableBalance(id).call(),e=>e?.response?.status===404);
 console.log(JSON.stringify({scenario:"expiry",network:"testnet",deposit:sent.hash,returned:returned.hash,status:"passed"}));
}finally{await db.close();}
