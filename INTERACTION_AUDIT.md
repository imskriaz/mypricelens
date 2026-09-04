# PriceLens screen, interaction, and data-reality audit

Audit date: 2026-09-04
Scope: website routes, shared navigation and overlays, account screens, admin
console, client-only state, API/domain wiring, and the local PostgreSQL runtime.

## Executive verdict

PriceLens is substantially implemented and PostgreSQL-backed, but it is not yet
accurate to certify every visible feature as live, real-world functionality.

- The canonical web surface contains 29 page files, 58 API routes, 23 form
  sites, 193 button/component sites, 153 link sites, and 85 client fetch call
  sites (58 distinct fetch target patterns).
- The production browser sweep rendered 70 route/viewport combinations at
  desktop and 390 px mobile without route, landmark, label, image, overflow,
  console, or request failures. The overall suite still failed its scheduler
  security assertion because the current runtime has no `CRON_SECRET` and the
  endpoint therefore returns 503 before it can return anonymous 401.
- The isolated PostgreSQL workflow audit passed provider/shop claims, service
  messaging, exchange fulfillment, notifications, roles, and email outbox
  state transitions, with cleanup.
- The mobile contract audit passed discovery, bearer OTP, watchlist, service
  requests, orders, notifications, logout, and cleanup.
- Four current-runtime gaps prevent a full “everything is real” sign-off:
  provider sync is entirely simulated, AI chat is visible but unavailable,
  outbound email delivery is not configured, and automatic scheduling is not
  enabled.
- A security/configuration bug causes the “Show OTP code on screen” setting to
  be ignored when set to false.

## Classification used

| Class | Meaning |
| --- | --- |
| PostgreSQL | Reads or mutations reach the shared Prisma client and durable PostgreSQL tables. |
| Browser-local | Deliberately stored on the device; functional but not database-backed. |
| URL/cookie | Durable navigation/preference state without a database write. |
| External | Performs a browser/remote-provider action; may also record a PostgreSQL metric. |
| Environment-dependent | Fully wired but cannot complete without runtime credentials/configuration. |
| Simulated | Writes PostgreSQL records, but the upstream facts are generated rather than fetched from a real provider. |
| Ephemeral UI | A display choice such as opening a dialog or changing a chart series; no durable write is expected. |

## Complete screen inventory

Repeated item actions are listed once per screen pattern; for example, every
product row has the same open/add/quick-view action family.

### Public and country screens

| Route/screen | Visible interaction inventory | Reality |
| --- | --- | --- |
| `/` | Resolve preferred/default country and redirect. | Country preference cookie + PostgreSQL country read. |
| `/[country]` | Hero search; product/category/trend/community/offer/provider links; ad contact when empty inventory is available. | PostgreSQL reads; search becomes URL state; ad contact writes PostgreSQL. |
| `/[country]/marketplace/products` | Products/Services/Offers section navigation; query/sort; filter dialog; clear/apply filters; pagination; list product; each product opens detail, quick view, or add to cart. | Catalog/price reads from PostgreSQL; filters/pagination in URL; list-product writes PostgreSQL; quick view reads API; cart is browser-local. |
| `/[country]/marketplace/products/[slug]` | Breadcrumbs; outbound shop links; watch/unwatch; set/remove target; add cart; share; report product/report price; chart series and range; Community/Discussion/Price trail tabs; comment; flag comments/reports; related-product detail/cart. | Watches, targets, views, outbound opens, reports, comments, flags are PostgreSQL-backed; cart/share/chart/tab state is client-side; shop links are external. |
| `/[country]/marketplace/services` | Section navigation; list service; provider profile links; request service; advertise. | Service/provider reads and service requests write PostgreSQL; listing routes owners to the PostgreSQL-backed dashboard; ad requests write PostgreSQL. |
| `/[country]/marketplace/offers` | Section navigation; submit offer; open offer; quick bid; advertiser contact. | Offers and bids write PostgreSQL; guest bid opens auth. |
| `/[country]/marketplace/offers/[offerId]` | Back/breadcrumb links; place bid; accept bid; close offer; advance/cancel matched order. | PostgreSQL offer/bid/order state machine with authorization and conflict checks. |
| `/[country]/trends/overview` | Product/category/shop trend links and chart controls. | PostgreSQL price-history reads; chart choices are ephemeral UI. |
| `/[country]/trends/changes` | Day/custom comparison, date/category/shop/product filters, drop/rise/all choices. | PostgreSQL reads; meaningful filters are URL-backed. |
| `/[country]/community/[section]` | Provider-type tabs; profile/site links; submit provider; claim listing; request services; report provider/shop where shown. | PostgreSQL provider/service reads; claims, service requests, and reports write PostgreSQL; websites are external. |
| `/[country]/community/people` | Provider/People navigation; member search; profile links; follow/unfollow; submit; advertise. | Search is URL-backed; follows/ad requests write PostgreSQL. |
| `/[country]/activity` | Feed links into products, people, providers, services, and offers. | PostgreSQL event/read model; provider snapshots and community contributions remain separate. |
| `/[country]/cart` | Refresh prices; clear cart; remove item; quick view; item links; browse products. | Cart membership is browser-local; price/delivery plan is recomputed from PostgreSQL through `/api/cart/summary`. |
| `/u/[handle]` | Follow/unfollow; product/report links; report profile issue; advertise. | Profile/follow/report/ad data is PostgreSQL-backed. |
| `/offline` | Retry online; read saved public snapshot. | Service-worker/cache storage; deliberately excludes private/account data. |

