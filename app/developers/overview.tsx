"use client";
import Link from "next/link";
import { BookOpen, Key, WebhooksLogo, Code, ArrowRight, Wallet } from "@phosphor-icons/react";
import { useWallet } from "../wallet";

const links = [
  {href:"/docs", title:"Read the API docs", icon:BookOpen},
  {href:"/developers/keys", title:"API keys", icon:Key},
  {href:"/developers/api-test", title:"Test a destination", icon:Code},
  {href:"/developers/settings", title:"Configure delivery", icon:WebhooksLogo},
];
export default function DevelopersOverview(){
  const {wallet}=useWallet();
  return <><header className="topbar"><h1>Developer workspace</h1></header>
  {!wallet&&<section className="wallet-card-box dev-connect"><Wallet size={26}/><div><h2>Connect your wallet</h2></div><Link href="/wallet" className="btn">Connect wallet</Link></section>}
  <div className="dev-start-grid">{links.map(({href,title,icon:Icon})=><Link key={href} href={href} className="dev-start-link"><Icon size={25} weight="duotone"/><div><h2>{title}</h2></div><ArrowRight size={18}/></Link>)}</div>
  <section className="wallet-card-box dev-monitor"><h2>Monitor your integration</h2><Link href="/developers/transactions">Transactions <ArrowRight size={18}/></Link><Link href="/developers/receivers">Receivers <ArrowRight size={18}/></Link><Link href="/developers/webhooks">Webhook events <ArrowRight size={18}/></Link></section></>;
}
