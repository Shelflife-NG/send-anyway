"use client";
import { useState } from "react";
import Link from "next/link";
import { useSends, SendsTable } from "../../dashboard/data";

export default function TransactionsPage() {
  const { sends, state, refresh, loadMore, hasMore } = useSends();
  const [tab, setTab] = useState("recent");
  const rows = tab === "recent" ? sends : sends.filter((s) => (tab === "landed" ? s.status === "landed" || s.status === "claimed" : s.status === tab));
  return (
    <>
      <header className="topbar"><h1>Transactions</h1><div className="top-actions"><Link href="/wallet/send" className="btn">New send</Link></div></header>
      <section className="tx">
        <div className="tx-head">
          <div className="tabs">{([["recent", "Recent"], ["waiting", "Waiting"], ["landed", "Delivered"], ["returned", "Returned"], ["cancelled", "Cancelled"]] as const).map(([value, name]) => (
            <button key={value} className={tab === value ? "on" : ""} onClick={() => setTab(value)}>{name}</button>
          ))}</div>
        </div>
        <SendsTable rows={rows} state={state} onRefresh={refresh} />
      </section>
      {hasMore&&<button type="button" className="btn-ghost list-load-more" disabled={state==="loading"} onClick={loadMore}>Load more</button>}
    </>
  );
}
