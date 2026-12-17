import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Native SQLite driver: load it from node_modules instead of bundling it.
  serverExternalPackages: ["@libsql/client", "libsql"],
  images: {
    // 90 is for the large photos on the front page.
    qualities: [75, 90],
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
};

export default nextConfig;
