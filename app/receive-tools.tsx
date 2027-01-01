"use client";
import {useEffect,useState} from "react";
import QRCode from "qrcode";
import {paymentRequest} from "../lib/wallet-tools.mjs";
import {validTransferAmount} from "../lib/transfer-rules.mjs";
import {useToast} from "./toast";
import {AssetIcon} from "./asset-icon";

function useShare(){
 const toast=useToast();
 return async(value:string)=>{try{if(navigator.share){try{await navigator.share({title:"Anyway",text:value});return;}catch(e:any){if(e.name==="AbortError")return;}}await navigator.clipboard.writeText(value);toast("Copied.","ok");}catch{toast("Could not share.","err");}};
}
export function ShareAddress({wallet}:{wallet:string}){
 const share=useShare();
 return <button className="btn wallet-big-btn" type="button" onClick={()=>share(wallet)}>Share address</button>;
}
export function PaymentRequestForm({wallet,network}:{wallet:string;network:string}){
 const [asset,setAsset]=useState("USDC"),[amount,setAmount]=useState(""),[qr,setQr]=useState<{url:string;image:string}|null>(null);
 const share=useShare();
 const valid=validTransferAmount(amount);
 const url=typeof window!=="undefined"&&valid?paymentRequest(location.origin,wallet,network,asset,amount):"";
 useEffect(()=>{let active=true;setQr(null);if(url)QRCode.toDataURL(url,{width:220,margin:2}).then(image=>{if(active)setQr({url,image});}).catch(()=>{});return()=>{active=false;};},[url]);
 return <div className="focused-form">
  <label htmlFor="request-amount">Amount</label>
  <div className="seg wallet-seg" role="group" aria-label="Asset">{["USDC","XLM"].map(code=><button key={code} type="button" aria-pressed={asset===code} className={asset===code?"on":""} onClick={()=>setAsset(code)}><AssetIcon asset={code} size={19}/>{code}</button>)}</div>
  <input id="request-amount" className="input amount-input num" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00"/>
  {qr&&qr.url===url&&<img className="request-qr" src={qr.image} width={220} height={220} alt="Payment request QR code"/>}
  <button className="btn wallet-big-btn" type="button" disabled={!url||qr?.url!==url} onClick={()=>share(url)}>Share request</button>
 </div>;
}
