"use client";
import Link from "next/link";

// One receipt entry point. Downloading and sharing belong on the receipt itself.
export function receiptPath(id: string) {
  return `/receipt/${id}`;
}

export function ReceiptActions({ id, label = "View receipt", compact = false }: { id: string; label?: string; compact?: boolean }) {
  if (!id) return null;
  return <Link className={compact ? "receipt-inline-link" : "btn-ghost receipt-entry"} href={receiptPath(id)}>{label}</Link>;
}