### Authentication, support, and intake

| Route/screen | Visible interaction inventory | Reality |
| --- | --- | --- |
| `/login` | Switch login/register; role demo choices; request code; enter/verify OTP; resend/change email; support/admin links. | LoginCode, User, Session, and EmailLog are PostgreSQL-backed. Actual email is environment-dependent; demo code display currently bypasses its off switch due to a bug. |
| `/submit-source` | Provider type/country/category selection; category interests; reveal/add category; guest identity + inline OTP; submit; submit another/back/activity links. | Categories, accounts, login codes, sessions, source submissions, and outbox rows write PostgreSQL. |
| `/support` | Create ticket; category/priority; guest identity + inline OTP; list/open own tickets; feedback kind/message/email and submit/reset. | Tickets, messages, users/sessions, feedback, notifications, and EmailLog write PostgreSQL; delivery is environment-dependent. |
| `/support/[id]` | Reply; set next status/priority; return to support. | PostgreSQL ticket/message/status mutation with ownership/admin checks. |

### Account screens

| Route/screen | Visible interaction inventory | Reality |
| --- | --- | --- |
| `/me/activity` | Account tab navigation; switch/grant roles; public profile/community/tools/dashboard links; watched products; offers/bids; service request replies; listed products/reports/submissions links. | PostgreSQL-backed account aggregate and role mutations. |
| `/me/dashboard` | Account tabs; role controls; create/copy/revoke API keys and select scopes; claim shop; list/remove services; owner service-request reply/status actions; shop/product links. | PostgreSQL-backed. Clipboard copy is a local browser action. |
| `/me/tools/budget` | Budget/tracker tabs; household/routine/country/budget inputs; search/add/remove plan items; estimate; save plan. | Estimate/search read PostgreSQL; saved plan writes the User row; unsaved editing is ephemeral. |
| `/me/tools/tracker` | Budget/tracker tabs; add cost entry; delete entry. | PostgreSQL CostEntry CRUD. |

### Admin screens

| Route/screen | Visible interaction inventory | Reality |
| --- | --- | --- |
| `/admin` | KPI/navigation links; run all syncs; per-shop sync. | PostgreSQL reads/writes, but all current adapters generate simulated upstream prices. |
| `/admin/ads` | Pending/all filters; approve, reject, pause/resume, delete. | PostgreSQL Ad mutations. |
| `/admin/config` | Edit text/number values; toggle every boolean feature; save. | PostgreSQL SiteConfig upserts; OTP toggle has a consumer bug; enabling chat cannot supply missing AI runtime config. |
| `/admin/feedback` | Feedback/content-report tabs; mark reviewed/done/reopen or resolve/dismiss/reopen. | PostgreSQL moderation mutations. |
| `/admin/products` | Products/categories tabs; origin/status filters; activate/hide product; activate/reject category; product links. | PostgreSQL mutations; product filters use URL, but the top tab does not. |
| `/admin/shops` | Approve/reject claims; change shop status/adapter mode/interval; toggle sync; run sync; external shop link. | PostgreSQL-backed; current data has 11/11 adapters in simulation mode. |
| `/admin/sources` | Submission/directory tabs; expand submission; note/run-first-sync; approve/reject; provider type/claim filters; approve/reject provider claims. | PostgreSQL-backed; approved shops default to simulation. |
| `/admin/support` | Ticket/outbox tabs; queue filters; expand; reply; priority; resolve/reopen; open full thread. | PostgreSQL-backed; email rows persist but current delivery is not configured. |
| `/admin/sync` | Runs/adapters tabs; shop/status filters; refresh; run all/shop; select adapter; edit selectors; preview page; deterministic/AI mapping; save live mapping. | Sync/log/config writes PostgreSQL. Preview is real HTTP with safety guards. AI mapping degrades to deterministic mapping when AI is unavailable. Current provider runs are simulated. |
| `/admin/users` | Promote/demote; enable/disable. | PostgreSQL User mutation with self-lockout protection. |

