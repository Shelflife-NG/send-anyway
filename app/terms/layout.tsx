import type { Metadata } from "next";
import { pageMeta } from "../seo";

export const metadata: Metadata = pageMeta(
  "Terms of Service",
  "Rules for Anyway Wallet and Anyway Send, including wallet responsibility, claim links, fees, and Stellar risks.",
  "/terms",
  true,
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
