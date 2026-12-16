import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: ["127.0.0.1", "192.168.29.117"],
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
