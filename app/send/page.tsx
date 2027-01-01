"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { SiteNav, SiteFooter } from "../site";
import { PageStatus } from "../page-status";
import { WalletPicker, useWallet, useMode, currentMode, ModeTag, CIRCLE_USDC_ISSUER, short, money, signWithWallet, walletName } from "../wallet";
import * as StellarSdk from "@stellar/stellar-sdk";
import { FlowStatus, isFlowActive, type FlowStage } from "../feedback";
import { plainSendError, assertRecordingReady, journalTransfer, recoverTransfer, loadPendingTransfer } from "../send-record";
import { recordActivity } from "../activity-client";
import { AssetIcon } from "../asset-icon";
import { ActionDialog } from "../action-dialog";
import { HelpTip } from "../help-tip";
import { PaymentMemo } from "../payment-memo";
import { RecipientPicker, rememberRecipient } from "../recipient-picker";
import { AmountHint } from "../amount-hint";
import { useWalletCompletion, type CompletionData } from "../wallet/completion-context";
import { sendCompletion, completionPath } from "../../lib/transaction-completion.mjs";
import { prepareTransfer, transferKey, type PreparedTransfer } from "../transfer-review";
import { requireEmailBackup } from "@/lib/browser-wallet";
import { FundingHelp } from "../funding-help";
import { TransferReviewCard } from "../transfer-review-card";
import { xlmFunding } from "../../lib/stellar-funding.mjs";
import { validTransferAmount, validRecipient } from "../../lib/transfer-rules.mjs";

