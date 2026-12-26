"use client";
import { useEffect, useState } from "react";
import { useToast } from "./toast";

// One receipt link for send, claim and swap. Anyone with the link sees a
// simple receipt: amount, status, date, masked people, transaction proof.
// No claim token, no full email, nothing that can move money.
export function receiptPath(id: string) {
  return `/receipt/${id}`;
}

export function ReceiptActions({ id, label = "View receipt", showView = true }: { id: string; label?: string; showView?: boolean }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const [canShare,setCanShare]=useState(false);
  useEffect(()=>setCanShare(typeof navigator.share==="function"),[]);
  if (!id) return null;
  const link = typeof window !== "undefined" ? `${window.location.origin}${receiptPath(id)}` : receiptPath(id);
  return (
    <div className="success-actions receipt-actions">
      {showView && <a className="btn-ghost" href={receiptPath(id)}>{label}</a>}
      <button type="button" className="btn-ghost" onClick={async () => {
        try { await navigator.clipboard.writeText(link); } catch { toast("Could not copy the receipt link.", "err"); return; }
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}>{copied ? "Receipt link copied" : "Copy receipt link"}</button>
      {canShare && (
        <button type="button" className="btn-ghost" onClick={() => navigator.share({ title: "Anyway receipt", url: link }).catch(() => {})}>Share receipt</button>
      )}
    </div>
  );
}
