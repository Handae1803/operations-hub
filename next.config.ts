import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow an isolated QA build while the normal development server is running.
  distDir: process.env.HUB_BUILD_DIR || ".next",
  reactStrictMode: true,
};

export default nextConfig;
