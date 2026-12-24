"use client";
import { useEffect, useState } from "react";
import { money, short, signWithWallet, useMode, useWallet } from "../wallet";
import { cachedOwnerToken } from "../owner-session";
import { useToast } from "../toast";
import * as StellarSdk from "@stellar/stellar-sdk";

export { money, short };
export const label: Record<string, string> = { waiting: "Waiting", claimed: "Claimed", landed: "Landed", returned: "Returned", cancelled: "Cancelled", expired: "Expired", failed: "Failed" };
export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const usdcSum = (rows: any[]) => rows.filter((s) => String(s.asset).startsWith("USDC")).reduce((x, s) => x + Number(s.amount || 0), 0);
export const xlmSum = (rows: any[]) => rows.filter((s) => String(s.asset).startsWith("XLM")).reduce((x, s) => x + Number(s.amount || 0), 0);

export function useSends() {
  const { wallet, kind } = useWallet();
  const { mode } = useMode();
  const [sends, setSends] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [issuer, setIssuer] = useState("");
  const [emailConfigured, setEmailConfigured] = useState(false);
  async function refresh() {
    let token = wallet ? cachedOwnerToken(wallet) : "";
    // Never pop a signing request just for opening a page. Full details
    // load after the owner approves once from a button they tapped.
    const url = wallet ? `/api/sends?sender=${wallet}` : "/api/sends";
    const res = await fetch(url, { headers: token ? { "x-anyway-owner-token": token } : {} });
    const data = await res.json().catch(() => ({}));
    setSends(data.sends || []);
    setWebhooks(data.webhooks || []);
    setIssuer(data.issuer || "");
    setEmailConfigured(Boolean(data.emailConfigured));
  }
  useEffect(() => { refresh(); }, [wallet]);
  return { sends, webhooks, issuer, emailConfigured, refresh };
}

export type ActivityItem = {
  id: string; kind: string; title: string; detail: string;
  amountText: string; status: string; at: string; txHash: string;
  network: string; send?: any; sender?: string; receiver?: string;
};

const assetCode = (op: any, prefix = "") =>
  op[`${prefix}asset_type`] === "native" ? "XLM" : op[`${prefix}asset_code`] || "XLM";

