import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import * as S from "@stellar/stellar-sdk";
import {createAuthority} from "../services/email-authority/server.mjs";
import {signTestnetClaim} from "../experiments/managed-signer/sign.mjs";
import {newBackupCode,sealSmartBackup,openSmartBackup} from "./smart-backup.mjs";
test("smart recovery file uses authenticated encryption; code is needed and never in the file",async()=>{
  const code=newBackupCode(),metadata='{"contract":"test-only"}';
  const file=await sealSmartBackup(metadata,code);
  assert(!JSON.stringify(file).includes(code));assert(!JSON.stringify(file).includes(metadata));
  assert.equal(await openSmartBackup(file,code),metadata);
  await assert.rejects(openSmartBackup(file,newBackupCode()));
  const tampered={...file,ciphertext:(file.ciphertext[0]==="A"?"B":"A")+file.ciphertext.slice(1)};
  await assert.rejects(openSmartBackup(tampered,code));
});
test("independent authority binds deposit, verifies chain, consumes OTP, persists exact signed payout and reconciles",async()=>{
  const db=new PGlite();
  await db.exec(await readFile(new URL("../services/email-authority/schema.sql",import.meta.url),"utf8"));
  const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+(i?"$"+i:"")+v,""),values)).rows;
  const sender=S.Keypair.random(),escrow=S.Keypair.random(),recipient=S.Keypair.random(),other=S.Keypair.random(),issuer=S.Keypair.random().publicKey();
  const expiresAt=new Date(Math.floor(Date.now()/1000)*1000+600000).toISOString();
  const input={id:"managed-test-001",network:"testnet",sender:sender.publicKey(),contact:"recipient@example.test",asset:"XLM",amount:"2",expiresAt};
  const balanceId="00000000"+"aa".repeat(32);
  const result=new S.xdr.TransactionResult({feeCharged:S.xdr.Int64.fromString("100"),result:S.xdr.TransactionResultResult.txSuccess([
    S.xdr.OperationResult.opInner(S.xdr.OperationResultTr.createClaimableBalance(S.xdr.CreateClaimableBalanceResult.createClaimableBalanceSuccess(S.xdr.ClaimableBalanceId.claimableBalanceIdTypeV0(Buffer.alloc(32,0xaa)))))
  ]),ext:S.xdr.TransactionResultExt.v0()}).toXDR("base64");
  let depositHash="",code="",sentTo="",payoutHash="",signs=0,submits=0,lostResponse=true;
  const chain={
    transactions:()=>({transaction:id=>({call:async()=>{
      if(id===depositHash)return {hash:id,successful:true,source_account:sender.publicKey(),result_xdr:result};
      if(id===payoutHash)return {hash:id,successful:true};
      throw Object.assign(Error("not found"),{response:{status:404}});
    }})}),
    claimableBalances:()=>({claimableBalance:id=>({call:async()=>({id,asset:"native",amount:"2.0000000",claimants:[{destination:escrow.publicKey(),predicate:{abs_before:expiresAt}},{destination:sender.publicKey(),predicate:{not:{abs_before:expiresAt}}}]})})}),
    loadAccount:async address=>Object.assign(new S.Account(address,"12"),{balances:[{asset_type:"native",balance:"100"}],subentry_count:0}),
    ledgers:()=>({order:()=>({limit:()=>({call:async()=>({records:[{base_reserve_in_stroops:5000000}]})})})}),
    submitTransaction:async tx=>{submits++;assert(escrow.verify(tx.hash(),tx.signatures[0].signature));assert.equal(tx.operations[1].destination,recipient.publicKey());payoutHash=Buffer.from(tx.hash()).toString("hex");if(lostResponse){lostResponse=false;throw Error("response lost after ledger accepted");}return {hash:payoutHash};}
  };
  const action=createAuthority({sql,chain,escrow:escrow.publicKey(),issuer,secret:"unit-test-only-secret",sendCode:async(email,value)=>{sentTo=email;code=value;},
    sign:async args=>{signs++;return signTestnetClaim(args,{publicKey:escrow.publicKey(),keyVersion:"projects/test/locations/global/keyRings/test/cryptoKeys/key/cryptoKeyVersions/1",accessToken:"mock",fetcher:async(_,opts)=>({ok:true,json:async()=>({signature:Buffer.from(escrow.sign(Buffer.from(JSON.parse(opts.body).data,"base64"))).toString("base64")})})});}});
  try{
    const reserve=await action({action:"reserve",...input});
    assert.equal(reserve.destination,escrow.publicKey());assert(!JSON.stringify(reserve).includes(escrow.secret()));
    await assert.rejects(action({action:"reserve",...input,id:"live-rejected",network:"mainnet"}));
    const record={...input,destination:reserve.destination,issuer:"native",status:"waiting"};
    const tx=new S.TransactionBuilder(new S.Account(sender.publicKey(),"5"),{fee:"100",networkPassphrase:S.Networks.TESTNET})
      .addMemo(S.Memo.hash(reserve.memoHash)).addOperation(S.Operation.createClaimableBalance({asset:S.Asset.native(),amount:"2",claimants:[
        new S.Claimant(escrow.publicKey(),S.Claimant.predicateBeforeAbsoluteTime(String(Date.parse(expiresAt)/1000))),
        new S.Claimant(sender.publicKey(),S.Claimant.predicateNot(S.Claimant.predicateBeforeAbsoluteTime(String(Date.parse(expiresAt)/1000))))
      ]})).setTimeout(120).build();tx.sign(sender);
    depositHash=Buffer.from(tx.hash()).toString("hex");
    const request={id:input.id,record,ticket:reserve.ticket,xdr:tx.toXDR()};
    await assert.rejects(action({action:"bind",...request,record:{...record,contact:"attacker@example.test"}}));
    assert.equal((await action({action:"bind",...request})).hash,depositHash);
    const claimToken="a".repeat(43);
    assert.equal((await action({action:"register",...request,record:{...record,createTx:depositHash},claimToken})).balanceId,balanceId);
    const user={id:input.id,token:claimToken};
    await assert.rejects(action({action:"otp-send",...user,token:"b".repeat(43)}));
    await action({action:"otp-send",...user});assert.equal(sentTo,input.contact);
    await assert.rejects(action({action:"otp-verify",...user,code:"000000"}));
    const {grant}=await action({action:"otp-verify",...user,code});
    await assert.rejects(action({action:"otp-verify",...user,code}));
    await assert.rejects(action({action:"execute",...user,grant:"c".repeat(43),destination:recipient.publicKey()}));
    assert.equal(signs,0);
    await assert.rejects(action({action:"execute",...user,grant,destination:recipient.publicKey()}),/response lost/);
    assert.equal(signs,1);assert.equal(submits,1);
    await assert.rejects(action({action:"execute",...user,grant,destination:other.publicKey()}));
    const recovered=await action({action:"execute",...user,grant,destination:recipient.publicKey()});
    assert.equal(recovered.hash,payoutHash);assert.equal(signs,1);assert.equal(submits,1);
    assert.equal((await action({action:"status",id:input.id})).settled,true);
  }finally{await db.close();}
});
