import {parseStellarAmount,formatStroops,hasTrustlineCapacity} from "../lib/stellar-amount.mjs";
import { validDirectAddress, baseAddress } from "../lib/stellar-recipient.mjs";
import { paymentMemo } from "../lib/payment-memo.mjs";
import * as StellarSdk from "@stellar/stellar-sdk";
import { CIRCLE_USDC_ISSUER, type Mode } from "./wallet";
import { xlmFunding, fundingMessage } from "../lib/stellar-funding.mjs";
import { validTransferAmount, validRecipient, expiryMinutesAllowed } from "../lib/transfer-rules.mjs";

export type TransferInput = {
  wallet: string; mode: Mode; asset: string; amount: string;
  contact: string; confirmation: string; expiry: string; note?: string; memoType?: string; memo?: string;
};
export const transferKey = (input: TransferInput) =>
  JSON.stringify([input.wallet, input.mode, input.asset, input.amount, input.contact.trim(), input.confirmation.trim(), input.expiry, input.note || "", input.memoType || "none", input.memo || ""]);

export async function prepareTransfer(input: TransferInput) {
  const { wallet, mode, asset, expiry } = input;
  const contact = input.contact.trim();
  const amount = input.amount.trim();
  const amountUnits=parseStellarAmount(amount);
  if (!wallet || amountUnits===null || !validTransferAmount(amount)) throw new Error("Enter a positive amount with up to 7 decimal places.");
  if (!validRecipient(contact, input.confirmation) || (!contact.includes("@") && !validDirectAddress(contact))) throw new Error("Enter a valid wallet address or confirm the recipient email.");
  if (!expiryMinutesAllowed(expiry)) throw new Error("Choose a supported claim window.");
  const live = mode === "live";
  const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const network = live ? "mainnet" : "testnet";
  const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
  const issuer = asset === "XLM" ? "native" : live ? CIRCLE_USDC_ISSUER : (await fetch("/api/sends?issuerOnly=1").then(r => r.json())).issuer;
  const assetObj = asset === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", issuer);
  const isAddress = !contact.includes("@");
  const memo=paymentMemo(isAddress?input.memoType:"none",input.memo);
  const muxed=isAddress&&contact.startsWith("M");
  if(muxed&&memo.type!=="none")throw Error("A muxed address already contains a recipient ID. Do not add a memo.");
  const id = crypto.randomUUID().replace(/-/g,"").slice(0,24);
  const expiresAt = new Date(Date.now() + Number(expiry) * 60000);
  let escrowTicket: string | undefined;
  let escrowMemo: string | undefined;
  let activationDeposit: string | undefined;
  let claimFeeAllowance: string | undefined;
  let destination = contact;
  if (!isAddress) {
    const response = await fetch("/api/transfer-intents", {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"escrow-prepare",id,network,sender:wallet,contact,asset,amount,expiresAt:expiresAt.toISOString()})});
    const reservation = await response.json().catch(()=>({}));
    if (!response.ok || !StellarSdk.StrKey.isValidEd25519PublicKey(reservation.destination) || typeof reservation.ticket!=="string") throw new Error(reservation.error || "Could not prepare the payment. No money was sent.");
    destination = reservation.destination;
    escrowTicket = reservation.ticket;
    if(reservation.ticket.startsWith("managed-v1:")){if(!/^[a-f0-9]{64}$/.test(reservation.memoHash||""))throw Error("Invalid managed reservation.");escrowMemo=reservation.memoHash;}
    if(reservation.activationDeposit!==undefined){
      const deposit=parseStellarAmount(reservation.activationDeposit),fee=parseStellarAmount(reservation.claimFeeAllowance);
      if(asset!=="USDC"||!escrowMemo||deposit===null||fee===null||fee<=0n||deposit<=fee)throw Error("Invalid activation quote. No money was sent.");
      activationDeposit=formatStroops(deposit);claimFeeAllowance=formatStroops(fee);
    }
  }
  const ready = isAddress;
  let activatesAccount = false;
  if (isAddress) {
    let account: any;
    try { account = await horizon.loadAccount(baseAddress(destination)); }
    catch (error: any) {
      if (error?.response?.status !== 404) throw new Error("Could not check the recipient wallet. Try again.");
      if (muxed || asset !== "XLM") throw new Error("This address is not active on this network. Ask the recipient to activate their Stellar account first. No money was sent.");
      const latest = await horizon.ledgers().order("desc").limit(1).call();
      const reserve = Number(latest.records[0]?.base_reserve_in_stroops);
      if (!Number.isSafeInteger(reserve) || reserve <= 0) throw new Error("Could not check the minimum activation balance. Try again.");
      const minimum = BigInt(reserve)*2n;
      if (amountUnits < minimum) throw new Error(`A new Stellar account needs at least ${formatStroops(minimum)} XLM to activate. No money was sent.`);
      activatesAccount = true;
    }
    if (!muxed && memo.type==="none" && account && (account.data_attr?.["config.memo_required"] === "MQ==" || account.data?.["config.memo_required"] === "MQ==")) throw new Error("This recipient requires a memo. Enter the memo provided by their exchange.");
    if (asset !== "XLM" && baseAddress(destination) !== issuer) {
      const trust = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (!trust || trust.is_authorized === false) throw new Error("This wallet cannot receive USDC yet. Ask the recipient to enable USDC in Receive. No money was sent.");
      if (trust.limit && !hasTrustlineCapacity(trust,amount)) throw new Error("This wallet cannot receive that much USDC. Ask the recipient to increase their receiving limit. No money was sent.");
    }
  }
  let source:any;
  try{source=await horizon.loadAccount(wallet);}
  catch(error:any){if(error?.response?.status===404)throw new Error("Receive XLM on Stellar to activate your wallet before sending. No money was sent.");throw error;}
  const held = asset === "XLM" ? source.balances.find((b: any) => b.asset_type === "native") : source.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
  if (!held) throw new Error("Enable this asset in your wallet before sending.");
  const heldUnits=parseStellarAmount(held.balance),liabilities=parseStellarAmount(held.selling_liabilities??"0");
  if (heldUnits===null || liabilities===null || heldUnits-liabilities < amountUnits) throw new Error("Not enough " + asset + " in this wallet.");
  // Only disposable Testnet email escrow may use test reserve sponsorship.
  // Ordinary payments, including USDC, pay their own XLM fees.
  let sponsorCover: string | null = null;
  if (!ready && !live && !escrowMemo) {
    const sponsor = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "status", network }) }).then(r => r.json()).catch(() => null);
    if (sponsor?.available && sponsor.sponsor) sponsorCover = sponsor.sponsor;
  }
  const latest = await horizon.ledgers().order("desc").limit(1).call();
  const baseReserveStroops=Number(latest.records[0]?.base_reserve_in_stroops);
  const reserveEntries=!ready&&!sponsorCover?(activationDeposit?4:2):0;
  const lockedReserve = baseReserveStroops * reserveEntries / 1e7;
  const funding=xlmFunding(source,{baseReserveStroops,feeStroops:sponsorCover?0:Number(StellarSdk.BASE_FEE)*(activationDeposit?2:1),additionalReserves:reserveEntries,xlmAmount:asset==="XLM"?amount:activationDeposit??0});
  if(!funding.ready)throw new Error(fundingMessage(funding));
  const expirySeconds = String(Math.floor(expiresAt.getTime() / 1000));
  const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase });
  if(escrowMemo)builder.addMemo(StellarSdk.Memo.hash(escrowMemo));
  else if(memo.type==="text")builder.addMemo(StellarSdk.Memo.text(memo.value));
  else if(memo.type==="id")builder.addMemo(StellarSdk.Memo.id(memo.value));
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
    if(activationDeposit)builder.addOperation(StellarSdk.Operation.createClaimableBalance({
      asset:StellarSdk.Asset.native(),amount:activationDeposit,claimants:[
        new StellarSdk.Claimant(destination,StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySeconds)),
        new StellarSdk.Claimant(wallet,StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySeconds))),
      ],
    }));
    if (sponsorCover) builder.addOperation(StellarSdk.Operation.endSponsoringFutureReserves({ source: wallet }));
  }
  const tx = builder.setTimeout(900).build();
  return { key: transferKey(input), amount, contact, asset, wallet, mode, live, network, passphrase, horizon, issuer, destination, id, escrowTicket, memoType:memo.type, memo:memo.value, ready, activatesAccount, sponsorCover, expiresAt, lockedReserve, activationDeposit, claimFeeAllowance, tx, preparedAt: Date.now() };
}
export type PreparedTransfer = Awaited<ReturnType<typeof prepareTransfer>>;

