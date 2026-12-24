"use client";
import { useEffect, useState } from "react";
import { useToast } from "../toast";
import { FlowStatus, FlowSteps, type FlowStage } from "../feedback";
import { ThemeToggle } from "../theme";
import Link from "next/link";
import QRCode from "qrcode";
import * as StellarSdk from "@stellar/stellar-sdk";
import { WalletPicker, useWallet, useMode, ModePill, ModeToggle, signWithWallet, short, money, walletName, CIRCLE_USDC_ISSUER } from "../wallet";
import { LogoMark } from "../site";
import { House, PaperPlaneTilt, QrCode, ClockCounterClockwise, DotsThree, Copy, CheckCircle, ArrowDownLeft, ArrowUpRight, ArrowsLeftRight, Gear, Code, Bank } from "@phosphor-icons/react";
import { createBrowserWallet, importBrowserWallet, savedBrowserWallet, exportBrowserWalletSecret } from "@/lib/browser-wallet";
import { useSends, SendsTable, useActivity } from "../dashboard/data";
import { recordActivity } from "../activity-client";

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
  const [backup, setBackup] = useState("");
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
  const [actionsOpen, setActionsOpen] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState("");
  const [revealPassword, setRevealPassword] = useState("");
  const [revealPasswordAgain, setRevealPasswordAgain] = useState("");
  const [revealUnderstood, setRevealUnderstood] = useState(false);
  const [hasRevealPassword, setHasRevealPassword] = useState(false);
  const [swapFrom, setSwapFrom] = useState("USDC");
  const [swapAmount, setSwapAmount] = useState("10");
  const [swapQuote, setSwapQuote] = useState<any>(null);
  const [slippage, setSlippage] = useState(1);
  const swapTo = swapFrom === "USDC" ? "XLM" : "USDC";
  useEffect(() => { setHasRevealPassword(Boolean(localStorage.getItem("anyway-reveal-password"))); }, []);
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
    rememberEntry("connect");
    connect(value, nextKind);
    recordActivity({ wallet: value, kind: "wallet", title: "Wallet connected", detail: "Connected to Anyway Wallet", network: live ? "mainnet" : "testnet" });
  };
  const disconnectWallet = () => {
    recordActivity({ wallet, kind: "wallet", title: "Wallet disconnected", detail: displayName, network: live ? "mainnet" : "testnet" });
    disconnect();
  };

  async function refresh() {
    setSaved(await savedBrowserWallet().catch(() => null));
    if (!wallet) { setBalances(null); setQr(""); return; }
    setQr(await QRCode.toDataURL(wallet, { width: 220, margin: 1 }).catch(() => ""));
    try {
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const account: any = await horizon.loadAccount(wallet);
      const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
      const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      const xlm = account.balances.find((b: any) => b.asset_type === "native");
      setBalances({ exists: true, usdc: usdc?.balance || "0", xlm: xlm?.balance || "0", trustline: Boolean(usdc) });
    } catch {
      setBalances({ exists: false, usdc: "0", xlm: "0", trustline: false });
    }
  }
  useEffect(() => { refresh(); }, [wallet, live]);

  async function createWallet() {
    setBusy(true); setMessage("");
    try {
      const made = await createBrowserWallet("");
      rememberEntry("create");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet created", detail: "Anyway wallet created on this device", network: live ? "mainnet" : "testnet" });
      setBackup(made.secret);
      setMessage("Wallet created on this device. Save the backup key below now. We cannot recover it.");
    } catch (e: any) { setMessage(e?.message || "Could not create wallet."); }
    setBusy(false);
  }

  async function importWallet() {
    setBusy(true); setMessage("");
    try {
      const made = await importBrowserWallet(importSecret, "");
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
      const expiresAt = new Date(Date.now() + 7 * 864e5);
      const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase });
      if (ready) builder.addOperation(StellarSdk.Operation.payment({ destination, asset: assetObj, amount: sendAmount }));
      else builder.addOperation(StellarSdk.Operation.createClaimableBalance({
        asset: assetObj, amount: sendAmount,
        claimants: [
          new StellarSdk.Claimant(destination, StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expiresAt.getTime() / 1000)))),
          new StellarSdk.Claimant(wallet, StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expiresAt.getTime() / 1000))))),
        ],
      }));
      const tx = builder.setTimeout(180).build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve ${amount} ${asset} in ${displayName}.` : next === "approved" ? "Approved. Sending now." : ""); if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); });
      setStage("sending"); setStageMessage("Your approval is in. Sending on Stellar.");
      const result: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      let balanceId: string | undefined;
      if (!ready) { try { balanceId = StellarSdk.getClaimableBalanceIdFromResult(StellarSdk.xdr.TransactionResult.fromXdr(result.result_xdr, "base64"), 0); } catch {} }
      const send = {
        id: Math.random().toString(36).slice(2, 10), amount: sendAmount, asset, issuer: asset === "XLM" ? "native" : issuer,
        destination, contact, note: cover ? `Includes ${cover} ${asset} toward receiver cash-out fee (estimate).` : "", route: ready ? "direct" : "claimable", status: ready ? "landed" : "waiting",
        createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), createTx: result.hash, balanceId,
        network: live ? "mainnet" : "testnet", sender: wallet,
      };
      const packed = btoa(JSON.stringify(send)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const claimToken = claimKeys ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
      const claimLink = claimKeys ? `/claim/${send.id}#${claimToken}.${packed}` : `/claim/${send.id}#.${packed}`;
      const recorded = await fetch("/api/sends", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ record: send, claimLink, escrowSecret: claimKeys?.secret(), claimToken }) }).then((r) => r.json()).catch(() => null);
      setStage("done");
      setStageMessage(ready ? "Money landed in their wallet." : "Money is waiting safely for them to claim.");
      if (!ready) setLastClaimLink(`${window.location.origin}${claimLink}`);
      setMessage(ready ? "Landed in their wallet." : recorded?.send?.emailStatus === "sent" ? `Waiting safely. Claim email sent to ${contact}.` : "Waiting safely. Share the claim link below.");
      toast(ready ? "Money landed." : "Money is waiting safely.", "ok");
      await refresh(); refreshSends(); refreshActivity();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Send failed."); setMessage(e?.message || "Send failed."); }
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

  async function passwordHash(password: string, salt: string) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${password}`));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }

  async function revealPrivateKey() {
    if (!revealUnderstood) { setMessage("Tick the warning first so you know what revealing this key means."); return; }
    setBusy(true); setMessage("");
    try {
      if (!saved?.passkey) {
        if (revealPassword.length < 8) throw new Error("Use a password with at least 8 characters.");
        const stored = localStorage.getItem("anyway-reveal-password");
        if (!stored) {
          if (revealPassword !== revealPasswordAgain) throw new Error("Passwords do not match.");
          const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
          localStorage.setItem("anyway-reveal-password", JSON.stringify({ salt, hash: await passwordHash(revealPassword, salt) }));
          setHasRevealPassword(true);
        } else {
          const parsed = JSON.parse(stored);
          if (await passwordHash(revealPassword, parsed.salt) !== parsed.hash) throw new Error("That password is wrong.");
        }
      }
      const secret = await exportBrowserWalletSecret();
      setRevealedSecret(secret);
      setRevealPassword(""); setRevealPasswordAgain("");
      recordActivity({ wallet, kind: "security", title: "Private key revealed", detail: "Revealed in wallet settings on this device", network: live ? "mainnet" : "testnet" });
      toast("Private key revealed. Hide it when you are done.", "info");
      window.setTimeout(() => setRevealedSecret(""), 60000);
    } catch (e: any) { setMessage(e?.message || "Could not reveal the private key."); }
    setBusy(false);
  }

  function downloadBackup() {
    if (!revealedSecret || !wallet) return;
    const text = `Anyway wallet backup\n\nWallet address:\n${wallet}\n\nPrivate key:\n${revealedSecret}\n\nAnyone with this private key can take the money. Keep it offline and never share it.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url; link.download = "anyway-wallet-backup.txt"; link.click();
    recordActivity({ wallet, kind: "security", title: "Backup downloaded", detail: "Wallet backup file downloaded", network: live ? "mainnet" : "testnet" });
    URL.revokeObjectURL(url);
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

  return (
    <div className="wallet-app">
      <aside className="wallet-side">
        <Link href="/" className="wallet-brand"><LogoMark /><span>Anyway Wallet</span></Link>
        <nav aria-label="Wallet">
          {tabs.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={21} weight="duotone" /><span>{item.name}</span>{item.id === "activity" && waiting.length > 0 && <em>{waiting.length}</em>}</button>; })}
        </nav>
        <div className="wallet-side-foot">
          <span className="side-foot-label">Money mode</span>
          <ModeToggle />
          <Link href="/developers" onClick={() => rememberEntry("developer")}><Code size={19} weight="duotone" /><span>Developers</span></Link>
        </div>
      </aside>

      <main className="wallet-main">
        <div className="wallet-mini-top">
          <Link href="/" className="wallet-header-brand" aria-label="Anyway home"><LogoMark /><span>Anyway</span></Link>
          <ModePill />
          <button type="button" className="wallet-avatar" aria-label="Wallet options" onClick={() => go("more")}>{wallet ? wallet.slice(1, 3).toUpperCase() : "A"}</button>
        </div>

        {!wallet && tab !== "more" ? (
          <section className="wallet-onboard">
            <LogoMark />
            <h1>Your money,<br />ready when they are.</h1>
            <p>Create a wallet here in seconds, or connect one you already have.</p>
            <button className="btn wallet-big-btn" onClick={createWallet} disabled={busy}>{busy ? "Creating..." : "Create my wallet"}</button>
            {backup && <div className="backup-box"><b>Backup key. Save it offline, never share.</b><p className="mono backup-key">{backup}</p><button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(backup)}>Copy backup key</button></div>}
            <div className="wallet-or"><span>or connect</span></div>
            <WalletPicker onConnect={connectPrevious} compact />
            <details className="wallet-import"><summary>I have a backup key</summary>
              <input className="input" value={importSecret} onChange={(e) => setImportSecret(e.target.value)} placeholder="S..." autoComplete="off" />
              <button className="btn-ghost" onClick={importWallet} disabled={busy || !importSecret}>Import wallet</button>
            </details>
            <Link href="/developers" className="wallet-developer-entry" onClick={() => rememberEntry("developer")}><Code size={19} weight="duotone" /><span><b>Building an app?</b><small>Open Anyway Send for developers</small></span></Link>
          </section>
        ) : tab === "home" ? (
          <>
            <section className="wallet-balance-card">
              <div className="wallet-account-row">
                <span>{displayName}</span>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(wallet); setMessage("Wallet address copied."); }}>{short(wallet)} <Copy size={15} weight="bold" /></button>
              </div>
              <p>Total balance</p>
              <h1 className="num">{balances ? money(Number(balances.usdc)) : "…"} <small>USDC</small></h1>
              <span className="wallet-xlm num">{balances ? money(Number(balances.xlm)) : "…"} XLM</span>
              {balances && !balances.trustline && <button className="wallet-ready-btn" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Finishing setup..." : "Opening wallet..." : "Make ready to receive dollars"}</button>}
              <div className="wallet-actions">
                <button type="button" onClick={() => go("send")}><span><ArrowUpRight size={23} weight="bold" /></span>Send</button>
                <button type="button" onClick={() => go("receive")}><span><ArrowDownLeft size={23} weight="bold" /></span>Receive</button>
                <button type="button" onClick={() => go("activity")}><span><ClockCounterClockwise size={23} weight="bold" /></span>Activity</button>
                <button type="button" onClick={() => go("swap")}><span><ArrowsLeftRight size={23} weight="bold" /></span>Swap</button>
              </div>
            </section>

            {waiting.length > 0 && <button type="button" className="wallet-waiting" onClick={() => go("activity")}><span><ClockCounterClockwise size={21} weight="duotone" /></span><b>{waiting.length} send{waiting.length === 1 ? "" : "s"} waiting to be claimed</b><small>Tap to manage or cancel</small></button>}

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Assets</h2><button type="button" onClick={refresh}>Refresh</button></div>
              <div className="wallet-asset"><span className="asset-coin usdc">$</span><div><b>USDC</b><small>{live ? "Dollars" : "Practice dollars"}</small></div><strong className="num">{balances ? money(Number(balances.usdc)) : "…"}</strong></div>
              <div className="wallet-asset"><span className="asset-coin xlm">X</span><div><b>XLM</b><small>Stellar</small></div><strong className="num">{balances ? money(Number(balances.xlm)) : "…"}</strong></div>
            </section>

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Recent activity</h2><button type="button" onClick={() => go("activity")}>See all</button></div>
              {activity.length === 0 && <p className="wallet-empty">Nothing yet. Swap, send, receive or claim and it will show here.</p>}
              {activity.slice(0, 5).map((item) => (
                <button type="button" key={item.id} className="wallet-activity-row" onClick={() => go("activity")}>
                  <span>{item.kind === "swap" ? <ArrowsLeftRight size={19} weight="bold" /> : item.kind === "receive" || item.kind === "claim" ? <ArrowDownLeft size={19} weight="bold" /> : <ArrowUpRight size={19} weight="bold" />}</span>
                  <div><b>{item.title}</b><small>{item.detail}</small></div>
                  {item.amountText && <strong className="num">{item.amountText}</strong>}
                </button>
              ))}
            </section>
          </>
        ) : tab === "send" ? (
          <section className="wallet-panel">
            <h1>Send money</h1>
            <p className="wallet-panel-sub">If they are ready, money lands straight away. If not, it waits safely until they claim it.</p>
            <FlowSteps stage={stage} />
            <FlowStatus stage={stage} message={stageMessage} />
            <div className="seg wallet-seg">
              <button type="button" className={asset === "USDC" ? "on" : ""} onClick={() => setAsset("USDC")}>USDC</button>
              <button type="button" className={asset === "XLM" ? "on" : ""} onClick={() => setAsset("XLM")}>XLM</button>
            </div>
            <label>Amount</label>
            <input className="input amount-input num" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            <label>Who are you sending to?</label>
            <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Email or wallet address" />
            {contact.includes("@") && <>
              <div className="note-box"><b>Check this email twice.</b> Wrong inbox can claim. You can fix it in Activity before claim and the old link dies.</div>
              <label>Type email again</label>
              <input className="input" value={confirmContact} onChange={(e) => setConfirmContact(e.target.value)} placeholder="ada@example.com" />
            </>}
            <label className="reveal-check"><input type="checkbox" checked={coverCashOut} onChange={(e) => setCoverCashOut(e.target.checked)} /> Cover their cash-out fee</label>
            {coverCashOut && <><label>Extra to cover cash-out fee (estimate)</label><input className="input amount-input num" value={cashOutCover} onChange={(e) => setCashOutCover(e.target.value)} inputMode="decimal" /><p className="muted small">Cash out is coming soon, so this is an estimate you choose. Receiver gets {amount || "0"} {asset} plus this extra. Total {(Number(amount) + Math.max(0, Number(cashOutCover) || 0)).toFixed(2)} {asset}.</p></>}
            <button className="btn wallet-big-btn" onClick={sendMoney} disabled={busy || !contact || (contact.includes("@") && confirmContact.trim().toLowerCase() !== contact.trim().toLowerCase())}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Sending..." : "Preparing..." : "Review and send"}</button>
            {lastClaimLink && <div className="success-actions"><button type="button" className="btn-ghost" onClick={async () => { await navigator.clipboard?.writeText(lastClaimLink); toast("Claim link copied.", "ok"); }}>Copy claim link</button>{typeof navigator !== "undefined" && "share" in navigator && <button type="button" className="btn-ghost" onClick={() => navigator.share({ title: "Money waiting for you", text: "Open this private link to claim your money.", url: lastClaimLink }).catch(() => {})}>Share claim link</button>}</div>}
            <p className="muted small">If they do not claim it, money returns to you after 7 days.</p>
          </section>
        ) : tab === "swap" ? (
          <section className="wallet-panel wallet-swap">
            <h1>Swap</h1>
            <p className="wallet-panel-sub">Change dollars to XLM, or XLM to dollars, on the Stellar exchange.</p>
            <FlowStatus stage={stage} message={stageMessage} />
            <div className="swap-box">
              <label>You pay</label>
              <div className="swap-row">
                <input className="input amount-input num" value={swapAmount} onChange={(e) => { setSwapAmount(e.target.value); setSwapQuote(null); }} inputMode="decimal" aria-label="Amount you pay" />
                <strong>{swapFrom}</strong>
              </div>
              <small>{balances ? `Balance ${money(Number(swapFrom === "USDC" ? balances.usdc : balances.xlm))} ${swapFrom}` : "Checking balance…"}</small>
            </div>
            <button type="button" className="swap-flip" aria-label="Swap direction" onClick={() => { setSwapFrom(swapTo); setSwapQuote(null); }}><ArrowsLeftRight size={21} weight="bold" /></button>
            <div className="swap-box">
              <label>You receive about</label>
              <div className="swap-row"><strong className="num swap-receive">{swapQuote ? money(Number(swapQuote.receive)) : "—"}</strong><strong>{swapTo}</strong></div>
              <small>{swapQuote ? `Least you can receive ${money(Number(swapQuote.receive) * (1 - slippage / 100))} ${swapTo}` : "Get a quote to see the price."}</small>
            </div>
            <label>Price can move by</label>
            <div className="seg wallet-seg">
              {[0.5, 1, 2].map((value) => <button key={value} type="button" className={slippage === value ? "on" : ""} onClick={() => setSlippage(value)}>{value}%</button>)}
            </div>
            <p className="muted small">If the price moves more than this before your swap lands, the swap stops and your money stays put.</p>
            {balances && !balances.trustline && <button className="btn-ghost" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Opening wallet..." : "Make ready to receive dollars first"}</button>}
            <button className="btn wallet-big-btn" onClick={swapQuote ? doSwap : getSwapQuote} disabled={busy || !swapAmount}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Checking price..." : swapQuote ? `Swap ${swapFrom} to ${swapTo}` : "Get quote"}</button>
            {swapQuote && <button type="button" className="btn-ghost" onClick={getSwapQuote} disabled={busy}>Refresh quote</button>}
          </section>
        ) : tab === "receive" ? (
          <section className="wallet-panel wallet-receive">
            <h1>Receive</h1>
            <p className="wallet-panel-sub">Share your wallet address or QR code.</p>
            {qr && <img src={qr} alt="Wallet address QR code" width={220} height={220} />}
            <p className="mono wallet-address">{wallet}</p>
            <button className="btn wallet-big-btn" onClick={() => { navigator.clipboard?.writeText(wallet); recordActivity({ wallet, kind: "receive", title: "Receive address copied", detail: "Wallet address copied to share", network: live ? "mainnet" : "testnet" }); setMessage("Wallet address copied."); }}>Copy wallet address</button>
            {balances && !balances.trustline && <button className="btn-ghost" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Finishing setup..." : "Opening wallet..." : "Make ready to receive dollars"}</button>}
            <div className="wallet-claim-box">
              <h2>Have a claim link?</h2>
              <p>Paste it here and claim into this wallet.</p>
              <input className="input" value={claimLink} onChange={(e) => setClaimLink(e.target.value)} placeholder="Paste claim link" />
              <button className="btn-ghost" onClick={openClaim} disabled={!claimLink.trim()}>Open claim</button>
            </div>
          </section>
        ) : tab === "activity" ? (
          <section className="wallet-panel wallet-activity-panel">
            <h1>Activity</h1>
            <p className="wallet-panel-sub">Everything in the app: swap, send, claim, receive, ready, cash out and developers. Tap a waiting send to fix the email, resend the link, or cancel.</p>
            <SendsTable rows={history} activity={activity} />
          </section>
        ) : (
          <section className="wallet-panel">
            <h1>More</h1>
            <div className="wallet-options">
              <div><b>Money mode</b><span>{live ? "Live uses real money." : "Test uses practice money."}</span><ModeToggle /></div>
              <div><b>Appearance</b><span>Follow your phone, or choose light or dark.</span><ThemeToggle /></div>
              {wallet && <div><b>Wallet address</b><span>{displayName} · {short(wallet)}</span><button type="button" onClick={async () => { await navigator.clipboard?.writeText(wallet); toast("Wallet address copied.", "ok"); }}>Copy</button></div>}
              {wallet && <div><b>Connected wallet</b><span>{displayName}</span><button type="button" onClick={disconnectWallet}>Disconnect</button></div>}
              {wallet && kind === "browser" && saved?.publicKey === wallet ? (
                <div className="private-key-box">
                  <b>Private key</b>
                  <span>Only this Anyway wallet on this device can reveal it. Anyone with it can take your money. Never paste it into a website, chat, or form. Anyway will never ask for it. Screenshots and copied text can leak, so copy or download only to a safe offline place, then hide it.</span>
                  {!revealedSecret ? <>
                    <label className="reveal-check"><input type="checkbox" checked={revealUnderstood} onChange={(e) => setRevealUnderstood(e.target.checked)} /> I understand. Never share this key.</label>
                    {!saved.passkey && <>
                      <input className="input" type="password" value={revealPassword} onChange={(e) => setRevealPassword(e.target.value)} placeholder={hasRevealPassword ? "Enter reveal password" : "Create reveal password"} autoComplete={hasRevealPassword ? "current-password" : "new-password"} />
                      {!hasRevealPassword && <input className="input" type="password" value={revealPasswordAgain} onChange={(e) => setRevealPasswordAgain(e.target.value)} placeholder="Type password again" autoComplete="new-password" />}
                    </>}
                    <button type="button" className="btn-ghost reveal-btn" onClick={revealPrivateKey} disabled={busy || !revealUnderstood}>{busy ? "Confirming..." : saved.passkey ? "Confirm with passkey and reveal" : hasRevealPassword ? "Confirm password and reveal" : "Set password and reveal"}</button>
                  </> : <>
                    <p className="mono backup-key">{revealedSecret}</p>
                    <div className="success-actions">
                      <button type="button" className="btn-ghost" onClick={async () => { await navigator.clipboard?.writeText(revealedSecret); toast("Private key copied.", "ok"); }}>Copy private key</button>
                      <button type="button" className="btn-ghost" onClick={downloadBackup}>Download backup</button>
                      <button type="button" className="btn-ghost" onClick={() => setRevealedSecret("")}>Hide</button>
                    </div>
                    <small>It hides again after 1 minute.</small>
                  </>}
                </div>
              ) : wallet ? (
                <div><b>Private key</b><span>Anyway cannot reveal this key. It stays in {displayName}. Open that wallet app and check its security or backup settings.</span></div>
              ) : null}
              <Link href="/developers" onClick={() => rememberEntry("developer")}><b>Anyway Send</b><span>Developer API keys and webhooks live separately.</span><strong>Open</strong></Link>
            </div>
            {backup && <div className="backup-box"><b>Backup key. Save it offline, never share.</b><p className="mono backup-key">{backup}</p><button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(backup)}>Copy backup key</button></div>}
            <p className="muted small wallet-security">Your Anyway wallet is locked on this device. Lose this device and your backup key and nobody can recover it, including us. For large real-money amounts, use a separate wallet app.</p>
          </section>
        )}
      </main>

      {actionsOpen && <>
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

      <nav className="wallet-bottom-nav" aria-label="Wallet">
        {tabs.filter((item) => ["home", "activity"].includes(item.id)).map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={22} weight={tab === item.id ? "fill" : "duotone"} /><span>{item.name}</span>{item.id === "activity" && waiting.length > 0 && <em>{waiting.length}</em>}</button>; })}
        <button type="button" className={`actions-centre${actionsOpen ? " on" : ""}`} aria-label="Open wallet actions" aria-expanded={actionsOpen} onClick={() => setActionsOpen(!actionsOpen)}>
          <span className="four-dots" aria-hidden="true"><i /><i /><i /><i /></span><span>Menu</span>
        </button>
        {tabs.filter((item) => ["receive", "more"].includes(item.id)).map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => go(item.id)}><Icon size={22} weight={tab === item.id ? "fill" : "duotone"} /><span>{item.name}</span></button>; })}
      </nav>
    </div>
  );
}
