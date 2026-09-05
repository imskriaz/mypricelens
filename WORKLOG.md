# PriceLens Worklog

Current release status and evidence are maintained in
[INTERACTION_AUDIT.md](INTERACTION_AUDIT.md). The completion statements below
record the earlier 2026-09-04 milestone and do not certify later changes.

This file is the delivery record for functional work. Project rules remain in
`AGENTS.md`; implementation status and deferred phases belong here.

## Current objective

Make every website route and visible control functional end to end. Preserve
provider snapshots and community reports as separate data sources, use the
PostgreSQL-backed APIs for durable state, and verify public, signed-in, owner,
and admin workflows in the rendered application.

## Web completion gate

- [x] Audit every public, authenticated, owner, and admin page.
- [x] Remove or connect every UI-only/decorative action.
- [x] Verify provider sync, scheduling, scraper configuration, and claims.
- [x] Verify email, notifications, service messaging, and exchange fulfillment.
- [x] Verify persistent URL/UI state, accessibility, offline safety, and API health.
- [x] Pass database validation/generation/migrations, TypeScript, lint, build, and
      browser/API route checks.

## Implemented web foundations

- [x] Database-aware API health response at `/api/health` (kept below the API
  segment so Next 16 can match every nested API handler).
- [x] Protected scheduled provider-sync endpoint.
- [x] Truthful queued/sent/failed email outbox.
- [x] Durable community follows and provider-claim review.
- [x] Durable service-request replies and exchange-order lifecycle.
- [x] Bounded scraper preview, AI field mapping, and saved adapter configuration.
- [x] Cheerio-based static HTML/JSON extraction with bounded streaming, safe
      redirects, DNS/IP private-network blocking, relative URL normalization,
      JSON-LD fallback, and sanitized DOM samples for mapping.
- [x] Scraper preview/mapping APIs require admin authentication and validate
      selector inputs; deterministic mapping remains available when the LLM
      service is not configured.
- [x] Scheduled sync drains queued email outbox messages when delivery becomes
      configured.
- [x] URL-persistent Smart Tools tab and safer private-page service-worker rules.
- [x] Account area consolidated under `/me` tabs for Activity, Shop dashboard,
      and Smart tools without dropping existing dashboard/tool controls.
- [x] Support and feedback kept outside `/me` as one guest-capable support
      page; in-site links open the shared modal flows.
- [x] Retired `/dash`, `/tools`, and `/feedback` pages now return 404 instead
      of redirecting through compatibility shells; internal links use canonical paths.

The web completion gate passed on 2026-09-04. The mobile app is outside the
active objective and remains a separate deferred backlog phase as requested.

## Later phase: mobile app

Mobile delivery starts only when it is explicitly resumed as a future goal. Reuse the
same stable backend, authentication, and workflow contracts; do not introduce
mobile-only mocks or duplicate business logic. The existing `mobile/` scaffold
is preparatory and is not part of the active website objective.

Mobile acceptance will cover Android and iOS install/launch/login, product
search and detail, watchlists/reports/comments/cart, community follows, service
requests and replies, exchange orders, notifications, and privacy-safe offline
public browsing.

## 2026-09-02

- Started rendered route and control audit on the local app at port 3012.
- Confirmed public hubs, catalog/detail, trends, providers, community, market,
  cart, tools, source submission, support, feedback, and login render without
  browser console errors.
- Confirmed protected profile, dashboard, and admin routes redirect to login for
  anonymous visitors.
- Continued audit is required for authenticated roles and real form mutations.

## 2026-09-02 — account consolidation

- `npx tsc --noEmit` passed.
- `npm run lint` passed.
- `npm run build` passed; production route output includes `/me` and `/support`.
- Local HTTP smoke: `/support` returns 200 and contains both support-ticket and
  feedback sections; `/me` redirects anonymous users to login; `/dash`, `/tools`,
  and `/feedback` return 404.
- Full `npm run audit:web` passed across 58 rendered public, account, owner, and
  admin route/viewport combinations (desktop and mobile).
- `npm run db:validate`, `npm run db:migrate`, and a retry of `npm run db:generate`
  passed after stopping the project-owned dev server that held Prisma's engine lock.
- Final `npm run build` passed after moving the retired route implementations into
  reusable components; the production route manifest contains no `/dash`,
  `/tools`, or `/feedback` pages.

## 2026-09-03 — scraper and outbox hardening

- Authenticated preview against `https://books.toscrape.com/` returned 20 real
  mapped items and a 40 KB sanitized DOM sample; applying the returned map
  reproduced 20 items with name, price, availability, image, and absolute URL.
- JSON extraction against `https://dummyjson.com/products?limit=3` returned 3
  normalized items.
- SSRF check rejected `http://127.0.0.1:3012` before any request.
- Anonymous calls to `/api/scrape/preview` and `/api/scrape/map` returned 403.
- LLM mapping fallback returned a reviewable deterministic map when the local
  model service returned unavailable; no fabricated success was reported.
