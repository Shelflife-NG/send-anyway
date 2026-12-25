"use client";
import Link from "next/link";
import { useSends, when, short } from "../../dashboard/data";

export default function WebhooksPage() {
  const { webhooks, state, refresh, loadMore, hasMore } = useSends();
  return (
    <>
      <header className="topbar"><h1>Webhooks</h1><div className="top-actions"><Link href="/docs#webhooks" className="btn-ghost">Webhook docs</Link></div></header>
      {state === "loading" && <div className="skeleton skeleton-row" role="status" aria-label="Loading events" />}
      {state === "error" && <p role="status">Events unavailable. <button className="btn-link" onClick={refresh}>Retry</button></p>}
      <section className="tx table-scroll">
        <table className="sends">
          <thead><tr><th>Event</th><th>Transfer</th><th>Delivery</th><th>Time</th></tr></thead>
          <tbody>
            {webhooks.map(hook => <tr key={hook.id}><td><code>{hook.event}</code></td><td className="mono">{short(hook.sendId)}</td><td>{hook.delivered ? "Delivered" : <span className="badge b-waiting">Logged · delivery unconfirmed</span>}</td><td className="num">{when(hook.at)}</td></tr>)}
            {state === "ready" && !webhooks.length && <tr><td colSpan={4} className="empty">No webhook events in this network.</td></tr>}
          </tbody>
        </table>
      </section>
      {hasMore&&<button type="button" className="btn-ghost list-load-more" disabled={state==="loading"} onClick={loadMore}>Load more</button>}
    </>
  );
}
