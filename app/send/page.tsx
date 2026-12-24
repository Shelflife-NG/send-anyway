"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SiteNav, SiteFooter } from "../site";
import { WalletPicker, useWallet, useMode, ModeTag, CIRCLE_USDC_ISSUER, short, money, signWithWallet, walletName } from "../wallet";
import * as StellarSdk from "@stellar/stellar-sdk";
import { FlowStatus, type FlowStage } from "../feedback";
import { recordSendWithRetry, plainSendError } from "../send-record";
import { useToast } from "../toast";
import { recordActivity } from "../activity-client";
import { AmountHint } from "../amount-hint";

function SendInner() {
  const params = useSearchParams();
  const { wallet, kind, displayName, connect, disconnect } = useWallet();
  const toast = useToast();
  const { mode } = useMode();
  const live = mode === "live";
  const [amount, setAmount] = useState("40");
  const [asset, setAsset] = useState("USDC");
  const [contact, setContact] = useState("");
  const [confirmContact, setConfirmContact] = useState("");
  const [note, setNote] = useState("");
  const [expiry, setExpiry] = useState("10080");
  const [check, setCheck] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [balances, setBalances] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [stage, setStage] = useState<FlowStage>("idle");
  const [stageMessage, setStageMessage] = useState("");
  const [sentKey, setSentKey] = useState("");

  async function refresh() {
    const res = await fetch(wallet ? `/api/sends?sender=${wallet}` : "/api/sends");
    const data = await res.json();
    setHistory((data.sends || []).slice(0, 5));
    if (!wallet) { setBalances(null); return; }
    if (live) {
      try {
        const horizon = new StellarSdk.Horizon.Server("https://horizon.stellar.org");
        const account: any = await horizon.loadAccount(wallet);
        const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === CIRCLE_USDC_ISSUER);
        const xlm = account.balances.find((b: any) => b.asset_type === "native");
        setBalances({ accountExists: true, hasTrustline: Boolean(usdc), usdcBalance: usdc?.balance || "0", xlmBalance: xlm?.balance || "0", reserveXlm: ((2 + (account.subentry_count || 0) + (account.num_sponsoring || 0) - (account.num_sponsored || 0)) * 0.5).toFixed(1) });
      } catch {
        setBalances({ accountExists: false, hasTrustline: false, usdcBalance: "0", xlmBalance: "0" });
      }
      return;
    }
    const checkRes = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet, asset: "USDC" }) });
    if (checkRes.ok) setBalances(await checkRes.json());
  }
  useEffect(() => { refresh(); }, [wallet, live]);
  useEffect(() => {
    const receiver = params.get("receiver") || "";
    const nextAsset = params.get("asset");
    if (/^G[A-Z2-7]{55}$/.test(receiver)) setContact(receiver);
    if (nextAsset === "USDC" || nextAsset === "XLM") setAsset(nextAsset);
  }, [params]);

  async function doCheck() {
    setBusy("check"); setError("");
    if (live) {
      try {
        const horizon = new StellarSdk.Horizon.Server("https://horizon.stellar.org");
        const account: any = await horizon.loadAccount(contact);
        const trust = account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === CIRCLE_USDC_ISSUER);
        const ready = asset === "XLM" || trust;
        setCheck({ route: ready ? "direct" : "claimable", reason: ready ? "This wallet is ready. Money lands straight away." : "This wallet cannot receive dollars yet. Money will wait behind a claim link." });
      } catch {
        setCheck({ route: "claimable", reason: "No wallet found for this address. Money will wait behind a claim link." });
      }
      setBusy("");
      return;
    }
    const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: contact, asset }) });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Check failed"); else setCheck(data);
    setBusy("");
  }

  async function walletSend() {
    if (!wallet.startsWith("G")) {
      setError("Connect Varial, xBull, LOBSTR, or a mobile wallet to sign this send.");
      return;
    }
    setBusy("send"); setError(""); setResult(null); setStage("checking"); setStageMessage("Checking the receiver and your balance.");
    try {
      const horizonUrl = live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org";
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(horizonUrl);
      let issuer = CIRCLE_USDC_ISSUER;
      if (!live && asset === "USDC") {
        const data = await fetch("/api/sends").then((res) => res.json());
        issuer = data.issuer;
      }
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
      const source = await horizon.loadAccount(wallet);
      const held = asset === "XLM"
        ? source.balances.find((b: any) => b.asset_type === "native")
        : source.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (asset === "USDC" && !held) throw new Error("This wallet cannot hold dollars yet. Make it ready to receive dollars first. Nothing was sent.");
      if (!held || Number(held.balance) < Number(amount)) throw new Error(`Not enough ${asset} in this wallet. You have ${held?.balance || "0"} ${asset}. Nothing was sent.`);
      const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase });
      const expiresAt = new Date(Date.now() + Number(expiry) * 60000);
      if (ready) {
        builder.addOperation(StellarSdk.Operation.payment({ destination, asset: assetObj, amount }));
      } else {
        const expirySec = Math.floor(expiresAt.getTime() / 1000).toString();
        builder.addOperation(StellarSdk.Operation.createClaimableBalance({
          asset: assetObj, amount,
          claimants: [
            new StellarSdk.Claimant(destination, StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySec)),
            new StellarSdk.Claimant(wallet, StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(expirySec))),
          ],
        }));
      }
      const tx = builder.setTimeout(900).build();
      const signedXdr = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve ${amount} ${asset} in ${displayName}.` : next === "approved" ? "Approved. Sending now." : ""); if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); });
      setStage("sending"); setStageMessage("Your approval is in. Sending on Stellar.");
      const result: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signedXdr, passphrase));
      let balanceId: string | undefined;
      if (!ready) {
        try { balanceId = StellarSdk.getClaimableBalanceIdFromResult(StellarSdk.xdr.TransactionResult.fromXdr(result.result_xdr, "base64"), 0); } catch {}
      }
      const send = {
        id: Math.random().toString(36).slice(2, 10), amount, asset: asset === "XLM" ? "XLM" : "USDC",
        issuer: asset === "XLM" ? "native" : issuer, destination, contact, note,
        route: ready ? "direct" : "claimable", status: ready ? "landed" : "waiting",
        createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), createTx: result.hash, balanceId,
        network: live ? "mainnet" : "testnet", sender: wallet,
      };
      const packed = btoa(JSON.stringify(send)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const claimToken = claimKeys ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
      const claimLink = claimKeys ? `/claim/${send.id}#${claimToken}.${packed}` : `/claim/${send.id}#.${packed}`;
      const recorded = await recordSendWithRetry({ record: send, claimLink, escrowSecret: claimKeys?.secret(), claimToken });
      setSentKey(`${asset}|${amount}|${contact}`);
      setStage("done");
      setStageMessage(ready
        ? "Sent. Money landed in their wallet."
        : recorded?.send?.emailStatus === "sent"
          ? recorded?.send?.emailFallback ? `Sent. Resend could not send, so the claim email went through SendPulse fallback to ${contact}.` : `Sent. Claim email is on its way to ${contact}.`
          : recorded?.send?.emailStatus === "limit"
            ? `Sent. Email limit reached today, so we could not email ${contact}. Copy the claim link below and send it to them yourself. Do not send the money again.`
            : `Sent on Stellar. ${recorded?.send?.emailError || "Claim email did not go through. Copy the claim link below and send it to them yourself."} Do not send the money again.`);
      setResult({ send: recorded?.send || send, reason: ready ? "Landed." : "Waiting safely.", claimLink, emailConfigured: recorded?.emailConfigured });
      await refresh();
    } catch (e: any) {
      setStage("failed"); setStageMessage(plainSendError(e, asset));
    }
    setBusy("");
  }

  async function getTestFunds() {
    if (!wallet) {
      setError("Connect Varial, xBull, LOBSTR, or a mobile wallet first.");
      return;
    }
    setBusy("funds"); setError("");
    try {
      const data = await fetch("/api/sends").then((res) => res.json());
      const issuer = data.issuer;
      const horizon = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
      let account: any;
      try {
        account = await horizon.loadAccount(wallet);
      } catch {
        const funded = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(wallet)}`);
        if (!funded.ok && funded.status !== 400) throw new Error("Could not add practice money to this wallet.");
        account = await horizon.loadAccount(wallet);
      }
      const hasTrustline = account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (!hasTrustline) {
        const trustTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: StellarSdk.Networks.TESTNET })
          .addOperation(StellarSdk.Operation.changeTrust({ asset: new StellarSdk.Asset("USDC", issuer) }))
          .setTimeout(180)
          .build();
        const signed = await signWithWallet(kind, trustTx.toXDR(), StellarSdk.Networks.TESTNET, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Welcome back. Checking whether your wallet approved." : next === "waiting" ? `Approve wallet setup in ${displayName}.` : ""); });
        const trustResult: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, StellarSdk.Networks.TESTNET));
        recordActivity({ wallet, kind: "ready", title: "Made ready to receive dollars", detail: "USDC trustline added", network: "testnet", txHash: trustResult.hash });
      }
      const res = await fetch("/api/test-funds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ destination: wallet }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Could not add test USDC.");
      setResult({ send: { status: "landed", contact: wallet }, reason: result.message, claimLink: "" });
      await refresh();
    } catch (e: any) {
      setError(e?.message || "Could not add practice dollars. Check your wallet is set to Test.");
    }
    setBusy("");
  }

  return (
    <div className="app-page">
      <SiteNav />
      <main className="wrap app-main">
        <div className="app-head">
          <div>
            <p className="eyebrow">Anyway Send</p>
            <h1>Send someone money, even if they are not ready.</h1>
            <p>It lands, it waits, or it comes back.</p>
          </div>
          <ModeTag />
        </div>

        {live && (
          <div className="live-warning">
            <b>Live mode. This is real money.</b>
            You approve every send in your wallet. Check the receiver carefully. Real-money payments cannot be reversed.
          </div>
        )}
        <div className="app-grid">
          <section className="swap-card">
            {!wallet ? (
              <>
                <h2>Connect your wallet</h2>
                <p className="muted">Connect your wallet to approve sends, or check a receiver first.</p>
                <WalletPicker
                  onConnect={connect}
                  onReceiver={(receiver, nextAsset, result) => {
                    setContact(receiver);
                    setAsset(nextAsset);
                    setCheck(result);
                  }}
                />
              </>
            ) : (
              <>
                <div className="wallet-line">
                  <span>Wallet address</span>
                  <b>{displayName} · {short(wallet)}</b>
                  <button className="btn-link" onClick={disconnect}>Disconnect</button>
                </div>
                <div className="form">
                  <label>Money</label>
                  <div className="seg">
                    <button type="button" className={asset === "USDC" ? "on" : ""} onClick={() => setAsset("USDC")}>{live ? "Dollars (USDC)" : "Practice dollars"}</button>
                    <button type="button" className={asset === "XLM" ? "on" : ""} onClick={() => setAsset("XLM")}>XLM</button>
                  </div>
                  <label>Amount</label>
                  <input className="input amount-input num" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
                  <AmountHint
                    balance={balances ? Number(asset === "USDC" ? balances.usdcBalance || 0 : balances.xlmBalance || 0) : null}
                    maxValue={balances ? (asset === "USDC" ? Number(balances.usdcBalance || 0) : Math.max(0, Number(balances.xlmBalance || 0) - Number(balances.reserveXlm || 1.5) - 0.01)) : null}
                    asset={asset}
                    value={amount}
                    onMax={setAmount}
                  />
                  <label>Who are you sending to?</label>
                  <input className="input" value={contact} onChange={(e) => { setContact(e.target.value); setCheck(null); }} placeholder="Email or wallet address" />
                  {contact.includes("@") && (
                    <>
                      <div className="note-box"><b>Check this email twice.</b> The wrong inbox can claim.</div>
                      <label>Type the email again</label>
                      <input className="input" value={confirmContact} onChange={(e) => setConfirmContact(e.target.value)} placeholder="ada@example.com" />
                    </>
                  )}
                  <details className="disclose"><summary>More options</summary><div className="disclose-body">
                    <label>Note</label>
                    <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is this payment for" />
                    <label>If unclaimed, money returns after</label>
                    <select className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
                      <option value="2880">48 hours</option>
                      <option value="10080">7 days</option>
                      <option value="43200">30 days</option>
                    </select>
                  </div></details>
                  {check && <div className="note-box"><b>{check.route === "direct" ? "Ready." : "Not ready."}</b> {check.reason}</div>}
                  {result?.send?.status === "waiting" && (
                    <div className="result-links">
                      <span><a href={result.claimLink}><b>Open claim page</b></a> · <button type="button" className="btn-link" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${result.claimLink}`)}>Copy claim link</button></span>
                    </div>
                  )}
                  {error && <p className="err">{error}</p>}
                  <div className="row">
                    <button className="btn grow" onClick={walletSend} disabled={busy !== "" || !contact || sentKey === `${asset}|${amount}|${contact}` || (contact.includes("@") && confirmContact.trim().toLowerCase() !== contact.trim().toLowerCase())}>{busy === "send" ? stage === "waiting" ? `Approve in ${displayName}` : stage === "sending" ? "Sending..." : "Preparing..." : sentKey === `${asset}|${amount}|${contact}` ? "Sent" : live ? "Send anyway · real money" : "Send anyway"}</button>
                    <button className="btn-ghost" onClick={doCheck} disabled={busy !== "" || !contact.startsWith("G")}>{busy === "check" ? "Checking..." : "Check receiver"}</button>
                  </div>
                  <FlowStatus stage={stage} message={stageMessage} />
                  {live && <p className="muted small">You approve in your wallet. Check the receiver before approving.</p>}
                </div>
              </>
            )}
          </section>

          <aside className="app-side">
            <section className="side-card">
              <h3>{wallet ? "Your wallet" : "Wallet balance"}</h3>
              {!wallet ? (
                <p className="muted">Connect a wallet to see your balance and send.</p>
              ) : balances ? (
                <>
                  <div className="balance-row"><span>{live ? "Dollars" : "Practice dollars"}</span><b className="num">{money(Number(balances.usdcBalance || 0))}</b></div>
                  <div className="balance-row"><span>XLM</span><b className="num">{money(Number(balances.xlmBalance || 0))}</b></div>
                  {!balances.accountExists && <p className="muted small">This wallet has no {live ? "real-money" : "practice-money"} balance yet.</p>}
                  {!live && (
                    <button type="button" className="btn-ghost wide" onClick={getTestFunds} disabled={busy !== ""}>
                      {busy === "funds" ? "Adding practice dollars..." : "Get 100 practice dollars"}
                    </button>
                  )}
                  {live && <p className="muted small">Dollar token: Circle USDC.</p>}
                </>
              ) : <p className="muted">Loading balance...</p>}
            </section>
            <section className="side-card">
              <h3>Recent sends</h3>
              {history.length === 0 && <p className="muted">Nothing sent yet.</p>}
              {history.map((send) => (
                <div key={send.id} className="history-row">
                  <div><b>{send.contact.startsWith("G") ? short(send.contact) : send.contact}</b><span>{send.route === "direct" ? "Direct" : "Claim link"}</span></div>
                  <div className="history-amt"><b className="num">{money(Number(send.amount))}</b><span className={`badge b-${send.status}`}>{send.status}</span></div>
                </div>
              ))}
              <Link href="/wallet?tab=activity" className="btn-link">See all in wallet</Link>
            </section>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}


export default function SendPage() {
  return (
    <Suspense>
      <SendInner />
    </Suspense>
  );
}
