# GTM e-commerce events (2027-01-02)

The production storefront pushes these events to the `dataLayer` (code: `apps/storefront/lib/analytics-events.ts`). GTM must forward them to GA4 (G-RMJQX899DZ). Nothing personal is ever in them: no name, phone, email or address.

| Event            | When                                        | Data                                                                                   |
| ---------------- | ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `view_item`      | a product page opens                        | product slug, name, brand, lowest price                                                |
| `add_to_cart`    | units go into the cart                      | product, chosen option, price, units added                                             |
| `begin_checkout` | the checkout page opens with a cart         | every cart line                                                                        |
| `purchase`       | the order confirmation page shows the order | order number (`transaction_id`), value without delivery, delivery fee, discount, lines |
| `whatsapp_click` | any WhatsApp link is clicked                | `page_type` only (home, product, checkout, order-confirmation …)                       |

Amounts are in AED. `purchase` can repeat if the confirmation page is reloaded; GA4 counts one purchase per `transaction_id`.

## Setup in Google Tag Manager (container GTM-M2VQ9GCR)

1. **Variables → Built-In Variables → Configure:** tick **Event**.
2. **Variables → User-Defined → New → Data Layer Variable:** name `DLV - page_type`, Data Layer Variable Name `page_type`.
3. **Triggers → New → Custom Event:**
   - `CE - ecommerce`: Event name `view_item|add_to_cart|begin_checkout|purchase`, tick **Use regex matching**, All Custom Events.
   - `CE - whatsapp_click`: Event name `whatsapp_click`.
4. **Tags → New → Google Analytics → Google Analytics: GA4 Event:**
   - `GA4 - ecommerce`: Measurement ID `G-RMJQX899DZ`; Event Name `{{Event}}`; **More Settings → Ecommerce → Send Ecommerce data**, Data source **Data Layer**; trigger `CE - ecommerce`.
   - `GA4 - whatsapp_click`: Measurement ID `G-RMJQX899DZ`; Event Name `whatsapp_click`; Event Parameter `page_type` = `{{DLV - page_type}}`; trigger `CE - whatsapp_click`.
5. **Preview** on https://iqoshaven.com: open a product, add to cart, open checkout, click a WhatsApp button. Each event should show the matching tag under "Tags Fired". (Do not place a test order on the live store.)
6. **Submit → Publish.**

Do not add Microsoft Clarity in GTM: it is already in the code.

## Setup in Google Analytics 4

1. **Admin → Events** (after the first events arrive, up to 24 hours): mark `whatsapp_click` as a **key event**. `purchase` is a key event already.
2. **Admin → Custom definitions → Create custom dimension:** name `Page type`, scope Event, event parameter `page_type`.
3. Reports: **Reports → Monetization → E-commerce purchases** (products), **Reports → Engagement → Key events**.
