"use client";
import Link from "next/link";
import { useSends, when, short } from "../../dashboard/data";

export default function WebhooksPage() {
  const { webhooks } = useSends();
  return (
    <>
      <header className="topbar"><h1>Webhooks</h1><div className="top-actions"><Link href="/docs#webhooks" className="btn-ghost">Webhook docs</Link></div></header>
      <section className="card hook-card">
        <details className="disclose"><summary>How webhooks work</summary><div className="disclose-body"><p>Signed events fire when money waits, lands, is claimed or returns. Your app verifies the HMAC signature, then trusts the status.</p></div></details>
        <div className="hooklog">
          {webhooks.length === 0 && <p className="muted">No events yet.</p>}
          {webhooks.map((hook) => (
            <p key={hook.id}><b>{hook.event}</b> · {hook.delivered ? "delivered" : "logged"} · <span className="num">{when(hook.at)}</span><br /><span className="mono muted">send {hook.sendId} · signature {short(hook.signature || "")}</span></p>
          ))}
        </div>
      </section>
    </>
  );
}
