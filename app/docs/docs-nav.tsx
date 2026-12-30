"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { List, X } from "@phosphor-icons/react";
import { LogoMark } from "../site";
import { useDialogFocus } from "../dialog-focus";
const groups = [
  { label: "Get started", links: [["overview", "Overview"], ["quickstart", "Quickstart"], ["routing", "How routing works"]] },
  { label: "API", links: [["check", "Destination check"], ["recovery", "Prepare and recover"], ["sends", "Sends"], ["webhooks", "Webhooks"]] },
  { label: "Wallet and claim", links: [["wallet", "Wallet and claim onboarding"], ["mistakes", "Resend and return unclaimed funds"]] },
];
function DocsLinks({ close, current, select }: { close?: () => void; current: string; select: (id: string) => void }) {
  return <><p className="docs-side-title">API docs</p>
    {groups.map(group => <div key={group.label}><p>{group.label}</p>{group.links.map(([id, label]) => <a href={"#" + id} key={id} aria-current={current === id ? "location" : undefined} className={current === id ? "on" : ""} onClick={() => { select(id); close?.(); }}>{label}</a>)}</div>)}
    <p>Product</p><Link href="/pricing" onClick={close}>Pricing</Link><Link href="/developers" onClick={close}>Developer dashboard</Link>
  </>;
}
export function DocsNav() {
  const [menu, setMenu] = useState(false);
  const [current, setCurrent] = useState("overview");
  const dialog = useDialogFocus(menu, () => setMenu(false));
  useEffect(() => {
    const sync = () => {
      const headings = [...document.querySelectorAll<HTMLElement>(".docs-body h1[id], .docs-body h2[id]")];
      const active = headings.filter(el => el.getBoundingClientRect().top < 160).at(-1) || headings[0];
      if (active) setCurrent(active.id);
    };
    sync(); window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("hashchange", sync);
    return () => { window.removeEventListener("scroll", sync); window.removeEventListener("hashchange", sync); };
  }, []);
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);
  return <>
    <button type="button" className="docs-menu-btn" aria-label="Open docs menu" aria-expanded={menu} onClick={() => setMenu(true)}><List size={20} /> Docs menu</button>
    <aside className="docs-side" aria-label="API docs"><DocsLinks current={current} select={setCurrent} /></aside>
    {menu && <><button className="drawer-scrim" aria-label="Close docs menu" onClick={() => setMenu(false)} />
      <aside ref={dialog as any} className="mobile-drawer docs-drawer" role="dialog" aria-modal="true" aria-label="API docs menu" tabIndex={-1}>
        <div className="drawer-brand"><LogoMark /><b>API docs</b><button aria-label="Close docs menu" onClick={() => setMenu(false)}><X size={21} /></button></div>
        <nav className="docs-drawer-nav"><DocsLinks current={current} select={setCurrent} close={() => setMenu(false)} /></nav>
      </aside></>}
  </>;
}

