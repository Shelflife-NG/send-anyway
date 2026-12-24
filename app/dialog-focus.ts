"use client";
import { useEffect, useRef } from "react";

export function useDialogFocus(open: boolean, close: () => void, locked = false) {
  const ref = useRef<HTMLElement | null>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  useEffect(() => {
    if (!open || !ref.current) return;
    const el = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    const items = () => [...el.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter(x => x.getClientRects().length > 0);
    (items()[0] || el).focus();
    const key = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (!el.isConnected || dialogs.item(dialogs.length - 1) !== el) return;
      if (event.key === "Escape" && !lockedRef.current) { event.preventDefault(); closeRef.current(); }
      if (event.key === "Tab") {
        const controls = items();
        if (!controls.length) { event.preventDefault(); el.focus(); return; }
        if (event.shiftKey && (document.activeElement === controls[0] || !el.contains(document.activeElement))) { event.preventDefault(); controls.at(-1)?.focus(); }
        else if (!event.shiftKey && (document.activeElement === controls.at(-1) || !el.contains(document.activeElement))) { event.preventDefault(); controls[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); if (previous?.isConnected) previous.focus(); };
  }, [open]);
  return ref;
}
