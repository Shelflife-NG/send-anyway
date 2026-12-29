"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export function LogoMark() {
  return <span className="logo-mark" aria-hidden="true"><img className="logo-light" src="/anyway-mark-black.svg" alt="" width={837} height={890}/><img className="logo-dark" src="/anyway-mark-white.svg" alt="" width={837} height={890}/></span>;
}

export function Logo() {
  return <Link href="/" className="logo" aria-label="Anyway home"><LogoMark /><span className="logo-word">Anyway</span></Link>;
}

export function SiteNav() {
  const [open, setOpen] = useState(false);
  useEffect(()=>{if(!open)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[open]);
  return (
    <header className="site-nav">
      <div className="site-nav-in">
        <Logo />
        <nav className="desktop-nav" aria-label="Main">
          <Link href="/wallet">Anyway Wallet</Link>
          <Link href="/developers">Anyway Send</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/docs">Docs</Link>
          <Link href="/blog">Blog</Link>
        </nav>
        <div className="site-actions">
          <Link href="/wallet" className="sign-in">Sign in</Link>
          <Link href="/wallet" className="btn">Get started</Link>
          <button type="button" className="mobile-menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-site-nav" onClick={() => setOpen(!open)}>
            <span /><span />
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-site-nav" className="mobile-nav" aria-label="Mobile">
          <Link href="/wallet" onClick={() => setOpen(false)}><b>Anyway Wallet</b><span>Send, receive, swap and claim</span></Link>
          <Link href="/developers" onClick={() => setOpen(false)}><b>Anyway Send</b><span>For developers: API keys and webhooks</span></Link>
          <Link href="/docs" onClick={() => setOpen(false)}><b>Anyway Send docs</b><span>API, SDK and webhooks</span></Link>
          <Link href="/pricing" onClick={() => setOpen(false)}><b>Pricing</b></Link>
          <Link href="/blog" onClick={() => setOpen(false)}><b>Blog</b><span>Wallet guides and security</span></Link>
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
          <p>Crypto payments on Stellar.</p>
        </div>
        <nav>
          <div><b>Product</b><Link href="/wallet">Anyway Wallet</Link><Link href="/developers">Anyway Send</Link><Link href="/pricing">Pricing</Link><Link href="/blog">Blog</Link></div>
          <div><b>Anyway Send</b><Link href="/docs">Docs</Link><Link href="/docs#webhooks">Webhooks</Link><Link href="/docs#quickstart">Quickstart</Link></div>
          <div><b>Legal</b><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link></div>
        </nav>
      </div>
    </footer>
  );
}
