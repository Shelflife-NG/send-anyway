"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ArrowDownLeft, ArrowsLeftRight, CheckCircle, ShieldCheck, Wallet, Code, ArrowUDownLeft, XCircle, PlusCircle, ClockCounterClockwise, X } from "@phosphor-icons/react";
import { money, short, signWithWallet, useMode, useWallet } from "../wallet";
import { localAccountActivity } from "../activity-client";
import { cachedOwnerToken } from "../owner-session";
import { FlowStatus } from "../feedback";
import { useToast } from "../toast";
import * as StellarSdk from "@stellar/stellar-sdk";
import { ClaimShareActions } from "../claim-share";
import { usableRecipient } from "../../lib/wallet-tools.mjs";
import { ReceiptActions } from "../receipt-actions";
import { useDialogFocus } from "../dialog-focus";
import { claimableDirection } from "../../lib/claimable-activity.mjs";
import { walletHistoryOperations, mergeHistory } from "../../lib/activity-history.mjs";
import { formatReceiptAmount } from "../../lib/receipt-presentation.mjs";
import { sameNetwork } from "../../lib/transfer-rules.mjs";

export { money, short };
export const label: Record<string, string> = { waiting: "Waiting for recipient", claimed: "Claimed", landed: "Delivered", returned: "Returned", cancelled: "Cancelled", expired: "Expired", failed: "Failed", unknown: "Status unavailable", done: "Confirmed" };
export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const usdcSum = (rows: any[]) => rows.filter((s) => String(s.asset).startsWith("USDC")).reduce((x, s) => x + Number(s.amount || 0), 0);
export const xlmSum = (rows: any[]) => rows.filter((s) => String(s.asset).startsWith("XLM")).reduce((x, s) => x + Number(s.amount || 0), 0);

export function useSends({enabled=true,pageSize=25,status=""}:{enabled?:boolean;pageSize?:number;status?:string}={}) {
  const {wallet}=useWallet(); const {mode}=useMode(); const network=mode==="live"?"mainnet":"testnet";
  const scope=wallet+":"+network+":"+status;
  const [data,setData]=useState<{scope:string;sends:any[];webhooks:any[];issuer:string;emailConfigured:boolean;state:"loading"|"ready"|"error";nextCursor:string|null}>({scope:"",sends:[],webhooks:[],issuer:"",emailConfigured:false,state:"loading",nextCursor:null});
  const version=useRef(0);
  const pending=useRef(false);
  async function load(append=false) {
    if(!enabled||pending.current&&append)return;
    if(append&&(!data.nextCursor||data.scope!==scope))return;
    const request=++version.current;pending.current=true;
    if(!wallet){setData({scope,sends:[],webhooks:[],issuer:"",emailConfigured:false,state:"ready",nextCursor:null});pending.current=false;return;}
    setData(prev=>prev.scope===scope?{...prev,state:"loading"}:{scope,sends:[],webhooks:[],issuer:"",emailConfigured:false,state:"loading",nextCursor:null});
    try{
      const token=cachedOwnerToken(wallet);
      const q=new URLSearchParams({sender:wallet,network,limit:String(pageSize)});
      if(status)q.set("status",status);
      if(append&&data.nextCursor)q.set("cursor",data.nextCursor);
      const res=await fetch("/api/sends?"+q,{headers:token?{"x-anyway-owner-token":token}:{},cache:"no-store"});
      if(!res.ok)throw Error("Unable to load transfers");
      const result=await res.json();const sends=(result.sends||[]).filter((row:any)=>sameNetwork(row,network));
      if(request===version.current)setData(prev=>{
        const merged=prev.scope===scope&&(append||!status)?mergeHistory(prev.sends,sends):sends;
        const unique=Array.from(new Map(merged.map((row:any)=>[row.id,row])).values()).sort((a:any,b:any)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id)));
        const hooks=Array.from(new Map([...(append&&prev.scope===scope?prev.webhooks:[]),...(result.webhooks||[])].map((row:any)=>[row.id,row])).values());
        return {scope,sends:unique,webhooks:hooks,issuer:result.issuer||"",emailConfigured:Boolean(result.emailConfigured),state:"ready",nextCursor:!append&&!status&&prev.scope===scope&&prev.sends.length>pageSize?prev.nextCursor:result.nextCursor||null};
      });
    }catch{if(request===version.current)setData(prev=>({...prev,scope,state:"error"}));}
    finally{if(request===version.current)pending.current=false;}
  }
  useEffect(()=>{if(enabled)load();return()=>{version.current++;pending.current=false;};},[wallet,network,enabled,pageSize,status]);
  return {sends:data.scope===scope?data.sends:[],webhooks:data.scope===scope?data.webhooks:[],issuer:data.scope===scope?data.issuer:"",emailConfigured:data.scope===scope&&data.emailConfigured,state:data.scope===scope?data.state:"loading",refresh:()=>load(),loadMore:()=>load(true),hasMore:data.scope===scope&&!!data.nextCursor};
}

