import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Archivo, Bricolage_Grotesque } from "next/font/google";
import { siteUrl, siteName, siteDescription } from "./seo";
import "./globals.css";
import "./design-system.css";
import { ToastProvider } from "./toast";
import { WalletCompletionProvider } from "./wallet/completion-context";

const body = Archivo({ subsets: ["latin"], variable: "--font-body" });
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fffdf2" }, { media: "(prefers-color-scheme: dark)", color: "#11110d" }],
  colorScheme: "light dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  title: {
    default: "Anyway | Send money on Stellar, even if they are not ready",
    template: "%s | Anyway",
  },
  description: siteDescription,
  keywords: ["Stellar payments", "send USDC", "claimable balance", "Stellar trustline", "payment links", "USDC claim link", "XLM payments", "Stellar API", "payment infrastructure"],
  authors: [{ name: "Tresh Tech", url: "https://tomiwa.treshtech.dev" }],
  creator: "Tresh Tech",
  publisher: "Tresh Tech",
  category: "Finance",
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  icons: {
    icon: [{ url: "/anyway-app-icon.png", sizes: "1024x1024", type: "image/png" }],
    apple: [{ url: "/anyway-app-icon.png", sizes: "1024x1024", type: "image/png" }],
    shortcut: "/anyway-app-icon.png",
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    siteName,
    locale: "en_NG",
    url: "/",
    title: "Anyway | Send money on Stellar, even if they are not ready",
    description: siteDescription,
    images: [{ url: "/opengraph-image?v=brand2", width: 1200, height: 630, alt: "Anyway. Send money on Stellar, even if they are not ready." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Anyway | Send money on Stellar, even if they are not ready",
    description: siteDescription,
    images: ["/twitter-image?v=brand2"],
  },
  formatDetection: { telephone: false, address: false, email: false },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: siteName,
      description: siteDescription,
      inLanguage: "en-NG",
    },
    {
      "@type": "WebApplication",
      "@id": `${siteUrl}/#app`,
      url: siteUrl,
      name: siteName,
      description: siteDescription,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      browserRequirements: "Requires JavaScript and a Stellar wallet to send.",
      isAccessibleForFree: true,
    },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce=(await headers()).get("x-nonce")??undefined;
  return (
    <html lang="en-NG" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <body>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: `(function(){try{var c=localStorage.getItem("anyway-theme")||"system";var d=c==="dark"||(c==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.dataset.themeChoice=c;document.documentElement.style.colorScheme=d?"dark":"light";document.addEventListener("pointerdown",function(){document.documentElement.dataset.input="pointer";},true);document.addEventListener("keydown",function(e){if(e.key==="Tab"||e.key.startsWith("Arrow"))document.documentElement.dataset.input="keyboard";},true);}catch(e){}})();` }} />
        <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
        <ToastProvider><WalletCompletionProvider>{children}</WalletCompletionProvider></ToastProvider>
      </body>
    </html>
  );
}
