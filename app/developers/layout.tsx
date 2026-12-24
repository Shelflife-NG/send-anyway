import type { Metadata } from "next";
import { pageMeta } from "../seo";
import { DeveloperShell } from "./shell";

export const metadata: Metadata = pageMeta("Anyway Send", "Anyway Send developer dashboard. API keys, webhooks, transactions and settings.", "/developers", false);

export default function DevelopersLayout({ children }: { children: React.ReactNode }) {
  return <DeveloperShell>{children}</DeveloperShell>;
}
