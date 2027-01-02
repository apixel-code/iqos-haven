# PROGRESS — Iqos Haven

## Current position

- Date: 2026-12-20. Milestone: all gates M0–M11 PASSED. The store is live on iqoshaven.com (client VPS); work is post-launch client requests and handover.
- Release: production and staging run **70295cd** (Product JSON-LD `deliveryTime` for same-day wording, PR #252; on top of the GTM e-commerce events; deployed 2027-01-02 after backup `ih-backup-20270102T114426Z`). nginx serves HTTP/2 on every host since 2026-12-20 (`infra/vps/nginx-default.conf` copied by hand; old file kept as `/root/00-default.before-http2`). No open PRs.
- Catalogue: 84 published products — 26 IQOS device colours (ADR 0112, six model categories) and 58 TEREA flavours in seven edition categories (ADR 0110; Japan 16). Each TEREA page has its own text and SEO title (`TEREA <flavour> <edition> Edition – Buy in Dubai & UAE`); admin SEO report 0 issues. IQOS BONDS not sold; the 200-product target is dropped.
- Delivery (ADR 0113): AED 20 flat, free from AED 300 after coupon (Owner setting, changed from 400), "Same-day delivery in Dubai within 1 hour; 1–2 days to other emirates." (JSON-LD transit 0–2 days); areas in all seven emirates (Dubai 25, one each elsewhere).
- SEO: policy `catalogue` since 2026-11-14 (ADR 0114); verified Google/Bing crawlers read catalogue pages, visitors still pass the age gate. Sitemap ~130 addresses (products with picture and `lastmod`, categories, brands, 12 guides, delivery pages per emirate; English only, ADR 0123). Search Console verified and sitemap submitted (Marina). Analytics: GTM GTM-M2VQ9GCR, GA4 G-RMJQX899DZ, Microsoft Clarity 102bbrdco1r (production storefront only; checkout, confirmation, tracking and review wrapped in `ClarityMask`).
- SEO audit 2026-12-06 (https://claude.ai/artifact/JMwZkyU72kws7cEppkm6mp): #1 (TEREA duplicates), #4, #5, #9, #10, #11 done and live. Off-page kit for Marina: https://claude.ai/artifact/KL72cqzXJ6RjkjGqPoneow.
- Branch: `main`. Checks: docs/verification.md.

## Next action

**NEXT:** keyword plan (ADR 0124) is fully live; compare with a new Search Console export about 2027-01-11. For admin edits Marina signs in to the admin in the Browser pane (no token needed). Candidates:

- Security (ADR 0122): server side done 2026-12-07 — HSTS one year on every host, `server_tokens off`, `X11Forwarding no`, `worker.env.bak` removed, staging admin basic auth (`/health` open). CSP report-only live since 2026-12-13 (release 75b2caf). Kernel/libc reboot done 2026-12-13 (kernel 6.8.0-155). Left: enforce CSP once the console shows no violations.
- Next two guides: week of 2026-12-21 (12 published).
- SEO audit items waiting on Marina/client: #2 reviews from delivered orders, #3 real social profiles in Admin → Settings (footer icons and `sameAs` appear only then), #6 FAQ block content per product type, #7 dropped (Arabic pages removed, ADR 0123), #8 About page details. Also street address and hours.
- Marina to report back: Rich Results Test on one product page; Search Console "Indexed, though blocked by robots.txt" should reach 0 after recrawl; the "Why pages aren't indexed" table.
- Optional (Marina: not now): faster Drive backups — the client's own Google OAuth client for rclone, or one tar per set.

## Working rules

- **Git:** branch from `main` (`step/<name>`, `docs/<name>`, `fix/<name>`); `/verify` before a code commit; push, PR against `main`, merge with `gh pr merge --merge` as soon as CI is green (`gh pr checks N --json state` = SUCCESS), then fast-forward local `main`. Commit trailer per the session's attribution rule.
- **Deploy:** only when Marina asks. Images workflow builds `release-<sha>` (artifact `release.env`); copy it to `/opt/iqos-<env>/releases/<sha7>.env` and run `./deploy.sh releases/<sha7>.env` — staging first, then production after a backup (`systemctl start --no-block ih-backup@production.service`, wait for the local set). Check health, live pages and `docker logs --since 10m ih-production-<svc>-1` for errors.
- **Production writes** (admin API, data fixes) need a backup first. Admin API: `https://admin.iqoshaven.com/api/v1/admin/...` with cookie `__Host-ih_admin=<token from Marina>` and `Origin: https://admin.iqoshaven.com`; PATCH products with the full body and `version`. Never store the token outside the session scratchpad.
- **Reading the live store as a shopper:** POST `https://iqoshaven.com/api/age/accept` (Origin header, form `confirm=1`) to get the age cookie, then `/api/v1/store/...` (products page size max 48, cursor paging).
- **Toolchain:** `export PATH="/opt/homebrew/opt/node@24/bin:$HOME/.docker/bin:$PATH"`. Docker down → `open -a Docker`, then `pnpm infra:up` (`ECONNREFUSED …:5432` means Docker is down, not a failing test).
- **Server:** client VPS 201.18.206.74 (`ssh root@…`, Marina's key), `/opt/iqos-staging`, `/opt/iqos-production`. Scripts in `infra/vps` are not deployed by `deploy.sh`: copy them by hand. nginx access log `/var/log/nginx/access.log` (Google's requests). After any `certbot --nginx` run, fix the `www` port-80 redirect (runbook production.md step 4).
- **Backups:** nightly `ih-backup@<env>` (encrypted sets, Drive retention per set, 31 days, PR #219; uploads ~45 min on rclone's shared client), weekly base backup + WAL every 2 min for PITR (14 days).

## Rules that carry forward (details in the ADRs)

- Money in integer fils; prices final as entered, no tax (ADR 0036); totals only via `priceOrder` / quotes (ADR 0037, 0040, 0041).
- Order creation is one transaction (ADR 0045); lock order idempotency → order → customer → delivery → catalogue → coupon → variants, enforced by `enterLockGroup` (ADR 0044); idempotency via `runIdempotent` (ADR 0043).
- Stock only through `stock_movements`; every stock writer calls `publishLowStockCrossing` (ADR 0017, 0023). Order commands write history + version bump in the same transaction (ADR 0042, 0052–0056).
- Age gate: ticket signed only in the storefront accept handler; API `@AgeVerified()`; unverified = no product data; crawler pass only DNS-verified under `catalogue` (ADR 0024–0026, 0114, 0115). New storefront URLs go into `scripts/check-age-preview.mjs`; anything at the age boundary also into `scripts/check-gate-e2e.cjs`.
- SEO: policy row read through `GET /v1/public/seo`, fail closed (ADR 0079, 0114); structured data only under `catalogue`; titles via `pageTitle()` (≤ 60); offer terms from the delivery settings, return policy for sticks only (ADR 0121). Bump `CATALOGUE_CACHE_VERSION` when a cached shape changes.
- Storefront pages: use `storeRead`; no `loading.tsx` under `(shop)`; never export data from a `"use client"` file to a server component; checkout PII memory-only (ADR 0049).
- Contracts must not import schemas from `./orders` in new files (circular CJS load); take enums from `@ih/domain`.
- Reports/CSV: `csvField`/`csvLine`, keyset by microsecond text cursor, personal-data reports need `customers.export` (ADR 0076–0078).
- `test:int` runs two packages at a time; if timeouts return, look at pool sizes, not parallelism.

## Gotchas

- Local storefront dev needs age keys in `.env` (`pnpm age:keygen`; Claude cannot edit `.env`); without them every page redirects to the age check.
- `http://localhost:8080/api/age/*` 404 → `docker compose restart gateway`.
- The `pg_trgm` extension lives in schema `public`; the migration role needs that right on new servers.
- Browser QA: `scripts/browser-qa/` (README); reinstall `playwright-core` and set `QA_PLAYWRIGHT_DIR` (`/tmp` does not survive).
- Manual look with real data: `pnpm build && pnpm test:gate -- --serve`; with stub data: `pnpm test:age-preview -- --serve`.
- Google's renderer posts `/api/v1/store/events`, so crawler visits count in storefront view statistics.

## Blockers

None. Client to fill in when available: trade licence number, street address, hours, social profiles (Admin → Settings).

## Gates passed

- M2 — 2026-10-09; M5 — 2026-10-11; M0, M3, M4, M6–M10 — 2026-10-17; M1, M11 — 2026-11-04 (Marina's decisions; evidence in docs/verification.md).

## Steps done (summary)

- Steps 1–127 of the roadmap, the parity gaps (G-_/V-_ , ADR 0080–0097) and the launch work are merged on `main`; per-step detail is in git history (`git log --grep "step("`), the ADRs and docs/verification.md.
- Post-launch: heated-tobacco catalogue (ADR 0101), payment choice/invoice logo (0110–0111), device colours (0112), free-delivery threshold (0113), catalogue indexing (0114), crawler budget (0115), category/brand text (0116), guides (0117), delivery pages per emirate (0118), guide links + store data (0119), Arabic pages (0120), SEO audit fixes (0121); host hardening + CSP report-only (0122), Arabic pages removed (0123); GTM (#216); backup retention fix (#219).

## Known deviations

- Local MinIO uses Chainguard rebuilds pinned by digest (official images no longer pullable).
- Event `consumers` lists only implemented consumers; a new one moves in with a backfill decision (architecture §8).
- Vape types `disposable`/`kit` stay readable after the heated-tobacco switch (ADR 0101) until a later `*_contract` migration, if ever.
- `audit_log` revokes UPDATE/DELETE/TRUNCATE only from `ih_app`; other runtime role names must be revoked at provisioning.

## Last session handoff (2026-12-07, SEO audit developer fixes)

Done: SEO audit developer items (ADR 0121, PR #221) deployed as release 96f5e36 to staging and production (backup first; no migration; health 200; 0 error log lines). Live: robots.txt no longer disallows `/age-check`; sitemap `lastmod` on 94 entries; long titles drop " · Iqos Haven"; offers carry shippingDetails and, for sticks, the 7-day return policy; placeholder social icons hidden; unverified visitors still 307 to the age check. `http://www` → one 301 (production nginx edited by hand, copy `/root/iqos-production.nginx.bak-20261207`). Earlier the same day: 38 TEREA edition pages rewritten via the admin API; backup Drive retention fix (PR #219). PROGRESS.md condensed (this file).

Tests: `pnpm verify` PASS (age-preview 2971); `pnpm test:int` PASS (db 144, api 445); `pnpm test:gate` PASS (2688). NOT RUN: browser check; Rich Results Test (Marina).

Unfinished: none in code.

## History (summary)

- 2027-01-02: Search Console "Missing field deliveryTime" (non-critical): the Owner's delivery text had no day count. `deliveryDays` now reads same day / within N hours as 0 (PR #252); Marina set the text to name 1–2 days for other emirates. Live JSON-LD: transit 0–2 days. Marina to press Validate Fix in Search Console.
- 2027-01-02: GTM dataLayer events `view_item`, `add_to_cart`, `begin_checkout`, `purchase`, `whatsapp_click` (PR #250, `lib/analytics-events.ts`; no PII). Live check: `view_item` fires on a product page. Marina sets up the GTM tags and GA4 key event from `docs/analytics/gtm-ecommerce.md`. Stale browser-qa checks left: confirmation-cookie check on the http base, notification title `lpad(…, 6)` vs 12-digit order numbers.
- 2027-01-02: Microsoft Clarity on the production storefront (PR #248): snippet with GTM, pages with personal data masked (`data-clarity-mask`), CSP report-only allows `*.clarity.ms` and `c.bing.com`, privacy page names Google Analytics and Clarity. Fixed a year-end time bomb in `admin-orders.int.test.ts` (fixed `to=2027-01-01` → window around the run). Marina to set Clarity masking to Strict in its dashboard. Keyword candidates for Semrush (PRs #246, #247, no two pages on one search) wait on her exports.
- 2026-12-20: PageSpeed (Marina's run, which measures `/age-check`: desktop 98, mobile 95, SEO 66 only because the age check is `noindex` by design). Fixed (PR #242): mobile layout shift 0.118 from the Poppins swap → next/font/local with a sized fallback, live CLS 0 in 8 throttled runs; HTTP/1.1 → HTTP/2 (nginx `http2` on the default site's 443 listeners). `nginx -t` warns "protocol options redefined for [::]:443" from staging's `ipv6only=on`: harmless. Not done: unused JS (131 KiB), image delivery (36 KiB). Next.js 16.4.3 → 16.4.6 the same day (PR #244, 7 moderate advisories; the one that applied: GHSA-pc58-hwjq-p385, cross-client response injection on self-hosted Next.js). Remaining `pnpm audit` findings are dev/build tools only (cross-spawn via ESLint, Windows-only; vite via vitest; effect via Prisma config; qs, glob, minimatch, semver): update together later.
- 2026-12-20: Marina's SEO process checklist (Google Doc "The Process of SEO Work", 8 steps) compared with the site. Done and live (PR #237, #238): product card and category tile pictures named in `alt`; listing pages carry BreadcrumbList + ItemList on their plain view under `catalogue`; public `/about` page (store facts only, listed with the policy pages, in footers and sitemap). Not done by design: AI crawlers (GPTBot etc.) still meet the age gate (ADR 0114); Bing and Google read the catalogue. Waiting on Marina: Search Console baseline (indexed pages, 3-month clicks/impressions), Semrush Site Audit score, PageSpeed check (API quota was used up), About details (address, hours, story). Flaky CI test `store-orders.int.test.ts` "tracks an order by its number alone" (failed when a timestamp or ID held `050`) fixed in PR #240: it checks the order's own phone.
- 2026-12-14: texts of `docs/seo/2026-12-admin-texts.md` entered in the production admin after backup `ih-backup-20261214T123304Z`: home hero title, guides `terea-editions-explained` and `iqos-iluma-how-to-use-and-charge`, SEO titles of both brands; checked live. The TEREA editions guide no longer calls Indonesia (10) the widest choice; that is Japan (16). Seen, not fixed: admin brand/category cards show `/brand/…` and `/category/…`, the real paths are `/brands/…` and `/categories/…`.
- 2026-12-14: admin Guides page fixed: `guides` was missing from the allowed paths in `apps/admin/lib/management.ts`, so the page never loaded (the 10 live guides were entered through the API). Live in release 2b46952 (PR #233). Guides `iqos-heets-dubai-uae` and `iqos-3-duo-vs-iluma-uae` published through the admin: 12 guides, sitemap 130 addresses.
- 2026-12-14: keyword map from Semrush UAE + Search Console (ADR 0124); `/sticks`, `/devices` and home titles, headings and intro text live in release 5a2a47f (PR #230; 13 category links checked live).
- 2026-12-13: Arabic pages removed at Marina's request, English only (ADR 0123, PR #228); release f9ce1ad live on staging and production after backup `ih-backup-20261213T131750Z`; old `/ar` addresses 308 to English, sitemap 128 addresses, 0 error log lines.
- 2026-12-13: release 75b2caf (ADR 0122, CSP report-only) deployed to staging and production after backup `ih-backup-20261213T112556Z`; no migration; health 200, 0 error log lines, product page 200 with age cookie. Server rebooted 11:58 UTC after the Drive upload finished: store down about 1 min, all containers, timers and WAL shipping back.
- 2026-12-07: TEREA edition pages rewritten (audit #1); backup retention per set (#219); SEO audit fixes live (ADR 0121, release 96f5e36); GTM live (#216, release 01a0dc8); ghcr.io pull token renewed (read:packages).
- 2026-11-16: ten TEREA Japan flavours added (84 published).
- 2026-11-13/15: catalogue opened to verified crawlers (ADR 0114–0116), guides, emirate and Arabic pages (ADR 0117–0120), responsive images (#209–#210).
- 2026-11-04: M1 and M11 passed; production live on the client VPS (moved from the KL staging box 2026-10-31).
- 2026-10-09 → 10-28: roadmap steps 1–127 and the prototype parity work (see git history and docs/verification.md).