- A real PostgreSQL-backed manual sync of Daraz Mart completed SUCCESS with 44
  items and 25 price updates.

## 2026-09-04 — workflow and scheduler verification

- Added `npm run audit:workflows`, which creates isolated PostgreSQL records,
  exercises them, and removes every test row in `finally` cleanup.
- The audit passes provider claim submission/approval and competing-claim
  rejection; two-way requester/provider service messages and authorization;
  exchange bid acceptance, duplicate protection, ordered fulfillment states;
  notifications; and QUEUED, SENT, and FAILED email delivery states.
- Verified cleanup left zero temporary audit users, providers, or email rows.
- Protected scheduler endpoint returns 401 without the configured secret and
  200 with it; a due-check inspected 11 shops and correctly processed zero
  because none were due.
- Standalone startup now has an opt-in internal scheduler with overlap
  protection; deployments using an external scheduler can disable it.
- Service-worker page caching now refuses private/no-store and Set-Cookie
  responses and rotates the cache version, preventing personalized HTML from
  being retained for offline reuse.

## 2026-09-04 — web completion

- Production browser audit passed 60 canonical route/viewport combinations
  across desktop and mobile, including public, authenticated, shop-owner, and
  admin surfaces with no accessibility, overflow, console, request, image, or
  navigation failures detected by the audit.
- Interaction checks passed for persistent theme state, guest support and
  feedback modals that stay on the current country page, API health/auth
  contracts, protected scrape/cron endpoints, and hard 404s for retired routes.
- Removed the remaining retired `/[country]/exchange`,
  `/[country]/price-changes`, and `/[country]/shops` compatibility pages and
  updated workflows to their canonical market, changes, and provider routes.
- Added a cache-safe public offline snapshot and proved in the browser that a
  service-worker-controlled page reloads the saved country prices with the
  network disabled; private and personalized responses remain excluded.
- Verified all forms collecting Name, Email, and Phone use Name first at full
  width and Email/Phone as the following half-width pair, stacking on mobile.
- The production scheduler repeatedly completed clean due checks while the
  production app served the audited routes.
- Final database validation/generation/migration, TypeScript, lint, production
  build, workflow audit, and browser audit all passed.

## 2026-09-04 — canonical navigation milestone

- Reduced the country header to four primary destinations: Trends,
  Marketplace, Community, and Activity. Desktop labels collapse to accessible
  icon controls where space is constrained; country, language, cart,
  notifications, theme, account, and menu controls share one compact utility
  cluster without losing names or keyboard focus.
- Replaced query-driven section tabs with filesystem-backed canonical URLs:
  `/[country]/marketplace/{products|services|offers}`,
  `/[country]/community/{provider-type|people|provider-slug}`,
  `/[country]/trends/{overview|changes}`, and
  `/me/{activity|dashboard|tools/budget|tools/tracker}`.
- Removed the superseded country product/provider/market/trends pages and bare
  `/me`; no redirect or compatibility shells remain. Product, offer, provider,
  notification, assistant, footer, PWA, and seed links now use canonical URLs.
- Added a real public Activity feed backed by PostgreSQL events from provider
  price snapshots, separate community reports, comments, products, providers,
  services, and supply offers.
- Marketplace now has compact Products, Services, and Offers tabs with one
  contextual submit action. Community has compact Providers and People tabs,
  direct provider-type routes, and the same aligned Submit action.
- `/me` now renders inside the shared website header/footer and modal host; its
  avatar-menu entry is labeled Dashboard and its account tabs match the compact
  site tab pattern.
- Production build exposed only canonical routes. The revised browser audit
  passed 70 desktop/mobile route combinations plus theme, guest modal,
  authorization, retired-route, service-worker, and offline interactions.
- Visual checks passed for Marketplace desktop, Community at 390px, Activity
  desktop, and authenticated `/me/activity` at 390px. Database validation,
  Prisma generation/deployment, strict TypeScript, lint, build, and the full
  PostgreSQL workflow audit passed.

## 2026-09-04 — mobile backend milestone

- Added revocable 30-day bearer sessions for native clients while retaining the
  existing httpOnly web-cookie session. Only a SHA-256 token digest is stored in
  PostgreSQL; the raw mobile token is returned once after OTP verification.
- All existing authenticated workflow APIs now accept the native bearer session,
  so mobile and web use the same watchlist, reporting, commenting, following,
  service-request, exchange-order, notification, and profile logic.
- Added a mobile discovery read model sourced directly from the existing market,
  activity, community, provider, service, and exchange domain functions.
- Expanded the watchlist response with product, country, target-price, and
  creation metadata without changing its existing fields.
- Production build, strict TypeScript, lint, and `npm run audit:mobile-api`
  passed. The HTTP audit proved anonymous discovery, bearer OTP sign-in,
  authenticated discovery, watchlist, service requests, exchange orders,
  notifications, token revocation, and cleanup of its temporary account.
