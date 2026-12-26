import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function getBackendOrigin(): string {
  const raw = process.env.AMPLIFY_BACKEND_URL?.trim();
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: currentDir,
  serverExternalPackages: [
    "exceljs",
    "@aws-sdk/client-s3",
    "@aws-sdk/credential-providers",
    "@aws-amplifygen3/auth-js",
  ],
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL ?? "",
    AMPLIFY_BACKEND_PUBLISHABLE_KEY:
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
  },
  experimental: {
    optimizePackageImports: ["@phosphor-icons/react"],
    staleTimes: {
      // Always fetch fresh server data on dynamic portal route navigation so
      // attendance, marks, and profile changes appear immediately; keep static
      // shells cached briefly for snappy transitions.
      dynamic: 0,
      static: 300,
    },
  },
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const backendOrigin = getBackendOrigin();
    const scriptSrc = isProd
      ? "'self' 'unsafe-inline'"
      : "'self' 'unsafe-inline' 'unsafe-eval'";
    const connectSrc = backendOrigin ? `'self' ${backendOrigin}` : "'self'";

    const csp = [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      `connect-src ${connectSrc}`,
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; ");

    const securityHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(), geolocation=()",
      },
      { key: "Content-Security-Policy", value: csp },
      ...(isProd
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];

    return [
      // Long-TTL edge caching for static brand icons & PWA manifest
      {
        source: "/(icon.svg|icon-192.png|icon-512.png|favicon.ico|manifest.webmanifest)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Cache-Control",
            value:
              "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
          },
        ],
      },
      // Edge-cacheable public landing page (no auth cookies / private data)
      {
        source: "/",
        headers: [
          ...securityHeaders,
          {
            key: "Cache-Control",
            value:
              "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      // Strict no-store on API routes & all authenticated portal pages
      {
        source:
          "/((?!$|_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
        headers: [
          ...securityHeaders,
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate",
          },
          {
            key: "Pragma",
            value: "no-cache",
          },
          {
            key: "Expires",
            value: "0",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
