"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet, useMode } from "../../wallet";
import { ensureOwnerToken, cachedOwnerToken } from "../../owner-session";
import { useToast } from "../../toast";

export default function ApiKeysPage() {
  const { wallet, kind } = useWallet();
  const { mode } = useMode();
  const toast = useToast();
  const [keys, setKeys] = useState<any[]>([]);
  const [secret, setSecret] = useState("");
  const [name, setName] = useState("Production");
  const [busy, setBusy] = useState(false);

  const [needsApproval, setNeedsApproval] = useState(false);
  async function refresh(approve = false) {
    if (!wallet) { setKeys([]); return; }
    const token = approve
      ? await ensureOwnerToken(wallet, kind, mode, (next) => { if (next === "waiting") toast("Approve in your wallet, then come back here.", "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); }).catch(() => "")
      : cachedOwnerToken(wallet);
    setNeedsApproval(!token);
    const data = await fetch("/api/keys", { headers: token ? { "x-anyway-owner-token": token } : {} }).then((r) => r.json()).catch(() => ({ keys: [] }));
    setKeys(data.keys || []);
  }
  useEffect(() => { refresh(); }, [wallet]);

  async function createKey() {
    if (!wallet || busy) return;
    setBusy(true);
    try {
      const token = await ensureOwnerToken(wallet, kind, mode, (next) => { if (next === "waiting") toast("Approve in your wallet, then come back here.", "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); });
      const res = await fetch("/api/keys", { method: "POST", headers: { "content-type": "application/json", "x-anyway-owner-token": token }, body: JSON.stringify({ name }) });
      const data = await res.json();
      if (!res.ok || !data.secret) throw new Error(data.error || "Could not create the key.");
      setSecret(data.secret);
      toast("API key created. Copy it now, it is shown once.", "ok");
      await refresh();
    } catch (e: any) { toast(e?.message || "Could not create the key.", "err"); }
    setBusy(false);
  }

  async function revoke(id: string) {
    const token = await ensureOwnerToken(wallet, kind, mode, (next) => { if (next === "waiting") toast("Approve in your wallet, then come back here.", "info"); if (next === "returned") toast("Welcome back. Checking wallet approval.", "info"); }).catch(() => "");
    const res = await fetch("/api/keys", { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-anyway-owner-token": token } : {}) }, body: JSON.stringify({ action: "revoke", id }) });
    if (!res.ok) { const data = await res.json().catch(() => ({})); toast(data.error || "Could not revoke that key.", "err"); return; }
    toast("Key revoked.", "ok");
    await refresh();
  }

  return (
    <>
      <header className="topbar"><h1>API keys</h1></header>
      <section className="card hook-card settings-card keys-card">
        {!wallet ? (
          <p className="muted">Connect your wallet first. <Link href="/wallet" className="btn-link">Open wallet</Link></p>
        ) : (
          <>
            <div className="keys-head">
              <h2>Create a key</h2>
              <details className="disclose"><summary>How keys work</summary><div className="disclose-body"><p>Send your key with the <span className="mono">x-api-key</span> header. Keys are shown once and stored hashed, so we cannot show them again.</p></div></details>
            </div>
            <div className="keys-form">
              <label htmlFor="key-name">Key name</label>
              <div className="keys-form-row">
                <input id="key-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                <button type="button" className="btn" onClick={createKey} disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create API key"}</button>
              </div>
            </div>
            {secret && (
              <div className="backup-box">
                <b>Shown once. Copy it now.</b>
                <p className="mono backup-key">{secret}</p>
                <button type="button" className="btn-ghost" onClick={async () => { await navigator.clipboard?.writeText(secret); toast("Key copied.", "ok"); }}>Copy key</button>
              </div>
            )}
            <div className="keys-list-head"><h2>Your keys</h2></div>
            {needsApproval && <p className="muted keys-empty">Approve in your wallet to see keys. <button type="button" className="btn-link" onClick={() => refresh(true)}>Approve and show keys</button></p>}
            {keys.length === 0 && !needsApproval && <p className="muted keys-empty">No keys yet. Create one above.</p>}
            {keys.map((key) => (
              <div key={key.id} className="history-row">
                <div><b>{key.name}</b><span>{key.prefix}… · {key.revokedAt ? "revoked" : "active"}</span></div>
                {!key.revokedAt && <button type="button" className="btn-link" onClick={() => revoke(key.id)}>Revoke</button>}
              </div>
            ))}
          </>
        )}
      </section>
    </>
  );
}
