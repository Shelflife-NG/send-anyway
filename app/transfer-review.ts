import { liveEmailBlocked } from "../lib/fraud-policy.mjs";
import * as StellarSdk from "@stellar/stellar-sdk";
import { CIRCLE_USDC_ISSUER, type Mode } from "./wallet";
import { validTransferAmount, validRecipient, expiryMinutesAllowed } from "../lib/transfer-rules.mjs";

export type TransferInput = {
  wallet: string; mode: Mode; asset: string; amount: string;
  contact: string; confirmation: string; expiry: string; note?: string;
};
export const transferKey = (input: TransferInput) =>
  JSON.stringify([input.wallet, input.mode, input.asset, input.amount, input.contact.trim(), input.confirmation.trim(), input.expiry, input.note || ""]);

export async function prepareTransfer(input: TransferInput) {
  const { wallet, mode, asset, expiry } = input;
  const contact = input.contact.trim();
  const amount = input.amount.trim();
  if (!wallet || !validTransferAmount(amount)) throw new Error("Enter a positive amount with up to 7 decimal places.");
  if (!validRecipient(contact, input.confirmation) || (!contact.includes("@") && !StellarSdk.StrKey.isValidEd25519PublicKey(contact))) throw new Error("Enter a valid wallet address or confirm the recipient email.");
  if (!expiryMinutesAllowed(expiry)) throw new Error("Choose a supported claim window.");
  const live = mode === "live";
  if (liveEmailBlocked(live ? "mainnet" : "testnet",contact)) throw new Error("Live email transfers are temporarily unavailable. Send directly to a Stellar wallet address. No money was sent.");
  const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const network = live ? "mainnet" : "testnet";
  const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
  const issuer = asset === "XLM" ? "native" : live ? CIRCLE_USDC_ISSUER : (await fetch("/api/sends?issuerOnly=1").then(r => r.json())).issuer;
  const assetObj = asset === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", issuer);
  const isAddress = !contact.includes("@");
  const id = crypto.randomUUID().replace(/-/g,"").slice(0,24);
  const expiresAt = new Date(Date.now() + Number(expiry) * 60000);
  let escrowTicket: string | undefined;
  let destination = contact;
  if (!isAddress) {
    const response = await fetch("/api/transfer-intents", {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"escrow-prepare",id,network,sender:wallet,contact,asset,amount,expiresAt:expiresAt.toISOString()})});
    const reservation = await response.json().catch(()=>({}));
    if (!response.ok || !StellarSdk.StrKey.isValidEd25519PublicKey(reservation.destination) || typeof reservation.ticket!=="string") throw new Error(reservation.error || "Could not prepare the payment. No money was sent.");
    destination = reservation.destination;
    escrowTicket = reservation.ticket;
  }
  const ready = isAddress;
  let activatesAccount = false;
  if (isAddress) {
    let account: any;
    try { account = await horizon.loadAccount(destination); }
    catch (error: any) {
      if (error?.response?.status !== 404) throw new Error("Could not check the recipient wallet. Try again.");
      if (asset !== "XLM") throw new Error("This address is not active on this network. Ask the recipient to activate their Stellar account first. No money was sent.");
      const latest = await horizon.ledgers().order("desc").limit(1).call();
      const minimum = Number(latest.records[0]?.base_reserve_in_stroops) * 2 / 1e7;
      if (!Number.isFinite(minimum) || minimum <= 0) throw new Error("Could not check the minimum activation balance. Try again.");
      if (Number(amount) < minimum) throw new Error(`A new Stellar account needs at least ${minimum} XLM to activate. No money was sent.`);
      activatesAccount = true;
    }
    if (account && (account.data_attr?.["config.memo_required"] === "MQ==" || account.data?.["config.memo_required"] === "MQ==")) throw new Error("This recipient requires a transaction memo. Ask them for an address that can receive without a memo.");
    if (asset !== "XLM" && destination !== issuer) {
      const trust = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (!trust || trust.is_authorized === false) throw new Error("This wallet cannot receive USDC yet. Ask the recipient to enable USDC in Receive. No money was sent.");
      if (trust.limit && Number(trust.limit) - Number(trust.balance) - Number(trust.buying_liabilities || 0) < Number(amount)) throw new Error("This wallet cannot receive that much USDC. Ask the recipient to increase their receiving limit. No money was sent.");
    }
  }
  const source: any = await horizon.loadAccount(wallet);
  const held = asset === "XLM" ? source.balances.find((b: any) => b.asset_type === "native") : source.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
  if (!held) throw new Error("Enable this asset in your wallet before sending.");
  if (Number(held.balance) - Number(held.selling_liabilities || 0) < Number(amount)) throw new Error("Not enough " + asset + " in this wallet.");
  const reserve = (2 + (source.subentry_count || 0) + (source.num_sponsoring || 0) - (source.num_sponsored || 0)) * 0.5;
  const native = source.balances.find((b: any) => b.asset_type === "native");
  const nativeBalance = Number(native?.balance || 0) - Number(native?.selling_liabilities || 0);
  let sponsorCover: string | null = null;
  if (!ready) {
    const sponsor = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "status", network }) }).then(r => r.json()).catch(() => null);
    if (sponsor?.available && sponsor.sponsor) sponsorCover = sponsor.sponsor;
    if (live && !sponsorCover) throw new Error("Sending by email is temporarily unavailable in Live. Send to an active Stellar address instead. No money was sent.");
  }
  // A claimable balance with two claimants locks two base reserves. Keep the
  // existing XLM fee buffer; sponsorship is validated again on submission.
  const lockedReserve = !ready && !sponsorCover ? 1 : 0;
  let feeCover=false;
  if(ready && !live && asset==="USDC" && nativeBalance-reserve<0.01){
    const status=await fetch("/api/sponsor",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"status",network})}).then(r=>r.json()).catch(()=>null);
    feeCover=status?.directFeeAvailable===true;
  }
  const xlmNeeded = (asset === "XLM" ? Number(amount) : 0) + lockedReserve + (sponsorCover||feeCover ? 0 : 0.01);
  if (nativeBalance - reserve + 1e-9 < xlmNeeded) throw new Error("Not enough spendable XLM to cover this transfer. Receive a little XLM from another wallet, then try again.");
  const expirySeconds = String(Math.floor(expiresAt.getTime() / 1000));
  const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase });
  if (activatesAccount) builder.addOperation(StellarSdk.Operation.createAccount({destination,startingBalance:amount}));
  else if (ready) builder.addOperation(StellarSdk.Operation.payment({ destination, asset: assetObj, amount }));
  else {
    if (sponsorCover) builder.addOperation(StellarSdk.Operation.beginSponsoringFutureReserves({ sponsoredId: wallet, source: sponsorCover }));
    builder.addOperation(StellarSdk.Operation.createClaimableBalance({
      asset: assetObj, amount,
      claimants: [
        new StellarSdk.Claimant(destination, StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySeconds)),
        new StellarSdk.Claimant(wallet, StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySeconds))),
      ],
    }));
    if (sponsorCover) builder.addOperation(StellarSdk.Operation.endSponsoringFutureReserves({ source: wallet }));
  }
  const tx = builder.setTimeout(900).build();
  return { key: transferKey(input), amount, contact, asset, wallet, mode, live, network, passphrase, horizon, issuer, destination, id, escrowTicket, ready, activatesAccount, sponsorCover, feeCover, expiresAt, lockedReserve, tx, preparedAt: Date.now() };
}
export type PreparedTransfer = Awaited<ReturnType<typeof prepareTransfer>>;
