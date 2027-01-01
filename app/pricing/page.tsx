import Link from "next/link";
import { SiteNav, SiteFooter } from "../site";
const monthly = [
  { name: "Starter", price: "$29", included: "500", extra: "$0.08" },
  { name: "Growth", price: "$99", included: "2,500", extra: "$0.06" },
  { name: "Scale", price: "$299", included: "10,000", extra: "$0.04" },
  { name: "Enterprise", price: "From $999", included: "Custom", extra: "Custom" },
];
export default function Pricing() {
  return <><SiteNav /><main className="wrap pricing-page">
    <header className="page-head"><h1>Start free. Pay as your transfers grow.</h1><p>Planned pricing for Anyway Send integrations. Billing is not active yet.</p></header>
    <div className="plans pricing-main-plans">
      <article className="plan pricing-entry"><h2>Free allowance</h2><div className="price num">$0</div><p>First 20 delivered transfers per verified workspace.</p><Link href="/developers" className="btn">Get started for free</Link><p className="small muted">Explore the API without activating billing.</p></article>
      <article className="plan"><h2>Pay as you go</h2><div className="price num">$0.10 <small>per delivery</small></div><p>After the first 20 delivered transfers. No monthly fee under the planned usage-based option.</p><Link href="/docs" className="btn-ghost">Explore the API</Link></article>
    </div>
    <section className="compare"><h2>Monthly plans for higher volume</h2><p className="muted">Compare the included monthly transfers and the cost of additional deliveries.</p><div className="table-scroll"><table className="sends pricing-table"><thead><tr><th>Plan</th><th>Monthly</th><th>Included transfers</th><th>Extra transfer</th></tr></thead><tbody>
      {monthly.map(plan => <tr key={plan.name}><td>{plan.name}</td><td className="num">{plan.price}</td><td>{plan.included}</td><td className="num">{plan.extra}</td></tr>)}
    </tbody></table></div></section>
    <section className="pricing-explainer"><h2>What counts as a delivery?</h2><p>Only payments that reach the recipient count toward planned usage fees. Destination checks, waiting transfers and returned transfers do not count.</p><h2>What about network fees?</h2><p>Stellar network fees and locked reserves are separate from planned Anyway fees. Email USDC setup allowances are refunded automatically when unused. See the transfer review or the network fees guide.</p><Link href="/developers" className="btn">Start building</Link></section>
  </main><SiteFooter /></>;
}
