"use client";
import * as StellarSdk from "@stellar/stellar-sdk";
import { signWithWallet, type Mode, type SignStage, type WalletKind } from "./wallet";

// One wallet approval mints a one-hour owner session, held in an HttpOnly cookie,
// so developer pages can read your own keys, config and sends in full.
const keyFor = (wallet: string) => `anyway-owner-token:${wallet}`;

export function cachedOwnerToken(wallet: string) {
  if (!wallet || typeof localStorage === "undefined") return "";
  try {
    localStorage.removeItem(keyFor(wallet));
    const saved = JSON.parse(sessionStorage.getItem(keyFor(wallet)) || "null");
    if (saved?.session && Date.now() < new Date(saved.expiresAt).getTime()) return "cookie-session:"+wallet;
  } catch {}
  return "";
}

export async function ensureOwnerToken(wallet: string, kind: WalletKind, mode: Mode, onStage?: (stage: SignStage) => void) {
  const cached = cachedOwnerToken(wallet);
  if (cached) return cached;
  const passphrase = mode === "live" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const proof = new StellarSdk.TransactionBuilder(new StellarSdk.Account(wallet, "0"), {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(StellarSdk.Operation.manageData({ name: "anyway-owner-session", value: String(Date.now()) }))
    .setTimeout(180)
    .build();
  const proofXdr = await signWithWallet(kind, proof.toXDR(), passphrase, wallet, mode, onStage);
  const res = await fetch("/api/owner-session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ owner: wallet, network: mode === "live" ? "mainnet" : "testnet", proofXdr, cookie:true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.session) throw new Error(data.error || "Approve in your wallet to continue.");
  sessionStorage.setItem(keyFor(wallet), JSON.stringify(data));
  return "cookie-session:"+wallet;
}

export function ownerHeaders(wallet: string): Record<string, string> {
  const token = cachedOwnerToken(wallet);
  return token ? { "x-anyway-owner-token": token } : {};
}

export function forgetOwnerSession(wallet:string){try{sessionStorage.removeItem(keyFor(wallet));localStorage.removeItem(keyFor(wallet));}catch{}}
