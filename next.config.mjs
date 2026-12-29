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

      ]},
      {source:"/api/:path*",headers:[{key:"Cache-Control",value:"no-store"},{key:"Content-Security-Policy",value:"default-src 'none'; frame-ancestors 'none'; form-action 'none'"}]},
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

