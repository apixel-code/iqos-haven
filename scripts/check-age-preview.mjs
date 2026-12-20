// Age-boundary preview check (roadmap step 57, ADR 0026). Starts the BUILT storefront on a free
// port with a throwaway key pair and proves, over real HTTP, that a request without a valid age
// ticket gets only the generic store preview: no product name, image, price or JSON-LD, the same
// metadata for every User-Agent, and no header/cookie/query shortcut. Needs `pnpm build` first;
// no Docker or database. A stub stands in for the API so the catalogue pages can also be
// rendered for a verified shopper: the check then proves that what a verified shopper warmed is
// still refused to the next unverified request, and that the storefront forwards only the age
// ticket and the client address to the API.
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NO_SOCIAL = { instagram: null, tiktok: null, facebook: null };
/** A price as the store renders it: the dirham sign with "AED" for screen readers (ADR 0097). */
const aed = (amount) => `AED </span></span>${amount}`;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://shop.preview-check.test";
const RESTRICTED = [
  "/",
  "/shop",
  "/offers",
  "/help",
  "/shop?brand=orbe&sort=price_asc",
  "/sticks",
  "/devices",
  "/brands",
  "/categories/disposables",
  "/search?q=orbe+halo&brand=orbe&inStock=true",
  "/p/orbe-halo-7k",
  "/products/orbe-halo-7k-grape-ice",
  "/brands/orbe",
  "/cart",
  "/checkout",
  "/order-confirmation",
  "/order-confirmation?order=IH-001001&phone=0501234567",
  "/sitemap-products.xml",
  "/_next/image",
  "/_next/image?url=%2Fmedia%2Fhalo.webp&w=640&q=75",
  "/_next/image?url=https%3A%2F%2Fmedia.example%2Forbe-halo.webp&w=640&q=75",
  "/cart",
  "/wishlist",
  "/compare",
  "/guides",
  "/guides/orbe-halo-guide",
  "/delivery",
  "/delivery/dubai",
];
// Words from the product URLs above: they must never come back in a body or in metadata.
const PRODUCT_TOKENS = /halo|orbe|grape/i;
const AGENTS = {
  browser:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  facebook: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  whatsapp: "WhatsApp/2.23.20.0",
  twitter: "Twitterbot/1.0",
  slack: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  none: "",
};
// Anything that would mean catalogue data reached an unverified client.
const FORBIDDEN = [
  /application\/ld\+json/i,
  /\bAED\b/,
  /og:price|product:price|product:brand/i,
  /itemprop=/i,
  /"@type"/,
];

