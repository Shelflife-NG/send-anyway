"use client";
import { useEffect, useState } from "react";
import { useToast } from "../toast";
import { FlowStatus, type FlowStage } from "../feedback";
import { recordSendWithRetry, plainSendError } from "../send-record";
import { ThemeToggle } from "../theme";
import Link from "next/link";
import QRCode from "qrcode";
import * as StellarSdk from "@stellar/stellar-sdk";
import { WalletPicker, useWallet, useMode, ModePill, ModeToggle, signWithWallet, short, money, walletName, CIRCLE_USDC_ISSUER } from "../wallet";
import { LogoMark } from "../site";
import { House, PaperPlaneTilt, QrCode, ClockCounterClockwise, DotsThree, Copy, CheckCircle, ArrowDownLeft, ArrowUpRight, ArrowsLeftRight, Gear, Code, Bank } from "@phosphor-icons/react";
import { createBrowserWallet, importBrowserWallet, savedBrowserWallet, exportBrowserWalletSecret, setBrowserWalletEmail, setBrowserWalletPin, checkBrowserWalletPin, signBrowserWalletMessage } from "@/lib/browser-wallet";
import { encryptBackup, decryptBackup } from "@/lib/encrypted-backup";
import { askWalletPin } from "../approval-gate";
import { OnboardingSurvey } from "../onboarding";
import { downloadTextFile } from "../download";
import { useSends, SendsTable, useActivity } from "../dashboard/data";
import { recordActivity } from "../activity-client";
import { AmountHint } from "../amount-hint";
import { ClaimShareActions } from "../claim-share";
import { ReceiptActions } from "../receipt-actions";
import { HowTo } from "../how-to";

