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
function GuideText({text}:{text:string}){
  return <>{text.split(/(\[[^\]]+\]\((?:\/blog\/[a-z-]+|https:\/\/[^)\s]+)\))/g).map((part,i)=>{
    const match=part.match(/^\[([^\]]+)\]\((\/blog\/[a-z-]+|https:\/\/[^)\s]+)\)$/);
    if(!match)return part;
    return match[2].startsWith("/")?<Link key={i} href={match[2]}>{match[1]}</Link>:<a key={i} href={match[2]} target="_blank" rel="noopener noreferrer">{match[1]}</a>;
  })}</>;
}
export default async function ArticlePage({params}:Props){
  const a=articleBySlug((await params).slug);
  if(!a)notFound();
  return <><SiteNav/><main className="wrap learn-page learn-article">
    <Link href="/blog" className="learn-back">‹ All guides</Link>
    <article><header className="learn-header"><p className="learn-category-label">{a.category}</p><h1>{a.title}</h1><p>{a.description}</p></header>
    {a.sections.map(s=><section key={s.heading} className="learn-prose"><h2>{s.heading}</h2>{s.paragraphs.map(p=><p key={p}><GuideText text={p}/></p>)}{s.steps&&<ol className="guide-steps">{s.steps.map(step=><li key={step}><GuideText text={step}/></li>)}</ol>}</section>)}
    {a.sources&&<section className="learn-prose"><h2>Useful resources</h2><ul>{a.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>)}</ul></section>}
    </article><section className="learn-related"><h2>Related guides</h2><ul>{a.related.map(slug=>{const related=articleBySlug(slug);return related?<li key={slug}><Link href={"/blog/"+slug}>{related.title}</Link></li>:null;})}</ul></section>
    <Link href="/wallet" className="btn">Open wallet</Link>
  </main><SiteFooter/></>;
}
