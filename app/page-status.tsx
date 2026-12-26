"use client";
import Link from "next/link";

export function PageStatus({ title, detail, onRetry, compact = false, home = false }: {
  title: string; detail?: string; onRetry?: () => void; compact?: boolean; home?: boolean;
}) {
  const loading = !onRetry && !home;
  return <section className={`page-status${compact ? " page-status-compact" : ""}`} role={loading ? "status" : undefined} aria-live={loading ? "polite" : undefined} aria-busy={loading || undefined}>
    {loading && <span className="page-status-spinner" aria-hidden="true" />}
    {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
    {detail && <p>{detail}</p>}
    {onRetry && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
    {home && <Link href="/wallet" className="btn">Open wallet</Link>}
  </section>;
}