function SendInner() {
  const params = useSearchParams();
  const { wallet, kind, displayName, connect, disconnect, ready: walletReady, sessionError } = useWallet();
  const { mode, ready: modeReady } = useMode();
  const live = mode === "live";
  const requestedNetwork=params.get("network");
  const wrongNetwork=Boolean(requestedNetwork&&requestedNetwork!==(live?"mainnet":"testnet"));
  const router = useRouter();
  const { setCompletion } = useWalletCompletion();
  const [openingCompletion, setOpeningCompletion] = useState(false);
  function openCompletion(data: CompletionData) {
    setOpeningCompletion(true);
    setCompletion(data);
    router.replace(completionPath(data.id, data.network));
  }
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState("USDC");
  const [contact, setContact] = useState("");
  const [confirmContact, setConfirmContact] = useState("");
  const [memoType,setMemoType]=useState("none");const [memo,setMemo]=useState("");
  useEffect(()=>{setMemoType("none");setMemo("");},[contact,wallet,mode]);
  const [note, setNote] = useState("");
  const [noteOpen,setNoteOpen]=useState(false);
  const [expiry, setExpiry] = useState("10080");
  const [check, setCheck] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [balances, setBalances] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [stage, setStage] = useState<FlowStage>("idle");
  const [stageMessage, setStageMessage] = useState("");
  const [sentKey, setSentKey] = useState("");
  const [pendingRecord,setPendingRecord]=useState<any>(null);
  useEffect(()=>{const entry=wallet?loadPendingTransfer(wallet,live?"mainnet":"testnet"):null;setPendingRecord(entry);if(entry){setStage("pending");setStageMessage("A transfer is awaiting confirmation. We will keep checking it.");}},[wallet,live]);
  const [review, setReview] = useState<PreparedTransfer | null>(null);
  const transferInput = {wallet, mode, asset, amount, contact, confirmation: confirmContact, memoType, memo, expiry, note};
  const draftKey = transferKey(transferInput);
  useEffect(() => setReview(null), [draftKey]);

  async function refresh() {
    const res = await fetch(wallet ? "/api/sends?sender=" + wallet + "&network=" + (live ? "mainnet" : "testnet")+"&limit=5" : "/api/sends?issuerOnly=1");
    const data = await res.json();
    setHistory((data.sends || []).filter((row: any) => row.network === (live ? "mainnet" : "testnet")).slice(0, 5));
    if (!wallet) { setBalances(null); return; }
    if (live) {
      try {
        const horizon = new StellarSdk.Horizon.Server("https://horizon.stellar.org");
        const account: any = await horizon.loadAccount(wallet);
        const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === CIRCLE_USDC_ISSUER);
        const xlm = account.balances.find((b: any) => b.asset_type === "native");
        setBalances({ accountExists: true, hasTrustline: Boolean(usdc), usdcBalance: usdc?.balance || "0", xlmBalance: xlm?.balance || "0", xlmSpendable: Math.max(0,xlmFunding(account).available-Number(StellarSdk.BASE_FEE)/1e7) });
      } catch {
        setBalances({ accountExists: false, hasTrustline: false, usdcBalance: "0", xlmBalance: "0" });
      }
      return;
    }
    const checkRes = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet, asset: "USDC" }) });
    if (checkRes.ok) setBalances(await checkRes.json());
  }
  useEffect(() => { setBalances(null); setHistory([]); if(modeReady)refresh().catch(() => setError("Could not load wallet data.")); }, [wallet, live, modeReady]);
  useEffect(() => {
    const receiver = params.get("receiver") || "";
    const nextAsset = params.get("asset");
    const requestAmount=params.get("amount")||"";if(validTransferAmount(requestAmount))setAmount(requestAmount);
    if (/^G[A-Z2-7]{55}$|^M[A-Z2-7]{68}$/.test(receiver)) setContact(receiver);
    if (nextAsset === "USDC" || nextAsset === "XLM") setAsset(nextAsset);
  }, [params]);

  async function doCheck() {
    setBusy("check"); setError("");
    const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: contact, asset, network: live ? "mainnet" : "testnet", directOnly: true }) });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Check failed"); else setCheck(data);
    setBusy("");
  }

  async function reviewSend() {
    if (!wallet || busy || !modeReady || currentMode() !== mode) return;
    if(wrongNetwork){setError("Switch to the requested Stellar network before sending.");return;}
    setBusy("send"); setError(""); setStage("checking"); setStageMessage("Checking recipient, balance and fees.");
    try { await requireEmailBackup(wallet,kind); await assertRecordingReady(); setReview(await prepareTransfer(transferInput)); setStage("idle"); setStageMessage(""); }
    catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Could not prepare transfer."); }
    finally { setBusy(""); }
  }
  async function retryRecord(){
    if(!pendingRecord||pendingRecord.record.sender!==wallet||busy)return;
    setBusy("record");setStage("checking");setStageMessage("Checking the same transaction. No new payment will be sent.");
    try{
      const recorded=await recoverTransfer(pendingRecord);
      if(!recorded){setStage("pending");setStageMessage("Still checking the transfer. You can leave this page and return later.");return;}
      setPendingRecord(null);
      if(recorded.notSubmitted){setStage("failed");setSentKey("");setStageMessage("No submitted transfer was found. Review a new transfer when ready.");return;}
      const completion = sendCompletion(recorded, wallet, live ? "mainnet" : "testnet") as CompletionData | null;
      if (!completion) { setStage("pending"); setStageMessage("Check Activity for this transfer before sending again."); return; }
      openCompletion(completion);
    }finally{setBusy("");}
  }
  useEffect(()=>{if(!pendingRecord||busy)return;const timer=setTimeout(()=>{void retryRecord();},15000);return()=>clearTimeout(timer);},[pendingRecord,busy,stage]);

  async function walletSend() {
    if (wrongNetwork || !review || review.key !== draftKey || busy || pendingRecord || !modeReady || currentMode() !== mode) return;
    if (Date.now() - review.preparedAt > 120000) { setReview(null); setStage("failed"); setStageMessage("Review expired. Review the transfer again."); return; }
    const { passphrase, horizon, issuer, destination, id, escrowTicket, ready, sponsorCover, expiresAt, tx, amount: sendAmount } = review;
    let submitted = false;
    setBusy("send"); setError(""); setStage("opening"); setStageMessage("Approve the reviewed transfer.");
    try {
      await requireEmailBackup(wallet,kind);
      const signedXdr = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Checking wallet approval…" : next === "waiting" ? `Approve ${amount} ${asset} in ${displayName}, then return here.` : next === "approved" ? "Sending transfer…" : ""); });
      setStage("sending"); setStageMessage("Sending transfer…");
      const send = {
        id, amount: sendAmount, asset: asset === "XLM" ? "XLM" : "USDC",
        issuer: asset === "XLM" ? "native" : issuer, destination, contact:review.contact, memoType:review.memoType, memo:review.memo, note,
        route: ready ? "direct" : "claimable", status: ready ? "landed" : "waiting",
        createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), createTx: "",
        network: live ? "mainnet" : "testnet", sender: wallet,
        activationDeposit:review.activationDeposit,claimFeeAllowance:review.claimFeeAllowance,
      };
      const claimToken = escrowTicket ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
      const payload={record:send,escrowTicket,claimToken};
      const journal=await journalTransfer(signedXdr,payload);
      setPendingRecord(journal);
      let result: any;
      submitted = true;
      if (sponsorCover) {
        const covered = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit-sponsored", id:journal.id, capability:journal.capability, xdr: signedXdr, network: live ? "mainnet" : "testnet" }) });
        const coveredData = await covered.json();
        if (!covered.ok) throw new Error(coveredData.error || "Send failed. Nothing was sent.");
        result = coveredData;
      } else {
        result = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signedXdr, passphrase));
      }
      const recorded=await recoverTransfer(journal,5);
      if(recorded?.send||recorded?.notSubmitted)setPendingRecord(null);
      setSentKey(draftKey); setReview(null);
      const completion = sendCompletion(recorded, wallet, live ? "mainnet" : "testnet") as CompletionData | null;
      if (completion) {
        if(review.memoType==="none")rememberRecipient(wallet,live?"mainnet":"testnet",review.contact.trim());
        openCompletion(completion);
      } else {
        setStage("pending");
        setStageMessage("Transfer submitted. Check Activity before sending again. We could not confirm the transfer record yet.");
        await refresh();
      }
    } catch (e: any) {
      setReview(null); const savedRecovery=loadPendingTransfer(wallet,live?"mainnet":"testnet");if(savedRecovery)setPendingRecord(savedRecovery);setStage(submitted||savedRecovery?"pending":"failed");
      if (submitted || savedRecovery) { setSentKey(draftKey); setStageMessage("Submission status is uncertain. Check Activity and your wallet before sending again."); }
      else setStageMessage(plainSendError(e, asset));
    }
    setBusy("");
  }

  async function getTestFunds() {
    if (!wallet) {
      setError("Connect Varial, xBull, LOBSTR, or a mobile wallet first.");
      return;
    }
    setBusy("funds"); setError(""); setStage("checking"); setStageMessage("Adding test USDC…");
    try {
      const data = await fetch("/api/sends").then((res) => res.json());
      const issuer = data.issuer;
      const horizon = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
      let account: any;
      try {
        account = await horizon.loadAccount(wallet);
      } catch {
        const funded = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(wallet)}`);
        if (!funded.ok && funded.status !== 400) throw new Error("Could not add test assets to this wallet.");
        account = await horizon.loadAccount(wallet);
      }
      const hasTrustline = account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      if (!hasTrustline) {
        const trustTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: StellarSdk.Networks.TESTNET })
          .addOperation(StellarSdk.Operation.changeTrust({ asset: new StellarSdk.Asset("USDC", issuer) }))
          .setTimeout(180)
          .build();
        const signed = await signWithWallet(kind, trustTx.toXDR(), StellarSdk.Networks.TESTNET, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Checking wallet approval…" : next === "waiting" ? `Approve wallet setup in ${displayName}, then return here.` : ""); });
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
      setStage("done"); setStageMessage(result.message || "Test USDC added.");
      await refresh();
    } catch (e: any) {
      setStage("failed"); setStageMessage(e?.message || "Could not add test USDC. Check your wallet is set to Test.");
    }
    setBusy("");
  }

  if (openingCompletion) return <main className="transaction-complete-shell"><PageStatus title="Opening confirmation" /></main>;

  return (
    <div className="app-page">
      <SiteNav />
      <main className="wrap app-main">
        <div className="app-head">
          <div>
            <h1>Send money</h1>
            </div>
          <ModeTag />
        </div>

        <div className="app-grid">
          <section className="swap-card">
            {!walletReady ? <PageStatus title="Opening your wallet" compact /> : sessionError && !wallet ? <PageStatus title="Wallet unavailable" compact onRetry={() => window.location.reload()} /> : !wallet ? (
              <>
                <h2>Connect your wallet</h2>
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
                {!(busy && isFlowActive(stage)) && <div className="wallet-line">
                  <span>Wallet address</span>
                  <b>{displayName} · {short(wallet)}</b>
                  <button className="btn-link" onClick={disconnect}>Disconnect</button>
                </div>}
                <div className="form">
                  {busy && isFlowActive(stage) ? <FlowStatus stage={stage} message={stageMessage} exclusive /> : pendingRecord && pendingRecord.record.sender===wallet ? <div className="flow-pending-panel"><FlowStatus stage="pending" message="You can leave and return here. Checking never sends another payment."/><button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={retryRecord}>Check transfer status</button></div> : <>
                  {review ? <TransferReviewCard review={review} busy={Boolean(busy)} onEdit={() => setReview(null)} onConfirm={walletSend} /> : <>
                  <label>Asset</label>
                  <div className="seg">
                    <button type="button" className={asset === "USDC" ? "on" : ""} disabled={Boolean(busy || review)} onClick={() => setAsset("USDC")}><AssetIcon asset="USDC" size={19}/>USDC</button>
                    <button type="button" className={asset === "XLM" ? "on" : ""} disabled={Boolean(busy || review)} onClick={() => setAsset("XLM")}><AssetIcon asset="XLM" size={19}/>XLM</button>
                  </div>
                  <label htmlFor="standalone-amount">Amount</label>
                  <input id="standalone-amount" className="input amount-input num" placeholder="0.00" value={amount} disabled={Boolean(busy || review)} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
                  <AmountHint
                    balance={balances ? Number(asset === "USDC" ? balances.usdcBalance || 0 : balances.xlmBalance || 0) : null}
                    maxValue={balances ? (asset === "USDC" ? Number(balances.usdcBalance || 0) : balances.xlmSpendable ?? Math.max(0, Number(balances.xlmBalance || 0) - Number(balances.reserveXlm || 1.5) - Number(StellarSdk.BASE_FEE)/1e7)) : null}
                    asset={asset}
                    value={amount}
                    onMax={setAmount}
                  />
                  <label htmlFor="standalone-recipient">Recipient</label>
                  <input id="standalone-recipient" className="input" value={contact} disabled={Boolean(busy || review)} onChange={(e) => { setContact(e.target.value); setCheck(null); }} placeholder="Email or wallet address" />
<RecipientPicker onRequest={r=>{setContact(r.receiver);setConfirmContact("");setMemoType("none");setMemo("");if(r.asset)setAsset(r.asset);if(r.amount)setAmount(r.amount);setCheck(null);}} wallet={wallet} network={live?"mainnet":"testnet"} disabled={Boolean(busy || review)} onSelect={value=>{setContact(value);setConfirmContact("");setCheck(null);}}/>
{contact.trim().startsWith("G")&&<PaymentMemo type={memoType} value={memo} setType={setMemoType} setValue={setMemo} disabled={Boolean(busy||review)}/>}

                  {contact.includes("@") && (
                    <>
                      <label htmlFor="standalone-confirm">Confirm recipient email</label>
                      <input id="standalone-confirm" type="email" className="input" disabled={Boolean(busy || review)} value={confirmContact} onChange={(e) => setConfirmContact(e.target.value)} placeholder="ada@example.com" />
                    </>
                  )}
                  
                    <button className="btn-ghost compact-action" type="button" disabled={Boolean(busy||review)} onClick={()=>setNoteOpen(true)}>{note?"Edit note":"Add note (optional)"}</button><ActionDialog title="Payment note" open={noteOpen&&!busy&&!review} onClose={()=>setNoteOpen(false)}><label htmlFor="standalone-note">Note</label><input id="standalone-note" maxLength={300} className="input" value={note} onChange={e=>setNote(e.target.value)} placeholder="Payment note"/><button type="button" className="btn" onClick={()=>setNoteOpen(false)}>Done</button></ActionDialog>
                    {contact.includes("@") && <><div className="field-heading"><label>Claim window</label><HelpTip label="About the claim window">The recipient can claim a waiting transfer until this deadline. The sender can reclaim afterward.</HelpTip></div>
                    <div id="standalone-expiry" className="seg option-seg" role="group" aria-label="Claim window">{[["2880","48 hours"],["10080","7 days"],["43200","30 days"]].map(([id,name])=><button type="button" key={id} disabled={Boolean(busy||review)} className={expiry===id?"on":""} aria-pressed={expiry===id} onClick={()=>setExpiry(id)}>{name}</button>)}</div></>}

                  {check && <div className="note-box"><b>{check.route === "direct" ? "Ready." : "Not ready."}</b> {check.reason}</div>}
                  {error && <p className="err">{error}</p>}
                  <div className="row">
                    {wrongNetwork&&<p role="alert" className="muted small">Switch to {requestedNetwork==="mainnet"?"Mainnet":"Testnet"} for this request.</p>}
                    <button className="btn grow" onClick={reviewSend} disabled={wrongNetwork || Boolean(busy || review) || !validTransferAmount(amount) || !validRecipient(contact, confirmContact) || (sentKey === draftKey || Boolean(pendingRecord))}>{busy === "send" ? "Checking transfer…" : sentKey === draftKey ? "Transfer submitted" : "Review transfer"}</button>
                    <button className="btn-ghost" onClick={doCheck} disabled={Boolean(busy || review) || !contact.startsWith("G")}>{busy === "check" ? "Checking…" : "Check receiver"}</button>

                  </div>
                  </>}
                  <FlowStatus stage={stage} message={stageMessage} />
                  <FundingHelp live={live} low={stage==="failed"&&/XLM|network fee|reserve/i.test(stageMessage)}/>
                  </>}
                                  </div>
              </>
            )}
          </section>

          {!(review || pendingRecord || (busy && isFlowActive(stage))) && <aside className="app-side">
            <section className="side-card">
              <h3>{wallet ? "Your wallet" : "Wallet balance"}</h3>
              {!walletReady ? <PageStatus title="Checking wallet" compact /> : !wallet ? (
                <p className="muted">No wallet connected.</p>
              ) : balances ? (
                <>
                  <div className="balance-row"><span>USDC</span><b className="num">{money(Number(balances.usdcBalance || 0))}</b></div>
                  <div className="balance-row"><span>XLM</span><b className="num">{money(Number(balances.xlmBalance || 0))}</b></div>
                  {!balances.accountExists && <p className="muted small">This wallet has no {live ? "" : "Testnet "}balance yet.</p>}
                  {!live && (
                    <button type="button" className="btn-ghost wide" onClick={getTestFunds} disabled={busy !== ""}>
                      {busy === "funds" ? "Adding test USDC..." : "Get 100 test USDC"}
                    </button>
                  )}
                                  </>
              ) : <div className="skeleton balance-row-skeleton" role="status" aria-label="Loading balance" />}
            </section>
            <section className="side-card">
              <h3>Recent</h3>
              {history.length === 0 && <p className="muted">Nothing sent yet.</p>}
              {history.map((send) => (
                <div key={send.id} className="history-row">
                  <div><b>{send.contact.startsWith("G") ? short(send.contact) : send.contact}</b><span>{send.route === "direct" ? "Direct" : "Claim link"}</span></div>
                  <div className="history-amt"><b className="num">{money(Number(send.amount))} {send.asset}</b><span className={`badge b-${send.status}`}>{send.status}</span></div>
                </div>
              ))}
              <Link href="/wallet/activity" className="btn-link">See all</Link>
            </section>
          </aside>}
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

