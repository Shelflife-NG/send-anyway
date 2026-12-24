"use client";
import { useState } from "react";

export function ClaimShareActions({ link, email, amount, asset, onCopied }: {
  link: string;
  email?: string;
  amount?: string | number;
  asset?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!link) return null;
  const cleanAsset = String(asset || "").replace(/ \(.*\)$/, "");
  const moneyText = amount ? `${amount} ${cleanAsset}`.trim() : "money";
  const subject = "Money waiting for you";
  const body = [
    "Hi,",
    "",
    `I sent you ${moneyText} with Anyway. Open this private link to claim it:`,
    link,
    "",
    "Keep the link private. Anyone with the full link can claim it.",
  ].join("\n");
  const canEmail = Boolean(email?.includes("@"));
  return (
    <div className="success-actions">
      <button type="button" className="btn-ghost" onClick={async () => {
        await navigator.clipboard?.writeText(link);
        setCopied(true);
        onCopied?.();
        setTimeout(() => setCopied(false), 1600);
      }}>{copied ? "Claim link copied" : "Copy claim link"}</button>
      {typeof navigator !== "undefined" && "share" in navigator && (
        <button type="button" className="btn-ghost" onClick={() => navigator.share({ title: subject, text: body, url: link }).catch(() => {})}>Share claim link</button>
      )}
      {canEmail && (
        <a className="btn-ghost" href={`mailto:${encodeURIComponent(email!)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Email them yourself</a>
      )}
    </div>
  );
}
