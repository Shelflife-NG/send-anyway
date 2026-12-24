"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { House, Key, WebhooksLogo, ListBullets, Users, Gear, BookOpen, Wallet, DotsThree, X, ArrowSquareOut, Code } from "@phosphor-icons/react";
import { LogoMark } from "../site";
import { ModePill, ModeToggle, useWallet, short } from "../wallet";

const links = [
  { href: "/developers", name: "Overview", icon: House },
  { href: "/developers/keys", name: "API keys", icon: Key },
  { href: "/developers/webhooks", name: "Webhooks", icon: WebhooksLogo },
  { href: "/developers/transactions", name: "Transactions", icon: ListBullets },
  { href: "/developers/receivers", name: "Receivers", icon: Users },
  { href: "/developers/settings", name: "Settings", icon: Gear },
];

export function DeveloperShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { wallet, displayName } = useWallet();
  const [menu, setMenu] = useState(false);
  const [isDev, setIsDev] = useState<boolean | null>(null);

  useEffect(() => { setIsDev(localStorage.getItem("anyway-developer") === "yes"); }, []);
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  function answerDev(yes: boolean) {
    if (yes) { localStorage.setItem("anyway-developer", "yes"); setIsDev(true); }
    else router.push("/wallet");
  }

  if (isDev === null) return <div className="dev-gate"><p className="muted">Loading…</p></div>;

  if (!isDev) {
    return (
      <div className="dev-gate">
        <section className="dev-gate-card">
          <LogoMark />
          <p className="eyebrow">Anyway Send</p>
          <h1>Are you a developer?</h1>
          <p>This area is for building with the Anyway API: API keys, webhooks and your own email and wallet settings. If you just want to send or receive money, the wallet is for you.</p>
          <div className="dev-gate-actions">
            <button type="button" className="btn" onClick={() => answerDev(true)}><Code size={19} weight="bold" /> Yes, I am a developer</button>
            <button type="button" className="btn-ghost" onClick={() => answerDev(false)}><Wallet size={19} weight="bold" /> No, open my wallet</button>
          </div>
        </section>
      </div>
    );
  }

  const nav = (close = false) => (
    <nav aria-label="Developers">
      {links.map((link) => {
        const Icon = link.icon;
        return (
          <Link key={link.href} href={link.href} onClick={close ? () => setMenu(false) : undefined} className={path === link.href ? "on" : ""}>
            <Icon size={20} weight="duotone" /><span>{link.name}</span>
          </Link>
        );
      })}
      <div className="side-separator" role="separator"><span>Resources</span></div>
      <Link href="/docs" onClick={close ? () => setMenu(false) : undefined} className="side-external">
        <BookOpen size={20} weight="duotone" /><span>Anyway Send docs</span>
        <ArrowSquareOut size={15} weight="bold" className="side-external-icon" />
      </Link>
    </nav>
  );

  return (
    <div className="dev-shell">
      <aside className="dev-side">
        <Link href="/developers" className="wallet-brand"><LogoMark /><span>Anyway Send</span></Link>
        {nav()}
        <div className="dev-side-foot">
          <span className="side-foot-label">Money mode</span>
          <ModeToggle />
          <Link href="/wallet"><Wallet size={19} weight="duotone" /><span>Back to wallet</span></Link>
        </div>
      </aside>
      <div className="dev-body">
        <main className="main dev-main">
        <header className="dev-mini-top">
          <span className="dev-top-spacer" aria-hidden="true" />
          <ModePill />
          <Link href="/wallet" className="dev-profile" aria-label="Open wallet profile">
            <span className="dev-profile-text">{wallet ? `${displayName} · ${short(wallet)}` : "No wallet connected"}</span>
            <span className="wallet-avatar" aria-hidden="true">{wallet ? wallet.slice(1, 3).toUpperCase() : "A"}</span>
          </Link>
        </header>
        {children}
        </main>
      </div>
      <nav className="dev-bottom-nav" aria-label="Developers">
        {links.slice(0, 4).map((link) => {
          const Icon = link.icon;
          const name = link.name === "API keys" ? "Keys" : link.name === "Transactions" ? "Sends" : link.name;
          return (
            <Link key={link.href} href={link.href} className={path === link.href ? "on" : ""}>
              <Icon size={22} weight={path === link.href ? "fill" : "duotone"} /><span>{name}</span>
            </Link>
          );
        })}
        <button type="button" className={path === "/developers/receivers" || path === "/developers/settings" ? "on" : ""} aria-label="Open developer menu" aria-expanded={menu} onClick={() => setMenu(true)}>
          <DotsThree size={22} weight="bold" /><span>More</span>
        </button>
      </nav>
      {menu && (
        <>
          <button type="button" className="drawer-scrim" aria-label="Close menu" onClick={() => setMenu(false)} />
          <aside className="mobile-drawer">
            <div className="drawer-brand">
              <LogoMark /><b>Anyway Send</b>
              <button type="button" aria-label="Close menu" onClick={() => setMenu(false)}><X size={21} weight="bold" /></button>
            </div>
            {nav(true)}
            <div className="drawer-links">
              <Link href="/wallet" onClick={() => setMenu(false)}><Wallet size={21} weight="duotone" />Back to wallet</Link>
            </div>
            <div className="drawer-foot">
              <div className="drawer-foot-row"><span>Money mode</span><ModeToggle /></div>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
