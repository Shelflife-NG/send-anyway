import { NextResponse } from "next/server";
import { normalizeMarketRates } from "../../../lib/wallet-valuation.mjs";

// Shared, read-only reference prices. No addresses, balances or credentials leave Anyway.
export async function GET() {
  try {
    const options: RequestInit & { next: { revalidate: number } } = {
      next: { revalidate: 120 }, signal: AbortSignal.timeout(8000),
      headers: { accept: "application/json" }
    };
    const response = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=USD", options);
    if (!response.ok) throw Error("Market rates unavailable");
    const rates = normalizeMarketRates(await response.json());
    if (!rates || (rates.xlmUsd === null && rates.usdcUsd === null)) throw Error("Market rates unavailable");
    return NextResponse.json({rates}, {headers:{"Cache-Control":"public, max-age=60, s-maxage=120, stale-while-revalidate=60"}});
  } catch {
    return NextResponse.json({error:"Market rates unavailable"}, {status:503,headers:{"Cache-Control":"no-store"}});
  }
}
