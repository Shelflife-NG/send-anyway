import type { Metadata } from "next";
import { pageMeta } from "../seo";

export const metadata: Metadata = pageMeta("Send money", "Connect a Stellar wallet and send USDC or XLM. If the receiver is not ready, they get a claim link and the money waits safely.", "/send", true);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
