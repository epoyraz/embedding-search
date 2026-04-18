import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sqlite-vec"],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
