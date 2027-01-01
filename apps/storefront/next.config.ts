import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Report-only for now (security report 2026-11-16, ADR 0122): browsers log what the policy
  // would block, nothing is blocked. Inline scripts are the age gate's and Next.js's own plus
  // the GTM and Clarity snippets; Google Tag Manager / Analytics and Microsoft Clarity are the
  // only third parties. Images come
  // from the signed media host, whose name differs per environment, hence `https:`.
  {
    key: "Content-Security-Policy-Report-Only",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://*.clarity.ms",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.clarity.ms https://c.bing.com",
      "frame-src https://www.googletagmanager.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];
// `X-Robots-Tag: noindex` is set by the routing proxy for every page the Owner's indexing policy
// does not offer (ADRs 0079, 0114), so it is not a static header here.

/** The retired TEREA edition products (ADR 0110), by slug suffix. */
const TEREA_EDITIONS = [
  "uzbekistan",
  "kyrgyzstan",
  "kazakhstan",
  "indonesia",
  "japan",
  "swiss",
  "uae",
];
/** The retired device products (ADR 0112): each colour is its own product in a model category of the same slug. */
const DEVICE_MODELS = [
  "iqos-iluma",
  "iqos-iluma-one",
  "iqos-iluma-prime",
  "iqos-iluma-i",
  "iqos-iluma-i-one",
  "iqos-iluma-i-prime",
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // The vape pages became the heated-tobacco pages (ADR 0101); old links keep working.
  async redirects() {
    return [
      { source: "/vape-kits", destination: "/devices", permanent: true },
      { source: "/disposable-vapes", destination: "/sticks", permanent: true },
      // Each TEREA edition became one product per flavour in a country category (ADR 0110); the
      // retired edition pages send visitors to that country's flavours.
      ...TEREA_EDITIONS.map((country) => ({
        source: `/p/terea-${country}`,
        destination: `/categories/terea-${country}`,
        permanent: true,
      })),
      // Each device colour became its own product in a model category (ADR 0112).
      ...DEVICE_MODELS.map((model) => ({
        source: `/p/${model}`,
        destination: `/categories/${model}`,
        permanent: true,
      })),
      // The Arabic pages were removed (ADR 0123); each old address goes to its English page.
      { source: "/ar", destination: "/", permanent: true },
      { source: "/ar/:page(sticks|devices|delivery)", destination: "/:page", permanent: true },
      {
        source: "/ar/:section(categories|delivery)/:slug([a-z0-9-]+)",
        destination: "/:section/:slug",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
