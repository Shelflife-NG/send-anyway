"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "../../site";
import { PageStatus } from "../../page-status";
import { useToast } from "../../toast";
import { AssetIcon } from "../../asset-icon";
import { ArrowSquareOut, DownloadSimple, ShareNetwork } from "@phosphor-icons/react";
import { downloadReceiptImage } from "../../receipt-image";
import { receiptPath } from "../../receipt-actions";
import { formatReceiptAmount, receiptPresentation, shouldPollReceipt, receiptDocumentTitle } from "../../../lib/receipt-presentation.mjs";

// Minimal fintech receipt. One amount, one status, few rows, share link.
// Works for send, claim and swap, signed in or not.
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [receipt, setReceipt] = useState<any>(null);
  const [state, setState] = useState("loading");
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const network = new URLSearchParams(window.location.search).get("n");
    let active=true, pending=true, inFlight=false;
    const read=async()=>{
      if(!active||inFlight||!pending||document.visibilityState==="hidden")return;
      inFlight=true;
      try {
        const res=await fetch(`/api/receipt/${encodeURIComponent(id)}${network ? `?n=${network}` : ""}`,{cache:"no-store",signal:AbortSignal.timeout(15000)});
        const data=await res.json().catch(()=>({}));
        if(!active)return;
        if(res.status===404){setState("missing");pending=false;return;}
        if(!res.ok||!data.receipt)throw new Error("Receipt unavailable");
        setReceipt(data.receipt);setState("done");
        pending=shouldPollReceipt(data.receipt.status);
      }catch{if(active){setReceipt(null);setState("error");}}
      finally{inFlight=false;}
    };
    void read();
    const timer=setInterval(read,15000);
    document.addEventListener("visibilitychange",read);
    window.addEventListener("focus",read);
    return()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",read);window.removeEventListener("focus",read);};
  }, [id]);

  const live = receipt?.network === "mainnet";
  const presentation = receiptPresentation(receipt?.status, receipt?.kind);
  const when = receipt?.createdAt
    ? new Date(receipt.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    : "";
  const explorer = /^[a-f0-9]{64}$/i.test(receipt?.txHash || "")
    ? `https://stellar.expert/explorer/${live ? "public" : "testnet"}/tx/${receipt.txHash}`
    : "";

  const publicUrl = () => window.location.origin + receiptPath(encodeURIComponent(id) + (live ? "?n=mainnet" : ""));
  async function download() {
    if (!receipt || downloading) return;
    setDownloading(true);
    try { await downloadReceiptImage(receipt, publicUrl()); }
    catch { toast("Could not save the receipt image. Try again.", "err"); }
    finally { setDownloading(false); }
  }
  async function share() {
    if (sharing) return;
    setSharing(true);
    try {
      const url = publicUrl();
      if (typeof navigator.share === "function") {
        try { await navigator.share({title:"Anyway receipt",url}); return; }
        catch (error) { if ((error as Error)?.name === "AbortError") return; }
      }
      await navigator.clipboard.writeText(url);
      toast("Receipt link copied.", "ok");
    } catch { toast("Could not share the receipt. Try again.", "err"); }
    finally { setSharing(false); }
  }
  return (
    <div className="claim-wrap receipt-wrap simplified-receipt">
      <header className="claim-top">
        <Logo />
        {receipt && !live && <span className="testnet-tag">Test mode</span>}
      </header>
      <main className="claim-card receipt-card">
        {state === "loading" && <PageStatus title="Loading receipt" compact />}
        {state === "missing" && (
          <>
            <h1>Receipt not found</h1>
            <p className="muted">Check the link and try again.</p>
            <Link className="btn claim-btn" href="/wallet">Open wallet</Link>
          </>
        )}
        {state === "error" && <><h1>Receipt unavailable</h1><p>Check your connection and try again.</p><button className="btn" onClick={() => window.location.reload()}>Try again</button></>}
        {state === "done" && receipt && (
          <>
            <div className="receipt-summary" aria-live="polite">
              <h1 className="receipt-title">{receiptDocumentTitle(receipt.status,receipt.kind)}</h1>
            {receipt.amount
              ? <div className="claim-amount num">{formatReceiptAmount(receipt.amount)} <small className="asset-label"><AssetIcon asset={receipt.asset} size={22}/>{receipt.asset}</small></div>
              : null}
              <span className={`receipt-status receipt-status-${presentation.tone}`}>{presentation.label}</span>
              {receipt.detail && <p className="muted receipt-detail">{receipt.detail}</p>}
              {receipt.status === "failed" && <p className="muted receipt-detail">This transaction did not complete.</p>}
            </div>
            <dl className="kv receipt-kv">
              {receipt.from && <><dt>From</dt><dd className="mono">{receipt.from}</dd></>}
              {receipt.to && <><dt>To</dt><dd>{receipt.to}</dd></>}
              {receipt.receivingWallet && <><dt>Receiving wallet</dt><dd className="mono" style={{overflowWrap:"anywhere",minWidth:0}}>{receipt.receivingWallet}</dd></>}
              {receipt.assetIssuer && <><dt>Asset issuer</dt><dd className="mono" style={{overflowWrap:"anywhere"}}>{receipt.assetIssuer}</dd></>}
              {receipt.checkedAt && <><dt>Status checked</dt><dd className="num">{new Date(receipt.checkedAt).toLocaleString(undefined,{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</dd></>}
              {when && <><dt>Date</dt><dd className="num">{when}</dd></>}
              {receipt.expiresAt && <><dt>Claim before</dt><dd className="num">{new Date(receipt.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</dd></>}
              <dt>Network</dt><dd>{live ? "Stellar · Live" : "Stellar · Test"}</dd>
              {receipt.txHash && (
                <>
                  <dt>{presentation.transaction}</dt>
                  <dd>
                    {explorer ? <a className="receipt-verification-link mono" href={explorer} target="_blank" rel="noreferrer" aria-label={presentation.explorer + " on Stellar"}>{receipt.txHash.slice(0, 8)}…{receipt.txHash.slice(-6)} <ArrowSquareOut size={15} aria-hidden="true"/></a> : <span className="mono">{receipt.txHash}</span>}
                    <span className="mono receipt-hash-print">{receipt.txHash}</span>
                  </dd>
                </>
              )}
            </dl>
            <div className="receipt-tools simplified-receipt-tools">
              <button type="button" className="btn" onClick={download} disabled={downloading}><DownloadSimple size={19}/>{downloading ? "Saving image…" : receiptDocumentTitle(receipt.status,receipt.kind)==="Transaction receipt"?"Download receipt":"Download image"}</button>
              <button type="button" className="btn-ghost" onClick={share} disabled={sharing}><ShareNetwork size={19}/>Share link</button>
            </div>
            <Link className="receipt-inline-link receipt-wallet-link" href="/wallet">Open wallet</Link>
            <p className="muted small receipt-print-note">A saved receipt is a snapshot. Check the current status using the receipt link.</p>
          </>
        )}
      </main>
    </div>
  );
}
