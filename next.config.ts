import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Production builds are directed to a versioned release directory by
  // scripts/build-release.mjs. Keeping this configurable means a running
  // server never shares (and locks) the directory being rebuilt.
  distDir: process.env.NEXT_DIST_DIR?.trim() || ".next",
  reactStrictMode: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
