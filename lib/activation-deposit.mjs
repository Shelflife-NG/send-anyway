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
 * @param {{account:any,issuer:string,usdcAmount:string,activationDeposit:string,baseReserveStroops:number|string|bigint}} input
 */
export function planActivationSettlement({ account, issuer, usdcAmount, activationDeposit, baseReserveStroops }) {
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
  if (needed > deposit) throw Error("Activation deposit no longer covers this wallet. Choose a USDC-ready wallet; funds remain unclaimed.");
  return {
    setup,
    requiresRecipientSignature: setup !== "none",
    activationUsed: formatStroops(needed),
    refundToSender: formatStroops(deposit - needed),
  };
}
