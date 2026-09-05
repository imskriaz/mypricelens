import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Keep large icon/component libraries tree-shaken at the import boundary.
  // This reduces the shared client chunk while preserving the existing UI.
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns", "recharts", "lodash-es"],
  },
};

export default nextConfig;
