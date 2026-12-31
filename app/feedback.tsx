"use client";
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

export function isFlowActive(stage: FlowStage) {
  return stage === "checking" || stage === "opening" || stage === "waiting" || stage === "sending";
}

export function FlowStatus({ stage, message, label, exclusive = false }: { stage: FlowStage; message?: string; label?: string; exclusive?: boolean }) {
  if (stage === "idle" && !message) return null;
  const active = isFlowActive(stage);
  const warning = stage === "done" && /could not email|copy the claim/i.test(message || "");
  return (
    <div className={`flow-status flow-${warning ? "warning" : stage}${exclusive ? " flow-exclusive" : ""}`} role="status" aria-live="polite">
      <span className="flow-status-icon" aria-hidden="true">
        {active ? <CircleNotch size={21} weight="bold" className="spin" /> : warning ? <WarningCircle size={21} weight="fill" /> : stage === "done" ? <CheckCircle size={21} weight="fill" /> : <WarningCircle size={21} weight="fill" />}
      </span>
      <span>
        <b>{active && message ? message : label || (warning ? "Sent" : stage === "idle" ? "Update" : labels[stage])}</b>
        {!active && message && <small>{message}</small>}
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

