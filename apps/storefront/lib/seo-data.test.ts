import type { StoreDeliveryResponse, StoreProductResponse } from "@ih/contracts";
import { describe, expect, it } from "vitest";
import {
  breadcrumbJsonLd,
  deliveryDays,
  itemListJsonLd,
  jsonLdText,
  metaDescription,
  productJsonLd,
  socialProfiles,
  storeJsonLd,
} from "./seo-data";
import { pageTitle } from "./site";

const product = {
  slug: "terea-amber",
  name: "TEREA Amber",
  type: "sticks",
  brand: { name: "TEREA", slug: "terea" },
  category: { name: "TEREA Japan", slug: "terea-japan" },
  description: "A rounded tobacco blend.\n\nFor IQOS ILUMA only.",
  variants: [{ priceFils: 12505, available: true }],
  soldOut: false,
  images: [{}],
  rating: null,
} as unknown as StoreProductResponse;

describe("search engine data (ADR 0114)", () => {
  it("cuts a description at a word, on one line", () => {
    expect(metaDescription("Short  text.\nSecond line.")).toBe("Short text. Second line.");
    const long = metaDescription("word ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(155);
    expect(long.endsWith("word…")).toBe(true);
  });

  it("describes a product with its price in AED from integer fils", () => {
    const data = productJsonLd(product, "https://shop.test");
    expect(data).toMatchObject({
      "@type": "Product",
      name: "TEREA Amber",
      url: "https://shop.test/p/terea-amber",
      image: ["https://shop.test/p/terea-amber/image"],
      brand: { name: "TEREA" },
      offers: {
        "@type": "Offer",
        price: "125.05",
        priceCurrency: "AED",
        availability: "https://schema.org/InStock",
      },
    });
    expect(data).not.toHaveProperty("aggregateRating");
  });

  it("gives a price range, sold-out state and rating when they apply", () => {
    const data = productJsonLd(
      {
        ...product,
        soldOut: true,
        images: [],
        rating: { average: 4.5, count: 2, distribution: [1, 1, 0, 0, 0] },
        variants: [{ priceFils: 9900 }, { priceFils: 10000 }],
      } as unknown as StoreProductResponse,
      "https://shop.test",
    );
    expect(data.offers).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: "99.00",
      highPrice: "100.00",
      offerCount: 2,
      availability: "https://schema.org/OutOfStock",
    });
    expect(data.aggregateRating).toMatchObject({ ratingValue: 4.5, reviewCount: 2 });
    expect(data).not.toHaveProperty("image");
  });

  it("lists the breadcrumb trail and never lets text close the script element", () => {
    const trail = breadcrumbJsonLd(
      [{ label: "Home", href: "/" }, { label: "TEREA </script>" }],
      "https://shop.test",
    );
    expect(trail.itemListElement[0]).toMatchObject({ position: 1, item: "https://shop.test/" });
    expect(trail.itemListElement[1]).not.toHaveProperty("item");
    expect(jsonLdText(trail)).not.toContain("</script>");
  });

  it("lists a page's products in order, by their own pages", () => {
    const list = itemListJsonLd(
      [
        { slug: "terea-amber", name: "TEREA Amber" },
        { slug: "terea-silver", name: "TEREA Silver" },
      ],
      "https://shop.test",
    );
    expect(list).toMatchObject({ "@type": "ItemList", numberOfItems: 2 });
    expect(list.itemListElement[1]).toEqual({
      "@type": "ListItem",
      position: 2,
      name: "TEREA Silver",
      url: "https://shop.test/p/terea-silver",
    });
    expect(JSON.stringify(list)).not.toMatch(/price|AED/i);
  });
});

const delivery: StoreDeliveryResponse = {
  feeFils: 2000,
  etaText: "Delivered within 1–2 days",
  freeThresholdFils: 40000,
  areas: [],
};

describe("offer terms and store profiles (SEO audit 2026-12-06)", () => {
  it("adds the flat fee, UAE destination, delivery days and the sticks return window", () => {
    const { offers } = productJsonLd(product, "https://shop.test", delivery);
    expect(offers).toMatchObject({
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: { value: "20.00", currency: "AED" },
        shippingDestination: { addressCountry: "AE" },
        deliveryTime: {
          handlingTime: { minValue: 0, maxValue: 0, unitCode: "DAY" },
          transitTime: { minValue: 1, maxValue: 2, unitCode: "DAY" },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "AE",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 7,
      },
    });
  });

  it("ships free when the price alone reaches the threshold; no terms it cannot back", () => {
    const pricey = {
      ...product,
      variants: [{ priceFils: 40000 }],
    } as unknown as StoreProductResponse;
    expect(productJsonLd(pricey, "https://shop.test", delivery).offers).toMatchObject({
      shippingDetails: { shippingRate: { value: "0.00" } },
    });
    // A device has no return window (exchange only when faulty); no fee set → no shipping data.
    const device = { ...product, type: "device" } as unknown as StoreProductResponse;
    const offers = productJsonLd(device, "https://shop.test", {
      ...delivery,
      feeFils: null,
    }).offers;
    expect(offers).not.toHaveProperty("shippingDetails");
    expect(offers).not.toHaveProperty("hasMerchantReturnPolicy");
    // Delivery text without a day count: no delivery time is claimed.
    const vague = productJsonLd(product, "https://shop.test", { ...delivery, etaText: "Soon" });
    expect(vague.offers).toHaveProperty("shippingDetails");
    expect(vague.offers).not.toHaveProperty("shippingDetails.deliveryTime");
  });

  it("reads day counts from the delivery text", () => {
    expect(deliveryDays("Delivered within 1–2 days")).toEqual({ min: 1, max: 2 });
    expect(deliveryDays("2 to 3 working days")).toEqual({ min: 2, max: 3 });
    expect(deliveryDays("Next day: 1 day")).toEqual({ min: 1, max: 1 });
    expect(deliveryDays("Same evening")).toBeNull();
    expect(
      deliveryDays("Same-day delivery in Dubai within 1 hour; 1–2 days to other emirates."),
    ).toEqual({ min: 0, max: 2 });
    expect(deliveryDays("Same-day delivery in Dubai within 1 hour.")).toEqual({ min: 0, max: 0 });
    expect(deliveryDays("Delivered within 3 hours")).toEqual({ min: 0, max: 0 });
    expect(deliveryDays(null)).toBeNull();
  });

  it("keeps only real social profiles, in the footer and as sameAs", () => {
    const social = {
      instagram: "https://www.instagram.com/",
      tiktok: "https://www.tiktok.com/@iqoshaven",
      facebook: null,
    };
    expect(socialProfiles(social)).toEqual({
      instagram: null,
      tiktok: "https://www.tiktok.com/@iqoshaven",
      facebook: null,
    });
    const [organization] = storeJsonLd("https://shop.test", "Shop", social);
    expect(organization).toMatchObject({ sameAs: ["https://www.tiktok.com/@iqoshaven"] });
    const [bare] = storeJsonLd("https://shop.test", "Shop");
    expect(bare).not.toHaveProperty("sameAs");
  });

  it("drops the store name from a title that would not fit a search result", () => {
    expect(pageTitle("TEREA Amber")).toBe("TEREA Amber · Iqos Haven");
    const long = "TEREA Turquoise Menthol Kazakhstan Edition – UAE Delivery";
    expect(pageTitle(long)).toBe(long);
    expect(pageTitle("x".repeat(47))).toHaveLength(60);
  });
});
