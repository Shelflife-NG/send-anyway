"use client";
import { useId, useEffect, useRef, useState } from "react";
import { Info } from "@phosphor-icons/react";

/** Tap, click or focus the information icon; Escape or outside click closes it. */
export function HelpTip({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [open,setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown",close); document.addEventListener("keydown",key);
    return () => { document.removeEventListener("pointerdown",close); document.removeEventListener("keydown",key); };
  },[open]);
  return <span className="help-tip" ref={ref}><button type="button" aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(v=>!v)}><Info size={18} weight="regular"/></button>{open && <span className="help-popover" id={id} role="note">{children}</span>}</span>;
}