// Everything that happened in the app, in one list: Anyway sends, recorded
// app actions (swap, claim, ready, cash out, developers, wallet), and the
// wallet's own Stellar history from Horizon, so swaps and receives from
// before activity recording existed still show. Deduped by transaction.
export function useActivity(sends: any[]) {
  const { wallet } = useWallet();
  const { mode } = useMode();
  const [recorded, setRecorded] = useState<any[]>([]);
  const [chain, setChain] = useState<any[]>([]);
  const live = mode === "live";

  async function refreshActivity() {
    if (!wallet) { setRecorded([]); setChain([]); return; }
    fetch(`/api/activity?wallet=${wallet}`)
      .then((r) => r.json()).then((d) => setRecorded(d.activity || [])).catch(() => {});
    try {
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const result: any = await horizon.operations().forAccount(wallet).limit(50).order("desc").call();
      setChain(result.records || []);
    } catch { setChain([]); }
  }
  useEffect(() => { refreshActivity(); }, [wallet, live]);

  const items: ActivityItem[] = [];
  const seenTx = new Set<string>();
  const network = live ? "mainnet" : "testnet";

  for (const send of sends) {
    if (!wallet || (send.sender !== wallet && send.destination !== wallet)) continue;
    const mine = send.sender === wallet;
    items.push({
      id: `send-${send.id}`, kind: mine ? "send" : "receive",
      title: mine ? "Sent" : "Received",
      detail: `${send.contact?.startsWith("G") && send.contact.length > 20 ? short(send.contact) : send.contact || ""} · ${label[send.status] || send.status}`,
      amountText: `${mine ? "-" : "+"}${money(Number(send.amount))} ${String(send.asset).replace(/ \(.*\)$/, "")}`,
      status: send.status, at: send.createdAt, txHash: send.createTx || "",
      network: send.network || network, send, sender: send.sender || "", receiver: send.contact || send.destination || "",
    });
    if (send.createTx) seenTx.add(send.createTx);
    if (send.claimTx) seenTx.add(send.claimTx);
  }

  for (const row of recorded) {
    if (row.network && row.network !== network && row.kind !== "developer" && row.kind !== "wallet") continue;
    items.push({
      id: `act-${row.id}`, kind: row.kind, title: row.title,
      detail: row.detail || "",
      amountText: row.amount ? `${money(Number(row.amount))} ${row.asset}`.trim() : "",
      status: row.status || "done", at: row.createdAt, txHash: row.txHash || "",
      network: row.network || network,
    });
    if (row.txHash) seenTx.add(row.txHash);
  }

  for (const op of chain) {
    const hash = op.transaction_hash || "";
    if (hash && seenTx.has(hash)) continue;
    const at = op.created_at;
    const base = { id: `op-${op.id}`, status: "done", at, txHash: hash, network };
    if (op.type === "path_payment_strict_send" || op.type === "path_payment_strict_receive") {
      items.push({ ...base, kind: "swap", title: "Swapped",
        detail: `${money(Number(op.source_amount))} ${assetCode(op, "source_")} to ${money(Number(op.amount))} ${assetCode(op)}`,
        amountText: `+${money(Number(op.amount))} ${assetCode(op)}` });
    } else if (op.type === "payment") {
      const incoming = op.to === wallet;
      items.push({ ...base, kind: incoming ? "receive" : "send", title: incoming ? "Received" : "Sent",
        detail: short(incoming ? op.from : op.to), sender: op.from || "", receiver: op.to || "",
        amountText: `${incoming ? "+" : "-"}${money(Number(op.amount))} ${assetCode(op)}` });
    } else if (op.type === "create_claimable_balance") {
      items.push({ ...base, kind: "send", title: "Sent, waiting to be claimed",
        detail: "Money waits safely behind a claim link",
        amountText: `-${money(Number(op.amount))} ${assetCode(op)}`, status: "waiting" });
    } else if (op.type === "claim_claimable_balance") {
      items.push({ ...base, kind: "claim", title: "Claimed", detail: "Claimable balance claimed into this wallet", amountText: "" });
    } else if (op.type === "change_trust") {
      const removed = Number(op.limit) === 0;
      items.push({ ...base, kind: "ready",
        title: removed ? "Removed dollar setup" : "Made ready to receive dollars",
        detail: `${assetCode(op)} trustline ${removed ? "removed" : "added"}`, amountText: "" });
    } else if (op.type === "create_account" && op.account === wallet) {
      items.push({ ...base, kind: "receive", title: "Wallet funded",
        detail: `From ${short(op.funder || "")}`,
        amountText: `+${money(Number(op.starting_balance))} XLM` });
    } else {
      continue;
    }
    if (hash) seenTx.add(hash);
  }

  items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { activity: items, refreshActivity };
}

