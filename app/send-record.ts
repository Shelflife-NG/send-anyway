// Recording a send is what emails the receiver. The Stellar transaction
// can land a moment before Horizon serves it back, so one failed record
// attempt must not silently drop the email while the screen says "sent".
export async function recordSendWithRetry(payload: unknown) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch("/api/sends", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.send) return data;
      if (![400,409,429].includes(res.status) && res.status < 500) return null;
    } catch {}
    if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
  }
  return null;
}

export function plainSendError(error: any, asset: string) {
  const codes = JSON.stringify(error?.response?.data?.extras?.result_codes || "");
  const message = String(error?.message || "");
  if (/tx_insufficient_fee|tx_insufficient_balance|op_low_reserve/i.test(codes)) return "Not enough spendable XLM for network fees or reserves. Add XLM and review the transfer again.";
  if (/op_underfunded|insufficient/i.test(codes + message)) return `Not enough ${asset} in this wallet for that amount. Nothing was sent.`;
  if (/op_no_trust/i.test(codes)) return "This wallet cannot hold dollars yet. Tap Make ready to receive dollars first. Nothing was sent.";
  if (/tx_too_late/i.test(codes)) return "The approval took too long and expired. Nothing was sent. Review the transfer again and approve promptly.";
  if (/tx_bad_seq/i.test(codes)) return "This wallet just made another transaction. Nothing was sent. Review the transfer again.";
  if (/op_low_reserve/i.test(codes)) return "Not enough XLM in this wallet to hold the waiting money. Add a little XLM, then try again. Nothing was sent.";
  if (/reject|declin|cancel/i.test(message)) return "Approval was cancelled. Nothing was sent.";
  return message || "Send failed. Nothing was sent.";
}

// Only a random recovery capability is retained in the browser. The escrow
// secret and full record are encrypted in the database before broadcast.
const scopeKey=(wallet:string,network:string)=>"anyway-transfer-recovery:"+network+":"+wallet;
export function loadPendingTransfer(wallet:string,network:string){
  try{return JSON.parse(localStorage.getItem(scopeKey(wallet,network))||"null");}catch{return null;}
}
export function clearPendingTransfer(entry:any){
  if(entry?.record)try{localStorage.removeItem(scopeKey(entry.record.sender,entry.record.network));}catch{}
}
export async function assertRecordingReady(){
  const result=await fetch("/api/health",{cache:"no-store"}).then(r=>r.json()).catch(()=>null);
  if(!result||!["ok","local-only"].includes(result.status))throw Error("Transfer recording is unavailable. Nothing was sent. Please try again later.");
}
export async function journalTransfer(signedXdr:string,payload:any){
  const capability=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>String.fromCharCode(b)).join("");
  const key=btoa(capability).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const r=payload.record;
  const entry={id:r.id,capability:key,record:{sender:r.sender,network:r.network,amount:r.amount,asset:r.asset,route:r.route}};
  // Save the recovery locator before calling the server. If local storage
  // is blocked, do not proceed; an interrupted approval must be recoverable.
  localStorage.setItem(scopeKey(r.sender,r.network),JSON.stringify(entry));
  let res:Response;
  try{res=await fetch("/api/transfer-intents",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"prepare",signedXdr,payload,capability:key}),signal:AbortSignal.timeout(15000)});}
  catch{throw Error("Could not confirm transfer preparation. Nothing was sent. Check transfer status before trying again.");}
  const data=await res.json().catch(()=>null);
  if(!res.ok){clearPendingTransfer(entry);throw Error(data?.error||"Could not prepare transfer. Nothing was sent.");}
  return {...entry,hash:data.hash};
}
export async function recoverTransfer(entry:any,attempts=1){
  for(let i=0;i<attempts;i++){
    try{
      const res=await fetch("/api/transfer-intents",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"recover",id:entry.id,capability:entry.capability}),signal:AbortSignal.timeout(15000)});
      const data=await res.json().catch(()=>null);
      if(res.ok&&(data?.send||data?.notSubmitted)){clearPendingTransfer(entry);return data;}
      if(res.status===404){clearPendingTransfer(entry);return {notSubmitted:true};}
    }catch{}
    if(i+1<attempts)await new Promise(r=>setTimeout(r,1500*(i+1)));
  }
  return null;
}
