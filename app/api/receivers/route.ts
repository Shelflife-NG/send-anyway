import { guardRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { requestOwner } from "@/lib/owner-auth";
import { readReceivers } from "@/lib/stellar";
export async function GET(req:NextRequest){
  const blocked=await guardRequest(req,"receivers-read",60);if(blocked)return blocked;
  const owner=requestOwner(req);
  if(!owner)return NextResponse.json({error:"Approve in your wallet to view receivers."},{status:401});
  const network=req.nextUrl.searchParams.get("network")==="mainnet"?"mainnet":"testnet";
  const offset=Number(req.nextUrl.searchParams.get("offset")||0);
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return NextResponse.json({error:"Invalid page."},{status:400});
  const result=await readReceivers(owner,network,offset,25);
  return NextResponse.json(result);
}