export function SendsTable({ rows, activity }: { rows: any[]; activity?: ActivityItem[] }) {
  const toast = useToast();
  const { wallet, kind, displayName } = useWallet();
  const { mode } = useMode();
  const [sel, setSel] = useState<any>(null);
  const [selActivity, setSelActivity] = useState<ActivityItem | null>(null);
  const [copied, setCopied] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [freshClaimLink, setFreshClaimLink] = useState("");
  const [acting, setActing] = useState("");
  async function returnMoney() {
    if (!sel?.balanceId) return;
    if (!wallet || sel.sender !== wallet) {
      setReturnError("Connect the wallet that sent this money to sign the return.");
      return;
    }
    setReturning(true);
    setReturnError("");
    try {
      const live = sel.network === "mainnet";
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const account = await horizon.loadAccount(wallet);
      const tx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: sel.balanceId }))
        .setTimeout(180)
        .build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, live ? "live" : "test", (next) => { if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); });
      const result: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      const saved = await fetch(`/api/sends/${sel.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "returned", claimTx: result.hash, send: sel }),
      }).then((res) => res.json());
      if (saved.error) throw new Error(saved.error);
      setSel(saved.send);
    } catch (e: any) {
      setReturnError(e?.message || "Return failed. Check your wallet network and try again.");
    }
    setReturning(false);
  }
  async function senderAction(action: string) {
    if (!wallet || sel.sender !== wallet) { setActionNote("Connect the wallet that sent this money first."); return; }
    setActing(action); setActionNote(""); setFreshClaimLink("");
    try {
      const live = sel.network === "mainnet";
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const account = await horizon.loadAccount(wallet);
      const proof = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.manageData({ name: "sa-action", value: `${action}:${sel.id}` }))
        .setTimeout(180).build();
      const proofXdr = await signWithWallet(kind, proof.toXDR(), passphrase, wallet, live ? "live" : "test", (next) => { if (next === "waiting") toast(`Approve in ${displayName}, then come back here.`, "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); });
      const data = await fetch(`/api/sends/${sel.id}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, email: editEmail, proofXdr }),
      }).then((res) => res.json());
      if (data.error) throw new Error(data.error);
      setSel(data.send);
      if (data.claimLink) setFreshClaimLink(`${window.location.origin}${data.claimLink}`);
      setActionNote(action === "cancel" ? "Cancelled. Money is back in your wallet and the old claim link is dead."
        : data.send.emailStatus === "limit" ? `Email limit reached today, so we could not email ${data.send.contact}. Copy the fresh claim link below and send it to them yourself. The old link is dead.`
        : data.send.emailStatus === "sent" ? data.send.emailFallback ? `Fresh claim link emailed to ${data.send.contact} through SendPulse fallback. The old link is dead. You can also copy it below.` : `Fresh claim link emailed to ${data.send.contact}. The old link is dead. You can also copy it below and send it yourself.`
        : `Fresh claim link created. ${data.send.emailError || "The email did not go through."} Copy it below and send it to ${data.send.contact} yourself. The old link is dead.`);
    } catch (e: any) { setActionNote(e?.message || "Action failed."); }
    setActing("");
  }
  function copy(text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(""), 1600);
  }
  const kindMark: Record<string, string> = {
    swap: "⇄", send: "↗", receive: "↙", claim: "✓", ready: "$",
    cashout: "₦", developer: "</>", wallet: "◎", security: "⚿",
    return: "↩", cancel: "×", "test-funds": "+",
  };
  return (
    <>
      {activity ? (
        <div className="activity-list">
          {activity.length === 0 && <p className="wallet-empty">Nothing yet. Swap, send, receive or claim and it will show here.</p>}
          {activity.map((item) => (
            <button type="button" key={item.id} className="wallet-activity-row activity-row"
              onClick={() => item.send ? setSel(item.send) : setSelActivity(item)}>
              <span aria-hidden="true">{kindMark[item.kind] || "•"}</span>
              <div>
                <b>{item.title}</b>
                <small>{item.detail ? `${item.detail} · ` : ""}{when(item.at)}{item.network === "mainnet" ? " · Live" : " · Test"}</small>
              </div>
              {item.amountText && <strong className="num">{item.amountText}</strong>}
            </button>
          ))}
        </div>
      ) : (
      <table className="sends">
        <thead><tr><th>Date</th><th>Receiver</th><th>Status</th><th>Route</th><th className="r">Amount</th></tr></thead>
        <tbody>
          {rows.map((send) => (
            <tr key={send.id} onClick={() => setSel(send)}>
              <td className="num muted">{day(send.createdAt)}</td>
              <td><div className="who">{send.contact.startsWith("G") && send.contact.length > 20 ? short(send.contact) : send.contact}</div><div className="sub">{send.note || "No note"}</div></td>
              <td><span className={`badge b-${send.status}`}>{label[send.status] || send.status}</span></td>
              <td className="muted">{send.route === "direct" ? "Direct" : "Claim link"}</td>
              <td className="r amt num">{money(Number(send.amount))} <span className="sub">{String(send.asset).replace(/ \(.*\)$/, "")}</span></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="empty">Nothing here yet.</td></tr>}
        </tbody>
      </table>
      )}
      {selActivity && (
        <>
          <div className="scrim" onClick={() => setSelActivity(null)} />
          <aside className="drawer">
            <button className="close" onClick={() => setSelActivity(null)} aria-label="Close">×</button>
            <p className="muted">{selActivity.network === "mainnet" ? "Live · Real money" : "Test · Practice money"}</p>
            <h2>{selActivity.title}</h2>
            {selActivity.amountText && <div className="drawer-amount num">{selActivity.amountText}</div>}
            <dl className="kv">
              {selActivity.receiver && <><dt>Receiver</dt><dd>{selActivity.receiver.startsWith("G") && selActivity.receiver.length > 20 ? short(selActivity.receiver) : selActivity.receiver}</dd></>}
              {selActivity.sender && <><dt>Sender</dt><dd className="mono">{short(selActivity.sender)}</dd></>}
              {selActivity.amountText && <><dt>Amount</dt><dd className="num">{selActivity.amountText}</dd></>}
              {selActivity.detail && <><dt>Detail</dt><dd>{selActivity.detail}</dd></>}
              <dt>When</dt><dd className="num">{when(selActivity.at)}</dd>
              <dt>Status</dt><dd>{label[selActivity.status] || selActivity.status}</dd>
              {selActivity.txHash && <><dt>Transaction</dt><dd><span className="mono">{short(selActivity.txHash)}</span><button className="copy-btn" onClick={() => copy(selActivity.txHash)}>{copied === selActivity.txHash ? "Copied" : "Copy"}</button></dd></>}
            </dl>
            {selActivity.txHash && (
              <a className="btn wide" target="_blank" rel="noreferrer"
                href={`https://stellar.expert/explorer/${selActivity.network === "mainnet" ? "public" : "testnet"}/tx/${selActivity.txHash}`}>
                View on Stellar explorer
              </a>
            )}
          </aside>
        </>
      )}
      {sel && (
        <>
          <div className="scrim" onClick={() => setSel(null)} />
          <aside className="drawer">
            <button className="close" onClick={() => setSel(null)} aria-label="Close">×</button>
            <p className="muted">Send to {sel.contact.startsWith("G") ? short(sel.contact) : sel.contact}</p>
            <div className="drawer-amount num">{money(Number(sel.amount))} <small>{String(sel.asset).replace(/ \(.*\)$/, "")}</small></div>
            <span className={`badge b-${sel.status}`}>{label[sel.status] || sel.status}</span>
            <dl className="kv">
              <dt>{sel.contact.includes("@") ? "Receiver email" : "Receiver"}</dt><dd>{sel.contact.startsWith("G") && sel.contact.length > 20 ? short(sel.contact) : sel.contact}</dd>
              {sel.sender && <><dt>Sender wallet</dt><dd className="mono">{short(sel.sender)}</dd></>}
              <dt>Amount</dt><dd className="num">{money(Number(sel.amount))} {String(sel.asset).replace(/ \(.*\)$/, "")}</dd>
              <dt>Status</dt><dd>{label[sel.status] || sel.status}</dd>
              <dt>Route</dt><dd>{sel.route === "direct" ? "Direct payment" : "Claimable balance"}</dd>
              <dt>Note</dt><dd>{sel.note || "No note"}</dd>
              <dt>Sent</dt><dd className="num">{when(sel.createdAt)}</dd>
              <dt>Expires</dt><dd className="num">{when(sel.expiresAt)}</dd>
              <dt>Email</dt><dd>{sel.emailStatus === "sent" ? `Claim email sent${sel.emailFallback ? " through SendPulse fallback" : sel.emailProvider ? ` through ${sel.emailProvider === "sendpulse" ? "SendPulse" : "Resend"}` : ""}${sel.emailSentAt ? ` at ${when(sel.emailSentAt)}` : ""}${sel.reminderAt ? `, reminder ${when(sel.reminderAt)}` : ""}` : sel.emailStatus === "limit" ? "Email limit reached today on both senders. Copy a fresh claim link below and send it to the receiver yourself" : sel.emailStatus === "failed" ? sel.emailError || "Claim email failed, share the link yourself" : sel.emailStatus === "not-configured" ? "Email not set up, share the link yourself" : "No claim email needed"}</dd>
              <dt>Send tx</dt><dd><span className="mono">{short(sel.createTx || "")}</span><button className="copy-btn" onClick={() => copy(sel.createTx)}>{copied === sel.createTx ? "Copied" : "Copy"}</button></dd>
              {sel.claimTx && <><dt>{sel.status === "returned" ? "Return tx" : "Claim tx"}</dt><dd><span className="mono">{short(sel.claimTx)}</span><button className="copy-btn" onClick={() => copy(sel.claimTx)}>{copied === sel.claimTx ? "Copied" : "Copy"}</button></dd></>}
            </dl>
            <h3>Timeline</h3>
            <ul className="timeline">
              <li className="done"><b>Sent on Stellar</b><span className="num">{when(sel.createdAt)}</span></li>
              {sel.route !== "direct" && <li className={sel.status !== "waiting" ? "done" : ""}><b>{sel.status === "waiting" ? "Waiting for receiver to claim" : "Receiver account made ready"}</b><span>Account and trustline set up at claim</span></li>}
              <li className={sel.status !== "waiting" ? "done" : ""}><b>{sel.status === "returned" ? "Returned to sender" : sel.status === "waiting" ? "Lands, or returns after expiry" : "Money landed"}</b><span>{sel.status === "waiting" ? `Returns ${when(sel.expiresAt)} if unclaimed` : "Proof hash above"}</span></li>
            </ul>
            {sel.status === "waiting" && (
              <div className="claim-panel">
                <h3>{sel.emailStatus === "limit" ? "Email limit reached" : "Wrong email or need to stop it?"}</h3>
                <p className="muted">{sel.emailStatus === "limit" ? "We could not email the receiver today. Sign once to create a fresh claim link, then copy it and send it to them yourself. Creating it kills the old link." : "Before claim, the sender can fix the receiver email, resend a fresh link, or cancel and get the money back. Every change kills the old link and is written to the audit log. Sign with the sender wallet to prove it is you."}</p>
                <label>New receiver email</label>
                <input className="input" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="correct@example.com" />
                <div className="row">
                  <button type="button" className="btn-ghost" onClick={() => senderAction("edit-email")} disabled={acting !== "" || !editEmail.includes("@")}>{acting === "edit-email" ? "Signing..." : "Fix email and resend"}</button>
                  <button type="button" className="btn-ghost" onClick={() => senderAction("resend")} disabled={acting !== ""}>{acting === "resend" ? "Signing..." : sel.emailStatus === "limit" ? "Create link to copy" : "Resend fresh link"}</button>
                </div>
                <button type="button" className="btn wide" onClick={() => senderAction("cancel")} disabled={acting !== ""}>{acting === "cancel" ? "Cancelling..." : "Cancel send, money back to me"}</button>
                {actionNote && <p className="note-box">{actionNote}</p>}
                {freshClaimLink && <div className="row"><button type="button" className="btn-ghost" onClick={() => copy(freshClaimLink)}>{copied === freshClaimLink ? "Claim link copied" : "Copy claim link"}</button>{typeof navigator !== "undefined" && "share" in navigator && <button type="button" className="btn-ghost" onClick={() => navigator.share({ title: "Money waiting for you", text: "Open this private link to claim your money.", url: freshClaimLink }).catch(() => {})}>Share claim link</button>}</div>}
                {sel.audit && <><h3>Audit</h3><ul className="timeline">{JSON.parse(sel.audit).map((row: any, i: number) => <li key={i} className="done"><b>{row.action}</b><span className="num">{when(row.at)}</span></li>)}</ul></>}
              </div>
            )}
            {sel.status === "waiting" && sel.balanceId && Date.now() >= new Date(sel.expiresAt).getTime() && (
              <>
                <button type="button" className="btn wide" onClick={returnMoney} disabled={returning}>
                  {returning ? "Waiting for wallet signature..." : "Sign and return money"}
                </button>
                {returnError && <p className="err">{returnError}</p>}
              </>
            )}
          </aside>
        </>
      )}
    </>
  );
}
