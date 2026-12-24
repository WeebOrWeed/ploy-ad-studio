import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "@resvg/resvg-js"],
  outputFileTracingIncludes: { "/api/studio": ["./render-assets/**", "./public/demo/**"] },
};
export default config;
