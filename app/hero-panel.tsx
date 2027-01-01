"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { validTransferAmount, validRecipient } from "@/lib/transfer-rules.mjs";
import { AssetIcon } from "./asset-icon";
import { HelpTip } from "./help-tip";
export default function HeroPanel({liveEmailEnabled}: {liveEmailEnabled:boolean}){
 const router=useRouter();const [amount,setAmount]=useState(""),[asset,setAsset]=useState("USDC"),[contact,setContact]=useState("");
 function start(e:React.FormEvent){e.preventDefault();if(!validTransferAmount(amount)||!validRecipient(contact.trim(),contact.trim()))return;try{sessionStorage.setItem("anyway-transfer-draft",JSON.stringify({amount,asset,contact:contact.trim()}));}catch{}router.push("/wallet/send");}
 return <div className="hero-product"><form className="send-card product-card hero-transfer-form" onSubmit={start}><h2>Start a transfer</h2><label htmlFor="hero-amount">You send</label><div className="seg option-seg" role="group" aria-label="Asset">{["USDC","XLM"].map(code=><button key={code} type="button" className={asset===code?"on":""} aria-pressed={asset===code} onClick={()=>setAsset(code)}><AssetIcon asset={code} size={18}/>{code}</button>)}</div><div className="hero-transfer-amount focused-hero-amount"><input id="hero-amount" className="input num" inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value)} required/></div><div className="field-heading"><label htmlFor="hero-recipient">Recipient</label><HelpTip label="Who can receive">{liveEmailEnabled ? "Enter their email or Stellar wallet address." : "Use a wallet address for Live payments; email claims are available in Test mode."}</HelpTip></div><input id="hero-recipient" className="input" value={contact} onChange={e=>setContact(e.target.value)} placeholder="Email or wallet address" autoComplete="off" required/><button className="btn" disabled={!validTransferAmount(amount)||!validRecipient(contact.trim(),contact.trim())}>Continue</button></form></div>;
}
