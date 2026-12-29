import Link from "next/link";
export function FundingHelp({live,low=false}:{live:boolean;low?:boolean}){
  if(!live)return null;
  return <div className="wallet-funding-links" aria-label="Network fee help">
    {low&&<span>Stellar charges transaction fees in XLM, even when sending USDC.</span>}
    <Link href="/blog/get-xlm">Get XLM</Link>
    <Link href="/blog/network-fees">About network fees</Link>
  </div>;
}
