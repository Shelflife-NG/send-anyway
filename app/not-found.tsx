import Link from "next/link";
import { Logo } from "./site";
export default function NotFound() {
  return <main className="page-status-screen"><div className="page-status-error">
    <Logo />
    <div className="page-status-code" aria-hidden="true">404</div>
    <h1>Page not found</h1>
    <p>The page may have moved, or the link may be incorrect.</p>
    <div className="page-status-actions"><Link href="/wallet" className="btn">Open wallet</Link><Link href="/" className="btn-ghost">Back to home</Link></div>
  </div></main>;
}
