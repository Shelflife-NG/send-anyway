import type { Metadata } from "next";
import { pageMeta } from "./seo";
import Link from "next/link";
import { ShieldCheck, LinkSimple, ArrowUUpLeft, Play } from "@phosphor-icons/react/dist/ssr";
import { SiteNav, SiteFooter } from "./site";
import HeroPanel from "./hero-panel";

const code = `const send = await pay.send({
  amount: "40",
  contact: "ada@example.com",
  asset: "USDC",
});`;

const faqs = [
  ["What does “not ready” mean?", "On Stellar, a person needs an account set up before they can receive some money. If that setup is missing, a normal payment fails. Anyway handles that part, so you can still send."],
  ["How does the receiver claim the money?", "You send them the claim link. They open it, tap Claim, and we help set up their account if needed. The money then lands in their wallet. No link, no claim, so keep the link private."],
  ["What if they never claim it?", "You choose how long the money waits: 48 hours, 7 days, or 30 days. If nobody claims it in time, it returns to you."],
  ["Where does the money wait?", "It waits on Stellar itself in a claimable balance. It is not sitting in our wallet while the receiver gets ready."],
  ["What can I send?", "USDC and XLM first. Live sends sign in your own wallet."],
  ["I build an app. Can I use this?", "Yes. Use the API or SDK, then get a webhook when money lands, waits, gets claimed, or returns. The Anyway Send dashboard shows every send."],
];

export default function Landing() {
  return (
    <div>
      <SiteNav />
      <main>
        <section className="hero">
          <div className="wrap hero-in">
            <div>
              <h1>Send money by email, even if they are not on Stellar.</h1>
              <p className="hero-sub">Send dollars to an email or wallet. No setup needed first. They claim with a link, or it returns to you.</p>
              <div className="hero-cta">
                <Link href="/wallet" className="btn btn-dark">Get Started for Free</Link>
                <Link href="#demo" className="btn-ghost hero-demo-btn">View Demo</Link>
              </div>
            </div>
            <HeroPanel />
          </div>
        </section>

        <section className="strip">
          <div className="wrap strip-in">
            <article className="strip-item"><span className="strip-icon"><ShieldCheck size={26} weight="bold" /></span><b>Checked first</b><span>We check if they can receive it before money moves.</span></article>
            <article className="strip-item"><span className="strip-icon"><LinkSimple size={26} weight="bold" /></span><b>Waits safely</b><span>Not ready yet? They get a private claim link.</span></article>
            <article className="strip-item"><span className="strip-icon"><ArrowUUpLeft size={26} weight="bold" /></span><b>Returns itself</b><span>Unclaimed money comes back when time runs out.</span></article>
          </div>
        </section>

        <section className="demo" id="demo">
          <div className="wrap demo-in">
            <div>
              <p className="eyebrow">Demo</p>
              <h2>See it work.</h2>
              <p className="demo-lead">Send to an email, they open the claim link, the money lands. The short video is coming soon.</p>
            </div>
            <div className="demo-video" role="img" aria-label="Demo video placeholder, video coming soon">
              <span className="demo-play"><Play size={26} weight="fill" /></span>
              <b>Demo video coming soon</b>
            </div>
          </div>
        </section>

        <section className="story">
          <div className="wrap">
            <p className="eyebrow">How claiming works</p>
            <h2>They open one link. They tap claim. Done.</h2>
            <p className="story-lead">The receiver does not need to understand Stellar first. The claim page shows the amount, who sent it, and when it expires.</p>
            <div className="story-grid claim-grid">
              <article><span className="step-no">01</span><h3>You send</h3><p>Enter their email or Stellar address and send like normal.</p></article>
              <article><span className="step-no">02</span><h3>They open the link</h3><p>Share the private claim link with them. It shows exactly what they will receive.</p></article>
              <article><span className="step-no">03</span><h3>They tap Claim</h3><p>If their account needs setup, the claim page guides that first, then the money lands.</p></article>
            </div>
          </div>
        </section>


        <section className="builders">
          <div className="wrap split">
            <div className="split-copy">
              <p className="eyebrow eyebrow-light">Anyway Send · For builders</p>
              <h2>Add it to your app with one call.</h2>
              <p>Marketplaces and payouts. Send to people even when their wallet is not set up yet, then track every send in the Anyway Send dashboard.</p>
              <div className="hero-cta">
                <Link href="/developers" className="btn">Open Anyway Send</Link>
                <Link href="/docs" className="btn-ghost btn-light">Read the docs</Link>
              </div>
            </div>
            <pre className="code">{code}</pre>
          </div>
        </section>

        <section className="faq-wrap">
          <div className="wrap">
            <p className="eyebrow">Questions</p>
            <h2>Clear answers, no jargon.</h2>
            <div className="faq">
              {faqs.map(([question, answer]) => (
                <details key={question}><summary>{question}</summary><p>{answer}</p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-band">
          <h2>Pay people before they understand trustlines.</h2>
          <div className="hero-cta">
            <Link href="/wallet" className="btn btn-dark">Start free</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export const metadata: Metadata = pageMeta("Send money on Stellar, even if they are not ready", "Send USDC or XLM to someone even if their Stellar account is not ready. They claim with a link, or the money returns after expiry.", "/");
