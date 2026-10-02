import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allows the hosted dev preview (and your LAN IP, for testing on a phone)
  // to talk to the Next.js dev server.
  allowedDevOrigins: ["*.e2b.app", "*.local", "192.168.*.*"],
};

export default nextConfig;
