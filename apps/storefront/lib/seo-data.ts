import type { StoreDeliveryResponse, StoreInfoResponse, StoreProductResponse } from "@ih/contracts";

/**
 * What a catalogue page tells a search engine about itself (ADR 0114): the description under a
 * search result and the page's structured data. Pure builders; the pages decide when to use
 * them (structured data only while the Owner offers the catalogue).
 */

/** One plain line of at most `max` characters, cut at a word, for a meta description. */
export function metaDescription(text: string, max = 155): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const word = cut.lastIndexOf(" ");
  return `${(word > max / 2 ? cut.slice(0, word) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** Integer fils as a decimal amount ("12500" fils → "125.00"); no floating point. */
const amount = (fils: number) => `${Math.floor(fils / 100)}.${String(fils % 100).padStart(2, "0")}`;

/** "Delivered within 1–2 days" → { min: 1, max: 2 }; null when the text names no day count. */
export function deliveryDays(etaText: string | null): { min: number; max: number } | null {
  if (!etaText) return null;
  const range = /(\d+)\s*(?:[–-]|to)\s*(\d+)\s*(?:working\s+|business\s+)?days?/i.exec(etaText);
  const single = /(\d+)\s*(?:working\s+|business\s+)?days?/i.exec(etaText);
  const days = range
    ? { min: Number(range[1]), max: Number(range[2]) }
    : single
      ? { min: Number(single[1]), max: Number(single[1]) }
      : null;
  // "Same-day in Dubai …; 1–2 days to other emirates" (Marina, 2027-01-02): the whole-UAE range
  // starts at 0 and ends at the slowest day count, or is 0 alone when only same day is promised.
  const sameDay = /\bsame[\s-]?day\b|\bwithin\s+\d+\s*(?:hours?|hrs?)\b/i.test(etaText);
  if (!sameDay) return days;
  return { min: 0, max: days?.max ?? 0 };
}

/**
 * schema.org OfferShippingDetails from the store's own delivery settings (SEO audit 2026-12-06,
 * finding #5): the one flat fee, or nothing when the price alone reaches free delivery (ADR 0113),
 * anywhere in the UAE. None while the Owner has not set a fee.
 */
export function shippingDetails(delivery: StoreDeliveryResponse, priceFils: number) {
  if (delivery.feeFils === null) return null;
  const free = delivery.freeThresholdFils !== null && priceFils >= delivery.freeThresholdFils;
  const days = deliveryDays(delivery.etaText);
  const span = (min: number, max: number) => ({
    "@type": "QuantitativeValue",
    minValue: min,
    maxValue: max,
    unitCode: "DAY",
  });
  return {
    "@type": "OfferShippingDetails",
    shippingRate: {
      "@type": "MonetaryAmount",
      value: amount(free ? 0 : delivery.feeFils),
      currency: "AED",
    },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "AE" },
    ...(days
      ? {
          deliveryTime: {
            "@type": "ShippingDeliveryTime",
            handlingTime: span(0, 0),
            transitTime: span(days.min, days.max),
          },
        }
      : {}),
  };
}

/**
 * schema.org MerchantReturnPolicy, as the terms state it (section 7, client-approved 2026-11-02):
 * unopened sealed sticks within 7 days of delivery. Devices are only exchanged when faulty, which
 * is not a return window, so they carry none.
 */
export function returnPolicy(type: StoreProductResponse["type"]) {
  if (type !== "sticks") return null;
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "AE",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 7,
  };
}

/**
 * schema.org Product with its offer. Prices are the store's own, in AED. `delivery` adds the
 * offer's shipping details when the store's delivery settings could be read.
 */
export function productJsonLd(
  product: StoreProductResponse,
  origin: string,
  delivery: StoreDeliveryResponse | null = null,
) {
  const url = new URL(`/p/${product.slug}`, origin).toString();
  const prices = product.variants.map((variant) => variant.priceFils);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const availability = `https://schema.org/${product.soldOut ? "OutOfStock" : "InStock"}`;
  const shipping = delivery ? shippingDetails(delivery, low) : null;
  const returns = returnPolicy(product.type);
  const terms = {
    ...(shipping ? { shippingDetails: shipping } : {}),
    ...(returns ? { hasMerchantReturnPolicy: returns } : {}),
  };
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: metaDescription(product.description, 500),
    url,
    brand: { "@type": "Brand", name: product.brand.name },
    category: product.category.name,
    // A stable address: the storage links on the page are signed and expire.
    ...(product.images.length ? { image: [`${url}/image`] } : {}),
    ...(product.rating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: product.rating.average,
            reviewCount: product.rating.count,
          },
        }
      : {}),
    offers:
      low === high
        ? {
            "@type": "Offer",
            url,
            price: amount(low),
            priceCurrency: "AED",
            availability,
            itemCondition: "https://schema.org/NewCondition",
            ...terms,
          }
        : {
            "@type": "AggregateOffer",
            url,
            lowPrice: amount(low),
            highPrice: amount(high),
            offerCount: prices.length,
            priceCurrency: "AED",
            availability,
            ...terms,
          },
  };
}

