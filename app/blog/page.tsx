import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav,SiteFooter } from "../site";
import { articles } from "./articles";
export const metadata: Metadata = { title:"Blog",description:"Practical guides for using Anyway, getting XLM, cashing out and securing your wallet.",alternates:{canonical:"/blog"} };
export default function BlogPage(){
  return <><SiteNav/><main className="wrap learn-page">
    <header className="learn-header"><h1>Blog</h1><p>Make the most of your wallet, one step at a time.</p></header>
    {["Getting started","Payments","Security"].map(category=><section key={category} className="learn-category"><h2>{category}</h2><div className="learn-grid">{articles.filter(a=>a.category===category).map(a=><Link key={a.slug} href={"/blog/"+a.slug} className="learn-card"><h3>{a.title}</h3><p>{a.description}</p><span>Read guide <span aria-hidden="true">›</span></span></Link>)}</div></section>)}
  </main><SiteFooter/></>;
}