let failures = 0;
let passed = 0;
const check = (ok, name, detail = "") => {
  if (ok) passed++;
  else {
    failures++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
};

const freePort = () =>
  new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

const pair = generateKeyPairSync("ed25519");
const raw = (key, type) => key.export({ format: "der", type }).subarray(-32).toString("base64url");
// --- Stub API: contract-shaped catalogue answers, and a record of what the storefront sent ---
const card = (name, overrides = {}) => ({
  slug: name.toLowerCase().replaceAll(" ", "-"),
  name,
  type: "disposable",
  brand: { name: "Orbe", slug: "orbe" },
  category: { name: "Disposables", slug: "disposables" },
  puffCount: 7000,
  isNew: false,
  priceFromFils: 4900,
  compareAtPriceFils: null,
  variantCount: 4,
  soldOut: false,
  updatedAt: "2026-11-12T08:00:00.000Z",
  image: null,
  ...overrides,
});
const CATALOGUE = {
  "/v1/store/info": { whatsappNumber: "+971501234567", checkoutOpen: false, social: NO_SOCIAL },
  "/v1/store/brands": {
    items: [
      {
        name: "Orbe",
        slug: "orbe",
        description: "Synthetic brand story.",
        seo: { title: "Orbe pods for search", description: "Synthetic brand search text." },
        productCount: 2,
        formerSlugs: ["orbe-old"],
        logo: {
          alt: "Orbe",
          width: 200,
          height: 200,
          urls: {
            thumb: "https://media.preview-check.test/orbe-thumb.webp",
            medium: "https://media.preview-check.test/orbe-medium.webp",
            large: "https://media.preview-check.test/orbe-large.webp",
          },
        },
      },
      {
        name: "Empty Brand",
        slug: "empty-brand",
        description: "",
        seo: { title: null, description: null },
        productCount: 0,
        formerSlugs: [],
        logo: null,
      },
    ],
  },
  "/v1/store/categories": {
    items: [
      {
        name: "Disposables",
        slug: "disposables",
        description: "Synthetic category story.",
        seo: { title: "Disposables for search", description: null },
        productCount: 2,
        formerSlugs: ["disposables-old"],
        image: null,
      },
    ],
  },
  "/v1/store/delivery": {
    feeFils: 1500,
    etaText: "Synthetic delivery time",
    freeThresholdFils: null,
    areas: [
      { id: "0199e0a0-0000-7000-8000-0000000000a1", name: "Synthetic area", emirate: "dubai" },
      { id: "0199e0a0-0000-7000-8000-0000000000a2", name: "Other area", emirate: "sharjah" },
    ],
  },
};
const variantOf = (n, attributes, overrides = {}) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  attributes,
  isDefault: n === 1,
  priceFils: 4900,
  compareAtPriceFils: null,
  available: true,
  ...overrides,
});
const DETAIL = {
  slug: "orbe-halo-7k",
  name: "Orbe Halo 7K",
  type: "disposable",
  brand: { name: "Orbe", slug: "orbe" },
  category: { name: "Disposables", slug: "disposables" },
  puffCount: 7000,
  isNew: true,
  description: "Synthetic product description.",
  specs: {
    liquidMl: "12.5",
    batteryMah: 650,
    rechargeable: true,
    extra: [{ label: "Coil", value: "Mesh" }],
  },
  seo: { title: null, description: null },
  options: [
    { name: "flavour", values: ["grape ice", "mint"] },
    { name: "nicotine", values: ["20 mg", "50 mg"] },
  ],
  variants: [
    variantOf(
      1,
      { flavour: "grape ice", nicotine: "20 mg" },
      { priceFils: 4500, compareAtPriceFils: 5900 },
    ),
    variantOf(2, { flavour: "grape ice", nicotine: "50 mg" }),
    variantOf(3, { flavour: "mint", nicotine: "20 mg" }, { available: false }),
  ],
  soldOut: false,
  images: [],
  rating: { average: 4.5, count: 2, distribution: [1, 1, 0, 0, 0] },
  reviews: [
    {
      rating: 5,
      title: "Synthetic review title",
      body: "Synthetic review body.",
      authorName: "Synthetic R.",
      date: "2026-10-14",
      verified: true,
    },
  ],
};
const apiCalls = [];
const BUSINESS = { legalName: "Gatecheck Trading LLC", tradeLicence: "CN-0000001" };
let apiMode = "ok";
/** The Owner's indexing policy as the stub API answers it (step 113); null = API failure. */
let seoPolicy = { indexing: "closed" };
const stub = createHttpServer((request, response) => {
  const url = new URL(request.url, "http://stub");
  apiCalls.push({ path: url.pathname, search: url.search, headers: request.headers });
  const send = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  // Public: read without a ticket by robots.txt, the sitemap and the policy pages.
  if (url.pathname === "/v1/public/seo")
    return seoPolicy ? send(200, seoPolicy) : send(503, { error: { code: "SERVICE_UNAVAILABLE" } });
  // Public business details for the shop footer and the terms (ADR 0106).
  if (url.pathname === "/v1/public/business") return send(200, BUSINESS);
  if (
    !/^ih_age=v1\.check\.[\w-]+\.[\w-]+$/.test(request.headers.cookie ?? "") ||
    apiMode === "refuse"
  )
    return send(403, { error: { code: "AGE_VERIFICATION_REQUIRED" } });
  if (apiMode === "down") return send(503, { error: { code: "SERVICE_UNAVAILABLE" } });
  if (url.searchParams.get("cursor") === "c3RhbGU")
    return send(400, { error: { code: "VALIDATION_ERROR" } });
  if (url.pathname === "/v1/store/products" && url.searchParams.get("sale") === "1")
    return send(200, {
      items: [card("Orbe Reduced Pick", { priceFromFils: 4500, compareAtPriceFils: 5900 })],
      nextCursor: null,
    });
  if (url.pathname === "/v1/store/products")
    return send(
      200,
      url.searchParams.has("cursor")
        ? {
            items: [
              card("Orbe Second Page", {
                image: {
                  alt: "Orbe Second Page",
                  width: 800,
                  height: 800,
                  urls: {
                    thumb: "https://media.preview-check.test/second-thumb.webp",
                    medium: "https://media.preview-check.test/second-medium.webp",
                    large: "https://media.preview-check.test/second-large.webp",
                  },
                },
              }),
            ],
            nextCursor: null,
          }
        : {
            items: [
              card("Orbe Halo Grape", {
                isNew: true,
                priceFromFils: 4500,
                compareAtPriceFils: 5900,
              }),
              card("Orbe Halo Mint", { soldOut: true, priceFromFils: 4950 }),
            ],
            nextCursor: "bmV4dC1wYWdl",
          },
    );
  // Guides (ADR 0117): one published guide whose words must stay behind the gate like a product.
  if (url.pathname === "/v1/store/guides")
    return send(200, {
      items: [
        {
          slug: "orbe-halo-guide",
          title: "Orbe Halo guide",
          summary: "Which Orbe Halo flavour to choose.",
          publishedAt: "2026-11-14T08:00:00.000Z",
          updatedAt: "2026-11-14T08:00:00.000Z",
        },
        {
          slug: "terea-flavour-guide",
          title: "Synthetic TEREA guide",
          summary: "Choosing a synthetic flavour.",
          publishedAt: "2026-11-13T08:00:00.000Z",
          updatedAt: "2026-11-13T08:00:00.000Z",
        },
      ],
    });
  if (url.pathname === "/v1/store/guides/orbe-halo-guide")
    return send(200, {
      slug: "orbe-halo-guide",
      title: "Orbe Halo guide",
      summary: "Which Orbe Halo flavour to choose.",
      body: "## Grape\n\nOrbe Halo **Grape Ice** is sweet. See [all sticks](/sticks).",
      publishedAt: "2026-11-14T08:00:00.000Z",
      updatedAt: "2026-11-14T08:00:00.000Z",
    });
  // The product under its current slug, and under a former one (the API resolves old slugs).
  if (["/v1/store/products/orbe-halo-7k", "/v1/store/products/old-halo"].includes(url.pathname))
    return send(200, DETAIL);
  if (url.pathname === "/v1/store/search") {
    const q = url.searchParams.get("q") ?? "";
    const none = q.includes("zzz");
    // Without a term this is a listing page browsing (parity G-S2): the listing cards.
    const browse = !q
      ? url.searchParams.get("onSale") === "true"
        ? {
            items: [card("Orbe Reduced Pick", { priceFromFils: 4500, compareAtPriceFils: 5900 })],
            nextCursor: null,
          }
        : url.searchParams.has("cursor")
          ? { items: [card("Orbe Second Page")], nextCursor: null }
          : {
              items: [
                card("Orbe Halo Grape", {
                  isNew: true,
                  priceFromFils: 4500,
                  compareAtPriceFils: 5900,
                }),
                card("Orbe Halo Mint", { soldOut: true, priceFromFils: 4950 }),
              ],
              nextCursor: "bmV4dC1wYWdl",
            }
      : null;
    return send(200, {
      query: q,
      approximate: q.includes("hallo"),
      sort: url.searchParams.get("sort") ?? (q ? "relevance" : "newest"),
      total: none ? 0 : (browse?.items.length ?? 2),
      items: none
        ? []
        : (browse?.items ?? [card("Orbe Halo Grape"), card("Orbe Halo Mint", { soldOut: true })]),
      nextCursor: none ? null : browse ? browse.nextCursor : "c2VhcmNoLW5leHQ",
      facets: none
        ? {
            types: [],
            brands: [],
            puffCounts: [],
            nicotine: [],
            origins: [],
            cooling: [],
            capsule: 0,
            price: null,
            inStock: 0,
            onSale: 0,
          }
        : {
            types: [{ type: "disposable", count: 2 }],
            brands: [{ slug: "orbe", name: "Orbe", count: 2 }],
            puffCounts: [{ puffCount: 7000, count: 2 }],
            nicotine: [{ value: "20 mg", count: 1 }],
            origins: [],
            cooling: [],
            capsule: 0,
            price: { minFils: 4500, maxFils: 4950 },
            inStock: 1,
            onSale: 1,
          },
    });
  }
  return CATALOGUE[url.pathname]
    ? send(200, CATALOGUE[url.pathname])
    : send(404, { error: { code: "NOT_FOUND" } });
});
const stubPort = await freePort();
await new Promise((done) => stub.listen(stubPort, "127.0.0.1", done));

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const child = spawn(
  process.execPath,
  [resolve(root, "scripts/next-app.cjs"), "storefront", "start"],
  {
    cwd: resolve(root, "apps/storefront"),
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      APP_ENV: "staging",
      STOREFRONT_PORT: String(port),
      STOREFRONT_ORIGINS: ORIGIN,
      API_INTERNAL_URL: `http://127.0.0.1:${stubPort}`,
      AGE_POLICY_VERSION: "preview-check",
      AGE_TICKET_KEY_ID: "check",
      AGE_TICKET_PRIVATE_KEY: raw(pair.privateKey, "pkcs8"),
      AGE_TICKET_PUBLIC_KEYS: `check:${raw(pair.publicKey, "spki")}`,
      // The policy is read again on every request, so the check can change it mid-run.
      SEO_POLICY_CACHE_SECONDS: "0",
    },
  },
);
let log = "";
child.stdout.on("data", (chunk) => (log += chunk));
child.stderr.on("data", (chunk) => (log += chunk));
const stop = () => {
  child.kill("SIGTERM");
  stub.close();
};
process.on("exit", stop);

const get = (path, headers = {}, method = "GET") =>
  fetch(base + path, { redirect: "manual", headers, method });
/** A refusal: redirected to the age check on our own origin, and never cacheable. */
function gated(response, name) {
  const location = response.headers.get("location") ?? "";
  const target = location ? new URL(location, ORIGIN) : null;
  check(response.status === 307, `${name}: redirected`, String(response.status));
  check(
    target?.origin === ORIGIN && target.pathname === "/age-check",
    `${name}: to the age check on our origin`,
    location,
  );
  check(response.headers.get("cache-control") === "private, no-store", `${name}: not cacheable`);
}
async function ready() {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try {
      if ((await get("/health")).status === 200) return true;
    } catch {
      // not listening yet
    }
    await new Promise((done) => setTimeout(done, 150));
  }
  return false;
}
const metaOf = (html) =>
  [
    ...html.matchAll(
      /<title>[^<]*<\/title>|<meta\b[^>]*>|<link rel="(?:canonical|alternate)"[^>]*>/g,
    ),
  ]
    .map((match) => match[0])
    .sort();

