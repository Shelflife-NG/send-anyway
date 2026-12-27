/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {source:"/:path*",headers:[
        {key:"X-Content-Type-Options",value:"nosniff"},
        {key:"X-Frame-Options",value:"DENY"},
        {key:"Referrer-Policy",value:"no-referrer"},
        {key:"Permissions-Policy",value:"geolocation=(), microphone=(), camera=()"},
        {key:"Strict-Transport-Security",value:"max-age=31536000"},
        // Non-blocking until nonce-based CSP is tested with every wallet
        // provider and real devices. Do not advertise as XSS protection.
        {key:"Content-Security-Policy-Report-Only",value:"default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:"},
        {key:"Content-Security-Policy",value:"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"},
      ]},
      {source:"/api/:path*",headers:[{key:"Cache-Control",value:"no-store"}]},
    ];
  },
  async redirects() {
    return [
      {
        // Old claim links and bookmarks keep working on the new domain.
        // Email sending stays on sendanyway.treshtech.dev; this only
        // redirects web requests for that host.
        source: "/:path*",
        has: [{ type: "host", value: "sendanyway.treshtech.dev" }],
        destination: "https://anyway.treshtech.dev/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
