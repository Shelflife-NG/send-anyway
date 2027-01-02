"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bank, Coins, ShieldCheck, CaretRight } from "@phosphor-icons/react";

const guides = [
  { href: "/blog/cash-out", title: "Turn crypto into cash", description: "Withdraw to a bank account or collect cash.", tone: "cash", Icon: Bank },
  { href: "/blog/get-xlm", title: "Get XLM for your wallet", description: "Fund your wallet and cover network fees.", tone: "fund", Icon: Coins },
  { href: "/blog/wallet-keys", title: "Keep your wallet safe", description: "Know what to share and what to keep private.", tone: "safe", Icon: ShieldCheck },
] as const;

export function ResourceCarousel() {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [manual, setManual] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [held, setHeld] = useState(false);
  const [focused, setFocused] = useState(false);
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

  function showGuide(index: number, smooth: boolean) {
    const element = track.current;
    if (!element) return;
    element.scrollTo({ left: (element.children[index] as HTMLElement).offsetLeft, behavior: smooth ? "smooth" : "instant" });
  }

  useEffect(() => {
    if (manual || hovered || held || focused || !visible || reducedMotion) return;
    const timer = window.setTimeout(() => showGuide((active + 1) % guides.length, active !== guides.length - 1), 8500);
    return () => window.clearTimeout(timer);
  }, [active, manual, hovered, held, focused, visible, reducedMotion]);

  return (
    <section className="home-guides" aria-label="Wallet guides" aria-roledescription="carousel"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <div ref={track} className="home-guide-track"
        onPointerDown={() => setHeld(true)}
        onPointerUp={() => setHeld(false)}
        onPointerLeave={() => setHeld(false)}
        onPointerCancel={() => { setHeld(false); setManual(true); }}
        onWheel={event => { if (event.deltaX || event.shiftKey) setManual(true); }}
        onScroll={() => {
          const element = track.current;
          if (!element) return;
          const closest = Array.from(element.children).reduce((best, child, index) =>
            Math.abs((child as HTMLElement).offsetLeft - element.scrollLeft) <
            Math.abs((element.children[best] as HTMLElement).offsetLeft - element.scrollLeft) ? index : best, 0);
          setActive(closest);
        }}>
        {guides.map(guide => {
          const Icon = guide.Icon;
          return <Link key={guide.href} href={guide.href} className={`home-guide home-guide-${guide.tone}`} aria-label={guide.title + ": read guide"}>
            <div className="home-guide-copy">
              <strong>{guide.title}</strong>
              <span>{guide.description}</span>
              <span className="home-guide-link">Read guide <CaretRight size={14} weight="bold"/></span>
            </div>
            <div className="home-guide-art" aria-hidden="true"><Icon size={44} weight="duotone"/></div>
          </Link>;
        })}
      </div>
      <div className="home-guide-controls">
        <div className="home-guide-dots" role="group" aria-label="Choose a guide (stops automatic rotation)">
          {guides.map((item, index) => <button key={item.href} type="button" aria-label={item.title} aria-current={active === index ? "true" : undefined}
            onClick={() => { setManual(true); showGuide(index, !reducedMotion); }}><span/></button>)}
        </div>
      </div>
    </section>
  );
}
