import { consumeProof } from "@/lib/proof-use";
import { NextRequest, NextResponse } from "next/server";
import { verifySenderProof } from "@/lib/vault";
import { mintOwnerToken, OWNER_COOKIE } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "owner-session"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const owner = String(body.owner || "");
  if (!/^G[A-Z2-7]{55}$/.test(owner)) {
    return NextResponse.json({ error: "Connect your wallet first." }, { status: 400 });
  }
  const network = body.network === "mainnet" ? "mainnet" : "testnet";
  const ok = verifySenderProof({ sender: owner, network }, String(body.proofXdr || ""), {
    name: "anyway-owner-session",
    maxAgeMs: 5 * 60000,
  });
  if (!ok) return NextResponse.json({ error: "Approve in your wallet to view your developer data." }, { status: 401 });
  if(!await consumeProof("owner",String(body.proofXdr||"")))return NextResponse.json({error:"Approval already used. Approve again."},{status:409});
  try {
    const session=mintOwnerToken(owner);
    if(body.cookie!==true) return NextResponse.json(session);
    const res=NextResponse.json({session:true,expiresAt:session.expiresAt});
    res.cookies.set(OWNER_COOKIE,session.token,{httpOnly:true,sameSite:"strict",secure:req.nextUrl.protocol==="https:"||process.env.VERCEL==="1",path:"/api",maxAge:3600});
    return res;
  } catch {return NextResponse.json({error:"Owner sessions are unavailable."},{status:503});}
}

export async function DELETE(req:NextRequest){
 const res=NextResponse.json({ok:true});
 res.cookies.set(OWNER_COOKIE,"",{httpOnly:true,sameSite:"strict",secure:req.nextUrl.protocol==="https:"||process.env.VERCEL==="1",path:"/api",maxAge:0});
 return res;
}
