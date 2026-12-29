// Stellar classic balances/fees use seven decimal places. Reserves are
// locked XLM rather than a fee. Calculate in integer stroops so a wallet
// with exactly enough XLM is not incorrectly rejected by rounding.
const STROOPS=10_000_000;
function units(value){
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*STROOPS)))throw Error("Could not check XLM balance safely. Try again.");
  return Math.round(n*STROOPS);
}
export function xlmFunding(account,{baseReserveStroops=5_000_000,feeStroops=100,additionalReserves=0,xlmAmount=0}={}){
  const native=account?.balances?.find(b=>b.asset_type==="native");
  const entries=2+Number(account?.subentry_count||0)+Number(account?.num_sponsoring||0)-Number(account?.num_sponsored||0);
  if(!native||!Number.isSafeInteger(baseReserveStroops)||baseReserveStroops<=0||!Number.isSafeInteger(feeStroops)||feeStroops<0||!Number.isSafeInteger(entries)||entries<0||!Number.isSafeInteger(additionalReserves)||additionalReserves<0)throw Error("Could not check Stellar funding. Try again.");
  const available=units(native.balance)-units(native.selling_liabilities||0)-entries*baseReserveStroops;
  const needed=units(xlmAmount)+feeStroops+additionalReserves*baseReserveStroops;
  return {available:Math.max(0,available)/STROOPS,required:needed/STROOPS,shortfall:Math.max(0,needed-available)/STROOPS,ready:available>=needed};
}
export function fundingMessage(result){
  return "Add at least "+result.shortfall.toFixed(7).replace(/0+$/,"").replace(/\.$/,"")+" XLM to cover this transaction and any required reserve. No transaction was submitted.";
}
