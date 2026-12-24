import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Anyway",
    short_name: "Anyway",
    description: "Send money on Stellar, even if they are not ready.",
    start_url: "/wallet",
    scope: "/",
    display: "standalone",
    background_color: "#fdda24",
    theme_color: "#fdda24",
    lang: "en-NG",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/anyway-logo.png?v=bceef7cc", sizes: "1024x1024", type: "image/png", purpose: "any" },
    ],
  };
}
