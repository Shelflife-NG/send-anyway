import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "./seo";
import { SiteNav, SiteFooter } from "./site";
import HeroPanel from "./hero-panel";

const faqs = [
  ["What can I send?", "Send USDC, a dollar-linked stablecoin, or XLM, the native asset of Stellar. These are crypto assets, not bank deposits."],
  ["How does someone claim a transfer?", "They open their private claim link, confirm their email if required, and choose a Stellar wallet. They can create a wallet in Anyway if they do not have one."],
  ["What if they do not claim in time?", "The recipient can claim before the deadline. After expiry, the sender can reclaim the funds from Activity."],
  ["What if I enter the wrong email?", "Before a waiting transfer is claimed, the sender can change the email, issue a new claim link or cancel it from Activity, subject to wallet approval."],
  ["Can I try it without real money?", "Yes. Test mode uses practice assets on Stellar testnet. They have no real-world value."],
];

export default function Landing() {
  return (
    <div>
      <SiteNav />
      <main>
        <section className="hero">
          <div className="wrap hero-in">
            <div>
              <h1>Send crypto to anyone, even without a wallet.</h1>
              <p className="hero-sub">Send USDC or XLM on Stellar using an email or wallet address. Recipients who aren't ready can claim their payment later.</p>
              <div className="hero-cta">
                <Link href="/wallet" className="btn btn-dark">Get started for free</Link>
                <Link href="/developers" className="btn-ghost">For developers</Link>
              </div>
            </div>
            <HeroPanel />
          </div>
        </section>
        <section className="story">
          <div className="wrap">
            <h2>How it works</h2>
            <div className="story-grid claim-grid">
              <article><h3>Send</h3><p>Choose an asset, amount and recipient. Review the transfer before approving it.</p></article>
              <article><h3>Share the link</h3><p>If the recipient is not ready, the money waits on Stellar. They receive a private claim link.</p></article>
              <article><h3>Receive</h3><p>They confirm their details and claim into a wallet. If the link expires, you can reclaim the money.</p></article>
            </div>
          </div>
        </section>
        <section className="builders">
          <div className="wrap split">
            <div className="split-copy">
              <h2>Add Stellar payments and claim links to your app.</h2>
              <p>Check destinations, record wallet-signed transfers and track their status with signed webhooks.</p>
              <div className="hero-cta">
                <Link href="/developers" className="btn">Get started with the API</Link>
                <Link href="/docs" className="btn-ghost btn-light">Read the API docs</Link>
              </div>
            </div>
            <pre className="code">{`// Check before your wallet signs and submits.
const check = await pay.check(address, "USDC", "testnet");

// Record the transaction already submitted to Stellar.
await pay.recordSend(signedSendRecord);`}</pre>
          </div>
        </section>
        <section className="faq-wrap">
          <div className="wrap">
            <h2>Frequently asked questions</h2>
            <div className="faq">
              {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export const metadata: Metadata = pageMeta("Send crypto by email", "Send USDC or XLM on Stellar to an email or wallet address, even when the recipient does not have a wallet yet.", "/");
