"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "../../site";
import { ReceiptActions } from "../../receipt-actions";

// Minimal fintech receipt. One amount, one status, few rows, share link.
// Works for send, claim and swap, signed in or not.
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [receipt, setReceipt] = useState<any>(null);
  const [state, setState] = useState("loading");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const network = new URLSearchParams(window.location.search).get("n");
    fetch(`/api/receipt/${encodeURIComponent(id)}${network ? `?n=${network}` : ""}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.receipt) throw new Error(data.error || "Receipt not found");
        setReceipt(data.receipt);
        setState("done");
      })
      .catch(() => setState("missing"));
  }, [id]);

  const live = receipt?.network === "mainnet";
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
          : <span className="testnet-tag">Test</span>)}
      </header>
      <main className="claim-card receipt-card">
        {state === "loading" && <p className="muted">Loading receipt...</p>}
        {state === "missing" && (
          <>
            <h1>Receipt not found</h1>
            <p className="muted">Check the link and try again.</p>
            <Link className="btn claim-btn" href="/wallet">Open wallet</Link>
          </>
        )}
        {state === "done" && receipt && (
          <>
            <p className="receipt-title">{receipt.title}</p>
            {receipt.amount
              ? <div className="claim-amount num">{Number(receipt.amount).toLocaleString()} <small>{receipt.asset}</small></div>
              : <div className="claim-amount num">Done</div>}
            {receipt.detail && <p className="muted receipt-detail">{receipt.detail}</p>}
            <dl className="kv receipt-kv">
              <dt>Status</dt><dd>{receipt.title}</dd>
              {receipt.from && <><dt>From</dt><dd className="mono">{receipt.from}</dd></>}
              {receipt.to && <><dt>To</dt><dd>{receipt.to}</dd></>}
              {when && <><dt>Date</dt><dd className="num">{when}</dd></>}
              {receipt.expiresAt && <><dt>Claim before</dt><dd className="num">{new Date(receipt.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</dd></>}
              <dt>Network</dt><dd>{live ? "Stellar · Live" : "Stellar · Test"}</dd>
              {receipt.txHash && (
                <>
                  <dt>Transaction</dt>
                  <dd>
                    <span className="mono">{receipt.txHash.slice(0, 8)}…{receipt.txHash.slice(-6)}</span>
                    <button type="button" className="copy-btn" onClick={async () => {
                      await navigator.clipboard?.writeText(receipt.txHash);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    }}>{copied ? "Copied" : "Copy"}</button>
                  </dd>
                </>
              )}
            </dl>
            <ReceiptActions id={id} label="Open receipt" />
            {explorer && <a className="btn-ghost receipt-explorer" href={explorer} target="_blank" rel="noreferrer">View on Stellar explorer</a>}
            <Link className="btn claim-btn" href="/wallet">Open wallet</Link>
          </>
        )}
      </main>
    </div>
  );
}
