"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { validTransferAmount, validRecipient } from "@/lib/transfer-rules.mjs";
import { HelpTip } from "./help-tip";
export default function HeroPanel(){
 const router=useRouter();const [amount,setAmount]=useState(""),[asset,setAsset]=useState("USDC"),[contact,setContact]=useState("");
 function start(e:React.FormEvent){e.preventDefault();if(!validTransferAmount(amount)||!validRecipient(contact.trim(),contact.trim()))return;try{sessionStorage.setItem("anyway-transfer-draft",JSON.stringify({amount,asset,contact:contact.trim()}));}catch{}router.push("/wallet/send");}
 return <div className="hero-product"><form className="send-card product-card hero-transfer-form" onSubmit={start}><h2>Start a transfer</h2><label htmlFor="hero-amount">You send</label><div className="hero-transfer-amount"><input id="hero-amount" className="input num" inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)} required/><select className="input" aria-label="Asset" value={asset} onChange={e=>setAsset(e.target.value)}><option>USDC</option><option>XLM</option></select></div><div className="field-heading"><label htmlFor="hero-recipient">Recipient</label><HelpTip label="Who can receive">Use an email or a Stellar wallet address. If the recipient isn't ready, they can use a claim link.</HelpTip></div><input id="hero-recipient" className="input" value={contact} onChange={e=>setContact(e.target.value)} placeholder="Email or wallet address" autoComplete="off" required/><button className="btn" disabled={!validTransferAmount(amount)||!validRecipient(contact.trim(),contact.trim())}>Continue</button><p className="muted small">Review everything in your wallet before sending.</p></form></div>;
}
