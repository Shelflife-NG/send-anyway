// Sender-funded USDC activation. Amounts are exact stroops; no platform
// subsidy or hidden fee. This module computes a settlement plan only.
// The independent authority must bind it to a verified, unspent XLM deposit.
import { parseStellarAmount, formatStroops, hasTrustlineCapacity, MAX_STELLAR_STROOPS } from "./stellar-amount.mjs";

function reserveUnits(value) {
  if (typeof value !== "number" && typeof value !== "string" && typeof value !== "bigint") throw Error("Invalid ledger reserve.");
  if (typeof value === "number" && !Number.isSafeInteger(value)) throw Error("Invalid ledger reserve.");
  if (!/^\d{1,19}$/.test(String(value))) throw Error("Invalid ledger reserve.");
  const n = BigInt(value);
  if (n <= 0n || n * 3n > MAX_STELLAR_STROOPS) throw Error("Invalid ledger reserve.");
  return n;
}
function units(value) {
  const result = parseStellarAmount(value);
  if (result === null) throw Error("Invalid activation amount.");
  return result;
}
function count(value) {
  if (value === undefined || value === null) return 0;
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+$/.test(String(value))) throw Error("Invalid account reserve data.");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid account reserve data.");
  return n;
}

// New classic account: two reserves + one USDC trustline. The reserve
// charged to hold two claimant entries per balance is separate and temporary.
export const ACTIVATION_BASE_FEE_STROOPS=100n;
export const ACTIVATION_MAX_FEE_ALLOWANCE="0.00007";
export function quoteActivationAllowance(baseReserveStroops){
  const reserve=quoteActivationDeposit(baseReserveStroops);
  return {...reserve,activationReserve:reserve.activationDeposit,
    activationDeposit:formatStroops(units(reserve.activationDeposit)+units(ACTIVATION_MAX_FEE_ALLOWANCE)),
    claimFeeAllowance:ACTIVATION_MAX_FEE_ALLOWANCE};
}
export function quoteActivationDeposit(baseReserveStroops) {
  const reserve = reserveUnits(baseReserveStroops);
  return {
    activationDeposit: formatStroops(3n * reserve),
    additionalClaimableReserve: formatStroops(2n * reserve),
  };
}

/**
 * account=null means an authoritative Horizon 404, NOT a timeout.
 * The trustline must match the precise issuer. A wallet without a usable
 * trustline cannot receive the payment until the recipient signs setup.
 * @param {{account:any,issuer:string,usdcAmount:string,activationDeposit:string,claimFeeAllowance?:string,baseReserveStroops:number|string|bigint}} input
 */
export function planActivationSettlement({ account, issuer, usdcAmount, activationDeposit, claimFeeAllowance="0", baseReserveStroops }) {
  const reserve = reserveUnits(baseReserveStroops);
  const deposit = units(activationDeposit);
  if (deposit <= 0n || units(usdcAmount) <= 0n || typeof issuer !== "string" || !issuer) throw Error("Invalid activation settlement.");
  let needed = 0n;
  let setup = "none";
  if (account === null) {
    needed = reserve * 3n;
    setup = "create-account-and-trustline";
  } else {
    if (!account || !Array.isArray(account.balances)) throw Error("Could not verify recipient account.");
    const trusts = account.balances.filter(b => b?.asset_code === "USDC" && b?.asset_issuer === issuer);
    if (trusts.length > 1) throw Error("Invalid recipient trustline data.");
    if (trusts.length === 1) {
      if (trusts[0].is_authorized !== true || !hasTrustlineCapacity(trusts[0], usdcAmount)) throw Error("Recipient USDC trustline cannot receive this payment.");
    } else {
      const native = account.balances.find(b => b?.asset_type === "native");
      if (!native) throw Error("Could not verify recipient reserve.");
      const entries = 2 + count(account.subentry_count) + count(account.num_sponsoring) - count(account.num_sponsored);
      if (!Number.isSafeInteger(entries) || entries < 0) throw Error("Invalid account reserve data.");
      const available = units(native.balance) - units(native.selling_liabilities ?? "0");
      const minimum = BigInt(entries + 1) * reserve;
      needed = minimum > available ? minimum - available : 0n;
      setup = "trustline";
    }
  }
  const allowance=units(claimFeeAllowance);
  if (allowance>deposit || needed>deposit-allowance) throw Error("Activation deposit no longer covers this wallet. Choose a USDC-ready wallet; funds remain unclaimed.");
  // The refund itself is an operation; the seven-operation budget always
  // leaves a positive refund with the fixed minimum per-operation bid.
  const operationCount=3+(setup==="create-account-and-trustline"?2:setup==="trustline"?1+(needed>0n?1:0):0)+1;
  const fee=allowance>0n?BigInt(operationCount)*ACTIVATION_BASE_FEE_STROOPS:0n;
  if(fee>allowance||(allowance>0n&&deposit-needed-fee<=0n))throw Error("Claim fee allowance is insufficient.");
  return {
    setup,
    requiresRecipientSignature: setup !== "none",
    activationUsed: formatStroops(needed),
    refundToSender: formatStroops(deposit - needed - fee),
    ...(allowance>0n?{settlementFee:formatStroops(fee)}:{}),
  };
}
