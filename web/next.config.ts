import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(process.cwd(), ".."),
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/@prisma/**/*",
      "./node_modules/pg*/**/*",
      "./node_modules/postgres-*/**/*",
      "./node_modules/split2/**/*",
      "./node_modules/xtend/**/*",
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "18mb",
    },
  },
};

export default nextConfig;
