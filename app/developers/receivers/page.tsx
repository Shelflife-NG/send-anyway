"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { short } from "../../dashboard/data";
import { formatReceiptAmount } from "../../../lib/receipt-presentation.mjs";
import { useMode, useWallet } from "../../wallet";
import { ensureOwnerToken, cachedOwnerToken } from "../../owner-session";

export default function ReceiversPage() {
  const {wallet,kind}=useWallet();const {mode}=useMode();
  const [rows,setRows]=useState<any[]>([]),[state,setState]=useState("loading"),[next,setNext]=useState<number|null>(null);
  const version=useRef(0);
  const load=useCallback(async(offset=0,approve=false)=>{
    const current=++version.current;
    if(!wallet){setRows([]);setState("disconnected");return;}
    setState("loading");
    try{
      const token=approve?await ensureOwnerToken(wallet,kind,mode):cachedOwnerToken(wallet);
      if(!token){if(current===version.current)setState("locked");return;}
      const res=await fetch("/api/receivers?network="+(mode==="live"?"mainnet":"testnet")+"&offset="+offset,{headers:{"x-anyway-owner-token":token},cache:"no-store"});
      if(current!==version.current)return;
      if(res.status===401){setState("locked");return;}
      if(!res.ok)throw Error("Could not load");
      const result=await res.json();if(current!==version.current)return;
      setRows(old=>offset?Array.from(new Map([...old,...result.receivers].map(r=>[r.key,r])).values()):result.receivers);
      setNext(result.nextOffset);setState("ready");
    }catch{if(current===version.current)setState("error");}
  },[wallet,kind,mode]);
  useEffect(()=>{setRows([]);setNext(null);void load();return()=>{version.current++;};},[load]);
  return <>
    <header className="topbar"><h1>Receivers</h1><div className="top-actions"><Link href="/wallet/send" className="btn">New transfer</Link></div></header>
    {state==="disconnected"?<section className="wallet-card-box"><p>Connect your wallet to see your receivers.</p><Link href="/wallet" className="btn">Connect wallet</Link></section>:
     state==="locked"?<section className="wallet-card-box"><p>Approve in your wallet to view your receiver history.</p><button className="btn" onClick={()=>load(0,true)}>Approve in wallet</button></section>:<>
    {state==="loading"&&<div className="skeleton skeleton-row" role="status" aria-label="Loading receivers"/>}
    {state==="error"&&<p role="status">Receivers unavailable. <button className="btn-link" onClick={()=>load()}>Retry</button></p>}
    <section className="tx table-scroll">
      <table className="sends receivers-table"><thead><tr><th>Receiver</th><th>Transfers</th><th>Waiting</th><th>Last send</th><th className="r">Total by asset</th></tr></thead>
        <tbody>{rows.map(person=><tr key={person.key}><td><div className="who">{person.contact.startsWith("G")?short(person.contact):person.contact}</div></td><td className="num">{person.count}</td><td className="num">{person.waiting}</td><td className="muted num">{new Date(person.last).toLocaleDateString("en-GB",{day:"numeric",month:"short"})}</td><td className="r amt num">{Object.entries(person.totals).map(([asset,total])=><div key={asset}>{formatReceiptAmount(total)} {asset}</div>)}</td></tr>)}
        {rows.length===0&&state==="ready"&&<tr><td colSpan={5} className="empty">No receivers in this network.</td></tr>}</tbody>
      </table>
    </section>
    {next!==null&&<button type="button" className="btn-ghost list-load-more" disabled={state==="loading"} onClick={()=>load(next)}>Load more</button>}</>}
  </>;
}