## Global interaction inventory

These controls are shared by country and account layouts rather than owned by
one page.

| Surface | Interactions | Reality |
| --- | --- | --- |
| Header | Country chooser; four canonical navigation destinations and mega panels; global search/suggestions; language; cart; notifications/read one/read all; light/dark toggle; sign in/register; account/admin links; mobile menu; sign out. | Market/search/notifications/auth use PostgreSQL; country/language use cookies; theme uses browser storage; navigation is URL state. |
| Footer | Country and canonical navigation links; smart tools; sign-in/admin; support and feedback modal launchers. | Navigation plus PostgreSQL-backed forms. |
| Auth dialog | Login/register/OTP flows opened from gated actions. | PostgreSQL User/LoginCode/Session/EmailLog. |
| Site modal host | Submit provider; contact support; feedback; advertiser request; service request; service-listing handoff. | All submitted forms write PostgreSQL; listing handoff navigates to dashboard. |
| AI assistant | Open/close; page-aware suggestions; composer/send; human-support handoff. | Reads PostgreSQL context, but the visible send action currently fails because the AI runtime configuration is absent. |
| PWA prompt | Install; dismiss. | Browser/PWA state only. |
| Toasts/dialogs | Success/error feedback, Escape/outside close, confirmation. | Ephemeral UI; destructive confirmations include five native browser confirms. |

## Data-source audit

### PostgreSQL-backed action families confirmed

- Passwordless web/native sessions and logout.
- Watchlist, target prices, notification read/clear, view/outbound metrics.
- Community products, categories, price reports, comments, content flags,
  feedback, follows, and public profiles.
- Source submissions, shop/provider claims, review decisions, and ownership.
- Provider services, requester/provider replies, and request status changes.
- Supply offers, bids, accepted orders, ordered fulfillment, cancellation, and
  conflict/authorization rejection.
- Support tickets, ticket messages/status/priority, notification rows, and
  durable email-outbox states.
- Budget plans, cost entries, API keys, ads, site configuration, product/user
  moderation, sync runs/logs, listings, and price records.

### Intentionally not database-backed

- Theme preference, country/language cookies, open menus/dialogs, chart series,
  unsaved form inputs, share/clipboard state, PWA install/dismiss state.
- Cart membership is local storage by explicit account-free design. Its totals
  and recommendations still come from current PostgreSQL catalog/prices.

These are functional interactions, but they must not be described as database
persistence. If cross-device cart continuity is required later, add optional
signed-in synchronization without removing the guest-local cart.

## Findings

### P0 — must fix before production sign-off

1. **OTP demo-code suppression is ineffective.** `getSiteConfig()` returns
   booleans, but OTP and guest-submission routes compare the value with the
   string `"false"`. Boolean `false !== "false"`, so the routes always enable
   development code display. This affects login, reports, comments, community
   products, source submissions, and tickets. Evidence:
   `src/lib/config.ts:61`, `src/app/api/auth/otp/request/route.ts:11`,
   `src/app/api/reports/route.ts:58`, `src/app/api/comments/route.ts:51`,
   `src/app/api/products/community/route.ts:82`,
   `src/app/api/source-submissions/route.ts:74`, and
   `src/app/api/tickets/route.ts:43`.

### P1 — blocks “real/live” certification

