"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bank, Coins, ShieldCheck, CaretRight, Pause, Play } from "@phosphor-icons/react";

const guides = [
  { href: "/blog/cash-out", title: "Turn crypto into cash", description: "Withdraw to a bank account or collect cash.", tone: "cash", Icon: Bank },
  { href: "/blog/get-xlm", title: "Get XLM for your wallet", description: "Fund your wallet and cover network fees.", tone: "fund", Icon: Coins },
  { href: "/blog/wallet-keys", title: "Keep your wallet safe", description: "Know what to share and what to keep private.", tone: "safe", Icon: ShieldCheck },
] as const;

export function ResourceCarousel() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(media.matches);
    const updateVisibility = () => setVisible(!document.hidden);
    updateMotion(); updateVisibility();
    media.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      media.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);
  useEffect(() => {
    if (paused || interacting || !visible || reducedMotion) return;
    const timer = window.setTimeout(() => setActive((index) => (index + 1) % guides.length), 8500);
    return () => window.clearTimeout(timer);
  }, [active, paused, interacting, visible, reducedMotion]);
  const guide = guides[active];
  const Icon = guide.Icon;
  return (
    <section className="home-guides" aria-label="Wallet guides" aria-roledescription="carousel"
      onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)}
      onFocusCapture={(event) => { if (!(event.target instanceof HTMLElement && event.target.closest(".home-guide-pause"))) setPaused(true); }}>
      <Link href={guide.href} className={`home-guide home-guide-${guide.tone}`} aria-label={guide.title + " — read guide"}>
        <div className="home-guide-copy" key={guide.href}>
          <strong>{guide.title}</strong>
          <span>{guide.description}</span>
          <span className="home-guide-link">Read guide <CaretRight size={14} weight="bold"/></span>
        </div>
        <div className="home-guide-art" aria-hidden="true"><Icon size={44} weight="duotone"/></div>
      </Link>
      <div className="home-guide-controls">
        <div className="home-guide-dots" role="group" aria-label="Choose a guide">
          {guides.map((item, index) => <button key={item.href} type="button" aria-label={item.title} aria-current={active === index ? "true" : undefined}
            onClick={() => { setActive(index); setPaused(true); }}><span/></button>)}
        </div>
        {!reducedMotion && <button type="button" className="home-guide-pause" aria-label={paused ? "Resume guide rotation" : "Pause guide rotation"} onClick={() => setPaused((value) => !value)}>{paused ? <Play size={15} weight="fill"/> : <Pause size={15} weight="fill"/>}</button>}
      </div>
    </section>
  );
}
