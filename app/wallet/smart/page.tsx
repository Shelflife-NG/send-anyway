import { notFound } from "next/navigation";
import { testAssetIssuer } from "@/lib/stellar";
import SmartWalletApp from "./smart-wallet-app";

// The feature is accessible on preview deployments and local QA only. Even
// a production deployment with its flag enabled must not switch to Mainnet.
export const dynamic="force-dynamic";
export const metadata={title:"Passkey wallet",robots:{index:false,follow:false}};
export default function SmartWalletPage(){
  if(process.env.VERCEL_ENV==="production")notFound();
  let issuer:string|null=null;
  try{issuer=testAssetIssuer();}catch{}
  return <SmartWalletApp issuer={issuer}/>;
}
