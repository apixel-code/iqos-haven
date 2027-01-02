/**
 * E-commerce events for Google Tag Manager (GA4's recommended names, Marina 2027-01-02). Pushed
 * to `window.dataLayer` only when the GTM snippet made one, which is on the production storefront
 * alone (lib/analytics.ts); elsewhere every call does nothing.
 *
 * Privacy: items carry the product's name, brand, options, price and quantity, and a purchase its
 * order number and amounts. Never the shopper's name, phone, email or address: nothing from the
 * checkout form is passed to these functions.
 */
export const CURRENCY = "AED";

export interface EventItem {
  item_id?: string;
  item_name: string;
  item_brand?: string;
  item_variant?: string;
  price: number;
  quantity: number;
}

/** Fils to dirhams for GA4, which takes a decimal amount (display only, never charged). */
export const dirhams = (fils: number) => Math.round(fils) / 100;

export function item(input: {
  slug?: string;
  name: string;
  brand?: string;
  options?: string;
  priceFils: number;
  quantity: number;
}): EventItem {
  return {
    ...(input.slug ? { item_id: input.slug } : {}),
    item_name: input.name,
    ...(input.brand ? { item_brand: input.brand } : {}),
    ...(input.options ? { item_variant: input.options } : {}),
    price: dirhams(input.priceFils),
    quantity: input.quantity,
  };
}

export const itemsValue = (items: EventItem[]) =>
  Math.round(items.reduce((sum, line) => sum + line.price * 100 * line.quantity, 0)) / 100;

type DataLayerEntry = Record<string, unknown>;
declare global {
  interface Window {
    dataLayer?: DataLayerEntry[];
  }
}

function push(entry: DataLayerEntry) {
  if (typeof window === "undefined" || !Array.isArray(window.dataLayer)) return;
  window.dataLayer.push(entry);
}

/** One GA4 e-commerce event; the previous `ecommerce` object is cleared first, as Google asks. */
export function pushEcommerce(
  event: "view_item" | "add_to_cart" | "begin_checkout" | "purchase",
  ecommerce: { items: EventItem[]; value?: number } & Record<string, unknown>,
) {
  push({ ecommerce: null });
  push({
    event,
    ecommerce: { currency: CURRENCY, value: itemsValue(ecommerce.items), ...ecommerce },
  });
}

/** A click on any WhatsApp link, with only the kind of page it was on. */
export function pushWhatsappClick(path: string) {
  push({ event: "whatsapp_click", page_type: pageType(path) });
}

export function pageType(path: string): string {
  const first = path.split("/")[1] ?? "";
  if (first === "") return "home";
  if (first === "p") return "product";
  return first.replace(/[^a-z0-9-]/g, "").slice(0, 40) || "other";
}
