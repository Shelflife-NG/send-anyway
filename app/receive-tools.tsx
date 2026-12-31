"use client";
import {useEffect,useState} from "react";
import QRCode from "qrcode";
import {paymentRequest} from "../lib/wallet-tools.mjs";
import {validTransferAmount} from "../lib/transfer-rules.mjs";
import {useToast} from "./toast";
export function ReceiveTools({wallet,network}:{wallet:string;network:string}){
 const [asset,setAsset]=useState("USDC"),[amount,setAmount]=useState(""),[qr,setQr]=useState<{url:string;image:string}|null>(null);const toast=useToast();
 const url=typeof window!=="undefined"&&validTransferAmount(amount)?paymentRequest(location.origin,wallet,network,asset,amount):"";
 useEffect(()=>{let active=true;setQr(null);if(url)QRCode.toDataURL(url,{width:220,margin:2}).then(image=>{if(active)setQr({url,image});}).catch(()=>{});return()=>{active=false;};},[url]);
 async function share(value:string){try{if(navigator.share){try{await navigator.share({title:"Anyway",text:value});return;}catch(e:any){if(e.name==="AbortError")return;}}await navigator.clipboard.writeText(value);toast("Copied.","ok");}catch{toast("Could not share.","err");}}
 return <div className="receive-tools"><button className="btn-ghost" type="button" onClick={()=>share(wallet)}>Share address</button><details><summary>Request payment</summary><div className="form"><label htmlFor="request-asset">Asset</label><select id="request-asset" className="input" value={asset} onChange={e=>setAsset(e.target.value)}><option>USDC</option><option>XLM</option></select><label htmlFor="request-amount">Amount</label><input id="request-amount" className="input" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00"/>{qr&&qr.url===url&&<img src={qr.image} width={220} height={220} alt="Payment request QR code" style={{maxWidth:"100%",height:"auto",margin:"auto"}}/>}<button className="btn" type="button" disabled={!url||qr?.url!==url} onClick={()=>share(url)}>Share request</button></div></details></div>;
}
