"use client";
import Link from "next/link";
import { useSends, money, short } from "../../dashboard/data";

export default function ReceiversPage() {
  const { sends } = useSends();
  const people = new Map<string, any>();
  for (const send of sends) {
    const current = people.get(send.contact) || { contact: send.contact, count: 0, total: 0, last: send.createdAt, waiting: 0 };
    current.count += 1;
    current.total += Number(send.amount || 0);
    if (send.status === "waiting") current.waiting += 1;
    people.set(send.contact, current);
  }
  const rows = [...people.values()];
  return (
    <>
      <header className="topbar"><h1>Receivers</h1><div className="top-actions"><Link href="/wallet?tab=send" className="btn">Send to someone</Link></div></header>
      <section className="tx">
        <div className="tx-head"><h2>People you have paid</h2></div>
        <table className="sends receivers-table">
          <thead><tr><th>Receiver</th><th>Sends</th><th>Waiting</th><th>Last send</th><th className="r">Total sent</th></tr></thead>
          <tbody>
            {rows.map((person) => (
              <tr key={person.contact}>
                <td><div className="who">{person.contact.startsWith("G") ? short(person.contact) : person.contact}</div></td>
                <td className="num">{person.count}</td>
                <td className="num">{person.waiting}</td>
                <td className="muted num">{new Date(person.last).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                <td className="r amt num">{money(person.total)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="empty">No receivers yet. Send money and they show up here.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
