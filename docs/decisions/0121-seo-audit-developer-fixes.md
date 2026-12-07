# 0121 — SEO audit developer fixes

- Status: Accepted
- Date: 2026-12-07
- Decided by: Marina (asked for every developer item of the SEO audit of 2026-12-06)

## Context

The SEO audit of 2026-12-06 (https://claude.ai/artifact/JMwZkyU72kws7cEppkm6mp) listed developer items next to the content work: the age check blocked in robots.txt while it answers `noindex` (#4), no shipping or return data in the product offer (#5), product titles past 60 characters once " · Iqos Haven" is added (#9), no `lastmod` in the sitemap (#10), a two-hop redirect from `http://www` (#11), and footer social icons that point at the platforms' home pages.

## Decision

- **robots.txt:** `/age-check` is no longer disallowed under `catalogue`. It answers `X-Robots-Tag: noindex, nofollow` and a robots meta tag; a crawler has to be allowed to fetch it to read them. This replaces that part of ADR 0114. `/restricted` and the shopper pages stay disallowed.
- **Offer terms in the product JSON-LD:** `shippingDetails` from the store's own delivery settings (flat fee, or 0 when the price alone reaches the free-delivery threshold of ADR 0113; destination AE; delivery days only when the Owner's delivery text names a day count, handling 0 days). `hasMerchantReturnPolicy` only for sticks: 7 days, finite window, AE, as section 7 of the terms states for sealed packs. Devices carry none: they are exchanged when faulty, which is not a return window. Nothing is added when the delivery settings cannot be read.
- **Titles:** product, brand, category and guide pages add " · Iqos Haven" only while the whole title stays within 60 characters; otherwise the page's own title stands alone.
- **Sitemap `lastmod`:** products (the product's `updated_at`, now `updatedAt` on the store product card) and guides (`updatedAt`). Pages without a known change date carry none rather than a made-up one.
- **Social profiles:** a social link whose address has no path (a platform's home page) counts as unset: the footer hides it and it is not listed. Real profiles appear in the home page's Organization data as `sameAs`.
- **`http://www`:** nginx on production answers one 301 to `https://iqoshaven.com` (server change; runbook step after `certbot --nginx`).

## Consequences

- Google Shopping and merchant listings do not accept tobacco, so the offer terms may only show in product snippets; check one product page with the Rich Results Test after release.
- Search Console's "Indexed, though blocked by robots.txt" should drop to 0 after Google recrawls `/age-check?return=…`.
- Not done here (need the Owner or a translator): an About page with business details, Arabic header/footer/cards with a native review, a per-type FAQ block in the page template, real social profiles in Admin → Settings.
