import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "./seo";
import { SiteNav, SiteFooter } from "./site";
import HeroPanel from "./hero-panel";
import { managedMainnetEnabled } from "../lib/managed-email";
import { emailConfigured } from "../lib/email";

export const dynamic = "force-dynamic";

const faqs = [
  ["What can I send?", "Send USDC, a dollar-linked stablecoin, or XLM, the native asset of Stellar. These are crypto assets, not bank deposits."],
  ["How does someone claim a transfer?", "They open their private claim link, confirm their email, and choose a Stellar wallet. They can create a wallet in Anyway if they do not have one."],
  ["Does the recipient need XLM?", "For new USDC email payments with a setup allowance, the sender covers any required wallet reserve and claim fee. Unused XLM is automatically refunded. A new XLM wallet can be created by the claim if the amount meets Stellar’s minimum balance."],
  ["What if they do not claim in time?", "The recipient can claim before the deadline. After expiry, the sender can reclaim the funds from Activity."],
  ["What if I enter the wrong email?", "Check the recipient carefully before sending. A recipient cannot be changed after submission. You can reclaim unclaimed funds after the claim window expires."],
];

export default function Landing() {
  const liveEmailEnabled = managedMainnetEnabled() && emailConfigured();
  return (
    <div>
      <SiteNav />
      <main>
        <section className="hero">
          <div className="wrap hero-in">
            <div>
              <h1>Send money by email.</h1>
              <p className="hero-sub">{liveEmailEnabled ? "Send USDC or XLM to an email address or Stellar wallet. Recipients can claim even if they don’t have a wallet yet." : "Send USDC or XLM to a Stellar wallet. Try email claim links in Test mode while Live email is unavailable."}</p>
              <div className="hero-cta">
                <Link href="/wallet" className="btn btn-dark">Get started for free</Link>
                <Link href="/developers" className="btn-ghost">For developers</Link>
              </div>
            </div>
            <HeroPanel liveEmailEnabled={liveEmailEnabled} />
          </div>
        </section>
        <section className="story">
          <div className="wrap">
            <h2>How it works</h2>
            <div className="story-grid claim-grid">
              <article><h3>Send</h3><p>Choose an asset, amount and recipient. Review the transfer before approving it.</p></article>
              <article><h3>Share the link</h3><p>Email transfers reserve funds on Stellar until the recipient claims.</p></article>
              <article><h3>Receive</h3><p>They confirm their details and claim into a wallet. If the link expires, you can reclaim the money.</p></article>
            </div>
          </div>
        </section>
        <section className="builders">
          <div className="wrap split">
            <div className="split-copy">
              <h2>Add Stellar payments to your app.</h2>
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

export const metadata: Metadata = pageMeta("Send money on Stellar", "Send USDC or XLM by email or Stellar wallet. Receive through a private claim link and reclaim unclaimed funds after expiry.", "/");
