import type { MetadataRoute } from "next";
import { siteUrl } from "./seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "/", changeFrequency: "weekly" as const, priority: 1 },
    { path: "/send", changeFrequency: "weekly" as const, priority: 0.9 },
    { path: "/pricing", changeFrequency: "monthly" as const, priority: 0.8 },
    { path: "/docs", changeFrequency: "weekly" as const, priority: 0.8 },
    { path: "/privacy", changeFrequency: "monthly" as const, priority: 0.5 },
    { path: "/terms", changeFrequency: "monthly" as const, priority: 0.5 },
  ];
  return pages.map((page) => ({ url: `${siteUrl}${page.path}`, lastModified: new Date(), changeFrequency: page.changeFrequency, priority: page.priority }));
}
