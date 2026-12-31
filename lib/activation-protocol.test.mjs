import test from "node:test";
import assert from "node:assert/strict";
import * as S from "@stellar/stellar-sdk";
import {activationDepositOperations,validateActivationDepositXdr,activationSettlementOperations,validateActivationSettlementXdr,expiredActivationReturnOperations} from "../services/email-authority/activation-protocol.mjs";
const sender=S.Keypair.random(),authority=S.Keypair.random(),recipient=S.Keypair.random(),issuer=S.Keypair.random().publicKey(),other=S.Keypair.random().publicKey();
const record={network:"testnet",asset:"USDC",issuer,sender:sender.publicKey(),destination:authority.publicKey(),amount:"20",activationDeposit:"1.5",balanceId:"00000000"+"11".repeat(32),activationBalanceId:"00000000"+"22".repeat(32),expiresAt:new Date(Date.now()+600000).toISOString()};
const ticketHash="a".repeat(64);
const grantExpiresAt=new Date(Date.now()+300000).toISOString();
const trust={asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:issuer,is_authorized:true,limit:"1000",balance:"0",buying_liabilities:"0"};
const native=balance=>({asset_type:"native",balance,selling_liabilities:"0"});
const account={account_id:recipient.publicKey(),balances:[native("1.5"),trust],subentry_count:1};
const input={record,recipient:recipient.publicKey(),account,baseReserveStroops:5000000,grantExpiresAt};
function build(source,operations,{memo=null,sign=null,fee="100"}={}){
  const b=new S.TransactionBuilder(new S.Account(source,"8"),{fee,networkPassphrase:S.Networks.TESTNET});
  if(memo)b.addMemo(S.Memo.hash(memo));
  for(const op of operations)b.addOperation(op);
  const tx=b.setTimeout(60).build();
  if(sign)tx.sign(sign);
  return tx;
}
test("signed deposit binds both full USDC and refundable XLM, same sender and claim window",()=>{
  const ops=activationDepositOperations(record);
  const tx=build(record.sender,ops,{memo:ticketHash,sign:sender});
  assert.equal(validateActivationDepositXdr({record,ticketHash,xdr:tx.toXDR()}),Buffer.from(tx.hash()).toString("hex"));
  for(const bad of [activationDepositOperations({...record,activationDeposit:"1.5000001"}),activationDepositOperations({...record,sender:other}),[ops[0]],[ops[1],ops[0]]]){
    const t=build(record.sender,bad,{memo:ticketHash,sign:sender});
    assert.throws(()=>validateActivationDepositXdr({record,ticketHash,xdr:t.toXDR()}));
  }
  assert.throws(()=>validateActivationDepositXdr({record,ticketHash,xdr:build(record.sender,ops,{memo:ticketHash,sign:recipient}).toXDR()}));
});
test("USDC-ready recipient: full activation refund in same settlement, no recipient signature",()=>{
  const {operations,plan}=activationSettlementOperations(input);
  const tx=build(record.destination,operations);
  assert.deepEqual(tx.operations.map(op=>op.type),["claimClaimableBalance","claimClaimableBalance","payment","payment"]);
  assert.equal(tx.operations[2].destination,recipient.publicKey());
  assert.equal(tx.operations[2].amount,"20.0000000");
  assert.equal(tx.operations[3].destination,sender.publicKey());
  assert.equal(tx.operations[3].amount,"1.5000000");
  assert.equal(validateActivationSettlementXdr({...input,xdr:tx.toXDR()}).plan.refundToSender,plan.refundToSender);
});
test("fresh recipient: recipient cosigns trustline; full USDC and deposit-funded account created atomically",()=>{
  const opts={...input,account:null};
  const {operations}=activationSettlementOperations(opts);
  const unsigned=build(record.destination,operations);
  assert.deepEqual(unsigned.operations.map(op=>op.type),["claimClaimableBalance","claimClaimableBalance","createAccount","changeTrust","payment"]);
  assert.equal(unsigned.operations[2].startingBalance,"1.5000000");
  assert.equal(unsigned.operations[3].source,recipient.publicKey());
  assert.throws(()=>validateActivationSettlementXdr({...opts,xdr:unsigned.toXDR()}));
  unsigned.sign(recipient);
  assert.equal(validateActivationSettlementXdr({...opts,xdr:unsigned.toXDR()}).plan.activationUsed,"1.5");
});
test("existing wallet with 1 XLM, no trustline: 0.5 top-up and 1 XLM refund",()=>{
 const opts={...input,account:{account_id:recipient.publicKey(),balances:[native("1")],subentry_count:0}};
 const {operations}=activationSettlementOperations(opts);
 const tx=build(record.destination,operations,{sign:recipient});
 assert.deepEqual(tx.operations.map(op=>op.type),["claimClaimableBalance","claimClaimableBalance","payment","changeTrust","payment","payment"]);
 assert.equal(tx.operations[2].amount,"0.5000000");
 assert.equal(tx.operations[5].amount,"1.0000000");
 assert.equal(validateActivationSettlementXdr({...opts,xdr:tx.toXDR()}).plan.refundToSender,"1");
});
test("reject refund redirection, wrong amounts, extra ops, excessive fee, expired grant, wrong signer",()=>{
 const {operations}=activationSettlementOperations(input);
 const cases=[
   [...operations.slice(0,-1),S.Operation.payment({destination:other,asset:S.Asset.native(),amount:"1.5"})],
   [...operations.slice(0,-1),S.Operation.payment({destination:record.sender,asset:S.Asset.native(),amount:"1.4999999"})],
   [...operations,S.Operation.payment({destination:other,asset:S.Asset.native(),amount:"1"})],
   activationSettlementOperations({...input,record:{...record,activationBalanceId:"00000000"+"33".repeat(32)}}).operations
 ];
 for(const ops of cases)assert.throws(()=>validateActivationSettlementXdr({...input,xdr:build(record.destination,ops).toXDR()}));
 assert.throws(()=>validateActivationSettlementXdr({...input,xdr:build(record.destination,operations,{fee:"1001"}).toXDR()}));
 assert.throws(()=>validateActivationSettlementXdr({...input,grantExpiresAt:new Date(0).toISOString(),xdr:build(record.destination,operations).toXDR()}));
 const fresh={...input,account:null};
 assert.throws(()=>validateActivationSettlementXdr({...fresh,xdr:build(record.destination,activationSettlementOperations(fresh).operations,{sign:sender}).toXDR()}));
});
test("both waiting balances return to sender only after expiry",()=>{
 assert.throws(()=>expiredActivationReturnOperations(record));
 const expired={...record,expiresAt:new Date(Date.now()-1000).toISOString()};
 const tx=build(record.sender,expiredActivationReturnOperations(expired),{sign:sender});
 assert.deepEqual(tx.operations.map(op=>[op.type,op.balanceId,op.source]),[["claimClaimableBalance",record.balanceId,record.sender],["claimClaimableBalance",record.activationBalanceId,record.sender]]);
});
