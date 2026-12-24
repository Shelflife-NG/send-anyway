/** @type {import('next').NextConfig} */
const nextConfig = {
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
