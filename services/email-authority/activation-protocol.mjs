// Versioned primitives for sender-funded USDC email claims.
// Feature-gated rollout: both ledgers, receipts, expiry and retries must agree.
import * as S from "@stellar/stellar-sdk";
import { authorityNetwork } from "./networks.mjs";
import { parseStellarAmount, sameStellarAmount } from "../../lib/stellar-amount.mjs";
import { planActivationSettlement, ACTIVATION_BASE_FEE_STROOPS } from "../../lib/activation-deposit.mjs";

const address = value => typeof value === "string" && S.StrKey.isValidEd25519PublicKey(value);
const balanceId = value => typeof value === "string" && /^00000000[0-9a-f]{64}$/.test(value);
const signerPresent = (tx, who) => tx.signatures.some(sig => S.Keypair.fromPublicKey(who).verify(tx.hash(),sig.signature));
function validRecord(record) {
  if (!record || record.asset !== "USDC" || !["mainnet","testnet"].includes(record.network) ||
      !address(record.sender) || !address(record.destination) || !address(record.issuer) ||
      record.sender === record.destination || record.destination === record.issuer ||
      (parseStellarAmount(record.amount) ?? 0n) <= 0n ||
      (parseStellarAmount(record.activationDeposit) ?? 0n) <= 0n ||
      !Number.isFinite(Date.parse(record.expiresAt))) throw Error("Invalid activation reservation.");
}
function expiryClaimants(record) {
  const before = S.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(Date.parse(record.expiresAt)/1000)));
  return [
    new S.Claimant(record.destination,before),
    new S.Claimant(record.sender,S.Claimant.predicateNot(before)),
  ];
}
// First balance is the full USDC transfer; second is the refundable XLM
// deposit. Both have identical complementary claims and the same deadline.
export function activationDepositOperations(record) {
  validRecord(record);
  return [
    S.Operation.createClaimableBalance({asset:new S.Asset("USDC",record.issuer),amount:record.amount,claimants:expiryClaimants(record)}),
    S.Operation.createClaimableBalance({asset:S.Asset.native(),amount:record.activationDeposit,claimants:expiryClaimants(record)}),
  ];
}
function exactOperations(tx,expected,network) {
  // Rebuild the complete expected transaction using documented SDK APIs.
  // Comparing hashes also rejects hidden preconditions and source changes;
  // it does not depend on version-specific XDR union accessors.
  try {
    if(tx.operations.length!==expected.length||!tx.timeBounds||BigInt(tx.fee)%BigInt(expected.length)!==0n)return false;
    const source=new S.Account(tx.source,(BigInt(tx.sequence)-1n).toString());
    const b=new S.TransactionBuilder(source,{fee:(BigInt(tx.fee)/BigInt(expected.length)).toString(),networkPassphrase:authorityNetwork(network).passphrase});
    if(tx.memo.type!=="none")b.addMemo(tx.memo);
    for(const op of expected)b.addOperation(op);
    const canonical=b.setTimebounds(Number(tx.timeBounds.minTime),Number(tx.timeBounds.maxTime)).build();
    return Buffer.from(canonical.hash()).equals(Buffer.from(tx.hash()));
  }catch{return false;}
}
export function validateActivationDepositXdr({record,ticketHash,xdr,now=Date.now()}) {
  validRecord(record);
  const tx=S.TransactionBuilder.fromXDR(xdr,authorityNetwork(record.network).passphrase);
  if (!(tx instanceof S.Transaction) || tx.source!==record.sender || !signerPresent(tx,record.sender) ||
      tx.memo.type!=="hash" || Buffer.from(tx.memo.value).toString("hex")!==ticketHash ||
      !tx.timeBounds || Number(tx.timeBounds.minTime)!==0 || Number(tx.timeBounds.maxTime)*1000<=now ||
      Number(tx.timeBounds.maxTime)*1000>now+960000 || Date.parse(record.expiresAt)<=now ||
      !exactOperations(tx,activationDepositOperations(record),record.network)) throw Error("Deposit differs from approved USDC and activation amounts.");
  return Buffer.from(tx.hash()).toString("hex");
}
// Only accept both IDs from the successful, previously bound transaction.
// The caller must also verify live assets, amounts and both claimants on chain.
export function extractActivationBalanceIds(resultXdr) {
  const result=S.xdr.TransactionResult.fromXdr(resultXdr,"base64");
  const paymentBalanceId=S.getClaimableBalanceIdFromResult(result,0);
  const activationBalanceId=S.getClaimableBalanceIdFromResult(result,1);
  if (!balanceId(paymentBalanceId)||!balanceId(activationBalanceId)||paymentBalanceId===activationBalanceId) throw Error("Invalid activation balance IDs.");
  return {paymentBalanceId,activationBalanceId};
}
function validBalanceIds(record) {
  if (!balanceId(record.balanceId)||!balanceId(record.activationBalanceId)||record.balanceId===record.activationBalanceId) throw Error("Invalid activation balance IDs.");
}
// Build one atomic settlement from a verified recipient account snapshot.
// Existing ready account: refund all XLM to original sender.
// Unready account: top up only the shortfall and add the exact USDC trustline.
// A newly created wallet must sign setup, never receive a server key.
export function activationSettlementOperations({record,recipient,account,baseReserveStroops}) {
  validRecord(record);validBalanceIds(record);
  if (!address(recipient)||recipient===record.destination||recipient===record.issuer||
      account?.account_id&&account.account_id!==recipient) throw Error("Invalid activation recipient.");
  const plan=planActivationSettlement({account,issuer:record.issuer,usdcAmount:record.amount,activationDeposit:record.activationDeposit,claimFeeAllowance:record.claimFeeAllowance??"0",baseReserveStroops});
  const asset=new S.Asset("USDC",record.issuer);
  const operations=[
    S.Operation.claimClaimableBalance({balanceId:record.balanceId}),
    S.Operation.claimClaimableBalance({balanceId:record.activationBalanceId}),
  ];
  if (plan.setup==="create-account-and-trustline") operations.push(S.Operation.createAccount({destination:recipient,startingBalance:plan.activationUsed}));
  else if (parseStellarAmount(plan.activationUsed)>0n) operations.push(S.Operation.payment({destination:recipient,asset:S.Asset.native(),amount:plan.activationUsed}));
  if (plan.requiresRecipientSignature) operations.push(S.Operation.changeTrust({asset,source:recipient}));
  operations.push(S.Operation.payment({destination:recipient,asset,amount:record.amount}));
  if (parseStellarAmount(plan.refundToSender)>0n) operations.push(S.Operation.payment({destination:record.sender,asset:S.Asset.native(),amount:plan.refundToSender}));
  return {operations,plan};
}
// The authority and signing boundary must pass independently verified state,
// not client-provided reserve, account, amount or refund destination.
export function validateActivationSettlementXdr({record,recipient,account,baseReserveStroops,xdr,grantExpiresAt,now=Date.now()}) {
  const {operations,plan}=activationSettlementOperations({record,recipient,account,baseReserveStroops});
  const tx=S.TransactionBuilder.fromXDR(xdr,authorityNetwork(record.network).passphrase);
  const deadline=Math.min(Date.parse(record.expiresAt),Date.parse(grantExpiresAt),now+120000);
  if (!(tx instanceof S.Transaction)||tx.source!==record.destination||
      !Number.isFinite(deadline)||!tx.timeBounds||Number(tx.timeBounds.minTime)!==0||
      Number(tx.timeBounds.maxTime)*1000<=now||Number(tx.timeBounds.maxTime)*1000>deadline||
      tx.memo.type!=="none"||!Number.isSafeInteger(Number(tx.fee))||Number(tx.fee)<operations.length*100||
      (record.claimFeeAllowance&&BigInt(tx.fee)!==BigInt(operations.length)*ACTIVATION_BASE_FEE_STROOPS)||
      Number(tx.fee)>operations.length*1000||!exactOperations(tx,operations,record.network)||
      (plan.requiresRecipientSignature ? tx.signatures.length!==1||!signerPresent(tx,recipient) : tx.signatures.length!==0))
    throw Error("Activation settlement differs from approved payment or refund.");
  return {tx,plan};
}
// After expiry both balances belong to the original sender. This method
// generates the two claim operations, not a transaction or server signature.
export function expiredActivationReturnOperations(record,now=Date.now()) {
  validRecord(record);validBalanceIds(record);
  if (now<Date.parse(record.expiresAt)) throw Error("Claim window is still open.");
  return [
    S.Operation.claimClaimableBalance({balanceId:record.balanceId,source:record.sender}),
    S.Operation.claimClaimableBalance({balanceId:record.activationBalanceId,source:record.sender}),
  ];
}
