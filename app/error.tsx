"use client";
import Link from "next/link";
import { Logo } from "./site";
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="page-status-screen"><div className="page-status-error">
    <Logo /><h1>Something went wrong</h1>
    <p>We couldn't load this page. If you were sending money, check Activity before sending again.</p>
    <div className="page-status-actions"><button type="button" className="btn" onClick={reset}>Try again</button><Link href="/wallet/activity" className="btn-ghost">Activity</Link></div>
  </div></main>;
}
