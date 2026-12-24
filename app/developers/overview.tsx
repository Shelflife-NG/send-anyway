"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle, Circle } from "@phosphor-icons/react";
import { useWallet, short } from "../wallet";
import { useSends } from "../dashboard/data";
import { ownerHeaders } from "../owner-session";

export default function DevelopersOverview() {
  const { wallet, displayName } = useWallet();
  const { sends, webhooks } = useSends();
  const [keyCount, setKeyCount] = useState<number | null>(null);
  const [config, setConfig] = useState<any>(null);

  useEffect(() => {
    if (!wallet) { setKeyCount(null); setConfig(null); return; }
    fetch("/api/keys", { headers: ownerHeaders(wallet) }).then((r) => r.json())
      .then((d) => setKeyCount((d.keys || []).filter((k: any) => !k.revokedAt).length)).catch(() => setKeyCount(0));
    fetch("/api/dev-config", { headers: ownerHeaders(wallet) }).then((r) => r.json())
      .then((d) => setConfig(d.config)).catch(() => setConfig(null));
  }, [wallet]);

  const mine = wallet ? sends.filter((s: any) => s.sender === wallet) : [];
  const waiting = mine.filter((s: any) => s.status === "waiting").length;
  const landed = mine.filter((s: any) => s.status === "landed" || s.status === "claimed").length;
  const emailReady = Boolean(config?.hasResendKey && config?.emailFrom);

  const steps = [
    { done: Boolean(wallet), label: wallet ? `Wallet connected · ${displayName} ${short(wallet)}` : "Connect your wallet", href: "/wallet", cta: "Open wallet" },
    { done: (keyCount ?? 0) > 0, label: "Create an API key for your app", href: "/developers/keys", cta: "API keys" },
    { done: emailReady, label: "Add your Resend key and email-from", href: "/developers/settings", cta: "Settings" },
    { done: Boolean(config?.webhookUrl), label: "Add your webhook URL", href: "/developers/settings", cta: "Settings" },
  ];

  return (
    <>
      <div className="page-head dev-head">
        <div>
          <p className="eyebrow">Anyway Send</p>
          <h1>Build with Anyway Send</h1>
          <p>Keys, webhooks and email settings for your app.</p>
        </div>
        <Link href="/docs" className="btn-ghost"><BookOpen size={18} weight="bold" /> Anyway Send docs</Link>
      </div>

      <div className="dev-stats">
        <section><span>Waiting to be claimed</span><b className="num">{waiting}</b></section>
        <section><span>Landed or claimed</span><b className="num">{landed}</b></section>
        <section><span>Active API keys</span><b className="num">{keyCount ?? "—"}</b></section>
        <section><span>Webhook events</span><b className="num">{webhooks.length}</b></section>
      </div>

      <div className="wallet-grid dev-grid">
        <section className="wallet-card-box">
          <h3>Set up your app</h3>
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
