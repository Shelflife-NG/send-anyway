"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "../../site";
import { PageStatus } from "../../page-status";
import { useToast } from "../../toast";
import { AssetIcon } from "../../asset-icon";
import { ReceiptActions } from "../../receipt-actions";
import { formatReceiptAmount, receiptPresentation, shouldPollReceipt } from "../../../lib/receipt-presentation.mjs";

// Minimal fintech receipt. One amount, one status, few rows, share link.
// Works for send, claim and swap, signed in or not.
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [receipt, setReceipt] = useState<any>(null);
  const [state, setState] = useState("loading");
  const [copied, setCopied] = useState(false);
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
  const explorer = receipt?.txHash
    ? `https://stellar.expert/explorer/${live ? "public" : "testnet"}/tx/${receipt.txHash}`
    : "";

  return (
    <div className="claim-wrap receipt-wrap">
      <header className="claim-top">
        <Logo />
        {receipt && (live
          ? <span className="live-tag">Live</span>
          : <span className="testnet-tag">Testnet · No real value</span>)}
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
              <span className={`receipt-status receipt-status-${presentation.tone}`}>{presentation.label}</span>
              <h1 className="receipt-title">{receipt.title}</h1>
            {receipt.amount
              ? <div className="claim-amount num">{formatReceiptAmount(receipt.amount)} <small className="asset-label"><AssetIcon asset={receipt.asset} size={22}/>{receipt.asset}</small></div>
              : null}
              {receipt.detail && <p className="muted receipt-detail">{receipt.detail}</p>}
              {receipt.status === "failed" && <p className="muted receipt-detail">This transaction did not complete.</p>}
            </div>
            <dl className="kv receipt-kv">
              {receipt.from && <><dt>From</dt><dd className="mono">{receipt.from}</dd></>}
              {receipt.to && <><dt>To</dt><dd>{receipt.to}</dd></>}
              {receipt.receivingWallet && <><dt>Receiving wallet</dt><dd className="mono" style={{overflowWrap:"anywhere",minWidth:0}}>{receipt.receivingWallet}</dd></>}
              {receipt.checkedAt && <><dt>Status checked</dt><dd className="num">{new Date(receipt.checkedAt).toLocaleString(undefined,{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</dd></>}
              {when && <><dt>Date</dt><dd className="num">{when}</dd></>}
              {receipt.expiresAt && <><dt>Claim before</dt><dd className="num">{new Date(receipt.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</dd></>}
              <dt>Network</dt><dd>{live ? "Stellar · Live" : "Stellar · Test"}</dd>
              {receipt.txHash && (
                <>
                  <dt>{presentation.transaction}</dt>
                  <dd>
                    <span className="mono receipt-hash-short">{receipt.txHash.slice(0, 8)}…{receipt.txHash.slice(-6)}</span>
                    <span className="mono receipt-hash-print">{receipt.txHash}</span>
                    <button type="button" className="copy-btn" onClick={async () => {
                      try { await navigator.clipboard.writeText(receipt.txHash); } catch { toast("Could not copy the transaction ID.", "err"); return; }
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    }}>{copied ? "Copied" : "Copy"}</button>
                  </dd>
                </>
              )}
            </dl>
            <div className="receipt-tools">
              <ReceiptActions id={`${id}${live ? "?n=mainnet" : ""}`} showView={false} />
              <button type="button" className="btn-ghost receipt-explorer" onClick={()=>window.print()}>Print or save as PDF</button>
              {explorer && <a className="btn-ghost receipt-explorer" href={explorer} target="_blank" rel="noreferrer">{presentation.explorer} on Stellar</a>}
              <Link className="btn claim-btn" href="/wallet">Open wallet</Link>
            </div>
            <p className="muted small receipt-print-note">A printed receipt is a snapshot. Check the current transaction status on Stellar before relying on it.</p>
          </>
        )}
      </main>
    </div>
  );
}
