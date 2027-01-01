"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import * as StellarSdk from "@stellar/stellar-sdk";
import { HelpTip } from "../../help-tip";
import { ThemeToggle } from "../../theme";
import { useWallet, useMode, ModeToggle, signWithWallet, short } from "../../wallet";
import { useToast } from "../../toast";
import { ensureOwnerToken, cachedOwnerToken, forgetOwnerSession } from "../../owner-session";

export default function SettingsPage() {
  const { wallet, kind, displayName, disconnect } = useWallet();
  const { mode } = useMode();
  const toast = useToast();
  const [config, setConfig] = useState<any>(null);
  const [emailFrom, setEmailFrom] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [resendKey, setResendKey] = useState("");
  const [wcProjectId, setWcProjectId] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [section,setSection]=useState("email");

  const [needsApproval, setNeedsApproval] = useState(false);
  async function refresh(approve = false) {
    if (!wallet) { setConfig(null); return; }
    const token = approve
      ? await ensureOwnerToken(wallet, kind, mode, (next) => { if (next === "waiting") toast("Approve in your wallet, then come back here.", "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); }).catch(() => "")
      : cachedOwnerToken(wallet);
    setNeedsApproval(!token);
    const data = await fetch("/api/dev-config", { headers: token ? { "x-anyway-owner-token": token } : {} }).then((r) => {if(r.status===401){forgetOwnerSession(wallet);setNeedsApproval(true);}return r.json();}).catch(() => ({}));
    setConfig(data.config || null);
    setEmailFrom(data.config?.emailFrom || "");
    setWebhookUrl(data.config?.webhookUrl || "");
  }
  useEffect(() => { refresh(); }, [wallet]);

  async function save() {
    if (!wallet || busy) return;
    setBusy(true);
    try {
      const live = mode === "live";
      if (!cachedOwnerToken(wallet)) toast(`Approve in ${displayName} to save your settings.`, "info");
      const token = await ensureOwnerToken(wallet, kind, mode, (next) => { if (next === "waiting") toast("Approve in your wallet, then come back here.", "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); });
      const res = await fetch("/api/dev-config", {
        method: "POST",
        headers: { "content-type": "application/json", "x-anyway-owner-token": token },
        body: JSON.stringify({
          owner: wallet, network: live ? "mainnet" : "testnet",
          emailFrom, webhookUrl, resendKey, walletConnectProjectId: wcProjectId, webhookSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save settings.");
      setConfig(data.config);
      setResendKey(""); setWcProjectId(""); setWebhookSecret("");
      toast("Your developer settings are saved.", "ok");
    } catch (e: any) {
      toast(e?.message || "Could not save settings.", "err");
    }
    setBusy(false);
  }

  const savedNote = (has: boolean) => !config ? "Not checked" : has ? "Saved · leave blank to keep" : "Not saved";

  return (
    <>
      <header className="topbar"><h1>Settings</h1></header>

      <section className="card hook-card settings-card">
        <div className="seg option-seg" role="group" aria-label="Settings section">{[["email","Email"],["webhooks","Webhooks"],["walletconnect","WalletConnect"],["general","General"]].map(([id,label])=><button key={id} type="button" disabled={busy} aria-pressed={section===id} className={section===id?"on":""} onClick={()=>setSection(id)}>{label}</button>)}</div>
        {section==="general"?<div className="focused-form"><div className="settings-row"><div><b>Network</b><p>{mode==="live"?"Stellar mainnet":"Test mode"}</p></div><ModeToggle/></div><div className="settings-row"><div><b>Appearance</b></div><ThemeToggle /></div><div className="settings-row"><div><b>Wallet address</b><p>{wallet ? `${displayName} · ${short(wallet)}` : "None connected"}</p></div>{wallet ? <button type="button" className="btn-ghost" onClick={disconnect}>Disconnect</button> : <Link href="/wallet" className="btn">Open wallet</Link>}</div></div>:!wallet ? (
          <p className="muted">Connect your wallet first. <Link href="/wallet" className="btn-link">Open wallet</Link></p>
        ) : (
          <div className="dev-config-form">
            {needsApproval && <p className="muted">Approve in your wallet to load settings. <button type="button" className="btn-link" onClick={() => refresh(true)}>Approve and load settings</button></p>}
            {section==="email"&&<><label htmlFor="email-from">Sender email</label>
            <input id="email-from" className="input" value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)} placeholder="claims@yourapp.com" autoComplete="off" />
            <label htmlFor="resend-key">Resend API key <span>{savedNote(Boolean(config?.hasResendKey))}</span></label>
            <input id="resend-key" className="input" type="password" value={resendKey} onChange={(e) => setResendKey(e.target.value)} placeholder="re_…" autoComplete="off" />
            </>}{section==="webhooks"&&<><label htmlFor="webhook-url">Webhook URL</label>
            <input id="webhook-url" className="input" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://yourapp.com/webhooks/anyway" autoComplete="off" />
            
              <label htmlFor="webhook-secret">Webhook secret <span>{savedNote(Boolean(config?.hasWebhookSecret))}</span></label>
              <input id="webhook-secret" className="input" type="password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} placeholder="A long random secret" autoComplete="off" />
            
            </>}{section==="walletconnect"&&<><label htmlFor="wc-project">WalletConnect project ID <span>{savedNote(Boolean(config?.hasWalletConnectProjectId))}</span></label><input id="wc-project" className="input" type="password" value={wcProjectId} onChange={(e) => setWcProjectId(e.target.value)} placeholder="Your Reown project ID" autoComplete="off"/></>}
            <button type="button" className="btn" onClick={save} disabled={busy||needsApproval||!config}>{busy ? "Waiting for approval…" : "Save settings"}</button>
          </div>
        )}
      </section>


    </>
  );
}
