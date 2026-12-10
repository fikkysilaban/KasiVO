import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // pdfkit reads its font metric files from disk at runtime; keep both out of the bundle.
  serverExternalPackages: ["pdfkit", "exceljs"],
  partialPrefetching: true,
  experimental: {
    // Product images are up to 2 MB (PROD-06); the default Server Action limit is 1 MB.
    serverActions: { bodySizeLimit: "3mb" },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
