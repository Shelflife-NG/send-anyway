import { guardRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const blocked=await guardRequest(req,"wallet-directory-read",60);if(blocked)return blocked;
  const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  if (!projectId) return NextResponse.json({ error: "Mobile wallet connection is not set up yet." }, { status: 503 });
  const mode = req.nextUrl.searchParams.get("mode") === "live" ? "live" : "test";
  const chain = mode === "live" ? "stellar:pubnet" : "stellar:testnet";
  try {
    const res = await fetch(
      `https://explorer-api.walletconnect.com/v3/wallets?projectId=${projectId}&chains=${chain}&entries=100&page=1`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) throw new Error(`WalletGuide ${res.status}`);
    const data = await res.json();
    const featured = ["Varial", "Scopuly", "LOBSTR Wallet", "HOT Wallet"];
    const wallets = Object.values<any>(data.listings || {})
      .filter((wallet) => wallet.chains?.includes(chain))
      .map((wallet) => ({
        id: wallet.id,
        name: String(wallet.name || "").trim(),
        native: wallet.mobile?.native || undefined,
        universal: wallet.mobile?.universal || undefined,
        image: wallet.image_url?.sm,
      }))
      .sort((a, b) => {
        const rank = (name: string) => {
          const index = featured.indexOf(name);
          return index === -1 ? 99 : index;
        };
        return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
      });
    return NextResponse.json({ chain, wallets });
  } catch {
    return NextResponse.json({ error: "Wallet list could not load." }, { status: 502 });
  }
}
