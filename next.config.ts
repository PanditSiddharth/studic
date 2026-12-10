import type { NextConfig } from "next";

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  // form-action must allow PayU: the checkout page POSTs a form to PayU (and PayU may redirect within *.payu.in).
  "form-action 'self' https://test.payu.in https://api.payu.in https://secure.payu.in https://*.payu.in",
  "frame-ancestors 'none'",
  [
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "https://*.googlesyndication.com",
    "https://*.adtrafficquality.google",
    "https://*.doubleclick.net",
    "https://*.googleadservices.com",
    "https://www.googletagservices.com",
    "https://*.gstatic.com",
    "https://checkout.razorpay.com",
    "https://accounts.google.com",
    "https://apis.google.com",
    "https://*.google.com",
    // Cloudflare Web Analytics beacon, auto-injected by Cloudflare at the edge.
    "https://static.cloudflareinsights.com",
    "https://quge5.com",
    "https://auqot.com", "https://ekhay.com",  "https://b3mny.com",
    "https://3nbf4.com",
    "https://n6wxm.com",
    "https://nap5k.com"
  ].join(" "),
  // accounts.google.com/gsi/style is needed for the Google Sign-In button styles
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://*.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://*.gstatic.com",
  "connect-src 'self' https:",
  [
    "frame-src 'self'",
    "https://www.youtube.com",
    "https://youtube.com",
    "https://player.vimeo.com",
    "https://checkout.razorpay.com",
    "https://api.razorpay.com",
    "https://accounts.google.com",
    "https://*.googlesyndication.com",
    "https://*.doubleclick.net",
    "https://*.adtrafficquality.google",
    "https://*.google.com",
  ].join(" "),
].join("; ");

const THIRTY_DAYS = 60 * 60 * 24 * 30;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Google Identity Services popups post credentials back to this window,
          // so the opener must stay available for them.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), identity-credentials-get=(self)" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
      {
        // Logos, icons and fonts from /public. Files in /public are served with
        // no cache lifetime by default, which Lighthouse reports as "Use efficient
        // cache lifetimes". A month with background revalidation keeps updates
        // reasonably quick. JS (including /sw.js) and HTML are deliberately left out.
        source: "/:all*(svg|jpg|jpeg|png|gif|webp|avif|ico|woff|woff2|ttf|otf)",
        headers: [
          { key: "Cache-Control", value: `public, max-age=${THIRTY_DAYS}, stale-while-revalidate=86400` },
        ],
      },
    ];
  },
  images: {
    // AVIF is noticeably smaller than WebP; browsers that cannot show it get WebP.
    formats: ["image/avif", "image/webp"],
    // Optimised copies of Cloudinary/Google images are reused for a month
    // instead of being re-checked every few hours.
    minimumCacheTTL: THIRTY_DAYS,
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "img.youtube.com" },
    ],
  },
};

export default nextConfig;
