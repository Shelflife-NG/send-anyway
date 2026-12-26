"use client";
import { useEffect, useRef } from "react";
import { CheckCircle, CircleNotch, WarningCircle } from "@phosphor-icons/react";

export type FlowStage = "idle" | "checking" | "opening" | "waiting" | "sending" | "done" | "failed" | "pending";

const labels: Record<Exclude<FlowStage, "idle">, string> = {
  checking: "Checking the receiver",
  opening: "Opening your wallet",
  waiting: "Waiting for you to approve in your wallet",
  sending: "Sending on Stellar",
  done: "Done",
  pending: "Transfer pending confirmation",
  failed: "Something needs attention",
};

export function FlowStatus({ stage, message, label }: { stage: FlowStage; message?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || stage === "idle") return;
    const box = el.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [stage, message]);
  if (stage === "idle" && !message) return null;
  const active = stage === "checking" || stage === "opening" || stage === "waiting" || stage === "sending";
  const warning = stage === "done" && /could not email|copy the claim/i.test(message || "");
  return (
    <div ref={ref} className={`flow-status flow-${warning ? "warning" : stage}`} role="status" aria-live="polite">
      <span className="flow-status-icon" aria-hidden="true">
        {active ? <CircleNotch size={21} weight="bold" className="spin" /> : warning ? <WarningCircle size={21} weight="fill" /> : stage === "done" ? <CheckCircle size={21} weight="fill" /> : <WarningCircle size={21} weight="fill" />}
      </span>
      <span>
        <b>{label || (warning ? "Sent" : stage === "idle" ? "Update" : labels[stage])}</b>
        {message && <small>{message}</small>}
        {stage === "waiting" && <small>Approve there, then come back to this page. Keep this page open.</small>}
      </span>
    </div>
  );
}

export function FlowSteps({ stage }: { stage: FlowStage }) {
  const current = stage === "done" ? 3 : stage === "opening" || stage === "waiting" || stage === "sending" ? 2 : 1;
  return (
    <ol className="flow-steps" aria-label="Send progress">
      {["Details", "Approve", "Done"].map((name, index) => (
        <li key={name} className={current === index + 1 ? "on" : current > index + 1 ? "done" : ""}>
          <i>{current > index + 1 ? "✓" : index + 1}</i><span>{name}</span>
        </li>
      ))}
    </ol>
  );
}
