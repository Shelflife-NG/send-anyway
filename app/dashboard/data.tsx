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

export function SendsTable({ rows }: { rows: any[] }) {
  const toast = useToast();
  const { wallet, kind, displayName } = useWallet();
  const { mode } = useMode();
  const [sel, setSel] = useState<any>(null);
  const [copied, setCopied] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [actionNote, setActionNote] = useState("");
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
    setActing(action); setActionNote("");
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
      setActionNote(action === "cancel" ? "Cancelled. Money is back in your wallet and the old claim link is dead."
        : action === "edit-email" ? `Receiver email updated. New claim link sent to ${data.send.contact}. Old link is dead. Copy new link: ${window.location.origin}${data.claimLink}`
        : `New claim link created. Old link is dead. Copy: ${window.location.origin}${data.claimLink}`);
    } catch (e: any) { setActionNote(e?.message || "Action failed."); }
    setActing("");
  }
  function copy(text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(""), 1600);
  }
  return (
    <>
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
      {sel && (
        <>
          <div className="scrim" onClick={() => setSel(null)} />
          <aside className="drawer">
            <button className="close" onClick={() => setSel(null)} aria-label="Close">×</button>
            <p className="muted">Send to {sel.contact.startsWith("G") ? short(sel.contact) : sel.contact}</p>
            <div className="drawer-amount num">{money(Number(sel.amount))} <small>{String(sel.asset).replace(/ \(.*\)$/, "")}</small></div>
            <span className={`badge b-${sel.status}`}>{label[sel.status] || sel.status}</span>
            <dl className="kv">
              <dt>Route</dt><dd>{sel.route === "direct" ? "Direct payment" : "Claimable balance"}</dd>
              <dt>Note</dt><dd>{sel.note || "No note"}</dd>
              <dt>Sent</dt><dd className="num">{when(sel.createdAt)}</dd>
              <dt>Expires</dt><dd className="num">{when(sel.expiresAt)}</dd>
              <dt>Email</dt><dd>{sel.emailStatus === "sent" ? `Claim email sent${sel.reminderAt ? `, reminder ${when(sel.reminderAt)}` : ""}` : sel.emailStatus === "failed" ? "Claim email failed, share the link yourself" : sel.emailStatus === "not-configured" ? "Email not set up, share the link yourself" : "No claim email needed"}</dd>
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
                <h3>Wrong email or need to stop it?</h3>
                <p className="muted">Before claim, the sender can fix the receiver email, resend a fresh link, or cancel and get the money back. Every change kills the old link and is written to the audit log. Sign with the sender wallet to prove it is you.</p>
                <label>New receiver email</label>
                <input className="input" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="correct@example.com" />
                <div className="row">
                  <button type="button" className="btn-ghost" onClick={() => senderAction("edit-email")} disabled={acting !== "" || !editEmail.includes("@")}>{acting === "edit-email" ? "Signing..." : "Fix email and resend"}</button>
                  <button type="button" className="btn-ghost" onClick={() => senderAction("resend")} disabled={acting !== ""}>{acting === "resend" ? "Signing..." : "Resend fresh link"}</button>
                </div>
                <button type="button" className="btn wide" onClick={() => senderAction("cancel")} disabled={acting !== ""}>{acting === "cancel" ? "Cancelling..." : "Cancel send, money back to me"}</button>
                {actionNote && <p className="note-box">{actionNote}</p>}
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
