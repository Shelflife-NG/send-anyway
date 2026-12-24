"use client";

// Fire-and-forget activity recording. It must never block or break the
// money action it records, so failures are swallowed here.
export function recordActivity(input: {
  wallet?: string | null;
  kind: string;
  title: string;
  detail?: string;
  amount?: string;
  asset?: string;
  status?: string;
  network?: string;
  txHash?: string;
  sendId?: string;
}) {
  if (!input.wallet || !/^G[A-Z2-7]{55}$/.test(input.wallet)) return;
  fetch("/api/activity", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    keepalive: true,
  }).catch(() => {});
}
