import type { Metadata } from "next";
import { pageMeta } from "../seo";

export const metadata: Metadata = pageMeta(
  "Privacy Policy",
  "What Anyway collects, why it needs it, who processes it, and what stays public on Stellar.",
  "/privacy",
  true,
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