/** schema.org BreadcrumbList from a page's trail; the last entry is the page itself. */
export function breadcrumbJsonLd(
  trail: ReadonlyArray<{ label: string; href?: string }>,
  origin: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.label,
      ...(entry.href ? { item: new URL(entry.href, origin).toString() } : {}),
    })),
  };
}

/**
 * schema.org ItemList for a product listing page (SEO checklist 2026-12-20): the products it
 * shows, in order, each by its own page. Names and links only; prices stay on product pages.
 */
export function itemListJsonLd(
  products: ReadonlyArray<{ slug: string; name: string }>,
  origin: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: product.name,
      url: new URL(`/p/${product.slug}`, origin).toString(),
    })),
  };
}

/**
 * The Owner's social links that point at a real profile. A bare platform address
 * ("https://www.instagram.com/") is a placeholder, not the store's page: the footer hides it and
 * the structured data leaves it out (SEO audit 2026-12-06).
 */
export function socialProfiles(social: StoreInfoResponse["social"]): StoreInfoResponse["social"] {
  const profile = (link: string | null) => {
    if (!link) return null;
    try {
      return new URL(link).pathname.replace(/\/+$/, "") === "" ? null : link;
    } catch {
      return null;
    }
  };
  return {
    instagram: profile(social.instagram),
    tiktok: profile(social.tiktok),
    facebook: profile(social.facebook),
  };
}

/**
 * schema.org Organization and WebSite for the home page (ADR 0119): the store's name, address and
 * logo, and its social profiles as `sameAs` once the Owner has entered real ones.
 */
export function storeJsonLd(
  origin: string,
  siteName: string,
  social: StoreInfoResponse["social"] = { instagram: null, tiktok: null, facebook: null },
) {
  const url = new URL("/", origin).toString();
  const profiles = Object.values(socialProfiles(social)).filter((link): link is string => !!link);
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: siteName,
      url,
      logo: new URL("/icon.png", origin).toString(),
      areaServed: { "@type": "Country", name: "United Arab Emirates" },
      ...(profiles.length ? { sameAs: profiles } : {}),
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: siteName, url },
  ];
}

/** schema.org Article for a guide (ADR 0117). The store is both author and publisher. */
export function guideJsonLd(
  guide: { slug: string; title: string; summary: string; publishedAt: string; updatedAt: string },
  origin: string,
  siteName: string,
) {
  const url = new URL(`/guides/${guide.slug}`, origin).toString();
  const store = { "@type": "Organization", name: siteName, url: new URL("/", origin).toString() };
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.summary,
    url,
    mainEntityOfPage: url,
    datePublished: guide.publishedAt,
    dateModified: guide.updatedAt,
    author: store,
    publisher: store,
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` is escaped so text can never end the element. */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
