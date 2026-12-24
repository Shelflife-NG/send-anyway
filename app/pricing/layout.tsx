import type { Metadata } from "next";
import { pageMeta } from "../seo";

export const metadata: Metadata = pageMeta("Pricing", "Start free, then pay per claimed send or choose a monthly plan for the Anyway API, claim links and webhooks.", "/pricing", true);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
