import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Anyway",
    short_name: "Anyway",
    description: "Send money on Stellar, even if they are not ready.",
    start_url: "/wallet",
    scope: "/",
    display: "standalone",
    background_color: "#ebd272",
    theme_color: "#ebd272",
    lang: "en-NG",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/anyway-app-icon.png", sizes: "1024x1024", type: "image/png", purpose: "any" },
    ],
  };
}
