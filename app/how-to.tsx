"use client";
import { useEffect, useState } from "react";
import { useDialogFocus } from "./dialog-focus";

// First-time guide: one short step per screen, Next or Skip. Details live
// here and behind "How to" links, not packed onto the working screens.
export function HowTo({ id, title, steps, forceOpen, onClose }: {
  id: string;
  title: string;
  steps: { heading: string; text: string }[];
  forceOpen?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (forceOpen) { setOpen(true); setStep(0); return; }
    setOpen(false);
  }, [id, forceOpen]);

  function close() {
    try { localStorage.setItem(`anyway-howto-${id}`, "seen"); } catch {}
    setOpen(false);
    onClose?.();
  }

  const dialog = useDialogFocus(open, close);
  if (!open) return null;
  const current = steps[step];
  const last = step === steps.length - 1;
  return (
    <div ref={dialog as any} tabIndex={-1} className="approval-scrim" role="dialog" aria-modal="true" aria-label={title}>
      <section className="approval-sheet howto-sheet">
        <div className="onboarding-progress" aria-hidden="true">
          {steps.map((_, index) => <span key={index} className={index <= step ? "on" : ""} />)}
        </div>
        <p className="howto-kicker">{title} · {step + 1} of {steps.length}</p>
        <h2>{current.heading}</h2>
        <p className="approval-detail">{current.text}</p>
        <div className="row">
          <button type="button" className="btn-ghost" onClick={close}>Skip</button>
          <button
            type="button"
            className="btn"
            onClick={() => (last ? close() : setStep(step + 1))}
          >
            {last ? "Got it" : "Next"}
          </button>
        </div>
      </section>
    </div>
  );
}
