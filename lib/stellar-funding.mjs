// Stellar classic balances/fees use seven decimal places. Reserves are
// locked XLM rather than a fee. Compare exact integer stroops.
import {parseStellarAmount,formatStroops} from "./stellar-amount.mjs";
function units(value){
  const n=parseStellarAmount(value);
  if(n===null)throw Error("Could not check XLM balance safely. Try again.");
  return n;
}
/** @param {any} account @param {{baseReserveStroops?:number,feeStroops?:number,additionalReserves?:number,xlmAmount?:string|number}} options */
export function xlmFunding(account,{baseReserveStroops=5_000_000,feeStroops=100,additionalReserves=0,xlmAmount=0}={}){
  const native=account?.balances?.find(b=>b.asset_type==="native");
  const entries=2+Number(account?.subentry_count||0)+Number(account?.num_sponsoring||0)-Number(account?.num_sponsored||0);
  if(!native||!Number.isSafeInteger(baseReserveStroops)||baseReserveStroops<=0||!Number.isSafeInteger(feeStroops)||feeStroops<0||!Number.isSafeInteger(entries)||entries<0||!Number.isSafeInteger(additionalReserves)||additionalReserves<0)throw Error("Could not check Stellar funding. Try again.");
  const available=units(native.balance)-units(native.selling_liabilities||0)-BigInt(entries)*BigInt(baseReserveStroops);
  const needed=units(xlmAmount)+BigInt(feeStroops)+BigInt(additionalReserves)*BigInt(baseReserveStroops);
  const shortfall=needed>available?needed-available:0n;
  // Keep numeric display fields for existing UI callers. Decisions and the
  // shortfall message use exact stroops, not these display approximations.
  return {available:Number(formatStroops(available>0n?available:0n)),required:Number(formatStroops(needed)),shortfall:Number(formatStroops(shortfall)),shortfallText:formatStroops(shortfall),ready:available>=needed};
}
export function fundingMessage(result){
  return "Add at least "+result.shortfallText+" XLM to cover this transaction and any required reserve. No transaction was submitted.";
}
