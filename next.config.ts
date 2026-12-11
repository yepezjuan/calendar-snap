import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const GOOGLE_SIGN_IN = "https://accounts.google.com";

/**
 * Content Security Policy: the only outside hosts the page may use are Google sign-in
 * and the Calendar API. 'unsafe-inline' scripts are needed by Next.js's inline bootstrapping
 * without per-request nonces; the host list still blocks scripts from anywhere else.
 * Dev additionally needs eval (React debugging) and the hot-reload websocket.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ""}${GOOGLE_SIGN_IN}`,
  `style-src 'self' 'unsafe-inline' ${GOOGLE_SIGN_IN}`,
  "img-src 'self' blob: data:", // photo preview uses blob: URLs
  "font-src 'self'", // next/font bundles the font with the app
  `connect-src 'self' https://www.googleapis.com ${GOOGLE_SIGN_IN}${isDev ? " ws: wss:" : ""}`,
  `frame-src ${GOOGLE_SIGN_IN}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'", // nobody may embed the app (clickjacking)
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" }, // older browsers' version of frame-ancestors
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Google's sign-in popup must be able to report back to this window.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // The camera opens through the file picker, which this does not affect.
  { key: "Permissions-Policy", value: "microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }, // ignored over http (localhost)
];

const nextConfig: NextConfig = {
  // Lets a phone on the same Wi-Fi load the dev server under `npm run dev:share`.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
