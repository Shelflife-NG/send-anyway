import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { renderCsp } from "./lib/content-security.mjs";

export function proxy(request: NextRequest) {
  const nonce=randomBytes(24).toString("base64");
  const policy=renderCsp(nonce,{development:process.env.NODE_ENV==="development"});
  const requestHeaders=new Headers(request.headers);
  // Replace untrusted incoming values. Next uses the request CSP to attach the
  // nonce to its own hydration/runtime scripts, and the layout uses x-nonce.
  requestHeaders.set("x-nonce",nonce);
  requestHeaders.set("Content-Security-Policy",policy);
  const response=NextResponse.next({request:{headers:requestHeaders}});
  response.headers.set("Content-Security-Policy",policy);
  response.headers.set("Cache-Control","private, no-store");
  return response;
}

export const config={
  matcher:["/((?!api/|_next/|favicon.ico|manifest.webmanifest|robots.txt|sitemap.xml|opengraph-image|twitter-image|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2|css|js)$).*)"]
};
