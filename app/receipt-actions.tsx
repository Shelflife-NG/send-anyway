"use client";
import { useState } from "react";

// One receipt link for send, claim and swap. Anyone with the link sees a
// simple receipt: amount, status, date, masked people, transaction proof.
// No claim token, no full email, nothing that can move money.
export function receiptPath(id: string) {
  return `/receipt/${id}`;
}

export function ReceiptActions({ id, label = "View receipt" }: { id: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  if (!id) return null;
  const link = typeof window !== "undefined" ? `${window.location.origin}${receiptPath(id)}` : receiptPath(id);
  return (
    <div className="success-actions receipt-actions">
      <a className="btn-ghost" href={receiptPath(id)}>{label}</a>
      <button type="button" className="btn-ghost" onClick={async () => {
        await navigator.clipboard?.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}>{copied ? "Receipt link copied" : "Copy receipt link"}</button>
      {typeof navigator !== "undefined" && "share" in navigator && (
        <button type="button" className="btn-ghost" onClick={() => navigator.share({ title: "Anyway receipt", url: link }).catch(() => {})}>Share receipt</button>
      )}
    </div>
  );
}
