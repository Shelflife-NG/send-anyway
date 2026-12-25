"use client";
import Link from "next/link";
import { useSends, money, short } from "../../dashboard/data";
import { receiverTotals } from "../../../lib/transfer-rules.mjs";

export default function ReceiversPage() {
  const { sends, state, refresh, loadMore, hasMore } = useSends();
  const rows = receiverTotals(sends);
  return (
    <>
      <header className="topbar"><h1>Receivers</h1><div className="top-actions"><Link href="/wallet/send" className="btn">New transfer</Link></div></header>
      {state === "loading" && <div className="skeleton skeleton-row" role="status" aria-label="Loading receivers" />}
      {state === "error" && <p role="status">Receivers unavailable. <button className="btn-link" onClick={refresh}>Retry</button></p>}
      <section className="tx table-scroll">
        <table className="sends receivers-table">
          <thead><tr><th>Receiver</th><th>Transfers</th><th>Waiting</th><th>Last send</th><th className="r">Total by asset</th></tr></thead>
          <tbody>
            {rows.map((person) => (
              <tr key={person.key}>
                <td><div className="who">{person.contact.startsWith("G") ? short(person.contact) : person.contact}</div></td>
                <td className="num">{person.count}</td><td className="num">{person.waiting}</td>
                <td className="muted num">{new Date(person.last).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                <td className="r amt num">{Object.entries(person.totals).map(([asset, total]) => <div key={asset}>{money(Number(total))} {asset}</div>)}</td>
              </tr>
            ))}
            {rows.length === 0 && state === "ready" && <tr><td colSpan={5} className="empty">No receivers in this network.</td></tr>}
          </tbody>
        </table>
      </section>
      {hasMore&&<button type="button" className="btn-ghost list-load-more" disabled={state==="loading"} onClick={loadMore}>Load more</button>}
    </>
  );
}