2. **All provider prices are currently simulated.** The database contains 11
   active, sync-enabled shops and all 11 have `adapterMode=simulation`.
   Simulation creates durable `source=SYNC` rows, but the upstream price is
   generated from known data rather than fetched from the provider. Evidence:
   `src/lib/sync.ts:3`, `src/lib/sync.ts:217`, and
   `src/app/api/admin/submissions/[id]/route.ts:96`.

3. **The visible AI assistant is broken in the current runtime.** A direct
   request returned HTTP 500. The route unconditionally calls `ZAI.create()`;
   no valid SDK configuration exists, and the UI/config default leaves chat
   enabled. Evidence: `src/app/api/chat/route.ts:177`,
   `src/app/api/chat/route.ts:195`, and `src/lib/config.ts:32`.

4. **Email is durable but not delivered.** The current environment has neither
   email API key nor sender configured. The database contains 55 queued email
   rows. UI copy says codes/replies are emailed, while delivery remains queued.
   Evidence: `src/lib/email.ts:10`, `src/lib/email.ts:17`, and
   `src/lib/email.ts:46`.

5. **Automatic sync is not enabled in the current runtime.** No scheduler flag
   or cron secret is configured. `/api/cron/sync` returns 503, which is the only
   failure from the 70-route browser audit. Manual sync works; unattended
   freshness is not currently guaranteed. Evidence:
   `.zscripts/start.mjs:21` and `src/app/api/cron/sync/route.ts:19`.

6. **The demo seed is not fully deterministic.** Watch creation dates use
   `Math.random()`, violating the project’s deterministic-seed rule. Evidence:
   `prisma/seed.ts:1267`.

### P2 — interaction/design completeness

7. **Several meaningful tabs/filters are client-only instead of URL-backed.**
   Product detail tabs, admin Products/Categories, admin Feedback/Reports, admin
   Sync Runs/Adapters, and several admin queue filters reset on reload and are
   not deep-linkable. Evidence:
   `src/app/[country]/marketplace/products/[slug]/page.tsx:336`,
   `src/app/admin/products/page.tsx:56`,
   `src/components/admin/feedback-console.tsx:93`,
   `src/app/admin/sync/page.tsx:60`, and
   `src/components/admin/support-console.tsx:54`.

8. **Theme and typography do not match the governing UI constitution.** Theme
   defaults to light rather than system, and the app loads Geist instead of DM
   Sans/DM Mono/Noto Sans Bengali. Evidence:
   `src/components/site/providers.tsx:7` and `src/app/layout.tsx:2`.

9. **Document language remains `en` after selecting Bangla.** UI strings can
   switch via cookie, but the root `<html lang>` is fixed, weakening assistive
   technology pronunciation and language semantics. Evidence:
   `src/app/layout.tsx:67`, `src/lib/i18n-server.ts:6`, and
   `src/components/site/header.tsx:570`.

10. **Shared modals have no explicit route-change close hook.** Escape/outside
    close are supplied by Dialog, but the shared Zustand modal state is not
    cleared from pathname changes. Evidence: `src/components/site/modal-store.ts:29`
    and `src/components/site/modal-host.tsx:38`.

11. **Destructive flows use native confirms rather than the shared accessible
    confirmation pattern.** API-key revoke, service removal, cost deletion,
    cart clear, and shop-claim rejection use `window.confirm`. Evidence:
    `src/components/site/api-key-manager.tsx:97`,
    `src/components/site/services-manager.tsx:122`,
    `src/components/site/smart-tools.tsx:573`,
    `src/components/site/cart-view.tsx:169`, and
    `src/components/admin/shop-claims-table.tsx:11`.

12. **Several shared primitives use `transition-all`.** This is broader than
    necessary and conflicts with the current interface guideline. Evidence:
    `src/components/ui/button.tsx:8`, `src/components/ui/toast.tsx:28`, and
    `src/components/ui/switch.tsx:16`.

13. **Chart implementation includes raw color values instead of semantic
    tokens.** Evidence: `src/components/site/charts.tsx:33` and
    `src/components/site/charts.tsx:283`.

## Test evidence

