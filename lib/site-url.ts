export const siteUrl = "https://anyway.treshtech.dev";

// Preview mail must stay on the same deployment/isolated database, never on
// the official production domain. Vercel's server-side system env is trusted.
export function baseUrl(fallback = siteUrl) {
  if(process.env.VERCEL_ENV==="preview"){
    const host=process.env.VERCEL_BRANCH_URL||process.env.VERCEL_URL;
    if(host&&/^[a-z0-9-]+\.vercel\.app$/i.test(host))return "https://"+host;
  }
  const configured = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/$/, "");
  if (!configured) return fallback;
  if (configured === "https://sendanyway.treshtech.dev") return siteUrl;
  return configured;
}
