"use client";
import { cachedOwnerToken } from "./owner-session";

const localKey=(wallet:string,network:string)=>"anyway-account-activity:"+wallet+":"+network;
export function localAccountActivity(wallet:string,network:string):any[]{try{return JSON.parse(localStorage.getItem(localKey(wallet,network))||"[]");}catch{return []}}

// Fire-and-forget activity recording. It must never block or break the
// money action it records, so failures are swallowed here.
export function recordActivity(input: {
  wallet?: string | null;
  kind: string;
  title: string;
  detail?: string;
  amount?: string;
  asset?: string;
  status?: string;
  network?: string;
  txHash?: string;
  sendId?: string;
}) {
  if (!input.wallet || !/^G[A-Z2-7]{55}$/.test(input.wallet)) return;
  const token=cachedOwnerToken(input.wallet);
  if(!input.txHash){
    // Do not upload arbitrary, unauthenticated account events.
    const network=input.network==="mainnet"?"mainnet":"testnet";
    try{const row={...input,network,id:"local-"+crypto.randomUUID(),createdAt:new Date().toISOString()};localStorage.setItem(localKey(input.wallet,network),JSON.stringify([row,...localAccountActivity(input.wallet,network)].slice(0,30)));}catch{}
    return;
  }
  fetch("/api/activity", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token?{"x-anyway-owner-token":token}:{}) },
    body: JSON.stringify(input),
    keepalive: true,
  }).catch(() => {});
}