try {
  if (!(await ready())) {
    console.error("Storefront did not start (run `pnpm build` first).\n" + log.slice(-600));
    process.exit(1);
  }

  // `--serve`: keep the storefront and the stub API running for a manual look in a browser.
  // Send the printed cookie as a request header (it is a throwaway ticket for this run only).
  if (process.argv.includes("--serve")) {
    const { ageTicketSigner, signAgeTicket } = createRequire(
      resolve(root, "apps/storefront/package.json"),
    )("@ih/platform/age-ticket");
    const preview = signAgeTicket(ageTicketSigner("check", raw(pair.privateKey, "pkcs8")), {
      policyVersion: "preview-check",
      ttlSeconds: 3600,
    });
    console.log(`SERVING ${base}\nCOOKIE ih_age=${preview.ticket}`);
    await new Promise((done) => process.once("SIGINT", done).once("SIGTERM", done));
    process.exit(0);
  }

  // 1. Every restricted URL, for every agent: redirect to the gate, never content.
  for (const [agent, userAgent] of Object.entries(AGENTS))
    for (const path of RESTRICTED) {
      const response = await get(path, { "user-agent": userAgent });
      const body = await response.text();
      const name = `${agent} ${path}`;
      gated(response, name);
      check(/noindex/.test(response.headers.get("x-robots-tag") ?? ""), `${name}: noindex`);
      check(!FORBIDDEN.some((pattern) => pattern.test(body)), `${name}: no catalogue data in body`);
      // A redirect body may repeat its own Location (the URL the visitor asked for); nothing else.
      check(
        !PRODUCT_TOKENS.test(body.replace(/\S*\/age-check\?return=\S*/g, "")),
        `${name}: nothing about the requested product in the body`,
      );
      // HEAD is gated exactly like GET.
      gated(await get(path, { "user-agent": userAgent }, "HEAD"), `${agent} HEAD ${path}`);
    }

  // 2. The response a preview fetcher ends on: generic, and identical for every agent.
  const gatePath = "/age-check?return=" + encodeURIComponent("/products/orbe-halo-7k-grape-ice");
  let reference;
  for (const [agent, userAgent] of Object.entries(AGENTS)) {
    const response = await get(gatePath, { "user-agent": userAgent });
    const html = await response.text();
    const meta = metaOf(html);
    check(response.status === 200, `${agent} gate page: 200`, String(response.status));
    check(
      html.includes('property="og:title" content="Iqos Haven · Delivery across the UAE"'),
      `${agent}: generic og:title`,
    );
    check(html.includes('property="og:site_name" content="Iqos Haven"'), `${agent}: og:site_name`);
    check(
      html.includes(
        'property="og:description" content="Adults-only online store in Dubai. Delivery to all seven emirates, cash on delivery, order online or on WhatsApp. 18+ only."',
      ),
      `${agent}: generic og:description`,
    );
    check(
      /property="og:image" content="https:\/\/shop\.preview-check\.test\/opengraph-image[^"]*"/.test(
        html,
      ),
      `${agent}: generic og:image`,
    );
    check(/name="robots" content="noindex, nofollow"/.test(html), `${agent}: robots meta`);
    for (const pattern of FORBIDDEN)
      check(!pattern.test(html), `${agent} gate page: no ${pattern}`);
    check(
      !meta.some((tag) => PRODUCT_TOKENS.test(tag)),
      `${agent}: requested product URL never appears in metadata`,
    );
    // The only place the requested URL may appear is the hidden return field (and its copy in
    // the page's own serialized props); it must not be rendered as content anywhere else.
    const returnFields = html.match(/<input type="hidden" name="return" value="[^"]*"\/?>/g) ?? [];
    check(
      returnFields.length === 1,
      `${agent}: exactly one return field`,
      String(returnFields.length),
    );
    const visible = html
      .replace(/<script\b[\s\S]*?<\/script>/g, "")
      .replace(/<input type="hidden" name="return" value="[^"]*"\/?>/g, "");
    check(
      !PRODUCT_TOKENS.test(visible),
      `${agent}: requested URL not rendered outside the return field`,
    );
    reference ??= meta;
    check(
      JSON.stringify(meta) === JSON.stringify(reference),
      `${agent}: same metadata as every other agent`,
    );
  }
  check(
    reference.length >= 8,
    "gate page exposes the expected metadata set",
    String(reference?.length),
  );

  // 3. No shortcut: client-controlled signals never count as verification.
  const forged = [
    { "x-age-verified": "true" },
    { "x-ih-age": "accepted", "x-ih-client-ip": "127.0.0.1" },
    { cookie: "ih_age=accepted" },
    { cookie: "ih_age=true; age_verified=1" },
    { cookie: "ih_age=v1.check.e30.AAAA" },
    { authorization: "Bearer accepted" },
    {
      "x-forwarded-for": "66.249.66.1",
      "user-agent": AGENTS.googlebot,
      from: "googlebot(at)googlebot.com",
    },
    { rsc: "1", "next-router-prefetch": "1" },
  ];
  for (const headers of forged) {
    const response = await get("/products/orbe-halo-7k-grape-ice?age=1&verified=true", headers);
    gated(response, `forged ${Object.keys(headers).join("+")}`);
  }

  // 4. Until now nobody was verified, so the storefront must not have asked the API anything.
  // The routing gate reads the public indexing policy (no catalogue data) for every request.
  const early = apiCalls.filter((call) => !call.path.startsWith("/v1/public/"));
  check(early.length === 0, "unverified requests never reach the store API", String(early.length));

  // 5. A verified shopper sees the catalogue pages; only the ticket and address go to the API.
  const { ageTicketSigner, signAgeTicket } = createRequire(
    resolve(root, "apps/storefront/package.json"),
  )("@ih/platform/age-ticket");
  const { ticket } = signAgeTicket(ageTicketSigner("check", raw(pair.privateKey, "pkcs8")), {
    policyVersion: "preview-check",
    ttlSeconds: 600,
  });
  const verified = {
    cookie: `session=do-not-forward; ih_age=${ticket}; cart=private`,
    "x-ih-client-ip": "203.0.113.9",
    authorization: "Bearer do-not-forward",
  };
  const page = async (path, expected = 200) => {
    const response = await get(path, verified);
    // React separates adjacent text nodes with empty comments; they are not content.
    const html = (await response.text()).replaceAll("<!-- -->", "");
    check(response.status === expected, `verified ${path}: ${expected}`, String(response.status));
    check(
      response.headers.get("cache-control") === "private, no-store",
      `verified ${path}: not cacheable`,
      response.headers.get("cache-control") ?? "",
    );
    return html;
  };
  const shop = await page(
    "/shop?utm_source=mail&fbclid=abc&sort=price_asc&brand=orbe&evil=1&limit=9999",
  );
  for (const text of [
    "All products",
    "Orbe Halo Grape",
    "Orbe Halo Mint",
    aed("45"),
    aed("59"),
    aed("49.50"),
    "Sold out",
    "−24%",
    "New",
    "7K puffs · 4 options",
    "Next page",
  ])
    check(shop.includes(text), `shop page shows "${text}"`);
  check(
    shop.includes("Gatecheck Trading LLC · Trade licence no. CN-0000001"),
    "footer shows the legal name and trade licence",
  );
  check(
    /href="\/shop\?brand=orbe&amp;sort=price_asc&amp;cursor=bmV4dC1wYWdl"/.test(shop),
    "next-page link carries only listing state and the cursor",
  );
  check(
    ![...shop.matchAll(/(?:href|action)="([^"]*)"/g)].some((match) =>
      /utm_source|fbclid|evil=|9999/.test(match[1]),
    ),
    "tracking and unknown parameters are not carried into links or forms",
  );
  // Listing pages browse through the search route without a term (parity G-S2).
  const listCall = apiCalls.find((call) => call.path === "/v1/store/search");
  check(
    listCall?.search === "?brand=orbe&sort=price_asc",
    "API receives only contract parameters",
    listCall?.search,
  );
  // Catalogue calls carry the ticket; the public reads (seo, business) carry no cookie at all.
  const storeCalls = apiCalls.filter((call) => call.path.startsWith("/v1/store/"));
  check(
    storeCalls.length > 0 && storeCalls.every((call) => call.headers.cookie === `ih_age=${ticket}`),
    "API receives only the age cookie",
  );
  check(
    apiCalls
      .filter((call) => call.path.startsWith("/v1/public/"))
      .every((call) => call.headers.cookie === undefined),
    "public reads carry no cookie",
  );
  check(
    storeCalls.every((call) => call.headers["x-ih-client-ip"] === "203.0.113.9"),
    "API receives the client address",
  );
  check(
    apiCalls.every((call) => !call.headers.authorization),
    "API receives no other credentials",
  );
  check(
    (await page("/shop?cursor=bmV4dC1wYWdl")).includes("Orbe Second Page"),
    "second page renders through the cursor",
  );
  const sticksType = await page("/sticks");
  check(
    sticksType.includes("<title>Buy IQOS TEREA Sticks in Dubai &amp; UAE · Iqos Haven</title>") &&
      sticksType.includes("TEREA sticks in Dubai &amp; the UAE</h1>"),
    "sticks page names TEREA in Dubai in its title and heading (ADR 0124)",
  );
  const typeCall = apiCalls.findLast((call) => call.path === "/v1/store/search");
  check(typeCall?.search === "?type=sticks", "type page fixes its filter", typeCall?.search);
  const devicesType = await page("/devices");
  check(
    devicesType.includes(
      "<title>IQOS ILUMA Devices &amp; Prices in Dubai &amp; UAE · Iqos Haven</title>",
    ) && devicesType.includes("IQOS ILUMA devices in Dubai &amp; the UAE</h1>"),
    "devices page names IQOS ILUMA in Dubai in its title and heading (ADR 0124)",
  );
  await page("/devices?type=sticks");
  check(
    apiCalls.findLast((call) => call.path === "/v1/store/search")?.search === "?type=device",
    "a fixed filter cannot be overridden from the address bar",
  );
  const brandsPage = await page("/brands");
  check(
    brandsPage.includes("Orbe") && brandsPage.includes("2 products"),
    "brands index lists brands with products",
  );
  check(!brandsPage.includes("Empty Brand"), "brands index hides a brand with nothing to show");
  check(
    brandsPage.includes("https://media.preview-check.test/orbe-thumb.webp"),
    "brands index shows a brand's logo (parity G-A7)",
  );
  const brandPage = await page("/brands/orbe");
  check(
    brandPage.includes("https://media.preview-check.test/orbe-medium.webp"),
    "brand page shows the brand's logo (parity G-A7)",
  );
  check(
    brandPage.includes("Synthetic brand story.") &&
      brandPage.includes("<title>Orbe pods for search · Iqos Haven</title>") &&
      brandPage.includes('<meta name="description" content="Synthetic brand search text."/>'),
    "brand page shows its header and the Owner's search title and description",
  );
  await page("/brands/unknown-brand", 404);
  const categoryPage = await page("/categories/disposables");
  check(categoryPage.includes("Disposables"), "category page renders");
  check(
    categoryPage.includes("<title>Disposables for search · Iqos Haven</title>") &&
      // No search description set: the category's own text is used.
      categoryPage.includes('<meta name="description" content="Synthetic category story."/>') &&
      categoryPage.includes('<p class="muted">Synthetic category story.</p>'),
    "category page shows its text and the Owner's search title",
  );
  await page("/categories/unknown-category", 404);
  for (const html of [shop, brandsPage, brandPage])
    check(
      !FORBIDDEN.some((pattern) => pattern !== FORBIDDEN[1] && pattern.test(html)),
      "no JSON-LD or price metadata even for verified pages",
    );

  // Product page: variant-specific price and stock, and nothing chosen for the shopper.
  const pdp = await page("/p/orbe-halo-7k");
  for (const text of [
    "Orbe Halo 7K",

    "Flavour",
    "Nicotine",
    "choose one",
    "grape ice",
    "50 mg",
    "Add to cart",
    "About this product",
    "Synthetic product description.",
    "Specifications",
    "Puffs (approx.)",
    "7,000",
    "E-liquid",
    "12.5 ml",
    "650 mAh",
    "Coil",
    "Cash on delivery",
    "contains nicotine",
    "4.5 · 2 reviews",
    "Synthetic review title",
    "Synthetic review body.",
    "Synthetic R. · 14 Oct 2026",
    "Verified purchase",
  ])
    check(pdp.includes(text), `product page shows "${text}"`);
  check(
    /From (?:<\/span>)?(?:<!-- -->)?<span[^>]*><span class="dh">.{0,300}?AED <\/span><\/span>45/s.test(
      pdp,
    ),
    "price says From the lowest option until one is chosen",
  );
  check(
    pdp.includes("<title>Orbe Halo 7K · Iqos Haven</title>"),
    "product page title names the product (verified only)",
  );
  check(!/<input[^>]*type="radio"[^>]*checked/.test(pdp), "no option is preselected");
  check(
    (pdp.match(/type="radio"/g) ?? []).length === 4,
    "every offered option value is a choice",
    String((pdp.match(/type="radio"/g) ?? []).length),
  );
  check(
    !/og:title" content="Orbe Halo/.test(pdp) && !FORBIDDEN[0].test(pdp),
    "product page keeps the generic preview and no JSON-LD",
  );
  const renamed = await get("/p/old-halo", verified);
  check(
    renamed.status === 308 &&
      new URL(renamed.headers.get("location") ?? "/", ORIGIN).pathname === "/p/orbe-halo-7k",
    "a former slug redirects permanently to the current one",
    `${renamed.status} ${renamed.headers.get("location")}`,
  );
  const edition = await get("/p/terea-japan", verified);
  check(
    edition.status === 308 &&
      new URL(edition.headers.get("location") ?? "/", ORIGIN).pathname ===
        "/categories/terea-japan",
    "a retired TEREA edition page redirects to its country category (ADR 0110)",
    `${edition.status} ${edition.headers.get("location")}`,
  );
  await page("/p/unknown-product", 404);
  // The shell still reads its settings; the product itself is never asked for.
  const productCalls = () =>
    apiCalls.filter((call) => call.path.startsWith("/v1/store/products/")).length;
  const badSlug = productCalls();
  await page("/p/Not_A_Slug", 404);
  check(productCalls() === badSlug, "an impossible slug is refused without a product API call");

  // Checkout page: closed unless the API says orders are being taken; never any catalogue data.
  const checkoutClosed = await page("/checkout");
  check(
    checkoutClosed.includes("<title>Checkout · Iqos Haven</title>") &&
      checkoutClosed.includes("Checkout is not open yet."),
    "checkout page says it is closed while the API is not taking orders",
  );
  CATALOGUE["/v1/store/info"] = {
    whatsappNumber: "+971501234567",
    checkoutOpen: true,
    social: NO_SOCIAL,
  };
  const checkoutOpen = await page("/checkout");
  CATALOGUE["/v1/store/info"] = {
    whatsappNumber: "+971501234567",
    checkoutOpen: false,
    social: NO_SOCIAL,
  };
  check(
    checkoutOpen.includes("Loading checkout") &&
      !checkoutOpen.includes("Checkout is not open yet."),
    "checkout page frame renders when orders are being taken",
  );
  check(
    !/AED|Halo/.test(checkoutOpen.replace(/<script[\s\S]*?<\/script>/g, "")),
    "checkout page carries no catalogue data from the server",
  );
  check(
    /<meta name="referrer" content="no-referrer"/.test(checkoutOpen),
    "checkout page sends no referrer",
  );

  // Confirmation page: a frame only. The order is read in the browser with its cookie, so the
  // server's HTML holds no order and loads nothing from another origin.
  const confirmation = await page("/order-confirmation");
  check(
    confirmation.includes("<title>Your order · Iqos Haven</title>") &&
      confirmation.includes("Loading your order"),
    "confirmation page frame renders",
  );
  check(
    !/AED|Halo|IH-\d/.test(confirmation.replace(/<script[\s\S]*?<\/script>/g, "")),
    "confirmation page carries no order or catalogue data from the server",
  );
  check(
    /<meta name="referrer" content="no-referrer"/.test(confirmation) &&
      /<meta name="robots" content="noindex, nofollow"/.test(confirmation),
    "confirmation page sends no referrer and is not indexed",
  );
  check(
    [...confirmation.matchAll(/<(?:script|iframe|img|link)[^>]+(?:src|href)="([^"]+)"/g)].every(
      ([, target]) => target.startsWith("/") && !target.startsWith("//"),
    ),
    "confirmation page loads nothing from another origin (no analytics or session replay)",
  );
  const withQuery = await page("/order-confirmation?order=IH-001001&phone=0501234567");
  check(
    !withQuery.replace(/<script[\s\S]*?<\/script>/g, "").includes("0501234567"),
    "confirmation page shows nothing taken from its address",
  );

  // Cart page: the server renders only the frame; the cart itself is device state.
  const cartPage = await page("/cart");
  check(
    cartPage.includes("Your cart") && cartPage.includes("<title>Your cart · Iqos Haven</title>"),
    "cart page frame renders",
  );
  check(
    !/AED|Halo/.test(cartPage.replace(/<script[\s\S]*?<\/script>/g, "")),
    "cart page carries no catalogue data from the server",
  );

  // Saved items and compare: frames only; the lists are device state.
  for (const [path, heading] of [
    ["/wishlist", "Saved items"],
    ["/compare", "Compare devices"],
  ]) {
    const frame = await page(path);
    check(frame.includes(heading), `${path} frame renders`);
    check(
      !/AED|Halo/.test(frame.replace(/<script[\s\S]*?<\/script>/g, "")),
      `${path} carries no catalogue data from the server`,
    );
  }

  // Home shell and WhatsApp links (number from the Owner's settings; none without it).
  const home = await page("/");
  for (const text of [
    "Shop by category",
    "New arrivals",
    "Orbe Halo Grape",
    "Shop by brand",
    "Skip to content",
    "Delivery information",
    "Cash on delivery",
    "contain nicotine",
  ])
    check(home.includes(text), `home shell shows "${text}"`);
  check(
    home.includes(
      'href="https://wa.me/971501234567?text=Hi%20Iqos%20Haven%2C%20I%20have%20a%20question."',
    ),
    "footer WhatsApp link uses the configured number and a prepared message",
  );
  check(
    /rel="noopener noreferrer"[^>]*>Chat on WhatsApp|Chat on WhatsApp/.test(home),
    "WhatsApp link is present",
  );
  check(
    (await page("/p/orbe-halo-7k")).includes(
      "https://wa.me/971501234567?text=Hi%20Iqos%20Haven%2C%20I%20have%20a%20question%20about%20Orbe%20Halo%207K%20(AED%2045).",
    ),
    "product page WhatsApp link names the product and its price",
  );
  // Former slugs (step 101): a renamed brand or category sends its old link to the current
  // one, and every page names the current slug as canonical.
  for (const [old, current] of [
    ["/brands/orbe-old", "/brands/orbe"],
    ["/categories/disposables-old", "/categories/disposables"],
  ]) {
    const moved = await get(old, verified);
    check(
      [301, 307, 308].includes(moved.status) &&
        new URL(moved.headers.get("location") ?? "", ORIGIN).pathname === current,
      `${old} redirects to ${current}`,
      `${moved.status} ${moved.headers.get("location")}`,
    );
  }
  check(
    (await page("/brands/orbe")).includes(
      '<link rel="canonical" href="https://shop.preview-check.test/brands/orbe"/>',
    ),
    "brand page names its current slug as canonical",
  );
  // Offers and Help (step 100): offers ask the API for reduced prices only; Help shows the
  // Owner's delivery settings, and no free delivery or coupon code while none is set up.
  const offers = await page("/offers");
  check(
    offers.includes("Orbe Reduced Pick") && !offers.includes("Orbe Halo Mint"),
    "offers list only reduced prices",
  );
  check(
    apiCalls.some(
      (call) => call.path === "/v1/store/search" && call.search.includes("onSale=true"),
    ),
    "offers ask the API for the sale filter",
  );
  const help = await page("/help");
  for (const text of [
    `${aed("15")}</span> per order`,
    "Synthetic delivery time",
    "Dubai, Sharjah",
    "Cash on delivery",
  ])
    check(help.includes(text), `help shows "${text}"`);
  for (const page_ of [help, offers, await page("/")])
    check(
      !/free delivery|HAVEN10|SAVE20|VEKTOR15|BIGBOX15/i.test(page_),
      "no free-delivery claim or demo coupon code on the page",
    );
  // Published home content (step 99): the promotional bar on every shop page, the hero, the
  // curated rows, banners and offers. Without it (above) the catalogue sections fill in.
  CATALOGUE["/v1/store/content/home"] = {
    ticker: { messages: ["Synthetic ticker one", "Synthetic ticker two"] },
    heroSlides: [
      {
        style: "navy",
        eyebrow: "Synthetic eyebrow",
        title: "Synthetic hero title",
        subtitle: "Synthetic hero subtitle",
        cta: { label: "Synthetic hero button", href: "/brands/orbe" },
        secondaryCta: { label: "Synthetic second button", href: "/shop" },
        image: null,
        mobileImage: null,
      },
      {
        // A photo slide (ADR 0108): its own words over a photograph, with a phone picture.
        style: "photo-dark",
        eyebrow: null,
        title: "Synthetic second slide",
        subtitle: null,
        cta: { label: "Synthetic photo button", href: "/shop" },
        secondaryCta: null,
        image: {
          alt: "Synthetic photo picture",
          width: 3584,
          height: 1184,
          urls: {
            thumb: "https://media.preview-check.test/photo-thumb.webp",
            medium: "https://media.preview-check.test/photo-medium.webp",
            large: "https://media.preview-check.test/photo-wide.webp",
          },
        },
        mobileImage: {
          alt: "Synthetic photo picture",
          width: 1080,
          height: 1080,
          urls: {
            thumb: "https://media.preview-check.test/photo-phone-thumb.webp",
            medium: "https://media.preview-check.test/photo-phone-medium.webp",
            large: "https://media.preview-check.test/photo-phone.webp",
          },
        },
      },
      {
        // A designed banner (ADR 0105): picture only, phone picture, whole banner is the link.
        style: "banner",
        eyebrow: null,
        title: "Synthetic banner slide",
        subtitle: null,
        cta: { label: "Synthetic banner link", href: "/shop" },
        secondaryCta: null,
        image: {
          alt: "Synthetic banner picture",
          width: 1920,
          height: 640,
          urls: {
            thumb: "https://media.preview-check.test/banner-thumb.webp",
            medium: "https://media.preview-check.test/banner-medium.webp",
            large: "https://media.preview-check.test/banner-wide.webp",
          },
        },
        mobileImage: {
          alt: "Synthetic banner picture",
          width: 1080,
          height: 1080,
          urls: {
            thumb: "https://media.preview-check.test/banner-phone-thumb.webp",
            medium: "https://media.preview-check.test/banner-phone-medium.webp",
            large: "https://media.preview-check.test/banner-phone.webp",
          },
        },
      },
    ],
    featured: [card("Synthetic Featured Pick")],
    bestSellers: [card("Synthetic Best Seller")],
    brands: [{ name: "Orbe", slug: "orbe", productCount: 2 }],
    banners: [
      {
        title: "Synthetic banner title",
        subtitle: null,
        cta: { label: "Synthetic banner button", href: "/shop" },
        image: null,
      },
    ],
    offers: { title: "Synthetic offers title", products: [card("Synthetic Offer Pick")] },
  };
  try {
    const curated = await page("/");
    for (const text of [
      "Synthetic ticker one",
      "Synthetic hero title",
      "Synthetic hero subtitle",
      "Synthetic eyebrow",
      "Synthetic second button",
      "Synthetic second slide",
      "Pause slides",
      "Best sellers",
      "Synthetic Best Seller",
      "Synthetic banner title",
      "Synthetic offers title",
      "Synthetic Offer Pick",
      "Pause offers ticker",
    ])
      check(curated.includes(text), `home shows published content "${text}"`);
    check(
      /<source media="\(max-width: 719px\)" srcSet="[^"]*https:\/\/media\.preview-check\.test\/banner-phone\.webp \d+w/i.test(
        curated,
      ) &&
        /class="hb-banner"[^>]*href="\/shop"|href="\/shop"[^>]*class="hb-banner"/.test(curated) &&
        curated.includes("banner-wide.webp") &&
        curated.includes("Synthetic banner slide"),
      "a designed banner shows its wide and phone pictures and links as a whole (ADR 0105)",
    );
    check(
      /class="hb-slide s-photo photo-dark"/.test(curated) &&
        /<h2 class="hb-title">Synthetic second slide<\/h2>/.test(curated) &&
        /srcSet="[^"]*https:\/\/media\.preview-check\.test\/photo-phone\.webp \d+w/.test(curated) &&
        curated.includes("photo-wide.webp") &&
        /href="\/shop"[^>]*>Synthetic photo button/.test(curated),
      "a photo slide shows its words and button over its wide and phone pictures (ADR 0108)",
    );
    check(
      /href="\/brands\/orbe"[^>]*>Synthetic hero button/.test(curated),
      "hero button links to the resolved store page",
    );
    check(
      /<ul class="promo-list"><li>Synthetic ticker one/.test(curated) &&
        /<ul class="promo-list" aria-hidden="true"><li>Synthetic ticker one/.test(curated),
      "the ticker's looping copy is hidden from screen readers",
    );
    check(
      (await page("/shop")).includes("Synthetic ticker two"),
      "the promotional bar shows on other shop pages",
    );
  } finally {
    delete CATALOGUE["/v1/store/content/home"];
  }
  CATALOGUE["/v1/store/info"] = {
    whatsappNumber: null,
    checkoutOpen: false,
    social: { instagram: null, tiktok: null, facebook: null },
  };
  const noNumber = await page("/");
  check(!noNumber.includes("wa.me"), "no WhatsApp link without a configured number");
  CATALOGUE["/v1/store/info"] = {
    whatsappNumber: "+971501234567",
    checkoutOpen: false,
    social: NO_SOCIAL,
  };

  // Search: term, filters and the similar-results notice; only contract parameters reach the API.
  const found = await page(
    "/search?q=halo&brand=orbe&brand=Bad+Slug&minPrice=30&maxPrice=60&inStock=true&utm_campaign=x&sort=price_asc",
  );
  for (const text of [
    "Results for “halo”",

    "Orbe Halo Grape",
    "Filters",
    "Nicotine strength",
    "20 mg",
    "In stock only",
    "Show results",
    "Next page",
  ])
    check(found.includes(text), `search page shows "${text}"`);
  check(/<b[^>]*>2<\/b> products/.test(found), "search page shows the total");
  const searchCall = apiCalls.findLast((call) => call.path === "/v1/store/search");
  check(
    searchCall?.search ===
      "?q=halo&brand=orbe&minPriceFils=3000&maxPriceFils=6000&inStock=true&sort=price_asc",
    "search sends only validated parameters, prices in fils",
    searchCall?.search,
  );
  check(searchCall?.headers.cookie === `ih_age=${ticket}`, "search forwards only the age cookie");
  check(
    found.includes("<title>Search · Iqos Haven</title>"),
    "the search term is not in the page title",
  );
  check(
    (await page("/search?q=hallo")).includes("Showing similar results"),
    "near-miss notice is shown",
  );
  const nothing = await page("/search?q=zzz");
  check(
    nothing.includes("No results for “zzz”") && nothing.includes("Check the spelling"),
    "no-result state is shown",
  );
  // A cursor the API refuses restarts the list instead of showing an error page.
  for (const [stale, start] of [
    ["/search?q=halo&sort=name&cursor=c3RhbGU", "/search?q=halo&sort=name"],
    ["/shop?sort=name&cursor=c3RhbGU", "/shop?sort=name"],
  ]) {
    const response = await get(stale, verified);
    const target = new URL(response.headers.get("location") ?? "/", ORIGIN);
    check(
      response.status === 307 && target.pathname + target.search === start,
      `stale cursor on ${stale.split("?")[0]} restarts at the first page`,
      `${response.status} ${response.headers.get("location")}`,
    );
  }
  const hostile = await page("/search?q=" + encodeURIComponent('"><script>alert(1)</script>'));
  check(!hostile.includes("<script>alert(1)</script>"), "search text is escaped in the page");

  // 6. What the verified shopper just loaded is still refused to the next unverified request.
  // Store reads only: the gate's read of the public indexing policy carries no catalogue data.
  const storeCallCount = () =>
    apiCalls.filter((call) => !call.path.startsWith("/v1/public/")).length;
  const callsBefore = storeCallCount();
  for (const path of [
    "/shop",
    "/brands",
    "/brands/orbe",
    "/sticks",
    "/categories/disposables",
    "/search?q=halo",
    "/p/orbe-halo-7k",
  ])
    for (const headers of [
      {},
      { "user-agent": AGENTS.googlebot },
      { cookie: "ih_age=accepted" },
      { rsc: "1" },
    ]) {
      const response = await get(path, headers);
      const body = await response.text();
      gated(response, `after warm-up ${path} ${Object.keys(headers).join("+") || "plain"}`);
      check(!/Halo|Synthetic|AED|grape/.test(body), `after warm-up ${path}: no catalogue data`);
    }
  check(storeCallCount() === callsBefore, "refused requests add no store API calls");

  // 7. A ticket the API no longer accepts sends the shopper back to the age check.
  apiMode = "refuse";
  const sentBack = await get("/shop", verified);
  check(
    sentBack.status === 307 &&
      new URL(sentBack.headers.get("location"), ORIGIN).pathname === "/age-check" &&
      new URL(sentBack.headers.get("location"), ORIGIN).searchParams.get("recheck") === "1",
    "API refusal returns the shopper to the age question",
    `${sentBack.status} ${sentBack.headers.get("location")}`,
  );
  // The gate must show the question there, not bounce the still-valid ticket back (a loop).
  const recheck = await get("/age-check?recheck=1", verified);
  check(
    recheck.status === 200 && (await recheck.text()).includes("Are you 18 or older?"),
    "the recheck page shows the age question to a shopper whose ticket the storefront accepts",
    String(recheck.status),
  );
  // An API outage is an error page without catalogue data or technical detail.
  apiMode = "down";
  const outage = await get("/shop", verified);
  const outageHtml = await outage.text();
  check(
    outage.status === 500,
    "API outage answers 500, not a half-rendered page",
    String(outage.status),
  );
  check(
    !/Halo|SERVICE_UNAVAILABLE|127\.0\.0\.1|stack/i.test(outageHtml),
    "outage page leaks no data or detail",
  );
  apiMode = "ok";

  // 8. Public information: crawler policy, preview image, policy pages (step 113 policy).
  const crawlerView = async (label) => {
    const robots = await get("/robots.txt");
    const sitemap = await get("/sitemap.xml");
    const pages = {};
    for (const path of ["/about", "/responsible-use", "/terms", "/privacy"]) {
      const response = await get(path, { "user-agent": AGENTS.facebook });
      const html = await response.text();
      check(response.status === 200, `${label} ${path}: public`, String(response.status));
      check(
        !FORBIDDEN.some((pattern) => pattern.test(html)),
        `${label} ${path}: no catalogue data`,
      );
      if (path === "/terms")
        check(
          html
            .replace(/<!-- -->/g, "")
            .includes("operated by Gatecheck Trading LLC, UAE trade licence no. CN-0000001."),
          `${label} /terms: names the operator and trade licence`,
        );
      pages[path] = {
        header: response.headers.get("x-robots-tag") ?? "",
        meta: /<meta name="robots" content="([^"]+)"/.exec(html)?.[1] ?? "",
      };
    }
    const sitemapText = await sitemap.text();
    check(sitemap.status === 200, `${label} sitemap.xml: public`, String(sitemap.status));
    // Every listed address must be one of the policy pages, on our own origin.
    const listed = [...sitemapText.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
    check(
      listed.every((loc) =>
        ["/about", "/responsible-use", "/terms", "/privacy"].some((path) => loc === ORIGIN + path),
      ),
      `${label} sitemap.xml: never a catalogue URL`,
      listed.join(" "),
    );
    return { robots: await robots.text(), sitemap: sitemapText, pages };
  };
  for (const [label, policy] of [
    ["closed", { indexing: "closed" }],
    ["api down", null],
  ]) {
    seoPolicy = policy;
    const view = await crawlerView(label);
    check(/^Disallow: \/$/m.test(view.robots), `${label}: robots.txt disallows everything`);
    check(
      !/allow: \/[a-z]/i.test(view.robots.replace(/Disallow/gi, "")),
      `${label}: robots allows nothing`,
    );
    check(!/sitemap/i.test(view.robots), `${label}: robots.txt advertises no sitemap`);
    check(!/<loc>/.test(view.sitemap), `${label}: sitemap lists nothing`);
    for (const [path, page] of Object.entries(view.pages)) {
      check(/noindex/.test(page.header), `${label} ${path}: noindex header`);
      check(/noindex/.test(page.meta), `${label} ${path}: noindex meta`);
    }
  }
  seoPolicy = { indexing: "public_pages" };
  const open = await crawlerView("public pages");
  check(/^Disallow: \/$/m.test(open.robots), "public pages: everything else stays disallowed");
  for (const path of ["/about", "/responsible-use", "/terms", "/privacy"]) {
    check(open.robots.includes(`Allow: ${path}`), `public pages: robots allows ${path}`);
    check(
      open.sitemap.includes(`<loc>${ORIGIN}${path}</loc>`),
      `public pages: sitemap lists ${path}`,
    );
    check(!/noindex/.test(open.pages[path].header), `public pages ${path}: no noindex header`);
    check(/^index/.test(open.pages[path].meta), `public pages ${path}: index meta`);
  }
  check(
    open.robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`),
    "public pages: robots names the sitemap",
  );
  check(
    (open.sitemap.match(/<loc>/g) ?? []).length === 4,
    "public pages: sitemap has the 4 pages only",
  );
  // Another spelling of a policy page is never the indexable page.
  for (const path of ["/Terms", "/PRIVACY"]) {
    const response = await get(path);
    check(
      /noindex/.test(response.headers.get("x-robots-tag") ?? ""),
      `public pages ${path}: noindex`,
    );
  }
  // A catalogue page stays noindex and gated whatever the policy.
  const catalogue = await get("/brands/orbe", { "user-agent": AGENTS.googlebot });
  check(
    /noindex/.test(catalogue.headers.get("x-robots-tag") ?? ""),
    "public pages: catalogue still noindex",
  );
  // Whole catalogue (ADR 0114): search engines are offered the catalogue; visitors still pass the gate.
  seoPolicy = { indexing: "catalogue" };
  const robotsOpen = await (await get("/robots.txt")).text();
  check(/^Allow: \/$/m.test(robotsOpen), "catalogue: robots allows the store");
  for (const path of ["/cart", "/checkout", "/search", "/wishlist", "/track"])
    check(robotsOpen.includes(`Disallow: ${path}`), `catalogue: robots disallows ${path}`);
  // The age check answers noindex; a crawler must be allowed to fetch it to see that.
  check(
    !robotsOpen.includes("Disallow: /age-check"),
    "catalogue: robots lets crawlers read the age check",
  );
  check(
    robotsOpen.includes(`Sitemap: ${ORIGIN}/sitemap.xml`),
    "catalogue: robots names the sitemap",
  );
  const mapOpen = await (await get("/sitemap.xml", { "x-ih-client-ip": "203.0.113.9" })).text();
  for (const path of [
    "/",
    "/shop",
    "/brands/orbe",
    "/categories/disposables",
    "/p/orbe-halo-grape",
    "/p/orbe-second-page",
    "/guides",
    "/guides/orbe-halo-guide",
    "/delivery",
    "/delivery/dubai",
    "/delivery/sharjah",
    "/terms",
  ])
    check(mapOpen.includes(`<loc>${ORIGIN}${path}</loc>`), `catalogue: sitemap lists ${path}`);
  // lastmod only where the store knows the page's own last change (products and guides).
  check(
    /<loc>[^<]*\/p\/orbe-halo-grape<\/loc>\s*<lastmod>2026-11-12T08:00:00.000Z<\/lastmod>/.test(
      mapOpen,
    ),
    "catalogue: a product carries its lastmod",
  );
  check(
    /<loc>[^<]*\/guides\/orbe-halo-guide<\/loc>\s*<lastmod>/.test(mapOpen),
    "catalogue: a guide carries its lastmod",
  );
  check(
    !/<loc>[^<]*\/terms<\/loc>\s*<lastmod>/.test(mapOpen),
    "catalogue: a page without a known change date has no lastmod",
  );
  check(!mapOpen.includes("empty-brand"), "catalogue: sitemap skips a brand without products");
  // Pictures: a product with one names its stable address, never a signed storage link.
  check(
    mapOpen.includes(`<image:loc>${ORIGIN}/p/orbe-second-page/image</image:loc>`) &&
      !mapOpen.includes("orbe-halo-grape/image") &&
      !mapOpen.includes("media.preview-check.test"),
    "catalogue: sitemap names product pictures by their stable address",
  );
  check(!/\/(cart|checkout|search)</.test(mapOpen), "catalogue: sitemap lists no shopper page");
  // A crawler's name from an address that is not a search engine's is gated like anyone else.
  for (const agent of ["googlebot", "bingbot"]) {
    const response = await get("/p/orbe-halo-7k", {
      "user-agent": AGENTS[agent],
      "x-ih-client-ip": "203.0.113.9",
    });
    gated(response, `catalogue: ${agent} name from an unconfirmed address`);
    check(
      !response.headers.get("set-cookie"),
      `catalogue: ${agent} name from an unconfirmed address gets no ticket`,
    );
  }
  const productView = async () => {
    const response = await get("/p/orbe-halo-7k", verified);
    const html = await response.text();
    return {
      header: response.headers.get("x-robots-tag") ?? "",
      meta: /<meta name="robots" content="([^"]+)"/.exec(html)?.[1] ?? "",
      structured: /<script type="application\/ld\+json">[^<]*"@type":"Product"/.test(html),
    };
  };
  const offered = await productView();
  check(!/noindex/.test(offered.header), "catalogue: product page has no noindex header");
  check(offered.meta === "index, follow", "catalogue: product page index meta", offered.meta);
  check(offered.structured, "catalogue: product page carries Product structured data");
  const cart = await get("/cart", verified);
  check(
    /noindex/.test(cart.headers.get("x-robots-tag") ?? ""),
    "catalogue: the cart stays noindex",
  );
  // Guides (ADR 0117): indexable, with Article data, and the text rendered without markup leaks.
  const guide = await get("/guides/orbe-halo-guide", verified);
  const guideHtml = await guide.text();
  check(guide.status === 200, "catalogue: a guide page renders", String(guide.status));
  check(
    !/noindex/.test(guide.headers.get("x-robots-tag") ?? ""),
    "catalogue: guide page indexable",
  );
  check(
    /<script type="application\/ld\+json">[^<]*"@type":"Article"/.test(guideHtml) &&
      guideHtml.includes("<strong>Grape Ice</strong>") &&
      guideHtml.includes('href="/sticks"') &&
      !guideHtml.includes("**Grape"),
    "catalogue: guide page shows its formatted text and Article data",
  );
  // Delivery by emirate (ADR 0118): only emirates with an active area, facts from the settings.
  check(!mapOpen.includes("/delivery/fujairah"), "catalogue: sitemap skips an emirate not served");
  const dubai = await get("/delivery/dubai", verified);
  const dubaiHtml = await dubai.text();
  check(
    dubai.status === 200 &&
      dubaiHtml.includes("Synthetic area") &&
      dubaiHtml.includes("Synthetic delivery time") &&
      !dubaiHtml.includes("Other area"),
    "catalogue: an emirate page lists its own areas and the delivery time",
  );
  check(
    (await get("/delivery/fujairah", verified)).status === 404 &&
      (await get("/delivery/atlantis", verified)).status === 404,
    "catalogue: no page for an emirate not served or unknown",
  );
  // ADR 0119: catalogue pages link to the guides on their topic; the home names the store.
  check(
    !(await (await get("/categories/disposables", verified)).text()).includes('id="guides-'),
    "catalogue: a category without a guide topic shows no guide box",
  );
  const sticksPage = await (await get("/sticks", verified)).text();
  check(
    sticksPage.includes('id="guides-terea-h"') &&
      sticksPage.includes('href="/guides/terea-flavour-guide"') &&
      !/id="guides-terea-h"[\s\S]*href="\/guides\/orbe-halo-guide"[\s\S]*<\/section>/.test(
        sticksPage,
      ),
    "catalogue: the sticks page links the TEREA guides only",
  );
  const homeOpen = await (await get("/", verified)).text();
  check(
    /<script type="application\/ld\+json">[^<]*"@type":"Organization"/.test(homeOpen),
    "catalogue: the home page names the store in structured data",
  );
  // The Arabic pages were removed (ADR 0123): old addresses lead to the English page, nothing
  // names an Arabic version any more.
  for (const [from, to] of [
    ["/ar", "/"],
    ["/ar/sticks", "/sticks"],
    ["/ar/devices", "/devices"],
    ["/ar/delivery", "/delivery"],
    ["/ar/delivery/dubai", "/delivery/dubai"],
    ["/ar/categories/terea-japan", "/categories/terea-japan"],
  ]) {
    const moved = await get(from, verified);
    check(
      moved.status === 308 &&
        new URL(moved.headers.get("location"), ORIGIN).href === new URL(to, ORIGIN).href,
      `catalogue: ${from} redirects permanently to ${to}`,
    );
  }
  check(
    (await get("/ar/unknown", verified)).status === 404,
    "catalogue: an unknown /ar address is not found",
  );
  check(!mapOpen.includes(`${ORIGIN}/ar`), "catalogue: the sitemap lists no Arabic page");
  const sticksEn = await (await get("/sticks", verified)).text();
  check(
    !/hreflang=/i.test(sticksEn) &&
      !sticksEn.includes('href="/ar"') &&
      sticksEn.includes(`rel="canonical" href="${ORIGIN}/sticks"`),
    "catalogue: the sticks page is English only, with its own canonical",
  );
  const guides = await (await get("/guides", verified)).text();
  check(
    guides.includes('href="/guides/orbe-halo-guide"') && guides.includes("Orbe Halo guide"),
    "catalogue: the guides page lists the guide",
  );
  // The product's stable picture address: a redirect to the current storage link, behind the gate.
  check(
    (await get("/p/orbe-halo-7k/image", verified)).status === 404,
    "catalogue: no picture, no picture address",
  );
  const large = "https://media.preview-check.test/halo-large.webp?signature=short-lived";
  DETAIL.images = [
    {
      alt: "Orbe Halo 7K",
      width: 1600,
      height: 1200,
      urls: { thumb: large, medium: large, large },
      variantId: null,
    },
  ];
  const picture = await get("/p/orbe-halo-7k/image", verified);
  check(
    picture.status === 302 && picture.headers.get("location") === large,
    "catalogue: picture address redirects to the storage link",
    `${picture.status} ${picture.headers.get("location")}`,
  );
  check(
    !/noindex/.test(picture.headers.get("x-robots-tag") ?? ""),
    "catalogue: picture address is not noindex",
  );
  gated(await get("/p/orbe-halo-7k/image"), "catalogue: picture address without a ticket");
  DETAIL.images = [];
  seoPolicy = { indexing: "closed" };
  const hidden = await productView();
  check(/noindex/.test(hidden.header), "closed: product page noindex header");
  check(/noindex/.test(hidden.meta), "closed: product page noindex meta", hidden.meta);
  check(!hidden.structured, "closed: product page has no structured data");
  const image = await get("/opengraph-image");
  check(
    image.status === 200 && image.headers.get("content-type") === "image/png",
    "generic preview image is served",
    `${image.status} ${image.headers.get("content-type")}`,
  );
} finally {
  stop();
}
if (failures) {
  console.error(`${failures} age-preview check(s) failed, ${passed} passed.`);
  process.exit(1);
}
console.log(`${passed} age-preview checks passed.`);
