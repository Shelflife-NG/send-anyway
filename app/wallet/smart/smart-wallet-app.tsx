"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { SmartWallet } from "@/lib/smart-wallet";
import { newBackupCode,sealSmartBackup,openSmartBackup } from "@/lib/smart-backup.mjs";
import { LogoMark } from "../../site";

export default function SmartWalletApp({issuer}:{issuer:string|null}){
  const service=useRef<SmartWallet|null>(null),lock=useRef(false);
  const [address,setAddress]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(false);
  const [recovery,setRecovery]=useState(""),[ready,setReady]=useState(false),[file,setFile]=useState<File|null>(null);
  const [backupCode,setBackupCode]=useState(""),[backupFile,setBackupFile]=useState<any>(null),[email,setEmail]=useState(""),[otp,setOtp]=useState(""),[challenge,setChallenge]=useState(""),[emailBacked,setEmailBacked]=useState(false);
  const [signers,setSigners]=useState<{id:number,current:boolean}[]>([]),[revoke,setRevoke]=useState<number|null>(null);
  const [asset,setAsset]=useState<"XLM"|"USDC">("XLM"),[amount,setAmount]=useState(""),[recipient,setRecipient]=useState(""),[confirm,setConfirm]=useState(false);
  const [balance,setBalance]=useState<string|null>(null),[hash,setHash]=useState("");
  const [section,setSection]=useState("balance"),[restoreOpen,setRestoreOpen]=useState(false);
  async function wallet(){return service.current??(service.current=await SmartWallet.open());}
  async function run(fn:()=>Promise<void>){
    if(lock.current)return;lock.current=true;setBusy(true);setError(false);setMessage("");
    try{await fn();}catch(e){setError(true);setMessage(e instanceof Error?e.message:"Could not complete this action.");}
    finally{lock.current=false;setBusy(false);}
  }
  async function open(create:boolean){
    const w=await wallet(),a=create?await w.create():await w.connect();setAddress(a);setSection("balance");setReady(await w.backupReady());setEmailBacked(localStorage.getItem("anyway-smart-email:"+a)==="1");setSigners(await w.signerList());setBalance(null);
    setMessage(create?"Wallet created. Set up recovery before sending.":"Wallet opened.");
  }
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(backupFile)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="anyway-recovery-testnet.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function prepareBackup(metadata:string){
    const code=newBackupCode();
    localStorage.removeItem("anyway-smart-email:"+address);setRecovery(metadata);setBackupCode(code);setBackupFile(await sealSmartBackup(metadata,code));setChallenge("");setOtp("");setEmailBacked(false);
  }
  async function backupRequest(action:string){
    const response=await fetch("/api/smart-backup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,email,code:otp,challenge,backup:action==="backup"?backupFile:undefined})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||"Backup failed.");
    if(action==="code"){setChallenge(data.challenge);setMessage("Check your email for the code.");}
    else{setEmailBacked(true);localStorage.setItem("anyway-smart-email:"+address,"1");setMessage("Encrypted recovery file emailed. Keep your recovery code separately.");}
  }
  return <main className="smart-wallet-page">
    <header className="smart-wallet-header"><Link href="/" className="wallet-header-brand"><LogoMark/><span>Anyway</span></Link><Link href="/wallet" className="btn-ghost">Classic wallet</Link></header>
    <section className="wallet-panel smart-wallet-panel">
      <h1>{address?"Your passkey wallet":"Passkey wallet"}</h1><span className="transaction-context">Test mode</span>
      {!address?<div className="smart-wallet-stack">
        {!restoreOpen?<><button className="btn" disabled={busy} onClick={()=>void run(()=>open(true))}>Create wallet</button>
        <button className="btn-ghost" disabled={busy} onClick={()=>void run(()=>open(false))}>Open with passkey</button>
        <button className="btn-ghost" type="button" disabled={busy} onClick={()=>setRestoreOpen(true)}>Recover from backup</button></>:<><button className="btn-link screen-back" type="button" disabled={busy} onClick={()=>setRestoreOpen(false)}>‹ Back</button><label htmlFor="smart-recovery-file">Recovery file</label>
        <input id="smart-recovery-file" className="input" type="file" accept="application/json,.json" disabled={busy} onChange={e=>setFile(e.target.files?.[0]||null)}/>
        <label htmlFor="restore-smart-code">Recovery code</label><input id="restore-smart-code" className="input" type="password" value={backupCode} onChange={e=>setBackupCode(e.target.value)} autoComplete="off"/>
        <button className="btn-ghost" disabled={busy||!file||!backupCode} onClick={()=>void run(async()=>{if(!file||file.size>20000)throw Error("Choose a valid recovery file.");const w=await wallet();const raw=await openSmartBackup(JSON.parse(await file.text()),backupCode);const a=await w.restore(raw);setAddress(a);setSection("balance");setReady(await w.backupReady());setSigners(await w.signerList());setEmailBacked(true);localStorage.setItem("anyway-smart-email:"+a,"1");setBackupCode("");setMessage("Original wallet recovered.");})}>Recover wallet</button></>}
      </div>:<div className="smart-wallet-stack">
        <div className="seg option-seg" role="group" aria-label="Wallet section">{[["balance","Balance"],["send","Send"],["recovery","Security"]].map(([id,label])=><button key={id} type="button" className={section===id?"on":""} aria-pressed={section===id} disabled={busy||confirm} onClick={()=>setSection(id)}>{label}</button>)}</div>
        {section==="balance"&&<><label>Wallet address</label><p className="mono smart-wallet-address">{address}</p><button className="btn-ghost" onClick={()=>void run(async()=>{await navigator.clipboard.writeText(address);setMessage("Address copied.");})} disabled={busy}>Copy address</button></>}
        {section==="recovery"&&<section className="smart-wallet-stack">
          <h2>Security &amp; recovery</h2><p>{ready?"Two passkeys are registered on-chain. Keep the recovery passkey on a separate device.":"Set up a separate recovery passkey before sending."}</p>
          <button className="btn" disabled={busy} onClick={()=>void run(async()=>{const w=await wallet();await prepareBackup(await w.enroll());setReady(await w.backupReady());setSigners(await w.signerList());setMessage("Recovery passkey verified. Confirm your email and save your recovery code.");})}>{ready?"Add another recovery passkey":"Set up recovery"}</button>
          {ready&&!recovery&&!emailBacked&&<button className="btn-ghost" disabled={busy} onClick={()=>void run(async()=>prepareBackup(await (await wallet()).recoveryMetadata()))}>Back up recovery passkey</button>}
          {recovery&&backupFile&&<>
            <label htmlFor="smart-backup-email">Backup email</label><input id="smart-backup-email" className="input" type="email" value={email} disabled={busy||!!challenge} onChange={e=>setEmail(e.target.value)}/>
            {!challenge?<button className="btn-ghost" disabled={busy||!email} onClick={()=>void run(()=>backupRequest("code"))}>Confirm your email</button>:!emailBacked&&<><label htmlFor="smart-backup-otp">Email code</label><input id="smart-backup-otp" className="input" inputMode="numeric" value={otp} onChange={e=>setOtp(e.target.value)}/><button className="btn" disabled={busy||otp.length!==6} onClick={()=>void run(()=>backupRequest("backup"))}>Email encrypted backup</button><button className="btn-ghost" disabled={busy} onClick={()=>{setChallenge("");setOtp("");}}>Request another code</button></>}
            <p>Save this recovery code somewhere private. It is not sent to your email.</p><code className="smart-wallet-address">{backupCode}</code>
            <button className="btn-ghost" disabled={busy} onClick={()=>void run(async()=>{await navigator.clipboard.writeText(backupCode);setMessage("Recovery code copied.");})}>Copy recovery code</button>
            {emailBacked&&<button className="btn-ghost" disabled={busy} onClick={download}>Download encrypted backup</button>}
          </>}
          {signers.length>=3&&emailBacked&&<><h3>Manage passkeys</h3><p>Remove an old passkey only after verifying and backing up its replacement.</p>{signers.map(s=><div key={s.id}>Passkey {s.id}{s.current?" (current)":<button className="btn-ghost" disabled={busy} onClick={()=>setRevoke(s.id)}>Remove</button>}</div>)}{revoke!==null&&<><p>Remove passkey {revoke}? This cannot be undone.</p><button className="btn" disabled={busy} onClick={()=>void run(async()=>{const w=await wallet();await w.revokeSigner(revoke);setSigners(await w.signerList());setRevoke(null);setMessage("Old passkey removed.");})}>Confirm removal with passkey</button><button className="btn-ghost" onClick={()=>setRevoke(null)}>Cancel</button></>}</> }
        </section>}
        {section==="balance"&&<section className="smart-wallet-stack"><h2>Balance</h2>
          <div className="seg option-seg" role="group" aria-label="Asset">{(["XLM","USDC"] as const).map(code=><button key={code} type="button" className={asset===code?"on":""} aria-pressed={asset===code} disabled={busy||confirm||(code==="USDC"&&!issuer)} onClick={()=>{setAsset(code);setBalance(null);}}>{code}</button>)}</div>
          <p className="smart-wallet-balance">{balance===null?"—":balance} {asset}</p>
          <button className="btn-ghost" disabled={busy} onClick={()=>void run(async()=>setBalance(await (await wallet()).balance(asset,issuer)))}>Check balance</button>
          <button className="btn-ghost" disabled={busy} onClick={()=>void run(async()=>{setHash(await (await wallet()).fund());setMessage("Testnet XLM received.");setBalance(null);})}>Get Testnet XLM</button>
        </section>}
        {section==="send"&&<section className="smart-wallet-stack"><h2>Send money</h2>
          {(!ready||!emailBacked)&&<button type="button" className="btn-ghost" disabled={busy} onClick={()=>setSection("recovery")}>Set up recovery to send</button>}
          <div className="seg option-seg" role="group" aria-label="Asset">{(["XLM","USDC"] as const).map(code=><button key={code} type="button" className={asset===code?"on":""} aria-pressed={asset===code} disabled={busy||confirm||(code==="USDC"&&!issuer)} onClick={()=>{setAsset(code);setBalance(null);}}>{code}</button>)}</div>
          <label htmlFor="smart-amount">Amount ({asset})</label><input className="input" id="smart-amount" inputMode="decimal" value={amount} disabled={busy||confirm} onChange={e=>setAmount(e.target.value)}/>
          <label htmlFor="smart-recipient">Recipient's Stellar address</label><input className="input" id="smart-recipient" value={recipient} disabled={busy||confirm} onChange={e=>setRecipient(e.target.value.trim())}/>
          {!confirm?<button className="btn" disabled={busy||!ready||!emailBacked||!amount||!recipient} onClick={()=>setConfirm(true)}>Review transfer</button>:<div className="smart-wallet-stack"><p>Send <b>{amount} {asset}</b> to <span className="smart-wallet-address">{recipient}</span> on Testnet.</p><button className="btn" disabled={busy} onClick={()=>void run(async()=>{const tx=await (await wallet()).send(asset,issuer,recipient,amount);setHash(tx);setBalance(null);setConfirm(false);setAmount("");setMessage("Payment confirmed.");})}>Approve with passkey</button><button className="btn-ghost" disabled={busy} onClick={()=>setConfirm(false)}>Edit</button></div>}
        </section>}
        <button className="btn-ghost" disabled={busy} onClick={()=>void run(async()=>{await (await wallet()).disconnect();setAddress("");setRestoreOpen(false);setReady(false);setRecovery("");setEmailBacked(false);setBackupCode("");setBackupFile(null);setChallenge("");setOtp("");setEmail("");setSigners([]);setHash("");setConfirm(false);setBalance(null);setFile(null);})}>Sign out</button>
      </div>}
      {busy&&<p role="status" className="smart-wallet-message">Waiting for approval or Stellar confirmation…</p>}
      {message&&<p className="smart-wallet-message" role={error?"alert":"status"}>{message}</p>}
      {hash&&<a href={"https://stellar.expert/explorer/testnet/tx/"+hash} target="_blank" rel="noreferrer">View transaction on Stellar</a>}
    </section>
  </main>;
}
