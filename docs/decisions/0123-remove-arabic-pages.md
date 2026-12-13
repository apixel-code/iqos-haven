# 0123 — Remove the Arabic pages; the store is English only

- Status: Accepted
- Date: 2026-12-13
- Decided by: Marina
- Supersedes: ADR 0120

## Decision

- The `/ar` pages, their copy file (`apps/storefront/lib/ar.ts`), the hreflang pairs, the sitemap entries and the "العربية" links in the footer and mobile menu are removed.
- Each old address redirects permanently (308) to its English page (`next.config.ts`): `/ar` → `/`, `/ar/sticks`, `/ar/devices`, `/ar/delivery`, `/ar/delivery/<emirate>`, `/ar/categories/<slug>`. Any other `/ar/...` address is 404. The redirects stay: search engines have read these addresses since 2026-11-14.
- Arabic typed by shoppers stays supported: names, reviews, search terms and Arabic-Indic phone digits.
- No API or database change.

## Consequences

- The store no longer targets searches made in Arabic script.
- Search engines drop the old addresses as they recrawl them; Search Console lists them under "Page with redirect", which is expected.
