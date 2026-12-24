"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Key, WebhooksLogo, EnvelopeSimple, BookOpen, ArrowRight, CheckCircle, Circle } from "@phosphor-icons/react";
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
    { done: emailReady, label: "Add your Resend key and email-from so claim emails send from you", href: "/developers/settings", cta: "Settings" },
    { done: Boolean(config?.webhookUrl), label: "Add your webhook URL to hear when money lands or is claimed", href: "/developers/settings", cta: "Settings" },
  ];

  return (
    <>
      <div className="page-head dev-head">
        <div>
          <p className="eyebrow">Anyway Send</p>
          <h1>Build with Anyway Send</h1>
          <p>Send money to people even when they are not ready to receive it. Your keys, webhooks and email settings live here. Your normal wallet stays separate.</p>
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

        <section className="wallet-card-box">
          <h3>Your setup</h3>
          <div className="dev-status-rows">
            <p><Key size={18} weight="duotone" /> API keys <b>{keyCount === null ? "connect wallet" : `${keyCount} active`}</b></p>
            <p><EnvelopeSimple size={18} weight="duotone" /> Claim email <b>{emailReady ? `sending from ${config.emailFrom}` : "not set up"}</b></p>
            <p><WebhooksLogo size={18} weight="duotone" /> Webhook <b>{config?.webhookUrl || "not set up"}</b></p>
          </div>
          <p className="muted small">Your Resend, WalletConnect and webhook settings are yours alone. Anyway&apos;s own product settings stay separate and are never mixed with yours.</p>
        </section>
      </div>

      <div className="dev-quick">
        <Link href="/developers/keys"><Key size={20} weight="duotone" /><span><b>API keys</b><small>Create and revoke keys</small></span><ArrowRight size={17} weight="bold" /></Link>
        <Link href="/developers/webhooks"><WebhooksLogo size={20} weight="duotone" /><span><b>Webhooks</b><small>Signed event log</small></span><ArrowRight size={17} weight="bold" /></Link>
        <Link href="/docs"><BookOpen size={20} weight="duotone" /><span><b>Anyway Send docs</b><small>Quickstart and endpoints</small></span><ArrowRight size={17} weight="bold" /></Link>
      </div>
    </>
  );
}
