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
    <header className="page-head"><h1>Anyway Send pricing</h1><p>Planned infrastructure pricing for developers. Billing is not active yet.</p></header>
    <div className="plans pricing-main-plans">
      <article className="plan"><h2>Free allowance</h2><div className="price num">$0</div><p>First 20 delivered transfers per verified workspace.</p></article>
      <article className="plan"><h2>Pay as you go</h2><div className="price num">$0.10</div><p>Per delivered transfer after the free 20. No monthly fee.</p></article>
    </div>
    <section className="compare"><h2>Monthly plans</h2><div className="table-scroll"><table className="sends pricing-table"><thead><tr><th>Plan</th><th>Monthly</th><th>Included transfers</th><th>Extra transfer</th></tr></thead><tbody>
      {monthly.map(plan => <tr key={plan.name}><td>{plan.name}</td><td className="num">{plan.price}</td><td>{plan.included}</td><td className="num">{plan.extra}</td></tr>)}
    </tbody></table></div><p className="muted">Destination checks, waiting transfers and returned transfers do not count toward the planned usage fee. Stellar network fees and locked reserves are separate. Wallet fees are shown during the transfer review.</p><Link href="/developers" className="btn">Open developer dashboard</Link></section>
  </main><SiteFooter /></>;
}