export type ActivityItem = {
  id: string; kind: string; title: string; detail: string;
  amountText: string; status: string; at: string; txHash: string;
  network: string; send?: any; sender?: string; receiver?: string; sendId?: string;
};

const assetCode = (op: any, prefix = "") =>
  op[`${prefix}asset_type`] === "native" ? "XLM" : op[`${prefix}asset_code`] || "XLM";

// Everything that happened in the app, in one list: Anyway sends, recorded
// app actions (swap, claim, ready, cash out, developers, wallet), and the
// wallet's own Stellar history from Horizon, so swaps and receives from
// before activity recording existed still show. Deduped by transaction.
export function useActivity(sends:any[],enabled=true) {
  const {wallet}=useWallet();const {mode}=useMode();const live=mode==="live";
  const [recorded,setRecorded]=useState<any[]>([]);const [chain,setChain]=useState<any[]>([]);
  const [loadedScope,setLoadedScope]=useState("");
  const [activityState,setActivityState]=useState<"loading"|"ready"|"error">("loading");
  const scopeRef=useRef("");
  const [localCursor,setLocalCursor]=useState<string|null>(null);
  const [chainCursor,setChainCursor]=useState<string|null>(null);
  const requestVersion=useRef(0);const pending=useRef(false);
  const scope=wallet+":"+mode;
  async function load(append=false) {
    if(!enabled||pending.current&&append)return;
    const request=++requestVersion.current;pending.current=true;
    if(!wallet){scopeRef.current=scope;setRecorded([]);setChain([]);setLoadedScope(scope);setActivityState("ready");pending.current=false;return;}
    const sameScope=scopeRef.current===scope;
    if(!sameScope){setRecorded([]);setChain([]);setLocalCursor(null);setChainCursor(null);}
    setActivityState("loading");
    const network=live?"mainnet":"testnet";
    const horizon=new StellarSdk.Horizon.Server(live?"https://horizon.stellar.org":"https://horizon-testnet.stellar.org");
    const q=new URLSearchParams({wallet,network,limit:"15"});if(append&&localCursor)q.set("cursor",localCursor);
    const token=cachedOwnerToken(wallet);
    let ops=horizon.operations().forAccount(wallet).limit(15).order("desc");
    if(append&&chainCursor)ops=ops.cursor(chainCursor);
    const [local,stellar]=await Promise.allSettled([
      append&&!localCursor?Promise.resolve(null):fetch("/api/activity?"+q,{cache:"no-store",headers:token?{"x-anyway-owner-token":token}:{}}).then(r=>{if(!r.ok)throw Error();return r.json();}),
      append&&!chainCursor?Promise.resolve(null):ops.call(),
    ]);
    if(request!==requestVersion.current)return;
    if(local.status==="fulfilled"&&local.value){const records=local.value.activity||[];setRecorded(prev=>mergeHistory(sameScope?prev:[],[...records,...localAccountActivity(wallet,network)]));if(append||!sameScope||!localCursor)setLocalCursor(local.value.nextCursor||null);}
    else if(!sameScope){setRecorded(localAccountActivity(wallet,network));setLocalCursor(null);}
    if(stellar.status==="fulfilled"&&stellar.value){const records=(stellar.value as any).records||[];setChain(prev=>mergeHistory(sameScope?prev:[],records));if(append||!sameScope||!chainCursor)setChainCursor(records.length===15?records.at(-1)?.paging_token||null:null);}
    else if(!sameScope){setChain([]);setChainCursor(null);}
    scopeRef.current=scope;setLoadedScope(scope);setActivityState(local.status==="fulfilled"&&(stellar.status==="fulfilled"||(stellar.reason as any)?.response?.status===404)?"ready":"error");pending.current=false;
  }
  useEffect(()=>{if(enabled)load();return()=>{requestVersion.current++;pending.current=false;};},[wallet,live,enabled]);

  const items: ActivityItem[] = [];
  const seenTx = new Set<string>();
  const seenSend = new Set<string>();
  const seenAccountTx = new Set<string>();
  const setupRefunds = new Map<string, any>();
  const accountActivity: ActivityItem[] = [];
  const network = live ? "mainnet" : "testnet";

  for (const send of sends) {
    if (!wallet || !sameNetwork(send, network) || (send.sender !== wallet && send.destination !== wallet)) continue;
    seenSend.add(send.id);
    const mine = send.sender === wallet;
    items.push({
      id: `send-${send.id}`, kind: mine ? "send" : "receive",
      title: ["cancelled","returned"].includes(send.status) ? (mine ? "Funds returned" : "Transfer cancelled") : send.status==="waiting" ? (mine?"Waiting transfer":"Incoming claimable transfer") : mine ? "Sent" : "Received",
      detail: `${send.contact?.startsWith("G") && send.contact.length > 20 ? short(send.contact) : send.contact || ""} · ${label[send.status] || send.status}`,
      amountText: `${mine ? (["returned","cancelled"].includes(send.status)?"":"-") : ["waiting","returned","cancelled"].includes(send.status)?"":"+"}${formatReceiptAmount(send.amount)} ${String(send.asset).replace(/ \(.*\)$/, "")}`,
      status: send.status==="waiting"&&new Date(send.expiresAt).getTime()<=Date.now()?"expired":send.status, at: send.createdAt, txHash: send.createTx || "",
      network: send.network || network, send, sender: send.sender || "", receiver: send.contact || send.destination || "",
    });
    if (send.createTx) seenTx.add(send.createTx);
    if (send.claimTx) { seenTx.add(send.claimTx); if(mine && send.status==="claimed" && send.activationDeposit && Number(send.activationRefund)>0) setupRefunds.set(send.claimTx,send); }
  }

  for (const row of loadedScope === scope ? recorded : []) {
    if (!sameNetwork(row, network)) continue;
    const isAccount = !row.txHash || ["developer", "wallet", "security", "ready", "cashout"].includes(row.kind);
    if (!isAccount && ((row.sendId && seenSend.has(row.sendId)) || (row.txHash && seenTx.has(row.txHash)))) continue;
    if (row.kind === "cashout" && !row.txHash) continue;
    (isAccount ? accountActivity : items).push({
      id: `act-${row.id}`, kind: row.kind, title: String(row.title || "").replace("Practice dollars added","Test USDC added"),
      detail: String(row.detail || "").replace(/ through (SendPulse|Resend)( fallback)?/gi, "").replace(/Email limit reached[^.]*\./gi, "We could not email the receiver."),
      amountText: row.amount ? `${["receive","claim","test-funds","return"].includes(row.kind)?"+":row.kind==="send"?"-":""}${formatReceiptAmount(row.amount)} ${row.asset}`.trim() : "",
      status: row.status || "done", at: row.createdAt, txHash: row.txHash || "",
      network: row.network || network, sendId: row.sendId || "",
    });
    if (row.txHash) (isAccount?seenAccountTx:seenTx).add(row.txHash);
    if (row.sendId && !isAccount) seenSend.add(row.sendId);
  }

  for (const op of walletHistoryOperations(loadedScope === scope ? chain : [],wallet)) {
    const hash = op.transaction_hash || "";
    const refund=setupRefunds.get(hash);
    if(refund && op.type==="payment" && op.to===wallet && op.asset_type==="native" && formatReceiptAmount(op.amount)===formatReceiptAmount(refund.activationRefund)){
      items.push({id:`op-${op.id}`,kind:"return",title:"Setup refund",detail:"Unused XLM returned",amountText:`+${formatReceiptAmount(op.amount)} XLM`,status:"done",at:op.created_at,network,txHash:hash,sendId:refund.id});
      continue;
    }
    if (hash && seenTx.has(hash)) continue;
    const at = op.created_at;
    const base = { id: `op-${op.id}`, status: "done", at, txHash: hash, network };
    if (op.type === "path_payment_strict_send" || op.type === "path_payment_strict_receive") {
      items.push({ ...base, kind: "swap", title: "Swapped",
        detail: `${formatReceiptAmount(op.source_amount)} ${assetCode(op, "source_")} to ${formatReceiptAmount(op.amount)} ${assetCode(op)}`,
        amountText: `+${formatReceiptAmount(op.amount)} ${assetCode(op)}` });
    } else if (op.type === "payment") {
      if(op.from!==wallet&&op.to!==wallet)continue;
      if(op.from===wallet&&op.to===wallet){items.push({...base,kind:"send",title:"Self transfer",detail:"Same wallet",sender:wallet,receiver:wallet,amountText:`${formatReceiptAmount(op.amount)} ${assetCode(op)}`});continue;}
      const incoming = op.to === wallet;
      items.push({ ...base, kind: incoming ? "receive" : "send", title: incoming ? "Received" : "Sent",
        detail: short(incoming ? op.from : op.to), sender: op.from || "", receiver: op.to || "",
        amountText: `${incoming ? "+" : "-"}${formatReceiptAmount(op.amount)} ${assetCode(op)}` });
    } else if (op.type === "create_claimable_balance") {
      const direction=claimableDirection(op,wallet);
      if(!direction)continue;
      const asset=op.asset==="native"?"XLM":String(op.asset||"").split(":")[0]||"Asset";
      items.push({...base,kind:direction.kind,title:direction.title,detail:direction.kind==="receive"?"Claim required before funds enter your balance":"Funds reserved until claimed or returned",amountText:`${direction.sign}${formatReceiptAmount(op.amount)} ${asset}`,status:"unknown",sender:op.source_account,receiver:direction.recipient});
    } else if (op.type === "claim_claimable_balance") {
      items.push({ ...base, kind: "claim", title: "Claimed", detail: "Claimable balance claimed into this wallet", amountText: "" });
    } else if (op.type === "change_trust") {
      if(hash&&seenAccountTx.has(hash))continue;
      const removed = Number(op.limit) === 0;
      accountActivity.push({ ...base, kind: "ready",
        title: removed ? "Removed dollar setup" : "Made ready to receive dollars",
        detail: `${assetCode(op)} trustline ${removed ? "removed" : "added"}`, amountText: "" });
    } else if (op.type === "create_account" && (op.account === wallet || op.funder === wallet)) {
      const incoming=op.account===wallet;
      items.push({ ...base, kind: incoming?"receive":"send", title: incoming?"Wallet funded":"Sent",
        detail: short(incoming?op.funder:op.account),sender:op.funder,receiver:op.account,
        amountText: `${incoming?"+":"-"}${formatReceiptAmount(op.starting_balance)} XLM` });
    } else {
      continue;
    }
  }

  items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  accountActivity.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { activity: items, accountActivity, activityState: loadedScope === scope ? activityState : "loading", refreshActivity:()=>load(),loadMore:()=>load(true),hasMore:loadedScope===scope&&Boolean(localCursor||chainCursor) };
}

