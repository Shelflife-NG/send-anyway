import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { SiteNav,SiteFooter } from "../../site";
import { articles,articleBySlug } from "../articles";
export function generateStaticParams(){return articles.map(a=>({slug:a.slug}));}
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const a=articleBySlug((await params).slug);
  return a?{title:a.title,description:a.description,alternates:{canonical:"/blog/"+a.slug}}:{title:"Guide not found"};
}
function GuideParagraph({text}:{text:string}){
  return <p>{text.split(/(\[[^\]]+\]\(\/blog\/[a-z-]+\))/g).map((part,i)=>{
    const match=part.match(/^\[([^\]]+)\]\((\/blog\/[a-z-]+)\)$/);
    return match?<Link key={i} href={match[2]}>{match[1]}</Link>:part;
  })}</p>;
}
export default async function ArticlePage({params}:Props){
  const a=articleBySlug((await params).slug);
  if(!a)notFound();
  return <><SiteNav/><main className="wrap learn-page learn-article">
    <Link href="/blog" className="learn-back">‹ All guides</Link>
    <article><header className="learn-header"><p className="learn-category-label">{a.category}</p><h1>{a.title}</h1><p>{a.description}</p></header>
    {a.sections.map(s=><section key={s.heading} className="learn-prose"><h2>{s.heading}</h2>{s.paragraphs.map(p=><GuideParagraph key={p} text={p}/>)}</section>)}
    {a.sources&&<section className="learn-prose"><h2>Useful resources</h2><ul>{a.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>)}</ul></section>}
    </article><section className="learn-related"><h2>Related guides</h2><ul>{a.related.map(slug=>{const related=articleBySlug(slug);return related?<li key={slug}><Link href={"/blog/"+slug}>{related.title}</Link></li>:null;})}</ul></section>
    <Link href="/wallet" className="btn">Open wallet</Link>
  </main><SiteFooter/></>;
}