| Test | Result | What it proves |
| --- | --- | --- |
| Static route/control/API inventory | Pass | All current page files and shared interaction components were enumerated before test selection. |
| `npm run audit:web` | Partial: 70 render combinations passed; suite exit 1 | Desktop/390 px canonical pages, protected roles, landmarks, controls, images, overflow, console/network checks passed. Cron expected 401 but returned configuration 503. |
| `npm run audit:workflows` | Pass | Isolated PostgreSQL claims, service messaging, exchange orders, roles, notifications, email QUEUED/SENT/FAILED, and cleanup. |
| `npm run audit:mobile-api` | Pass | Discovery, bearer OTP session, auth reads, watchlist, requests, orders, notifications, logout, and cleanup. |
| Targeted browser interactions | Pass (14/14 after locator correction) | Theme, search URL, feedback/support dialogs and Escape, filters, quick view, cart add/DB summary/clear, product tab, report disclosure, service request dialog, and guest auth gates for bid/claim/follow. |
| Direct `/api/chat` request | Fail: HTTP 500 | AI launcher/composer is visible but runtime completion cannot start. |
| Live PostgreSQL state inspection | Mixed | Durable data exists and sources remain separate; 11/11 adapters simulated, 55 emails queued, scheduled execution currently disabled. |

The in-app browser was unavailable in this session, so the project-authorized
Playwright fallback was used against the production-style local server.

## Remediation plan

### Milestone 1 — security and truthful feature availability

1. Replace every string comparison of `auth.otpDevDisplay` with a typed boolean
   check and add regression tests for both enabled and disabled states across
   login and guest-submit routes.
2. Add a capability/readiness check for AI and email. Disable or intentionally
   lock the visible UI when unavailable, with plain next-step copy; never leave
   a shipped control that predictably returns 500.
3. Make OTP production mode fail closed when delivery is unavailable, while
   preserving explicit local demo mode.
4. Acceptance: no OTP code appears with the setting false; chat/email UI truthfully
   reflects runtime readiness; API tests cover unavailable and configured cases.

### Milestone 2 — real provider data and freshness

1. Choose the provider set that may legally and reliably be fetched.
2. Build and save reviewed live adapters, test preview/mapping, then run each
   provider against its real page/API.
3. Label simulation explicitly in admin and prevent simulated rows from being
   presented publicly as current real-world provider snapshots. Preserve the
   separate PriceRecord/UserReport model.
4. Configure a non-placeholder cron secret and exactly one scheduler; verify
   due checks, overlap protection, failures, recovery, and freshness alerts.
5. Acceptance: selected public providers are `live`, sampled UI prices match
   their source, timestamps advance automatically, and stale/failed providers
   are visibly disclosed.

### Milestone 3 — outbound delivery

1. Configure the email provider and verified sender outside source control.
2. Drain the queued outbox in controlled batches; retain honest SENT/FAILED
   evidence and retry policy.
3. Exercise OTP, ticket creation/reply, claims, targets, and digest delivery to
   controlled addresses.
4. Acceptance: no indefinite queue growth, alerts on failures, and user-facing
   copy matches actual delivery status.

### Milestone 4 — deterministic data and complete automated coverage

1. Remove `Math.random()` from seed timestamps and document exact expected
   counts/relationships.
2. Generate a test manifest from this inventory and add action-level browser
   tests for every mutation family, role, rejection path, and cleanup.
3. Extend the web audit so missing cron configuration is a distinct readiness
   result, not confused with an authorization regression.
4. Acceptance: two reset/seed runs produce identical logical data; the suite
   verifies database before/after values and leaves no test rows.

### Milestone 5 — UI contract and accessibility polish

1. Put meaningful tabs and filters in canonical URL state.
2. Default theme to system, align fonts with the constitution, and make root
   document language follow the selected locale.
3. Close overlays on route changes; replace native confirms with shared
   accessible confirmation dialogs.
4. Replace `transition-all` and raw chart colors with explicit properties and
   semantic tokens.
5. Re-run keyboard/focus, Escape/outside-click, reduced-motion, light/dark/system,
   390 px/table strategies, empty/loading/error/success states, and WCAG AA.

## Release gate

Do not state that “every interaction is real and database-driven” until:

- all P0/P1 findings are resolved;
- every public provider displayed as current is proven live or clearly marked
  simulated/stale;
- AI, email, and scheduler readiness pass in the target environment;
- the complete action manifest passes for guest, user, owner, producer, and
  admin roles;
- temporary mutation rows are removed; and
- the prescribed database, TypeScript, lint, build, browser, and workflow
  validations pass in order.
