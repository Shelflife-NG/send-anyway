"use client";
import { useState } from "react";
import Link from "next/link";
import { SiteNav, SiteFooter } from "../site";

const monthly = [
  { name: "Starter", price: "$29", per: "Per month, 500 claimed sends included", points: ["Extra sends $0.08 each", "Claim links included", "Webhooks included"] },
  { name: "Growth", price: "$99", per: "Per month, 2,500 claimed sends included", points: ["Extra sends $0.06 each", "Claim links included", "Webhooks included"] },
  { name: "Scale", price: "$299", per: "Per month, 10,000 claimed sends included", points: ["Extra sends $0.04 each", "Claim links included", "Webhooks included"] },
  { name: "Enterprise", price: "From $999", per: "Per month, custom volume", points: ["Custom send volume", "Claim links included", "Webhooks included"] },
];

const rows = [
  ["What do I pay for?", "You pay when money lands with the receiver. That is $0.10 per claimed send on pay per use, or it comes out of your monthly plan."],
  ["What is free?", "Checking if someone can receive, money waiting behind a claim link, and money that returns because nobody claimed it."],
  ["What counts as claimed?", "Money that lands straight away, or money the receiver claims from the link."],
  ["Who pays to set up the receiver?", "The infrastructure fee covers the cost of the XLM locked as sponsor reserve for new receivers, plus abuse limits that stop free accounts draining that reserve. The reserve is locked, not spent, and the first 20 claimed sends are free per verified workspace."],
  ["What if nobody claims?", "The money returns to the sender after the time they chose: 48 hours, 7 days, or 30 days."],
];

export default function Pricing() {
  const [plan, setPlan] = useState(monthly[0]);
  return (
    <div>
      <SiteNav />
      <main className="wrap">
        <section className="page-head">
          <p className="eyebrow">Pricing</p>
          <h1>Pay only when money lands.</h1>
          <p>Checking, waiting, and returned sends are free.</p>
        </section>

        <section className="plans">
          <article className="plan">
            <h3>Free</h3>
            <div className="price num">$0</div>
            <p className="per">First 20 claimed sends</p>
            <ul>
              <li>Destination checks</li>
              <li>Claim links</li>
              <li>Signed webhooks</li>
              <li>Expiry refund</li>
            </ul>
            <Link href="/wallet" className="btn-ghost">Start free</Link>
          </article>

          <article className="plan hot">
            <h3>Pay per use</h3>
            <div className="price num">$0.10</div>
            <p className="per">Per claimed send, after the free 20</p>
            <ul>
              <li>Only landed money is billed</li>
              <li>Waiting sends free</li>
              <li>Returned sends free</li>
              <li>No monthly fee</li>
            </ul>
            <Link href="/wallet" className="btn">Start sending</Link>
          </article>

          <article className="plan">
            <h3>Monthly</h3>
            <label className="plan-label" htmlFor="monthly-plan">Choose a plan</label>
            <select
              id="monthly-plan"
              className="plan-select"
              value={plan.name}
              onChange={(event) => setPlan(monthly.find((item) => item.name === event.target.value) || monthly[0])}
            >
              {monthly.map((item) => (
                <option key={item.name} value={item.name}>{item.name} · {item.price} / month</option>
              ))}
            </select>
            <div className="price num">{plan.price}</div>
            <p className="per">{plan.per}</p>
            <ul>
              {plan.points.map((point) => <li key={point}>{point}</li>)}
            </ul>
            <Link href="/wallet" className="btn-ghost">Start free</Link>
          </article>
        </section>

        <section className="compare">
          <h2>What you pay for</h2>
          <div className="faq pay-faq">
            {rows.map(([question, answer]) => (
              <details key={question}><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
