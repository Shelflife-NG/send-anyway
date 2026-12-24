"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { List, X } from "@phosphor-icons/react";
import { LogoMark } from "../site";

function DocsLinks({ close }: { close?: () => void }) {
  return (
    <>
      <p className="docs-side-title">API docs</p>
      <p>Get started</p>
      <a href="#overview" className="on" onClick={close}>Overview</a>
      <a href="#quickstart" onClick={close}>Quickstart</a>
      <a href="#routing" onClick={close}>How routing works</a>
      <p>API</p>
      <a href="#check" onClick={close}>Destination check</a>
      <a href="#sends" onClick={close}>Sends</a>
      <a href="#webhooks" onClick={close}>Webhooks</a>
      <p>Wallet and claim</p>
      <a href="#wallet" onClick={close}>Wallet and claim onboarding</a>
      <a href="#mistakes" onClick={close}>Wrong email, cancel, resend</a>
      <p>Product</p>
      <Link href="/pricing" onClick={close}>Pricing</Link>
      <Link href="/developers" onClick={close}>Developer dashboard</Link>
    </>
  );
}

export function DocsNav() {
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);
  return (
    <>
      <button type="button" className="docs-menu-btn" aria-label="Open docs menu" aria-expanded={menu} onClick={() => setMenu(true)}>
        <List size={20} weight="bold" /> Docs menu
      </button>
      <aside className="docs-side" aria-label="API docs"><DocsLinks /></aside>
      {menu && (
        <>
          <button type="button" className="drawer-scrim" aria-label="Close docs menu" onClick={() => setMenu(false)} />
          <aside className="mobile-drawer docs-drawer" aria-label="API docs menu">
            <div className="drawer-brand"><LogoMark /><b>API docs</b>
              <button type="button" aria-label="Close docs menu" onClick={() => setMenu(false)}><X size={21} weight="bold" /></button>
            </div>
            <nav className="docs-drawer-nav"><DocsLinks close={() => setMenu(false)} /></nav>
          </aside>
        </>
      )}
    </>
  );
}
