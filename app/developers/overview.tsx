"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle, Circle } from "@phosphor-icons/react";
import { useWallet, short } from "../wallet";
import { useSends } from "../dashboard/data";
import { ownerHeaders } from "../owner-session";

export default function DevelopersOverview() {
  const { wallet, displayName } = useWallet();
  const { sends, webhooks, state, refresh } = useSends();
  const [keyCount, setKeyCount] = useState<number | null>(null);
  const [config, setConfig] = useState<any>(null);

  useEffect(() => {
    let active = true; setKeyCount(null); setConfig(null);
    if (!wallet) return;
    fetch("/api/keys", { headers: ownerHeaders(wallet) }).then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => { if (active && Array.isArray(d.keys)) setKeyCount(d.keys.filter((k: any) => !k.revokedAt).length); }).catch(() => {});
    fetch("/api/dev-config", { headers: ownerHeaders(wallet) }).then((r) => r.json())
      .then((d) => { if (active) setConfig(d.config); }).catch(() => {});
    return () => { active = false; };
  }, [wallet]);

  const mine = wallet ? sends : [];
  const waiting = mine.filter((s: any) => s.status === "waiting").length;
  const landed = mine.filter((s: any) => s.status === "landed" || s.status === "claimed").length;
  const emailReady = Boolean(config?.hasResendKey && config?.emailFrom);

  const steps = [
    { done: Boolean(wallet), label: wallet ? `Wallet connected · ${displayName} ${short(wallet)}` : "Connect your wallet", href: "/wallet", cta: "Open wallet" },
    { done: (keyCount ?? 0) > 0, label: "Create an API key", href: "/developers/keys", cta: "API keys" },
    { done: emailReady, label: "Add email settings", href: "/developers/settings", cta: "Settings" },
    { done: Boolean(config?.webhookUrl), label: "Add your webhook URL", href: "/developers/settings", cta: "Settings" },
  ];

  return (
    <>
      <header className="topbar"><h1>Overview</h1><div className="top-actions"><Link href="/wallet?tab=send" className="btn">New transfer</Link></div></header>
      {!wallet ? <section className="wallet-card-box"><h2>Connect a wallet to get started</h2><Link href="/wallet" className="btn">Open wallet</Link></section> : <>
      {state === "loading" && <div role="status" aria-label="Loading metrics" className="skeleton skeleton-row" />}
      {state === "error" && <p role="status">Metrics unavailable. <button className="btn-link" onClick={refresh}>Retry</button></p>}
      <div className="dev-stats">
        <section><span>Waiting</span><b className="num">{state === "ready" ? waiting : "—"}</b></section>
        <section><span>Delivered</span><b className="num">{state === "ready" ? landed : "—"}</b></section>
        <section><span>Active API keys</span><b className="num">{keyCount ?? "—"}</b></section>
        <section><span>Webhook events</span><b className="num">{state === "ready" ? webhooks.length : "—"}</b></section>
      </div></>}
      <div className="wallet-grid dev-grid">
        <section className="wallet-card-box">
          <h3>Setup</h3>
          <ol className="dev-steps">
            {steps.map((step) => (
              <li key={step.label} className={step.done ? "done" : ""}>
                {step.done ? <CheckCircle size={21} weight="fill" /> : <Circle size={21} weight="bold" />}
                <span>{step.label}</span>
                {!step.done && <Link href={step.href} className="btn-link">{step.cta}</Link>}
              </li>
            ))}
          </ol>
        </section>

      </div>

    </>
  );
}
