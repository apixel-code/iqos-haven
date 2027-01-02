import { afterEach, describe, expect, it } from "vitest";
import { item, itemsValue, pageType, pushEcommerce, pushWhatsappClick } from "./analytics-events";

// Node has no window: a stand-in with or without GTM's dataLayer.
const page = globalThis as unknown as { window?: { dataLayer?: unknown[] } };
const layer = () => page.window!.dataLayer;
const withGtm = () => (page.window = { dataLayer: [] });
afterEach(() => {
  delete page.window;
});

describe("GTM e-commerce events", () => {
  it("does nothing where GTM did not load", () => {
    pushEcommerce("view_item", { items: [item({ name: "X", priceFils: 100, quantity: 1 })] });
    page.window = {};
    pushEcommerce("view_item", { items: [item({ name: "X", priceFils: 100, quantity: 1 })] });
    expect(page.window.dataLayer).toBeUndefined();
  });
  it("clears the last ecommerce object, then pushes the event in dirhams", () => {
    withGtm();
    const items = [
      item({
        slug: "terea-amber-swiss",
        name: "TEREA Amber – Swiss",
        brand: "TEREA",
        options: "Carton",
        priceFils: 25_050,
        quantity: 2,
      }),
    ];
    pushEcommerce("add_to_cart", { items });
    expect(layer()).toEqual([
      { ecommerce: null },
      {
        event: "add_to_cart",
        ecommerce: {
          currency: "AED",
          value: 501,
          items: [
            {
              item_id: "terea-amber-swiss",
              item_name: "TEREA Amber – Swiss",
              item_brand: "TEREA",
              item_variant: "Carton",
              price: 250.5,
              quantity: 2,
            },
          ],
        },
      },
    ]);
  });
  it("sums values without float drift", () => {
    expect(
      itemsValue([
        item({ name: "a", priceFils: 10, quantity: 3 }),
        item({ name: "b", priceFils: 20, quantity: 1 }),
      ]),
    ).toBe(0.5);
  });
  it("names only the kind of page for a WhatsApp click", () => {
    withGtm();
    pushWhatsappClick("/p/terea-amber-swiss");
    expect(layer()).toEqual([{ event: "whatsapp_click", page_type: "product" }]);
    expect(pageType("/")).toBe("home");
    expect(pageType("/order-confirmation")).toBe("order-confirmation");
  });
});
