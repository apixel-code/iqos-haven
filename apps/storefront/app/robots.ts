import type { MetadataRoute } from "next";
import { ageGate } from "@/lib/age/runtime";
import { INDEXABLE_PATHS, readSeoPolicy } from "@/lib/seo-policy";

/**
 * Crawler policy (architecture §9, ADRs 0026, 0079 and 0114). Closed (the default while the
 * Owner has not chosen otherwise): everything disallowed, no sitemap. Public pages: only the
 * policy pages. Whole catalogue: the store is allowed except the pages that hold a shopper's
 * own state (cart, checkout, search, saved lists, orders) and the restricted page. The age check
 * itself is not disallowed: it answers `noindex`, and a crawler must be able to fetch it to read
 * that, or `/age-check?return=…` addresses stay "Indexed, though blocked by robots.txt" (SEO
 * audit 2026-12-06, finding #4).
 */
export const dynamic = "force-dynamic";

const PRIVATE_PAGES = [
  "/cart",
  "/checkout",
  "/search",
  "/wishlist",
  "/compare",
  "/track",
  "/order-confirmation",
  "/review",
  "/restricted",
];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const policy = await readSeoPolicy();
  if (policy.indexing === "closed") return { rules: [{ userAgent: "*", disallow: "/" }] };
  const sitemap = new URL("/sitemap.xml", ageGate().runtime.origins[0]!).toString();
  if (policy.indexing === "catalogue")
    return { rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_PAGES }], sitemap };
  return { rules: [{ userAgent: "*", allow: [...INDEXABLE_PATHS], disallow: "/" }], sitemap };
}
