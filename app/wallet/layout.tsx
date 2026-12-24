import type { Metadata } from "next";
import { pageMeta } from "../seo";

export const metadata: Metadata = pageMeta("Anyway Wallet", "Your Anyway wallet. Send, receive, claim and track money on Stellar.", "/wallet", false);

export default function WalletLayout({ children }: { children: React.ReactNode }) { return children; }
