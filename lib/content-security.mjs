// Script execution is granted to a per-render nonce and its trusted loaders,
// not arbitrary inline scripts. Style attributes remain necessary for the
// current wallet UI. HTTPS/WSS connections cover external wallet adapters.
export function renderCsp(nonce,{development=false}={}) {
  if(typeof nonce!=="string"||! /^[A-Za-z0-9+/]{32}$/.test(nonce))throw Error("Invalid CSP nonce");
  return [
    "default-src 'self'",
    "script-src 'self' 'nonce-"+nonce+"' 'strict-dynamic'"+(development?" 'unsafe-eval'":""),
    "script-src-attr 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https: wss:"+(development?" http: ws:":""),
    "frame-src 'self' https:",
    "worker-src 'self' blob:",
    ...(development?[]:["upgrade-insecure-requests"])
  ].join("; ");
}