export default function WalletApp() {
  const { wallet, kind, displayName, connect, disconnect } = useWallet();
  const { mode } = useMode();
  const live = mode === "live";
  const { sends, refresh: refreshSends } = useSends();
  const { activity, refreshActivity } = useActivity(sends);
  const [balances, setBalances] = useState<any>(null);
  const [qr, setQr] = useState("");
  const toast = useToast();
  const setMessage = (text: string) => { if (text) toast(text, /fail|error|not valid|could not|wrong/i.test(text) ? "err" : "info"); };
  const [importSecret, setImportSecret] = useState("");
  const [saved, setSaved] = useState<any>(null);
  const [amount, setAmount] = useState("10");
  const [asset, setAsset] = useState("USDC");
  const [contact, setContact] = useState("");
  const [confirmContact, setConfirmContact] = useState("");
  const [coverCashOut, setCoverCashOut] = useState(false);
  const [cashOutCover, setCashOutCover] = useState("1");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("home");
  const [claimLink, setClaimLink] = useState("");
  const [stage, setStage] = useState<FlowStage>("idle");
  const [stageMessage, setStageMessage] = useState("");
  const [lastClaimLink, setLastClaimLink] = useState("");
  const [lastClaim, setLastClaim] = useState<any>(null);
  const [lastReceipt, setLastReceipt] = useState("");
  const [swapReceipt, setSwapReceipt] = useState("");
  const [sentKey, setSentKey] = useState("");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState("");
  const [revealUnderstood, setRevealUnderstood] = useState(false);
  const [signinEmail, setSigninEmail] = useState("");
  const [signinCode, setSigninCode] = useState("");
  const [signinState, setSigninState] = useState("idle");
  const [signinNote, setSigninNote] = useState("");
  const [linkedEmail, setLinkedEmail] = useState("");
  const [backupDone, setBackupDone] = useState(false);
  const [pinCurrent, setPinCurrent] = useState("");
  const [pinNext, setPinNext] = useState("");
  const [pinAgain, setPinAgain] = useState("");
  const [showSurvey, setShowSurvey] = useState(false);
  const [authView, setAuthView] = useState<"signin" | "create" | "connect" | "import">("signin");
  const [savedChecked, setSavedChecked] = useState(false);
  const [createEmail, setCreateEmail] = useState("");
  const [createPromo, setCreatePromo] = useState(false);
  const [backupStatus, setBackupStatus] = useState<any>(null);
  const [swapFrom, setSwapFrom] = useState("USDC");
  const [swapAmount, setSwapAmount] = useState("10");
  const [swapQuote, setSwapQuote] = useState<any>(null);
  const [sendHowToOpen, setSendHowToOpen] = useState(false);
  const [slippage, setSlippage] = useState(1);
  const swapTo = swapFrom === "USDC" ? "XLM" : "USDC";
  useEffect(() => {
    setLinkedEmail(localStorage.getItem("sa-wallet-email") || "");
    setSigninEmail(localStorage.getItem("sa-wallet-email") || "");
  }, []);
  useEffect(() => { setBackupDone(Boolean(wallet && localStorage.getItem(`anyway-backup-done:${wallet}`))); }, [wallet]);
  useEffect(() => {
    if (wallet && localStorage.getItem("anyway-onboarding-pending") && !localStorage.getItem("anyway-onboarding-done")) setShowSurvey(true);
    if (wallet) fetch("/api/wallet-link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "backup-status", publicKey: wallet }) }).then((r) => r.json()).then(setBackupStatus).catch(() => {});
  }, [wallet]);
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t && ["home","send","receive","swap","activity","more"].includes(t)) setTab(t); }, []);
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (sessionStorage.getItem("anyway-pending-approval")) {
        setStage("waiting");
        setStageMessage("Welcome back. Checking whether your wallet approved.");
        toast("Welcome back. Checking wallet approval.", "info");
      }
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => { document.removeEventListener("visibilitychange", onReturn); window.removeEventListener("focus", onReturn); };
  }, [toast]);
  const go = (next: string) => { setActionsOpen(false); setTab(next); window.history.replaceState(null, "", next === "home" ? "/wallet" : `/wallet?tab=${next}`); window.scrollTo({ top: 0 }); };
  const rememberEntry = (choice: "create" | "connect" | "developer") => {
    localStorage.setItem("anyway-entry-choice", choice);
    if (choice === "developer") localStorage.setItem("anyway-developer", "yes");
  };
  const connectPrevious = (value: string, nextKind: Parameters<typeof connect>[1]) => {
    localStorage.removeItem("anyway-signed-out");
    rememberEntry("connect");
    connect(value, nextKind);
    recordActivity({ wallet: value, kind: "wallet", title: "Wallet connected", detail: "Connected to Anyway Wallet", network: live ? "mainnet" : "testnet" });
  };
  const disconnectWallet = () => {
    // Sign out ends the session only. An Anyway wallet stays encrypted on
    // this device and is offered again on the sign-in page; it is never
    // deleted by signing out.
    recordActivity({ wallet, kind: "wallet", title: kind === "browser" ? "Signed out" : "Wallet disconnected", detail: displayName, network: live ? "mainnet" : "testnet" });
    localStorage.setItem("anyway-signed-out", "1");
    disconnect();
    setAuthView("signin");
    go("home");
    toast(kind === "browser" ? "Signed out. Your wallet stays saved on this device." : "Wallet disconnected.", "info");
  };

  const openSavedWallet = () => {
    if (!saved?.publicKey) return;
    localStorage.removeItem("anyway-signed-out");
    rememberEntry("connect");
    connect(saved.publicKey, "browser");
    recordActivity({ wallet: saved.publicKey, kind: "wallet", title: "Signed in", detail: "Opened the Anyway wallet saved on this device", network: live ? "mainnet" : "testnet" });
  };

  async function refresh() {
    const found = await savedBrowserWallet().catch(() => null);
    setSaved(found);
    setSavedChecked(true);
    // A wallet created in the claim flow lives in this browser. Coming to
    // /wallet should open it, not ask the person to create one again.
    // Only an explicit sign-out stops the auto-open.
    if (!wallet && found?.publicKey && !localStorage.getItem("anyway-signed-out")) {
      connect(found.publicKey, "browser");
    }
    if (!wallet) { setBalances(null); setQr(""); return; }
    setQr(await QRCode.toDataURL(wallet, { width: 220, margin: 1 }).catch(() => ""));
    try {
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const account: any = await horizon.loadAccount(wallet);
      const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
      const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      const xlm = account.balances.find((b: any) => b.asset_type === "native");
      // XLM locked as reserve cannot move, so Max uses what is spendable.
      const reserve = (2 + (account.subentry_count || 0) + (account.num_sponsoring || 0) - (account.num_sponsored || 0)) * 0.5;
      const xlmSpendable = Math.max(0, Number(xlm?.balance || 0) - reserve - 0.01);
      // Price XLM in dollars from the Stellar exchange itself, so the
      // total balance is USDC plus what the XLM is worth right now.
      let xlmUsd: number | null = null;
      try {
        const paths: any = await horizon.strictSendPaths(StellarSdk.Asset.native(), "10", [new StellarSdk.Asset("USDC", issuer)]).call();
        const best = (paths.records || []).reduce((a: any, b: any) => (!a || Number(b.destination_amount) > Number(a.destination_amount) ? b : a), null);
        if (best) xlmUsd = Number(best.destination_amount) / 10;
      } catch {}
      const otherUsdc = account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer !== issuer && Number(b.balance) > 0);
      setBalances({ exists: true, usdc: usdc?.balance || "0", xlm: xlm?.balance || "0", trustline: Boolean(usdc), xlmUsd, xlmSpendable, otherUsdc });
    } catch {
      setBalances({ exists: false, usdc: "0", xlm: "0", trustline: false, xlmUsd: null, xlmSpendable: 0 });
    }
  }
  useEffect(() => { refresh(); }, [wallet, live]);

  async function createWallet() {
    setBusy(true); setMessage("");
    try {
      const email = createEmail.trim().toLowerCase();
      const made = await createBrowserWallet(email);
      localStorage.removeItem("anyway-signed-out");
      rememberEntry("create");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet created", detail: "Anyway wallet created on this device", network: live ? "mainnet" : "testnet" });
      try {
        const pin = await askWalletPin({ title: "Set your PIN", detail: "This PIN approves sends on this device and locks your encrypted backup. With your email code, it brings your wallet back on a new phone. We never see the PIN.", mode: "set" });
        await setBrowserWalletPin(pin);
        const backup = await encryptBackup(made.secret, pin);
        localStorage.setItem("anyway-pending-backup", JSON.stringify({ email, publicKey: made.publicKey, backup }));
      } catch {}
      if (email.includes("@")) {
        setLinkedEmail(email); setSigninEmail(email);
        fetch("/api/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, publicKey: made.publicKey, consentPromo: createPromo, consentSource: "wallet-create", survey: {} }) }).catch(() => {});
      }
      localStorage.setItem("anyway-onboarding-pending", "1");
      setShowSurvey(true);
      setMessage(email.includes("@") ? "Wallet created. Confirm your email in More to save your encrypted backup." : "Wallet created on this device. Link your email in More to save your encrypted backup.");
    } catch (e: any) { setMessage(e?.message || "Could not create wallet."); }
    setBusy(false);
  }

  async function importWallet() {
    setBusy(true); setMessage("");
    try {
      const made = await importBrowserWallet(importSecret, "");
      localStorage.removeItem("anyway-signed-out");
      rememberEntry("connect");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet imported", detail: "Backup key imported on this device", network: live ? "mainnet" : "testnet" });
      setImportSecret("");
      setMessage("Wallet imported and saved encrypted on this device.");
    } catch { setMessage("That backup key is not valid. It starts with S and is 56 characters."); }
    setBusy(false);
  }

  async function setupWallet() {
    if (!wallet) return;
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Checking whether this wallet can receive dollars.");
    try {
      const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
      const res = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet, issuer, asset: "USDC", network: live ? "mainnet" : "testnet" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (!data.ready) {
        const signed = await signWithWallet(kind, data.xdr, live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET, wallet, mode, (next) => {
          setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next);
          setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve in ${displayName}, then come back here.` : next === "approved" ? "Approved. Finishing setup." : "Opening your wallet.");
          if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info");
        });
        const sub = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit", xdr: signed, network: live ? "mainnet" : "testnet" }) });
        const submitted = await sub.json();
        if (!sub.ok) throw new Error(submitted.error);
        recordActivity({ wallet, kind: "ready", title: "Made ready to receive dollars", detail: "USDC trustline added", network: live ? "mainnet" : "testnet", txHash: submitted.hash });
      }
      setStage("done"); setStageMessage("This wallet can receive dollars now.");
      setMessage(data.selfPay ? "Wallet is ready to receive dollars. A little XLM stays locked for the dollar setup." : "Wallet is ready to receive dollars. Setup was covered for you.");
      await refresh();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Setup failed."); setMessage(e?.message || "Setup failed."); }
    setBusy(false);
  }

  async function getPracticeDollars() {
    if (!wallet || live) return;
    setBusy(true); setStage("checking"); setStageMessage("Adding practice dollars to this wallet.");
    try {
      const horizon = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
      try { await horizon.loadAccount(wallet); } catch {
        await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(wallet)}`);
      }
      if (!balances?.trustline) await setupWallet();
      const res = await fetch("/api/test-funds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not add practice dollars.");
      setStage("done"); setStageMessage(data.message || "Practice dollars added. You can send now.");
      await refresh();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Could not add practice dollars."); }
    setBusy(false);
  }

  async function sendMoney() {
    if (!wallet) return;
    setBusy(true); setMessage(""); setLastClaimLink(""); setStage("checking"); setStageMessage("Checking the receiver and your balance.");
    try {
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
      const assetObj = asset === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", issuer);
      const isAddress = /^G[A-Z2-7]{55}$/.test(contact);
      const claimKeys = isAddress ? null : StellarSdk.Keypair.random();
      const destination = isAddress ? contact : claimKeys!.publicKey();
      let ready = false;
      if (isAddress) {
        try {
          const account: any = await horizon.loadAccount(destination);
          ready = asset === "XLM" || account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
        } catch { ready = false; }
      }
      const cover = coverCashOut ? Math.max(0, Number(cashOutCover) || 0) : 0;
      const sendAmount = (Number(amount) + cover).toFixed(7).replace(/\.?0+$/, "");
      const source = await horizon.loadAccount(wallet);
      const held = asset === "XLM"
        ? source.balances.find((b: any) => b.asset_type === "native")
        : source.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (asset === "USDC" && !held) throw new Error(live
        ? "This wallet cannot hold dollars yet. Tap Make ready to receive dollars first. Nothing was sent."
        : "This wallet cannot hold practice dollars yet. Tap Get practice dollars and we set it up. Nothing was sent.");
      if (!held || Number(held.balance) < Number(sendAmount)) throw new Error(live
        ? `Not enough ${asset} in this wallet. You have ${held?.balance || "0"} ${asset}. Nothing was sent.`
        : `Not enough practice ${asset} in this wallet. You have ${held?.balance || "0"} ${asset}.${asset === "USDC" ? " Tap Get practice dollars below." : ""} Nothing was sent.`);
      const xlmHeld = Number(source.balances.find((b: any) => b.asset_type === "native")?.balance || 0);
      const reserve = (2 + (source.subentry_count || 0) + (source.num_sponsoring || 0) - (source.num_sponsored || 0)) * 0.5;
      if (asset === "XLM" && Number(sendAmount) > Math.max(0, xlmHeld - reserve - 0.01)) {
        throw new Error(`You can send up to ${Math.max(0, xlmHeld - reserve - 0.01).toFixed(2)} XLM. The rest stays locked as your wallet reserve. Nothing was sent.`);
      }
      // Waiting money locks a small XLM reserve. Sponsor cover pays that
      // reserve and the network fee in XLM, even when sending USDC, so a
      // sender with dollars but no XLM can still send.
      let sponsorCover: string | null = null;
      if (!ready) {
        const status = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "status", network: live ? "mainnet" : "testnet" }) }).then((r) => r.json()).catch(() => null);
        if (status?.available && status?.sponsor) sponsorCover = status.sponsor;
        else if (xlmHeld - reserve < 0.51) {
          throw new Error(live
            ? "This wallet needs about 0.5 XLM free to hold waiting money, and setup cover is low right now. Add a little XLM, then try again. Nothing was sent."
            : "This wallet needs about 0.5 practice XLM free to hold waiting money. Tap Get practice dollars, then try again. Nothing was sent.");
        }
      }
      const expiresAt = new Date(Date.now() + 7 * 864e5);
      const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase });
      if (ready) builder.addOperation(StellarSdk.Operation.payment({ destination, asset: assetObj, amount: sendAmount }));
      else {
        if (sponsorCover) builder.addOperation(StellarSdk.Operation.beginSponsoringFutureReserves({ sponsoredId: wallet, source: sponsorCover }));
        builder.addOperation(StellarSdk.Operation.createClaimableBalance({
          asset: assetObj, amount: sendAmount,
          claimants: [
            new StellarSdk.Claimant(destination, StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expiresAt.getTime() / 1000)))),
            new StellarSdk.Claimant(wallet, StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expiresAt.getTime() / 1000))))),
          ],
        }));
        if (sponsorCover) builder.addOperation(StellarSdk.Operation.endSponsoringFutureReserves({ source: wallet }));
      }
      const tx = builder.setTimeout(900).build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve ${amount} ${asset} in ${displayName}.` : next === "approved" ? "Approved. Sending now." : ""); if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); });
      setStage("sending"); setStageMessage("Your approval is in. Sending on Stellar.");
      let result: any;
      if (sponsorCover) {
        const covered = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit-sponsored", xdr: signed, network: live ? "mainnet" : "testnet" }) });
        const coveredData = await covered.json();
        if (!covered.ok) throw new Error(coveredData.error || "Send failed. Nothing was sent.");
        result = coveredData;
      } else {
        result = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      }
      let balanceId: string | undefined;
      if (!ready) { try { balanceId = StellarSdk.getClaimableBalanceIdFromResult(StellarSdk.xdr.TransactionResult.fromXdr(result.result_xdr, "base64"), sponsorCover ? 1 : 0); } catch {} }
      const send = {
        id: Math.random().toString(36).slice(2, 10), amount: sendAmount, asset, issuer: asset === "XLM" ? "native" : issuer,
        destination, contact, note: cover ? `Includes ${cover} ${asset} toward receiver cash-out fee (estimate).` : "", route: ready ? "direct" : "claimable", status: ready ? "landed" : "waiting",
        createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), createTx: result.hash, balanceId,
        network: live ? "mainnet" : "testnet", sender: wallet,
      };
      const packed = btoa(JSON.stringify(send)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const claimToken = claimKeys ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
      const claimLink = claimKeys ? `/claim/${send.id}#${claimToken}.${packed}` : `/claim/${send.id}#.${packed}`;
      const recorded = await recordSendWithRetry({ record: send, claimLink, escrowSecret: claimKeys?.secret(), claimToken });
      setSentKey(`${asset}|${amount}|${contact}|${coverCashOut}|${cashOutCover}`);
      setStage("done");
      setLastReceipt(send.id);
      if (!ready) { setLastClaimLink(`${window.location.origin}${claimLink}`); setLastClaim({ email: contact, amount: sendAmount, asset }); } else { setLastClaimLink(""); setLastClaim(null); }
      setStageMessage(ready
        ? "Sent. Money landed in their wallet."
        : recorded?.send?.emailStatus === "sent"
          ? `Sent. Claim email sent to ${contact}.`
          : contact.includes("@")
            ? `Sent. We could not email ${contact}. Copy the claim link below and send it to them yourself. Do not send the money again.`
            : "Sent. Copy the claim link below and send it to them yourself. Do not send the money again.");
      if (ready) { setContact(""); setConfirmContact(""); }
      await refresh(); refreshSends(); refreshActivity();
    } catch (e: any) { setStage("failed"); setStageMessage(plainSendError(e, asset)); }
    setBusy(false);
  }

  async function swapAssets() {
    const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
    const make = (code: string) => code === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", issuer);
    return { issuer, from: make(swapFrom), to: make(swapTo) };
  }

  async function getSwapQuote() {
    if (!wallet) return null;
    const amount = Number(swapAmount);
    if (!Number.isFinite(amount) || amount <= 0) { setMessage("Enter an amount bigger than zero."); return null; }
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Checking the Stellar exchange price.");
    try {
      const { issuer, from, to } = await swapAssets();
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      let records: any[] = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        const result: any = await horizon.strictSendPaths(from, swapAmount, [to]).call();
        records = result.records || [];
        if (records.length) break;
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (!records.length) throw new Error(live ? "No price for this swap right now. Try a smaller amount." : "No test price yet. The practice dollar market is still loading. Wait a few seconds and tap Get quote again.");
      const best = records.reduce((a: any, b: any) => Number(b.destination_amount) > Number(a.destination_amount) ? b : a);
      const quote = { from: swapFrom, to: swapTo, amount: swapAmount, receive: best.destination_amount, path: best.path || [], issuer, at: Date.now() };
      setSwapQuote(quote);
      setStage("idle"); setStageMessage("");
      return quote;
    } catch (e: any) { setSwapQuote(null); setStage("failed"); setStageMessage(e?.message || "Could not get a quote."); setMessage(e?.message || "Could not get a quote."); return null; }
    finally { setBusy(false); }
  }

  async function doSwap() {
    if (!wallet) return;
    const quote = swapQuote && swapQuote.from === swapFrom && swapQuote.amount === swapAmount ? swapQuote : await getSwapQuote();
    if (!quote) return;
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Preparing your swap.");
    try {
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const make = (code: string) => code === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", quote.issuer);
      const path = quote.path.map((item: any) => item.asset_type === "native" ? StellarSdk.Asset.native() : new StellarSdk.Asset(item.asset_code, item.asset_issuer));
      const least = (Number(quote.receive) * (1 - slippage / 100)).toFixed(7);
      const cover = coverCashOut ? Math.max(0, Number(cashOutCover) || 0) : 0;
      const sendAmount = (Number(amount) + cover).toFixed(7).replace(/\.?0+$/, "");
      const source = await horizon.loadAccount(wallet);
      const tx = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.pathPaymentStrictSend({
          sendAsset: make(quote.from), sendAmount: quote.amount, destination: wallet,
          destAsset: make(quote.to), destMin: least, path,
        }))
        .setTimeout(180).build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve the swap in ${displayName}.` : next === "approved" ? "Approved. Swapping now." : ""); if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); });
      setStage("sending"); setStageMessage("Your approval is in. Swapping on Stellar.");
      const swapResult: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      recordActivity({ wallet, kind: "swap", title: "Swapped", detail: `${quote.amount} ${quote.from} to ${money(Number(quote.receive))} ${quote.to}`, amount: quote.receive, asset: quote.to, network: live ? "mainnet" : "testnet", txHash: swapResult.hash });
      setSwapQuote(null);
      setSwapReceipt(`tx-${swapResult.hash}${live ? "?n=mainnet" : ""}`);
      setStage("done"); setStageMessage(`Swapped ${quote.amount} ${quote.from} for ${quote.to}.`);
      setMessage(`Swap done. ${quote.to} is in your wallet.`);
      toast("Swap done.", "ok");
      await refresh(); refreshActivity();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Swap failed."); setMessage(e?.message || "Swap failed."); }
    setBusy(false);
  }

  useEffect(() => {
    if (tab !== "swap" || !wallet || swapQuote || busy) return;
    const timer = setTimeout(() => { getSwapQuote(); }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, wallet, swapFrom, swapAmount, mode]);

  async function revealPrivateKey() {
    if (!revealUnderstood) { setMessage("Tick the warning first so you know what revealing this key means."); return; }
    setBusy(true); setMessage("");
    try {
      const secret = await exportBrowserWalletSecret();
      setRevealedSecret(secret);
      recordActivity({ wallet, kind: "security", title: "Private key revealed", detail: "Revealed in wallet settings on this device", network: live ? "mainnet" : "testnet" });
      toast("Private key revealed. Hide it when you are done.", "info");
      window.setTimeout(() => setRevealedSecret(""), 60000);
    } catch (e: any) { setMessage(e?.message || "Could not reveal the private key."); }
    setBusy(false);
  }

  async function savePin() {
    if (pinNext !== pinAgain) { setMessage("PINs do not match."); return; }
    setBusy(true); setMessage("");
    try {
      await setBrowserWalletPin(pinNext, pinCurrent);
      setPinCurrent(""); setPinNext(""); setPinAgain("");
      await refresh();
      toast(saved?.pinSet ? "PIN changed." : "PIN set. It will approve sends, swaps and private-key reveal.", "ok");
    } catch (e: any) { setMessage(e?.message || "Could not save PIN."); }
    setBusy(false);
  }

  async function downloadBackup() {
    if (!revealedSecret || !wallet) return;
    const text = `Anyway wallet backup\n\nWallet address:\n${wallet}\n\nPrivate key:\n${revealedSecret}\n\nAnyone with this private key can take the money. Keep it offline and never share it.\n`;
    try {
      const how = await downloadTextFile("anyway-wallet-backup.txt", text);
      localStorage.setItem(`anyway-backup-done:${wallet}`, "yes");
      setBackupDone(true);
      recordActivity({ wallet, kind: "security", title: "Backup downloaded", detail: "Wallet backup file downloaded", network: live ? "mainnet" : "testnet" });
      toast(how === "shared" ? "Choose where to save your backup." : "Backup downloading. Keep it offline.", "ok");
    } catch {
      toast("Download was cancelled. Copy the key to a safe offline place instead.", "info");
    }
  }

  async function sendSigninCode() {
    const email = signinEmail.trim().toLowerCase();
    if (!email.includes("@")) { setSigninNote("Enter a valid email address."); return; }
    setSigninState("sending"); setSigninNote("");
    const res = await fetch("/api/wallet-link", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "code-send", email, publicKey: kind === "browser" && saved?.publicKey === wallet ? wallet : "" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setSigninState("idle"); setSigninNote(data.error || "Code could not send."); return; }
    setSigninState("sent");
    setSigninNote(data.note || `Code sent to ${email}. It expires in 10 minutes.`);
  }

  async function verifySigninCode() {
    const email = signinEmail.trim().toLowerCase();
    setSigninState("verifying");
    const res = await fetch("/api/wallet-link", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "code-verify", email, code: signinCode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setSigninState("sent"); setSigninNote(data.error || "Code not right."); return; }
    setSigninState("verified"); setSigninCode("");
    if (data.backup && saved?.publicKey !== data.backup.publicKey) {
      try {
        const pin = await askWalletPin({ title: "Enter your PIN", detail: "Your email code checked out. Enter the PIN you set when you created this wallet to open the encrypted backup on this device.", mode: "enter" });
        const secret = await decryptBackup(data.backup, pin);
        const made = await importBrowserWallet(secret, email);
        await setBrowserWalletPin(pin).catch(() => {});
        await setBrowserWalletEmail(email);
        setLinkedEmail(email);
        localStorage.removeItem("anyway-signed-out");
        connect(made.publicKey, "browser");
        recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet restored", detail: "Restored with email code and PIN", network: live ? "mainnet" : "testnet" });
        setSigninNote(`Wallet restored for ${email}. Your money is here.`);
        return;
      } catch (e: any) {
        setSigninNote(e?.message || "Backup did not open. Check your PIN and ask for a new code.");
        return;
      }
    }
    if (data.linked && data.publicKey) {
      setLinkedEmail(email);
      await setBrowserWalletEmail(email);
      if (saved?.publicKey === data.publicKey) {
        localStorage.removeItem("anyway-signed-out");
        connect(data.publicKey, "browser");
        setSigninNote(`Signed in as ${email}. This device wallet is linked to your email.`);
      } else if (wallet === data.publicKey) {
        setSigninNote(`Email linked to this wallet: ${email}.`);
      } else {
        setSigninNote(`This email is linked to wallet ${short(data.publicKey)}. No encrypted backup was found for it, so import your backup key or connect that wallet to use the money.`);
      }
    } else {
      setSigninNote("No wallet is linked to this email yet. Create a wallet here, then link this email in More.");
    }
  }

  async function saveEncryptedBackupNow() {
    const email = (linkedEmail || saved?.email || signinEmail).trim().toLowerCase();
    if (!email.includes("@") || !wallet) { setSigninNote("Link your email first, then save the encrypted backup."); return; }
    setBusy(true);
    try {
      let pending: any = null;
      try { pending = JSON.parse(localStorage.getItem("anyway-pending-backup") || "null"); } catch {}
      let backup = pending?.publicKey === wallet && pending?.email === email ? pending.backup : null;
      if (!backup) {
        const pin = await askWalletPin({
          title: saved?.pinSet ? "Enter your PIN" : "Set your PIN",
          detail: "This PIN locks your encrypted backup. On a new phone, your email code plus this PIN brings your wallet back. We never see the PIN.",
          mode: saved?.pinSet ? "enter" : "set",
        });
        if (saved?.pinSet) await checkBrowserWalletPin(pin); else await setBrowserWalletPin(pin);
        const secret = revealedSecret || await exportBrowserWalletSecret();
        backup = await encryptBackup(secret, pin);
      }
      const issuedAt = Date.now();
      const proof = await signBrowserWalletMessage(`Anyway encrypted backup for ${email} at ${issuedAt}`, "Approve saving your encrypted backup. The server stores ciphertext only and cannot open it.");
      const res = await fetch("/api/wallet-link", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "backup-save", email, publicKey: wallet, backup, issuedAt, signature: proof.signature }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Backup could not save.");
      localStorage.removeItem("anyway-pending-backup");
      localStorage.setItem(`anyway-backup-done:${wallet}`, "yes");
      setBackupDone(true);
      setBackupStatus({ hasBackup: true, email, updatedAt: new Date().toISOString() });
      toast("Encrypted backup saved. Email code plus PIN restores this wallet.", "ok");
    } catch (e: any) { setSigninNote(e?.message || "Backup could not save."); }
    setBusy(false);
  }

  const history = sends.filter((send: any) => wallet && (send.sender === wallet || send.destination === wallet));
  const waiting = history.filter((send: any) => send.status === "waiting");
  const tabs = [
    { id: "home", name: "Home", icon: House },
    { id: "activity", name: "Activity", icon: ClockCounterClockwise },
    { id: "send", name: "Send", icon: PaperPlaneTilt },
    { id: "swap", name: "Swap", icon: ArrowsLeftRight },
    { id: "receive", name: "Receive", icon: QrCode },
    { id: "more", name: "More", icon: DotsThree },
  ];
  const openClaim = () => {
    const value = claimLink.trim();
    if (!value) return;
    try { const url = new URL(value, window.location.origin); recordActivity({ wallet, kind: "claim", title: "Claim link opened", detail: "Opened from Receive", status: "waiting", network: live ? "mainnet" : "testnet" }); window.location.href = url.pathname + url.hash; }
    catch { setMessage("That claim link does not look right. Paste the full link from your email."); }
  };

  const emailSigninCard = (
                <div className="auth-card">
                  {!saved?.publicKey && <span className="auth-card-label">Email address</span>}
                  <input className="input" type="email" value={signinEmail} onChange={(e) => setSigninEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
                  <small>We email you a code. Your PIN opens your backup.</small>
                  {signinState === "sent" || signinState === "verifying" ? (
                    <div className="row">
                      <input className="input" value={signinCode} onChange={(e) => setSigninCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code" />
                      <button type="button" className="btn" onClick={verifySigninCode} disabled={signinState === "verifying" || signinCode.trim().length < 6}>{signinState === "verifying" ? "Checking..." : "Sign in"}</button>
                    </div>
                  ) : (
                    <button type="button" className="btn wallet-big-btn" onClick={sendSigninCode} disabled={signinState === "sending" || !signinEmail.includes("@")}>{signinState === "sending" ? "Sending code..." : "Email me a code"}</button>
                  )}
                  {signinNote && <p className="muted small">{signinNote}</p>}
                </div>
  );

  return (
    <div className={wallet ? "wallet-app" : "wallet-app wallet-auth-only"}>
      {wallet && <aside className="wallet-side">
        <Link href="/" className="wallet-brand"><LogoMark /><span>Anyway Wallet</span></Link>
        <nav aria-label="Wallet">
          {tabs.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={21} weight="duotone" /><span>{item.name}</span>{item.id === "activity" && waiting.length > 0 && <em>{waiting.length}</em>}</button>; })}
        </nav>
        <div className="wallet-side-foot">
          <span className="side-foot-label">Money mode</span>
          <ModeToggle />
          <Link href="/developers" onClick={() => rememberEntry("developer")}><Code size={19} weight="duotone" /><span>Developers</span></Link>
        </div>
      </aside>}

      <main className="wallet-main">
        <div className="wallet-mini-top">
          <Link href="/" className="wallet-header-brand" aria-label="Anyway home"><LogoMark /><span>Anyway</span></Link>
          {wallet && <ModePill />}
          {wallet && <button type="button" className="wallet-avatar" aria-label="Wallet options" onClick={() => go("more")}>{wallet.slice(1, 3).toUpperCase()}</button>}
        </div>

        {!wallet ? (
          <section className="wallet-onboard auth-page">
            <h1>{authView === "create" ? "Create your wallet" : authView === "connect" ? "Connect your wallet" : authView === "import" ? "Import your wallet" : "Sign in"}</h1>
            {authView !== "signin" && <p>{authView === "create"
              ? "Your wallet lives on this device."
              : authView === "connect"
              ? "Use a wallet you already have."
              : "Paste your backup key once. It stays encrypted on this device."}</p>}

            {(authView === "signin" || authView === "create") && (
              <div className="seg auth-tabs" role="tablist" aria-label="Sign in or create wallet">
                <button type="button" role="tab" aria-selected={authView === "signin"} className={authView === "signin" ? "on" : ""} onClick={() => setAuthView("signin")}>Sign in</button>
                <button type="button" role="tab" aria-selected={authView === "create"} className={authView === "create" ? "on" : ""} onClick={() => setAuthView("create")}>Create wallet</button>
              </div>
            )}

            {authView === "signin" && (
              <>
                {!savedChecked && <p className="muted">Checking this browser for your wallet...</p>}
                {savedChecked && saved?.publicKey && (
                  <div className="auth-card">
                    <b>{saved.email || "Anyway wallet"}</b>
                    <span className="mono">{short(saved.publicKey)}</span>
                    <button type="button" className="btn wallet-big-btn" onClick={openSavedWallet}>Open my wallet</button>
                  </div>
                )}
                {saved?.publicKey ? (
                  <details className="disclose"><summary>New phone? Sign in with email</summary><div className="disclose-body">{emailSigninCard}</div></details>
                ) : emailSigninCard}
                <div className="auth-alt">
                  <button type="button" onClick={() => setAuthView("connect")}>Connect a wallet</button>
                  <button type="button" onClick={() => setAuthView("import")}>Use backup key</button>
                </div>
              </>
            )}

            {authView === "create" && (
              <>
                <button className="btn wallet-big-btn" onClick={createWallet} disabled={busy}>{busy ? "Creating..." : "Create my wallet"}</button>
                <details className="disclose"><summary>Add email for backup (optional)</summary><div className="disclose-body">
                  <input className="input" type="email" value={createEmail} onChange={(e) => setCreateEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
                  <small>Helps you sign back in on a new phone.</small>
                  <label className="consent-row">
                    <input type="checkbox" checked={createPromo} onChange={(e) => setCreatePromo(e.target.checked)} />
                    <span>Email me Anyway product updates and offers.</span>
                  </label>
                </div></details>
                <div className="auth-alt">
                  <button type="button" onClick={() => setAuthView("signin")}>Already have a wallet? Sign in</button>
                </div>
              </>
            )}

            {authView === "connect" && (
              <>
                <WalletPicker onConnect={connectPrevious} compact />
                <div className="auth-alt">
                  <button type="button" onClick={() => setAuthView("signin")}>Back to sign in</button>
                </div>
              </>
            )}

            {authView === "import" && (
              <>
                <input className="input" value={importSecret} onChange={(e) => setImportSecret(e.target.value)} placeholder="Backup key, starts with S" autoComplete="off" />
                <button className="btn wallet-big-btn" onClick={importWallet} disabled={busy || !importSecret}>{busy ? "Importing..." : "Import wallet"}</button>
                <div className="auth-alt">
                  <button type="button" onClick={() => setAuthView("signin")}>Back to sign in</button>
                </div>
              </>
            )}

          </section>
        ) : tab === "home" ? (
          <div className="wallet-home">
            <section className="wallet-balance-card">
              <div className="wallet-account-row">
                <span>{displayName}</span>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(wallet); setMessage("Wallet address copied."); }}>{short(wallet)} <Copy size={15} weight="bold" /></button>
              </div>
              <p>Total balance</p>
              <h1 className="num">{balances ? `$${money(Number(balances.usdc) + (balances.xlmUsd ? Number(balances.xlm) * balances.xlmUsd : 0))}` : "…"} <small>USD</small></h1>
                            {balances && !balances.trustline && <button className="wallet-ready-btn" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Finishing setup..." : "Opening wallet..." : "Make ready to receive dollars"}</button>}
              {balances && !balances.trustline && <FlowStatus stage={stage} message={stageMessage} label={stage === "sending" ? "Finishing setup" : undefined} />}
              <div className="wallet-actions">
                <button type="button" onClick={() => go("send")}><span><ArrowUpRight size={23} weight="bold" /></span>Send</button>
                <button type="button" onClick={() => go("receive")}><span><ArrowDownLeft size={23} weight="bold" /></span>Receive</button>
                <button type="button" onClick={() => go("activity")}><span><ClockCounterClockwise size={23} weight="bold" /></span>Activity</button>
                <button type="button" onClick={() => go("swap")}><span><ArrowsLeftRight size={23} weight="bold" /></span>Swap</button>
              </div>
            </section>

            {waiting.length > 0 && <button type="button" className="wallet-waiting" onClick={() => go("activity")}><span><ClockCounterClockwise size={21} weight="duotone" /></span><b>{waiting.length} send{waiting.length === 1 ? "" : "s"} waiting to be claimed</b><small>Tap to manage</small></button>}

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Assets</h2><button type="button" onClick={refresh}>Refresh</button></div>
              <div className="wallet-asset"><span className="asset-coin usdc">$</span><div><b>USDC</b><small>{live ? "Dollars" : "Practice dollars"}</small></div><strong className="num">{balances ? money(Number(balances.usdc)) : "…"}</strong></div>
              <div className="wallet-asset"><span className="asset-coin xlm">X</span><div><b>XLM</b><small>{balances?.xlmUsd ? `Stellar · ≈ $${money(Number(balances.xlm) * balances.xlmUsd)}` : "Stellar"}</small></div><strong className="num">{balances ? money(Number(balances.xlm)) : "…"}</strong></div>
            </section>

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Recent activity</h2><button type="button" onClick={() => go("activity")}>See all</button></div>
              {activity.length === 0 && <p className="wallet-empty">Nothing yet.</p>}
              {activity.slice(0, 5).map((item) => (
                <button type="button" key={item.id} className="wallet-activity-row" onClick={() => go("activity")}>
                  <span>{item.kind === "swap" ? <ArrowsLeftRight size={19} weight="bold" /> : item.kind === "receive" || item.kind === "claim" ? <ArrowDownLeft size={19} weight="bold" /> : <ArrowUpRight size={19} weight="bold" />}</span>
                  <div><b>{item.title}</b><small>{item.detail}</small></div>
                  {item.amountText && <strong className="num">{item.amountText}</strong>}
                </button>
              ))}
            </section>
          </div>
        ) : tab === "send" ? (
          <section className="wallet-panel">
            <h1>Send money</h1>
            <div className="seg wallet-seg">
              <button type="button" className={asset === "USDC" ? "on" : ""} onClick={() => setAsset("USDC")}>USDC</button>
              <button type="button" className={asset === "XLM" ? "on" : ""} onClick={() => setAsset("XLM")}>XLM</button>
            </div>
            <label>Amount</label>
            <input className="input amount-input num" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            <AmountHint
              balance={balances ? Number(asset === "USDC" ? balances.usdc : balances.xlm) : null}
              maxValue={balances ? (asset === "USDC" ? Number(balances.usdc) : balances.xlmSpendable ?? 0) : null}
              asset={asset}
              value={amount}
              onMax={setAmount}
            />
            <label>Who are you sending to?</label>
            <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Email or wallet address" />
            {contact.includes("@") && <>
              <p className="muted small">Check this email twice. The wrong inbox can claim.</p>
              <label>Type email again</label>
              <input className="input" value={confirmContact} onChange={(e) => setConfirmContact(e.target.value)} placeholder="ada@example.com" />
            </>}
            <details className="disclose"><summary>More options</summary><div className="disclose-body">
              <label className="reveal-check"><input type="checkbox" checked={coverCashOut} onChange={(e) => setCoverCashOut(e.target.checked)} /> Cover their cash-out fee</label>
              {coverCashOut && <><label>Extra amount (estimate)</label><input className="input amount-input num" value={cashOutCover} onChange={(e) => setCashOutCover(e.target.value)} inputMode="decimal" />
              <AmountHint
                balance={balances ? Math.max(0, (asset === "USDC" ? Number(balances.usdc) : balances.xlmSpendable ?? 0) - (Number(amount) || 0)) : null}
                maxValue={balances ? Math.max(0, (asset === "USDC" ? Number(balances.usdc) : balances.xlmSpendable ?? 0) - (Number(amount) || 0)) : null}
                asset={asset}
                value={cashOutCover}
                onMax={setCashOutCover}
              /><p className="muted small">Cash out is coming soon. Total {(Number(amount) + Math.max(0, Number(cashOutCover) || 0)).toFixed(2)} {asset}.</p></>}
            </div></details>
            <button className="btn wallet-big-btn" onClick={sendMoney} disabled={busy || !contact || sentKey === `${asset}|${amount}|${contact}|${coverCashOut}|${cashOutCover}` || (contact.includes("@") && confirmContact.trim().toLowerCase() !== contact.trim().toLowerCase())}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Sending..." : "Preparing..." : sentKey === `${asset}|${amount}|${contact}|${coverCashOut}|${cashOutCover}` ? "Sent" : "Send anyway"}</button>
            <FlowStatus stage={stage} message={stageMessage} />
            {stage === "done" && lastReceipt && <ReceiptActions id={lastReceipt} />}
            {lastClaimLink && <ClaimShareActions link={lastClaimLink} email={lastClaim?.email} amount={lastClaim?.amount} asset={lastClaim?.asset} onCopied={() => toast("Claim link copied.", "ok")} />}
            {!live && asset === "USDC" && balances && Number(balances.usdc) < (Number(amount) || 0) && (
              <button type="button" className="btn-ghost" onClick={getPracticeDollars} disabled={busy}>
                {balances.otherUsdc && !balances.trustline ? "Set up practice dollars" : "Get 100 practice dollars"}
              </button>
            )}
            <details className="disclose"><summary>How to send</summary><div className="disclose-body">
              <p>1. Pick USDC or XLM and type the amount.</p>
              <p>2. Type their email or wallet address.</p>
              <p>3. Tap Send anyway and approve. They get a claim link by email.</p>
              <small>If they do not claim in 7 days, the money returns to you. Waiting money locks a small XLM reserve; setup cover pays it in XLM where available, even when you send USDC.</small>
              <button type="button" className="btn-link" onClick={() => setSendHowToOpen(true)}>Show me step by step</button>
            </div></details>
            {tab === "send" && (
              <HowTo
                id="send"
                title="How to send"
                forceOpen={sendHowToOpen}
                onClose={() => setSendHowToOpen(false)}
                steps={[
                  { heading: "Amount first", text: "Pick USDC or XLM, then type how much. Your balance and Max sit under the amount." },
                  { heading: "Who gets it?", text: "Type their email or wallet address. Email is fine even if they have no wallet yet." },
                  { heading: "Send anyway", text: "Tap Send anyway and approve. They get a claim link. Unclaimed money returns to you after 7 days." },
                ]}
              />
            )}
          </section>
        ) : tab === "swap" ? (
          <section className="wallet-panel wallet-swap">
            <h1>Swap</h1>
            <div className="swap-box">
              <label>You pay</label>
              <div className="swap-row">
                <input className="input amount-input num" value={swapAmount} onChange={(e) => { setSwapAmount(e.target.value); setSwapQuote(null); }} inputMode="decimal" aria-label="Amount you pay" />
                <strong>{swapFrom}</strong>
              </div>
              <AmountHint
                balance={balances ? Number(swapFrom === "USDC" ? balances.usdc : balances.xlm) : null}
                maxValue={balances ? (swapFrom === "USDC" ? Number(balances.usdc) : balances.xlmSpendable ?? 0) : null}
                asset={swapFrom}
                value={swapAmount}
                onMax={(next) => { setSwapAmount(next); setSwapQuote(null); }}
              />
            </div>
            <button type="button" className="swap-flip" aria-label="Swap direction" onClick={() => { setSwapFrom(swapTo); setSwapQuote(null); }}><ArrowsLeftRight size={21} weight="bold" /></button>
            <div className="swap-box">
              <label>You receive about</label>
              <div className="swap-row"><strong className="num swap-receive">{swapQuote ? money(Number(swapQuote.receive)) : "—"}</strong><strong>{swapTo}</strong></div>
              {swapQuote && <small>Least you can receive {money(Number(swapQuote.receive) * (1 - slippage / 100))} {swapTo}</small>}
            </div>
            <details className="disclose"><summary>Price settings · {slippage}%</summary><div className="disclose-body">
              <label>Price can move by</label>
              <div className="seg wallet-seg">
                {[0.5, 1, 2].map((value) => <button key={value} type="button" className={slippage === value ? "on" : ""} onClick={() => setSlippage(value)}>{value}%</button>)}
              </div>
              <p className="muted small">Moves more than this and the swap stops. Your money stays put.</p>
            </div></details>
            {balances && !balances.trustline && <button className="btn-ghost" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Opening wallet..." : "Make ready to receive dollars first"}</button>}
            <button className="btn wallet-big-btn" onClick={swapQuote ? doSwap : getSwapQuote} disabled={busy || !swapAmount}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Checking price..." : swapQuote ? `Swap ${swapFrom} to ${swapTo}` : "Get quote"}</button>
            <FlowStatus stage={stage} message={stageMessage} label={stage === "sending" ? "Swapping on Stellar" : undefined} />
            {stage === "done" && swapReceipt && <ReceiptActions id={swapReceipt} />}
            {swapQuote && <button type="button" className="btn-ghost" onClick={getSwapQuote} disabled={busy}>Refresh quote</button>}
          </section>
        ) : tab === "receive" ? (
          <section className="wallet-panel wallet-receive">
            <h1>Receive</h1>
            {qr && <img src={qr} alt="Wallet address QR code" width={220} height={220} />}
            <p className="mono wallet-address">{short(wallet)}</p>
            <button className="btn wallet-big-btn" onClick={() => { navigator.clipboard?.writeText(wallet); recordActivity({ wallet, kind: "receive", title: "Receive address copied", detail: "Wallet address copied to share", network: live ? "mainnet" : "testnet" }); setMessage("Wallet address copied."); }}>Copy wallet address</button>
            {balances && !balances.trustline && <button className="btn-ghost" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Finishing setup..." : "Opening wallet..." : "Make ready to receive dollars"}</button>}
            {balances && !balances.trustline && <FlowStatus stage={stage} message={stageMessage} label={stage === "sending" ? "Finishing setup" : undefined} />}
            <details className="disclose"><summary>Have a claim link?</summary><div className="disclose-body">
              <input className="input" value={claimLink} onChange={(e) => setClaimLink(e.target.value)} placeholder="Paste claim link" />
              <button className="btn-ghost" onClick={openClaim} disabled={!claimLink.trim()}>Open claim</button>
            </div></details>
          </section>
        ) : tab === "activity" ? (
          <section className="wallet-panel wallet-activity-panel">
            <h1>Activity</h1>
            <SendsTable rows={history} activity={activity} />
          </section>
        ) : (
          <section className="wallet-panel">
            <h1>More</h1>
            <div className="wallet-options settings-groups">
              <details className="settings-group"><summary><b>Preferences</b><span>Mode and look</span></summary><div className="settings-group-body">
              <div><b>Money mode</b><span>{live ? "Live uses real money." : "Test uses practice money."}</span><ModeToggle /></div>
              <div><b>Appearance</b><span>Follow your phone, or choose light or dark.</span><ThemeToggle /></div>
              </div></details>
              <details className="settings-group"><summary><b>Wallet</b><span>Address</span></summary><div className="settings-group-body">
              {wallet && <div><b>Wallet address</b><span>{displayName} · {short(wallet)}</span><button type="button" onClick={async () => { await navigator.clipboard?.writeText(wallet); toast("Wallet address copied.", "ok"); }}>Copy</button></div>}
              {wallet && <div><b>{kind === "browser" ? "Signed in" : "Connected wallet"}</b><span>{kind === "browser" ? "Wallet stays on this device." : displayName}</span><button type="button" onClick={disconnectWallet}>{kind === "browser" ? "Sign out" : "Disconnect"}</button></div>}
              </div></details>
              <details className="settings-group"><summary><b>Security and backup</b><span>Backup and keys</span></summary><div className="settings-group-body">
              <div className="private-key-box">
                <b>Email sign-in</b>
                <span>{linkedEmail || saved?.email ? `Linked: ${linkedEmail || saved.email}` : "For signing in on a new phone."}</span>
                <input className="input" type="email" value={signinEmail} onChange={(e) => setSigninEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
                {signinState !== "sent" && signinState !== "verifying" && (
                  <button type="button" className="btn-ghost reveal-btn" onClick={sendSigninCode} disabled={busy || signinState === "sending" || !signinEmail.includes("@")}>{signinState === "sending" ? "Sending code..." : linkedEmail ? "Confirm email again" : "Email me a code"}</button>
                )}
                {(signinState === "sent" || signinState === "verifying") && (
                  <div className="row">
                    <input className="input" value={signinCode} onChange={(e) => setSigninCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code" />
                    <button type="button" className="btn" onClick={verifySigninCode} disabled={signinState === "verifying" || signinCode.trim().length < 6}>Confirm</button>
                  </div>
                )}
                {signinNote && <span>{signinNote}</span>}
              </div>
              {wallet && kind === "browser" && saved?.publicKey === wallet && (
                <div className="private-key-box">
                  <b>Encrypted backup</b>
                  <span>{backupStatus?.hasBackup ? `Saved for ${backupStatus.email}.` : "Not saved yet."}</span>
                  <button type="button" className="btn-ghost reveal-btn" onClick={saveEncryptedBackupNow} disabled={busy}>{busy ? "Saving..." : backupStatus?.hasBackup ? "Save encrypted backup again" : "Save encrypted backup"}</button>
                </div>
              )}
              {wallet && kind === "browser" && saved?.publicKey === wallet && (
                <div className="private-key-box">
                  <b>Transaction approval</b>
                  <span>{saved.passkey ? "Passkey approves sends and swaps." : saved.pinSet ? "Your PIN approves sends and swaps." : "Set a PIN to approve sends and swaps."}</span>
                  {saved.pinSet && <input className="input" type="password" inputMode="numeric" maxLength={6} value={pinCurrent} onChange={(e) => setPinCurrent(e.target.value.replace(/\D/g, ""))} placeholder="Current PIN" autoComplete="off" />}
                  <div className="row">
                    <input className="input" type="password" inputMode="numeric" maxLength={6} value={pinNext} onChange={(e) => setPinNext(e.target.value.replace(/\D/g, ""))} placeholder={saved.pinSet ? "New 6-digit PIN" : "6-digit PIN"} autoComplete="off" />
                    <input className="input" type="password" inputMode="numeric" maxLength={6} value={pinAgain} onChange={(e) => setPinAgain(e.target.value.replace(/\D/g, ""))} placeholder="Type PIN again" autoComplete="off" />
                  </div>
                  <button type="button" className="btn-ghost reveal-btn" onClick={savePin} disabled={busy || pinNext.length !== 6 || pinAgain.length !== 6}>{saved.pinSet ? "Change PIN" : "Set PIN"}</button>
                </div>
              )}
              {wallet && kind === "browser" && saved?.publicKey === wallet ? (
                <div className="private-key-box">
                  <b>Private key</b>
                  <span>Never share this key.</span>
                  {!revealedSecret ? <>
                    <label className="reveal-check"><input type="checkbox" checked={revealUnderstood} onChange={(e) => setRevealUnderstood(e.target.checked)} /> I understand. Never share this key.</label>
                    <button type="button" className="btn-ghost reveal-btn" onClick={revealPrivateKey} disabled={busy || !revealUnderstood}>{busy ? "Confirming..." : saved.passkey ? "Confirm with passkey and reveal" : saved.pinSet ? "Enter PIN and reveal" : "Set PIN and reveal"}</button>
                  </> : <>
                    <p className="mono backup-key">{revealedSecret}</p>
                    <div className="success-actions">
                      <button type="button" className="btn-ghost" onClick={async () => { await navigator.clipboard?.writeText(revealedSecret); localStorage.setItem(`anyway-backup-done:${wallet}`, "yes"); setBackupDone(true); toast("Private key copied. Save it offline, then clear your clipboard.", "ok"); }}>Copy private key</button>
                      <button type="button" className="btn-ghost" onClick={downloadBackup}>Download backup</button>
                      <button type="button" className="btn-ghost" onClick={() => setRevealedSecret("")}>Hide</button>
                    </div>
                    <small>It hides again after 1 minute.</small>
                  </>}
                </div>
              ) : wallet ? (
                <div><b>Private key</b><span>It stays in {displayName}.</span></div>
              ) : null}
              </div></details>
              <Link href="/developers" onClick={() => rememberEntry("developer")}><b>Anyway Send</b><span>For developers.</span><strong>Open</strong></Link>
            </div>
            <details className="disclose"><summary>About recovery</summary><div className="disclose-body"><p className="muted small">Email code plus PIN restores this wallet only if your encrypted backup is saved. Lose your PIN and backup key and nobody can recover it, including us. For large amounts, use a separate wallet app.</p></div></details>
          </section>
        )}
      </main>

      {showSurvey && wallet && <OnboardingSurvey email={linkedEmail || saved?.email || createEmail} publicKey={wallet} onDone={() => setShowSurvey(false)} />}
      {wallet && actionsOpen && <>
        <button type="button" className="actions-scrim" aria-label="Close actions" onClick={() => setActionsOpen(false)} />
        <section className="wallet-actions-popup" aria-label="Wallet actions">
          <button type="button" onClick={() => go("send")}><span><PaperPlaneTilt size={23} weight="duotone" /></span>Send</button>
          <button type="button" onClick={() => go("swap")}><span><ArrowsLeftRight size={23} weight="duotone" /></span>Swap</button>
          <button type="button" onClick={() => go("receive")}><span><QrCode size={23} weight="duotone" /></span>Receive</button>
          <button type="button" onClick={() => go("receive")}><span><ArrowDownLeft size={23} weight="duotone" /></span>Claim</button>
          <button type="button" onClick={() => go("activity")}><span><ClockCounterClockwise size={23} weight="duotone" /></span>Activity</button>
          <button type="button" title="Cash out is coming soon" onClick={() => { recordActivity({ wallet, kind: "cashout", title: "Cash out", detail: "Cash out is coming soon with Owllet Pay", status: "waiting", network: live ? "mainnet" : "testnet" }); setActionsOpen(false); toast("Cash out is coming soon.", "info"); }}><span><Bank size={23} weight="duotone" /></span>Cash out<small>Coming soon</small></button>
          <Link href="/developers" onClick={() => { rememberEntry("developer"); setActionsOpen(false); }}><span><Code size={23} weight="duotone" /></span>Developers</Link>
        </section>
      </>}

      {wallet && <nav className="wallet-bottom-nav" aria-label="Wallet">
        {tabs.filter((item) => ["home", "activity"].includes(item.id)).map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={22} weight={tab === item.id ? "fill" : "duotone"} /><span>{item.name}</span>{item.id === "activity" && waiting.length > 0 && <em>{waiting.length}</em>}</button>; })}
        <button type="button" className={`actions-centre${actionsOpen ? " on" : ""}`} aria-label="Open wallet actions" aria-expanded={actionsOpen} onClick={() => setActionsOpen(!actionsOpen)}>
          <span className="four-dots" aria-hidden="true"><i /><i /><i /><i /></span><span>Menu</span>
        </button>
        {tabs.filter((item) => ["receive", "more"].includes(item.id)).map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={22} weight={tab === item.id ? "fill" : "duotone"} /><span>{item.name}</span></button>; })}
      </nav>}
    </div>
  );
}
