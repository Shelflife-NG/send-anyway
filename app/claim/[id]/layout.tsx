import type { Metadata } from "next";
import { pageMeta } from "../../seo";

export const metadata: Metadata = pageMeta("Claim your money", "Open your private Anyway link to claim money sent to you on Stellar.", "/claim", false);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
