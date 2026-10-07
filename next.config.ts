import type { NextConfig } from "next";

/**
 * Headers every browser gets, on every response.
 *
 * These are cheap and they close whole classes of attack that no amount of
 * careful application code can prevent — clickjacking, MIME sniffing, and
 * leaking your internal URLs to other sites through the Referer header.
 */
const securityHeaders = [
  // Nobody may put this app inside an <iframe>. Stops clickjacking, where a
  // hostile page overlays an invisible copy of your Settings screen and
  // tricks you into clicking Delete.
  { key: "X-Frame-Options", value: "DENY" },

  // Do not let the browser second-guess a file's declared type. Without this,
  // an uploaded file that claims to be text can be executed as a script.
  { key: "X-Content-Type-Options", value: "nosniff" },

  // Other sites learn only that traffic came from your domain, never which
  // page — your URLs carry bill ids and customer names.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },

  // This app has no use for a camera, microphone or location. Say so, so a
  // compromised script cannot quietly ask for them.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },

  // Once live on HTTPS, refuse plain HTTP for two years. Prevents an attacker
  // on shared wifi from downgrading the connection and reading the session.
  // Harmless on localhost: browsers ignore HSTS from a non-secure origin.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  // Allows the hosted dev preview (and your LAN IP, for testing on a phone)
  // to talk to the Next.js dev server.
  allowedDevOrigins: ["*.e2b.app", "*.local", "192.168.*.*"],

  // Do not announce the framework and version to anyone scanning for targets.
  poweredByHeader: false,

  // A build must fail on a type error rather than ship one. Spelled out so a
  // future "just make it build" moment cannot quietly switch it off.
  // (Next 16 removed the matching `eslint` key from next.config; linting is
  // run separately with `npm run lint`, so there is nothing to pin here.)
  typescript: { ignoreBuildErrors: false },

  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
