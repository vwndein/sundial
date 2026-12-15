import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // API routes read the hand-checked requirement files at runtime; make sure they are deployed.
  outputFileTracingIncludes: { "/api/**": ["./data/requirements/**"] },
};

export default nextConfig;
