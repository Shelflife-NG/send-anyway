import { notFound } from "next/navigation";
import WalletApp from "../wallet-app";
const sections = ["send", "receive", "receive-address", "receive-request", "receive-setup", "receive-incoming", "swap", "activity", "settings", "claim"];
export function generateStaticParams() { return sections.map(section=>({section})); }
export default async function WalletSection({params}: {params: Promise<{section:string}>}) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  return <WalletApp initialTab={section}/>;
}
