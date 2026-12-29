// Fixed Mainnet setup: no payments, no account creation and no arbitrary XDR.
import * as S from "@stellar/stellar-sdk";
import {MAINNET_USDC_ISSUER} from "./networks.mjs";

export function mainnetTrustlinePlan(account, baseReserveStroops, address) {
  if(!S.StrKey.isValidEd25519PublicKey(address)||account?.accountId()!==address) throw Error("Unexpected authority wallet.");
  const reserve=Number(baseReserveStroops)/1e7;
  const count=(name)=>{const n=Number(account[name]??0);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid ledger reserve counters.");return n;};
  const native=account.balances?.find(b=>b.asset_type==="native");
  const balance=Number(native?.balance), liabilities=Number(native?.selling_liabilities??0);
  if(!Number.isFinite(reserve)||reserve<=0||!Number.isFinite(balance)||balance<0||!Number.isFinite(liabilities)||liabilities<0)throw Error("Unable to determine ledger reserves.");
  const trustline=account.balances.find(b=>b.asset_code==="USDC"&&b.asset_issuer===MAINNET_USDC_ISSUER);
  const units=2+count("subentry_count")+count("num_sponsoring")-count("num_sponsored")+(trustline?0:1);
  if(units<0)throw Error("Invalid ledger reserve counters.");
  const minimum=units*reserve;
  const available=balance-liabilities-minimum;
  return {hasTrustline:!!trustline,authorized:!!trustline&&trustline.is_authorized!==false,
    balance,minimum,available,canAdd:!trustline&&available>=0.001};
}

export function buildMainnetTrustline(account,address,baseReserveStroops){
  const plan=mainnetTrustlinePlan(account,baseReserveStroops,address);
  if(!plan.canAdd)throw Error("Authority already has a USDC trustline or lacks reserve/fee funds.");
  return new S.TransactionBuilder(account,{fee:S.BASE_FEE,networkPassphrase:S.Networks.PUBLIC})
    .addOperation(S.Operation.changeTrust({asset:new S.Asset("USDC",MAINNET_USDC_ISSUER)})).setTimeout(120).build();
}
