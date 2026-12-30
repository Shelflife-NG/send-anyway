"use client";

import { useEffect, useRef, useState } from "react";
import { CODE_RESEND_SECONDS, createCodeRequestGate, remainingCodeSeconds } from "../lib/email-code-policy.mjs";

export function useEmailCodeCooldown() {
  const gate = useRef(createCodeRequestGate());
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const update = () => setSeconds(remainingCodeSeconds(deadline));
    update();
    const timer = window.setInterval(() => {
      const left = remainingCodeSeconds(deadline);
      setSeconds(left);
      if (left === 0) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return {
    seconds,
    begin: () => gate.current.begin(),
    finish: (delay = CODE_RESEND_SECONDS) => {
      const next = gate.current.finish(delay);
      setDeadline(next);
      setSeconds(remainingCodeSeconds(next));
    },
  };
}

export function EmailCodeResend({ seconds, disabled, sending, onClick }: { seconds: number; disabled?: boolean; sending?: boolean; onClick: () => void }) {
  return <button type="button" className="btn-link email-code-resend" disabled={disabled || sending || seconds > 0} onClick={onClick}>
    {sending ? "Sending code…" : seconds > 0 ? `Resend code in ${seconds}s` : "Resend code"}
  </button>;
}
