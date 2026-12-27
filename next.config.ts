import type { NextConfig } from "next";

/**
 * Content-Security-Policy for production. Scripts, styles, fonts, images and network calls come
 * only from this site. 'unsafe-inline' stays for scripts and styles because Next's hydration and
 * the MCP Apps card (a srcdoc iframe on /dev/card) are inline; no external script can load.
 * frame-ancestors replaces X-Frame-Options. form-action is left out on purpose: the OAuth consent
 * form redirects to the client's callback (claude.ai, localhost…), which form-action would block.
 * Not sent in dev, where React needs eval.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
  "frame-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Every page here reads the signed-in user, so pages are rendered per request.
  // Keeping the classic dynamic model makes the auth flow easy to reason about.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // Lets a production build be checked locally next to a running dev server (NEXT_DIST_DIR=.next-prod).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  async rewrites() {
    return [
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/well-known/oauth-authorization-server" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/well-known/oauth-authorization-server" },
      // Some MCP clients try OpenID discovery before RFC 8414; it serves the same authorization-server metadata.
      { source: "/.well-known/openid-configuration", destination: "/api/well-known/oauth-authorization-server" },
      { source: "/.well-known/openid-configuration/:path*", destination: "/api/well-known/oauth-authorization-server" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/well-known/oauth-protected-resource" },
      { source: "/.well-known/oauth-protected-resource", destination: "/api/well-known/oauth-protected-resource" },
      { source: "/.well-known/jwks.json", destination: "/api/well-known/jwks" },
    ];
  },
  async headers() {
    return [
      {
        // Everything except the embeddable menu card may never be framed.
        source: "/((?!embed/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: CSP }] : []),
        ],
      },
      {
        // /embed/<restaurant>: a public, read-only menu for a restaurant's own site. Framable anywhere;
        // it holds no session-bound actions (ordering opens dabba in a new tab).
        source: "/embed/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: CSP.replace("frame-ancestors 'none'", "frame-ancestors *") }] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
