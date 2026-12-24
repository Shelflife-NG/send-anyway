export const siteUrl = "https://anyway.treshtech.dev";

// Claim links, email logos and internal webhooks must use the new domain
// even if an old NEXT_PUBLIC_BASE_URL value is still set somewhere.
export function baseUrl(fallback = siteUrl) {
  const configured = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/$/, "");
  if (!configured) return fallback;
  if (configured === "https://sendanyway.treshtech.dev") return siteUrl;
  return configured;
}
