"use client";
import { useState } from "react";
import Link from "next/link";

export function LogoMark() {
  // Exact generated logo image. Do not redraw as SVG.
  return <img className="logo-mark" src="/anyway-logo.png?v=bceef7cc" alt="" aria-hidden="true" width={1024} height={1024} />;
}

export function Logo() {
  return <Link href="/" className="logo" aria-label="Anyway home"><LogoMark /><span className="logo-word">Anyway</span></Link>;
}

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  return (
    <header className="site-nav">
      <div className="site-nav-in">
        <Logo />
        <nav className="desktop-nav" aria-label="Main">
          <div className={`nav-menu${productOpen ? " open" : ""}`}>
            <button type="button" className="nav-menu-btn" aria-expanded={productOpen} onClick={() => setProductOpen(!productOpen)}>Product <span aria-hidden="true">▾</span></button>
            <div className="nav-drop">
              <Link href="/wallet" onClick={() => setProductOpen(false)}><b>Anyway Wallet</b><span>Send, receive, swap and claim</span></Link>
              <Link href="/developers" onClick={() => setProductOpen(false)}><b>Anyway Send</b><span>For developers: API keys and webhooks</span></Link>
              <Link href="/docs" onClick={() => setProductOpen(false)}><b>API and SDK</b><span>Build it into your app</span></Link>
            </div>
          </div>
          <Link href="/wallet">Anyway Wallet</Link>
          <Link href="/developers">Anyway Send</Link>
          <Link href="/pricing">Pricing</Link>
        </nav>
        <div className="site-actions">
          <Link href="/wallet" className="sign-in">Sign in</Link>
          <Link href="/wallet" className="btn">Start free</Link>
          <button type="button" className="mobile-menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
            <span /><span />
          </button>
        </div>
      </div>
      {open && (
        <nav className="mobile-nav" aria-label="Mobile">
          <Link href="/wallet" onClick={() => setOpen(false)}><b>Anyway Wallet</b><span>Send, receive, swap and claim</span></Link>
          <Link href="/developers" onClick={() => setOpen(false)}><b>Anyway Send</b><span>For developers: API keys and webhooks</span></Link>
          <Link href="/docs" onClick={() => setOpen(false)}><b>Anyway Send docs</b><span>API, SDK and webhooks</span></Link>
          <Link href="/pricing" onClick={() => setOpen(false)}><b>Pricing</b><span>Free to start</span></Link>
          <Link href="/wallet" onClick={() => setOpen(false)}><b>Sign in</b><span>Open your account</span></Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="wrap footer-in">
        <div>
          <Logo />
          <p>Send money to people, even if they are not ready to receive it yet.</p>
        </div>
        <nav>
          <div><b>Product</b><Link href="/wallet">Anyway Wallet</Link><Link href="/developers">Anyway Send</Link><Link href="/pricing">Pricing</Link></div>
          <div><b>Anyway Send</b><Link href="/docs">Docs</Link><Link href="/docs#webhooks">Webhooks</Link><Link href="/docs#quickstart">Quickstart</Link></div>
          <div><b>Legal</b><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link></div>
        </nav>
      </div>
    </footer>
  );
}
