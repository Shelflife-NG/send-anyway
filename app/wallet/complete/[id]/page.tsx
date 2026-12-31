"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Clock, Info } from "@phosphor-icons/react";
import { LogoMark } from "../../../site";
import { PageStatus } from "../../../page-status";
import { ReceiptActions } from "../../../receipt-actions";
import { ClaimShareActions } from "../../../claim-share";
import { AssetIcon } from "../../../asset-icon";
import { useWallet, useMode } from "../../../wallet";
import { useWalletCompletion } from "../../completion-context";
import { completionPresentation } from "../../../../lib/transaction-completion.mjs";
import { formatReceiptAmount, shouldPollReceipt } from "../../../../lib/receipt-presentation.mjs";

export default function TransactionCompletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { wallet, ready: walletReady } = useWallet();
  const { mode, ready: modeReady } = useMode();
  const { completion, setCompletion } = useWalletCompletion();
  const [network, setNetwork] = useState("");
  const [receipt, setReceipt] = useState<any>(null);
  const [state, setState] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const n = new URLSearchParams(window.location.search).get("n") === "mainnet" ? "mainnet" : "testnet";
    setNetwork(n);
    setReceipt(null); setState("loading");
    let active = true, inFlight = false, poll = true;
    const read = async () => {
      if (!active || inFlight || !poll) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/receipt/${encodeURIComponent(id)}?n=${n}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.receipt || data.receipt.network !== n) throw new Error("Receipt unavailable");
        setReceipt(data.receipt); setState("ready");
        poll = shouldPollReceipt(data.receipt.status);
      } catch {
        if (active) { setReceipt(null); setState("error"); poll = false; }
      } finally { inFlight = false; }
    };
    void read();
    const timer = setInterval(read, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [id, attempt]);

  // The public receipt can be refreshed independently. A private claim link is
  // visible only to the same wallet in the same network in this navigation.
  const own = walletReady && modeReady && completion?.id === id &&
    completion.wallet === wallet && completion.network === network &&
    completion.network === (mode === "live" ? "mainnet" : "testnet") ? completion : null;
  const data = receipt || (state === "loading" ? own : null);
  const presentation = completionPresentation(data?.status, data?.kind);
  const Icon = presentation.tone === "success" ? CheckCircle : presentation.tone === "waiting" ? Clock : Info;
  const receiptId = id + (network === "mainnet" ? "?n=mainnet" : "");
  const claimLink = data?.status === "waiting" && own?.claimLink ? own.claimLink : "";
  const done = () => { setCompletion(null); router.replace("/wallet"); };

  return <main className="transaction-complete-shell">
    <div className="transaction-complete-brand"><LogoMark /><span>Anyway</span></div>
    <section className="transaction-complete-card" aria-label="Transaction confirmation">
      {data ? <>
        <div className="transaction-complete-summary" role="status">
          <span className={`transaction-complete-symbol ${presentation.tone}`}><Icon size={44} weight="regular" aria-hidden="true" /></span>
          <h1>{presentation.title}</h1>
          {data.amount && <div className="transaction-complete-amount"><span>{formatReceiptAmount(data.amount)}</span><span className="asset-label"><AssetIcon asset={data.asset} size={23}/>{data.asset}</span></div>}
          <p>{presentation.detail}</p>
          {network === "testnet" && <span className="testnet-tag">Test mode</span>}
        </div>
        {data.status === "waiting" && <section className="transaction-complete-claim">
          {claimLink ? <>
            <p>{own?.emailStatus === "sent" ? "Claim email sent." : own?.emailStatus === "failed" ? "Email not delivered. Share the private claim link with the recipient." : "Share the private claim link with the recipient."}</p>
            <ClaimShareActions link={typeof window !== "undefined" ? window.location.origin + claimLink : claimLink} email={own?.email} amount={data.amount} asset={data.asset}/>
          </> : <p>Open Activity to manage this transfer.</p>}
        </section>}
        <ReceiptActions id={receiptId} compact/>
      </> : state === "error" ? <>
        <PageStatus title="Could not verify transaction" detail="Check Activity before sending again." onRetry={() => setAttempt(n => n + 1)} />
      </> : <PageStatus title="Checking transaction" detail="Confirming the latest status." />}
      <button className="btn transaction-complete-done" type="button" onClick={done}>Done</button>
    </section>
  </main>;
}
