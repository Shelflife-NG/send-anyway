import type { Metadata } from "next";

import { siteUrl } from "../lib/site-url";

export { siteUrl };
export const siteName = "Anyway";
export const siteDescription = "Send USDC or XLM by email or Stellar wallet. Private claim links and Stellar payment infrastructure.";

export function pageMeta(title: string, description: string, path: string, index = true): Metadata {
  const fullTitle = path === "/" ? `${siteName} | ${title}` : `${title} | ${siteName}`;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: path },
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: "website",
      siteName,
      locale: "en_NG",
      url: path,
      title: { absolute: fullTitle },
      description,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Anyway. Send money on Stellar." }],
    },
    twitter: {
      card: "summary_large_image",
      title: { absolute: fullTitle },
      description,
      images: ["/twitter-image"],
    },
  };
}
