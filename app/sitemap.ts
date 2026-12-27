import type { MetadataRoute } from "next";
import { siteUrl } from "./seo";
import { articles } from "./blog/articles";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "/", changeFrequency: "weekly" as const, priority: 1 },
    { path: "/send", changeFrequency: "weekly" as const, priority: 0.9 },
    { path: "/pricing", changeFrequency: "monthly" as const, priority: 0.8 },
    { path: "/docs", changeFrequency: "weekly" as const, priority: 0.8 },
    { path: "/blog", changeFrequency: "weekly" as const, priority: 0.8 },
    ...articles.map(a=>({path:"/blog/"+a.slug,changeFrequency:"monthly" as const,priority:0.7})),
    { path: "/privacy", changeFrequency: "monthly" as const, priority: 0.5 },
    { path: "/terms", changeFrequency: "monthly" as const, priority: 0.5 },
  ];
  return pages.map((page) => ({ url: `${siteUrl}${page.path}`, lastModified: new Date(), changeFrequency: page.changeFrequency, priority: page.priority }));
}
