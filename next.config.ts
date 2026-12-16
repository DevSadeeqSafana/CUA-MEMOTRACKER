import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app lives inside a folder holding sibling projects; without an
  // explicit root Turbopack may pick the parent directory and fail to
  // resolve packages from ./node_modules.
  turbopack: {
    root: __dirname,
  },
  // react-pdf (memo PDF export) ships its own font/layout engines; load it from
  // node_modules at runtime instead of bundling it.
  serverExternalPackages: ["@react-pdf/renderer"],
  env: {
    // Stamped into the service worker (src/app/sw.js/route.ts): a new value on every
    // build is what tells installed apps that an update is available.
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || String(Date.now()),
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          // Google Identity Services signs in through a popup that reports
          // back with postMessage; the default COOP would block that.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
    proxyClientMaxBodySize: "50mb",
  },
};

export default nextConfig;