export function ActivityIcon({kind}:{kind:string}) {
  const icons: Record<string, typeof ArrowUpRight> = {send:ArrowUpRight,receive:ArrowDownLeft,swap:ArrowsLeftRight,claim:CheckCircle,ready:Wallet,security:ShieldCheck,wallet:Wallet,developer:Code,return:ArrowUDownLeft,cancel:XCircle,"test-funds":PlusCircle};
  const Icon=icons[kind]||ClockCounterClockwise;
  return <Icon size={20} weight="bold" aria-hidden="true"/>;
}
export function SendsTable({ rows, activity, initialSelection, state = "ready", onRefresh, onRepeat }: { rows: any[]; activity?: ActivityItem[]; initialSelection?: string | null; state?: string; onRefresh?: () => void; onRepeat?: (send:any)=>void }) {
  const toast = useToast();
  const { wallet, kind, displayName } = useWallet();
  const { mode } = useMode();
  const [sel, setSel] = useState<any>(null);
  const [selActivity, setSelActivity] = useState<ActivityItem | null>(null);
  const [copied, setCopied] = useState("");
  const [returning, setReturning] = useState(false);
  const [approvalMessage, setApprovalMessage] = useState("");
  const [returnError, setReturnError] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [freshClaimLink, setFreshClaimLink] = useState("");
  const [acting, setActing] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const closeDetails = () => { if (!acting && !returning) { setSel(null); setSelActivity(null); setConfirmCancel(false); setActionNote(""); setEditEmail(""); setFreshClaimLink(""); } };
  const dialog = useDialogFocus(Boolean(sel || selActivity), closeDetails, Boolean(acting || returning));
  useEffect(() => { setSel(null); setSelActivity(null); }, [mode, wallet]);
  const detailsOpen=Boolean(sel||selActivity);
  useEffect(()=>{if(!detailsOpen)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{document.body.style.overflow=old;};},[detailsOpen]);
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current && initialSelection) {
      const found = activity?.find(item => item.id === initialSelection);
      if (found) { opened.current = true; found.send ? setSel(found.send) : setSelActivity(found); }
    }
  }, [activity, initialSelection]);
  async function returnMoney() {
    if (!sel?.balanceId) return;
    if (!wallet || sel.sender !== wallet) {
      setReturnError("Connect the wallet that sent this money to sign the return.");
      return;
    }
    setReturning(true); setApprovalMessage("Preparing return…");
    setReturnError("");
    try {
      const live = sel.network === "mainnet";
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const account = await horizon.loadAccount(wallet);
      const builder = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: sel.balanceId }));
      if(sel.activationDeposit){
        if(!sel.activationBalanceId)throw Error("Activation deposit is being reconciled. Check again before returning.");
        builder.addOperation(StellarSdk.Operation.claimClaimableBalance({balanceId:sel.activationBalanceId}));
      }
      const tx=builder.setTimeout(180).build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, live ? "live" : "test", (next) => { if (next === "waiting") setApprovalMessage(`Approve in ${displayName}, then return here.`); if (next === "returned") setApprovalMessage("Checking wallet approval…"); if (next === "approved") setApprovalMessage("Processing…"); });
      const result: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      const saved = await fetch(`/api/sends/${sel.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "returned", claimTx: result.hash, send: sel }),
      }).then((res) => res.json());
      if (saved.error) throw new Error(saved.error);
      setSel(saved.send); onRefresh?.();
    } catch (e: any) {
      setReturnError(e?.message || "Return failed. Check your wallet network and try again.");
    }
    setReturning(false);
  }
  async function senderAction(action: string) {
    if (!wallet || sel.sender !== wallet) { setActionNote("Connect the wallet that sent this money first."); return; }
    setActing(action); setApprovalMessage("Preparing claim link…"); setActionNote(""); setFreshClaimLink("");
    try {
      const live = sel.network === "mainnet";
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const account = await horizon.loadAccount(wallet);
      const actionValue=action==="edit-email"?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`edit-email:${sel.id}:${editEmail.trim()}`)))).map(b=>b.toString(16).padStart(2,"0")).join(""):`${action}:${sel.id}`;
      const proof = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.manageData({ name: "sa-action", value: actionValue }))
        .setTimeout(180).build();
      const proofXdr = await signWithWallet(kind, proof.toXDR(), passphrase, wallet, live ? "live" : "test", (next) => { if (next === "waiting") setApprovalMessage(`Approve in ${displayName}, then return here.`); if (next === "returned") setApprovalMessage("Checking wallet approval…"); if (next === "approved") setApprovalMessage("Processing…"); });
      const data = await fetch(`/api/sends/${sel.id}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, email: editEmail, proofXdr }),
      }).then((res) => res.json());
      if (data.error) throw new Error(data.error);
      setSel(data.send); onRefresh?.();
      if (data.claimLink) setFreshClaimLink(`${window.location.origin}${data.claimLink}`);
      setActionNote(action === "cancel" ? "Cancelled. Funds returned to your wallet."
        : data.send.emailStatus === "sent" ? `Sent. Fresh claim email sent to ${data.send.contact}. The previous link no longer works.`
        : `Email not delivered. Copy the new claim link below to share it yourself. The previous link no longer works.`);
    } catch (e: any) { setActionNote(e?.message || "Action failed."); }
    setActing(""); setConfirmCancel(false);
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); } catch { toast("Could not copy.", "err"); return; }
    setCopied(text);
    setTimeout(() => setCopied(""), 1600);
  }
  return (
    <>
      {state === "loading" && <div className="skeleton skeleton-row" role="status" aria-label="Loading activity" />}
      {state === "error" && <p className="muted" role="status">Some activity may be unavailable. {onRefresh && <button className="btn-link" onClick={onRefresh}>Retry</button>}</p>}
      {activity ? (
        <div className="activity-list">
          {activity.length === 0 && state === "ready" && <p className="wallet-empty">No activity to show.</p>}
          {activity.map((item) => (
            <button type="button" key={item.id} className="wallet-activity-row activity-row"
              onClick={() => item.send ? setSel(item.send) : setSelActivity(item)}>
              <span aria-hidden="true"><ActivityIcon kind={item.kind}/></span>
              <div>
                <b>{item.title}</b>
                <small>{item.detail ? `${item.detail} · ` : ""}{when(item.at)}</small>
              </div>
              {item.amountText && <strong className="num">{item.amountText}</strong>}
            </button>
          ))}
        </div>
      ) : (
      <div className="table-scroll"><table className="sends">
        <thead><tr><th>Date</th><th>Receiver</th><th>Status</th><th>Route</th><th className="r">Amount</th></tr></thead>
        <tbody>
          {rows.map((send) => (
            <tr key={send.id} tabIndex={0} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(send); } }} onClick={() => setSel(send)} aria-label={"Open transfer to " + send.contact}>
              <td className="num muted">{day(send.createdAt)}</td>
              <td><div className="who">{send.contact.startsWith("G") && send.contact.length > 20 ? short(send.contact) : send.contact}</div>{send.note && <div className="sub">{send.note}</div>}</td>
              <td><span className={`badge b-${send.status}`}>{label[send.status] || send.status}</span></td>
              <td className="muted">{send.route === "direct" ? "Direct" : "Claim link"}</td>
              <td className="r amt num">{formatReceiptAmount(send.amount)} <span className="sub">{String(send.asset).replace(/ \(.*\)$/, "")}</span></td>
            </tr>
          ))}
          {rows.length === 0 && state === "ready" && <tr><td colSpan={5} className="empty">Nothing here yet.</td></tr>}
        </tbody>
      </table></div>
      )}
      {selActivity && (
        <>
          <div className="scrim" onClick={closeDetails} />
          <aside ref={dialog as any} className="drawer" role="dialog" aria-modal="true" aria-label="Transaction details" tabIndex={-1}>
            <button className="close" onClick={closeDetails} aria-label="Close"><X size={20}/></button>
            <p className="muted">{selActivity.network === "mainnet" ? "Stellar mainnet" : "Stellar testnet"}</p>
            <h2>{selActivity.title}</h2>
            {selActivity.amountText && <div className="drawer-amount num">{selActivity.amountText}</div>}
            <dl className="kv">
              {selActivity.receiver && <><dt>Receiver</dt><dd>{selActivity.receiver.startsWith("G") && selActivity.receiver.length > 20 ? short(selActivity.receiver) : selActivity.receiver}</dd></>}
              {selActivity.sender && <><dt>Sender</dt><dd className="mono">{short(selActivity.sender)}</dd></>}
              {selActivity.detail && <><dt>Detail</dt><dd>{selActivity.detail}</dd></>}
              <dt>When</dt><dd className="num">{when(selActivity.at)}</dd>
              <dt>Status</dt><dd>{label[selActivity.status] || selActivity.status}</dd>
              {selActivity.txHash && <><dt>Transaction</dt><dd><span className="mono">{short(selActivity.txHash)}</span><button className="copy-btn" onClick={() => copy(selActivity.txHash)}>{copied === selActivity.txHash ? "Copied" : "Copy"}</button></dd></>}
            </dl>
            {(selActivity.sendId || selActivity.txHash) && <ReceiptActions id={selActivity.sendId || `tx-${selActivity.txHash}${selActivity.network === "mainnet" ? "?n=mainnet" : ""}`} />}
            {selActivity.txHash && (
              <a className="btn-ghost wide" target="_blank" rel="noreferrer"
                href={`https://stellar.expert/explorer/${selActivity.network === "mainnet" ? "public" : "testnet"}/tx/${selActivity.txHash}`}>
                View on Stellar explorer
              </a>
            )}
          </aside>
        </>
      )}
      {sel && (
        <>
          <div className="scrim" onClick={closeDetails} />
          <aside ref={dialog as any} className="drawer" role="dialog" aria-modal="true" aria-label="Transaction details" tabIndex={-1}>
            <button className="close" onClick={closeDetails} aria-label="Close" disabled={Boolean(acting || returning)}><X size={20}/></button>
            <h2>Transfer details</h2>
            <div className="drawer-amount num">{formatReceiptAmount(sel.amount)} <small>{String(sel.asset).replace(/ \(.*\)$/, "")}</small></div>
            <span className={`badge b-${sel.status}`}>{label[sel.status] || sel.status}</span>
            {acting || returning ? <FlowStatus stage="waiting" message={approvalMessage} exclusive /> : <>
            <dl className="kv">
              <dt>{sel.contact.includes("@") ? "Receiver email" : "Receiver"}</dt><dd>{sel.contact.startsWith("G") && sel.contact.length > 20 ? short(sel.contact) : sel.contact}</dd>
              {sel.sender && <><dt>Sender wallet</dt><dd className="mono">{short(sel.sender)}</dd></>}
              <dt>Network</dt><dd>{sel.network==="mainnet"?"Stellar mainnet":"Stellar testnet"}</dd>
              <dt>Sent</dt><dd className="num">{when(sel.createdAt)}</dd>
              {sel.route === "claimable" && sel.status==="waiting" && sel.expiresAt && <><dt>Claim before</dt><dd className="num">{when(sel.expiresAt)}</dd></>}
              {sel.contact.includes("@")&&<><dt>Email delivery</dt><dd>{sel.emailStatus==="sent"?"Sent":["failed","limit","not-configured"].includes(sel.emailStatus)?"Not delivered":"Not confirmed"}</dd></>}
              <dt>Send tx</dt><dd><span className="mono">{short(sel.createTx || "")}</span><button className="copy-btn" onClick={() => copy(sel.createTx)}>{copied === sel.createTx ? "Copied" : "Copy"}</button></dd>
              {sel.activationDeposit&&<><dt>Setup allowance</dt><dd>{sel.activationDeposit} XLM</dd></>}
              {sel.activationUsed!==undefined&&<><dt>Wallet reserve used</dt><dd>{sel.activationUsed} XLM</dd></>}
              {sel.activationRefund!==undefined&&<><dt>Refund to sender</dt><dd>{sel.activationRefund} XLM</dd></>}
              {sel.claimSettlementFee!==undefined&&<><dt>Claim network fee</dt><dd>{sel.claimSettlementFee} XLM</dd></>}
              {sel.claimTx && <><dt>{sel.status === "returned" ? "Return tx" : sel.status==="waiting" ? "Settlement tx (unconfirmed)" : "Claim tx"}</dt><dd><span className="mono">{short(sel.claimTx)}</span><button className="copy-btn" onClick={() => copy(sel.claimTx)}>{copied === sel.claimTx ? "Copied" : "Copy"}</button></dd></>}
            </dl>
            {sel.status === "waiting" && sel.sender===wallet && sel.route==="claimable" && (sel.contact.includes("@")&&new Date(sel.expiresAt).getTime()>Date.now()) && (
              <div className="claim-panel transfer-manage">
                <h3>Manage transfer</h3>
                {sel.contact.includes("@")&&new Date(sel.expiresAt).getTime()>Date.now()&&<>
                  {["failed","limit","not-configured"].includes(sel.emailStatus)&&<p className="muted">Email was not delivered. Your payment is still waiting to be claimed.</p>}
                  <button type="button" className="btn-ghost wide" onClick={()=>senderAction("resend")} disabled={!!acting}>{acting==="resend"?"Preparing link…":"Resend claim link"}</button>
                  <p className="muted small">The recipient is fixed. Unclaimed funds can be returned after the claim window expires.</p>
                </>}
                {actionNote&&<p role="status" className="note-box">{actionNote}</p>}
                {freshClaimLink&&<ClaimShareActions link={freshClaimLink} email={sel.contact} amount={sel.amount} asset={sel.asset}/>}
              </div>
            )}
            {sel.status === "waiting" && sel.sender===wallet && sel.balanceId && Date.now() >= new Date(sel.expiresAt).getTime() && (
              <>
                <button type="button" className="btn wide" onClick={returnMoney} disabled={returning}>
                  {returning ? "Waiting for wallet signature..." : "Sign and return money"}
                </button>
                {returnError && <p className="err">{returnError}</p>}
              </>
            )}
            {sel.status==="waiting"&&sel.sender!==wallet&&sel.destination===wallet&&<a className="btn wide" href="/wallet/receive">View incoming payment</a>}
            <ReceiptActions id={sel.id} />
            {onRepeat&&sel.sender===wallet&&usableRecipient(sel.contact)&&sel.contact.includes("@")&&["XLM","USDC"].includes(sel.asset)&&["landed","claimed","returned","cancelled"].includes(sel.status)&&<button type="button" className="btn-ghost wide" disabled={Boolean(acting||returning)} onClick={()=>{onRepeat(sel);closeDetails();}}>Send again</button>}
            </>}
          </aside>
        </>
      )}
    </>
  );
}

