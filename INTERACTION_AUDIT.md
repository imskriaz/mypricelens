# PriceLens interaction inventory, data-reality audit, and release plan

Audit date: 2026-09-05
Scope: every page route, shared navigation/overlay, interactive control family,
API route, persistence boundary, and the project-owned local PostgreSQL runtime.

## Current verdict

The route and action inventory below is being refreshed for the expanded shared
layout and four-method authentication requirements.
Repeated rows/cards use shared action components, so the interaction inventory
below records each reusable action family once and verifies representative
instances plus its database/API contract.

Release certification is pending. The most recent production browser audit
rendered 72 route/viewport combinations. The previous hydration and email OTP
session failures did not recur; duplicate main landmarks on login/profile pages
and a native-share versus clipboard test mismatch remained. Source corrections
are underway and are not yet certified against a new build.

The later user requests add a common header/footer, consistent content/tab
widths and sidebar ads, plus staged email/phone OTP and password login. Review
of commit `330f7a8` found incomplete phone login wiring, a seed password applied
too broadly, and the wrong default admin email. The corrective milestone must
prove all four methods and use the requested `admin@domain.com` account before
these requirements can be called complete.

Social identities use one accountable user with distinct country-level shop and
provider entities. Comments and reactions accept owned/approved entities across
country feeds and retain the entity's home-country profile URL. Avatar selectors
share one selection across the header, composer, and comment/reaction areas.

## Reality labels

| Label | Meaning |
| --- | --- |
| PostgreSQL | The read or mutation uses the shared Prisma client and durable local PostgreSQL. |
| URL/cookie | Navigation, filters, locale, or country state; durable without a database write. |
| Browser-local | Deliberately device-local state such as cart membership, theme, share, or PWA cache. |
| External | A guarded provider, AI, SMTP/HTTP email, browser share, or outbound-site action. |
| Ephemeral UI | Open/close, focus, disclosure, chart choice, draft, or other state that should not write data. |
| Admin-only simulation | Test sync output stored as `SIMULATION`; excluded from all public price claims. |

## Complete screen and action inventory

### Public country experience

| Route | Screen and actions | Authoritative effect |
| --- | --- | --- |
| `/` | Resolve preferred/default country. | Country cookie + PostgreSQL country read, then redirect. |
| `/[country]` | Hero search; category, trend, product, provider, community, offer and marketplace links; submit-provider and ad-contact launchers. | PostgreSQL reads; search uses URL state; submissions/contacts use modal-backed PostgreSQL writes. |
| `/[country]/marketplace/products` | Products/Services/Offers icon rail; query, sort, filter, clear/apply, pagination; open/quick-view/add-cart; list product. | Catalog/current-price PostgreSQL reads; URL filters; product submission writes PostgreSQL; cart browser-local. |
| `/[country]/marketplace/products/[slug]` | Provider links; watch/target; cart; share; report product/price; chart controls; Community/Discussion/Price trail URL tabs; comments/flags; related actions; submit shop modal. | Watches, metrics, reports, comments, flags PostgreSQL; provider snapshots and reports remain separate; share/cart/chart are browser-local. |
| `/[country]/marketplace/services` | Marketplace rail; provider/profile links; list service; request service; advertise. | PostgreSQL service reads/writes; modal launch state ephemeral. |
| `/[country]/marketplace/offers` | Marketplace rail; submit offer; offer links; quick bid; advertise. | PostgreSQL offer/bid/ad writes; authentication gate where required. |
| `/[country]/marketplace/offers/[offerId]` | Bid; accept; close; advance/cancel order; back/breadcrumb. | Authorized PostgreSQL offer/bid/order state machine. |
| `/[country]/trends/overview` | Overview/Changes icon rail; category/shop/product links; chart controls. | Fresh published PostgreSQL price reads; URL navigation and ephemeral chart state. |
| `/[country]/trends/changes` | Icon rail; period/date/category/shop/product and rise/drop/all filters. | PostgreSQL reads with reloadable URL state. |
| `/[country]/community` | Direct Community destination; one Providers/People/shop/provider-type icon rail; group counts/cards; people preview; submit modal. | Active PostgreSQL provider/shop/user reads; modal submission writes PostgreSQL after verification. |
| `/[country]/community/[section]` | Same single icon rail; shop/provider cards; sites; claim; service request; report; submit modal. Unknown section is a provider profile. | PostgreSQL reads and claim/request/report/submission writes; outbound websites external. |
| `/[country]/community/people` | Same icon rail; member search; profiles; follow/unfollow; submit/advertise. | URL search; PostgreSQL follow/ad/submission writes. |
| `/[country]/activity` | Pulse/News/Reviews icon rail; compatible URL filter; Facebook-style composer; Update and Shop/provider modal tabs; per-card Like/Helpful/Insightful, comments and share. | Feed, posts, comments and reactions are PostgreSQL-backed; canonical item URL/clipboard share is browser-local. |
| `/[country]/cart` | Refresh prices; remove/clear; quick view; product links; browse. | Membership browser-local; totals/delivery/recommendations recomputed from fresh PostgreSQL data. |
| `/u/[handle]` | Follow/unfollow; activity/product links; report profile; advertise. | PostgreSQL-backed except navigation. |
| `/offline` | Retry online; view saved public snapshot. | Service worker/cache storage; private/account data excluded. |

### Authentication, intake, and support

| Route | Screen and actions | Authoritative effect |
| --- | --- | --- |
| `/login` | Sign in/Create account tabs; request, enter, verify, resend or replace OTP. No demo-account chooser/list. | PostgreSQL `LoginCode`, `User`, `Session`, `EmailLog`; phone is the only required profile field for a new account; name optional. |
| `/submit/shop` | Stable external/bookmark entry. | Redirects into the country shell and opens the shared wide submission modal; no duplicate standalone form. |
| `/support` | Ticket category/priority/body; guest OTP; own ticket list; feedback/reset. | PostgreSQL users/sessions/tickets/messages/feedback/notifications/outbox. |
| `/support/[id]` | Reply; status/priority; return. | Ownership/admin-checked PostgreSQL ticket mutation. |

### Authenticated account

| Route | Screen and actions | Authoritative effect |
| --- | --- | --- |
| `/me/activity` | Account tabs; role switch/grant; public profile; favorites; offers/bids; reports/products/submissions; service replies; submit shop modal. | PostgreSQL account aggregate and mutations. |
| `/me/dashboard` | Role controls; API-key create/copy/revoke/scopes; claim shop; service CRUD; service-request replies/status. | PostgreSQL except clipboard copy. |
| `/me/tools/budget` | Tools tabs; household/routine/country/budget; search/add/remove/estimate/save. | PostgreSQL estimate/search and saved User plan; draft edits ephemeral. |
| `/me/tools/tracker` | Tools tabs; add/delete cost. | PostgreSQL `CostEntry` CRUD with shared confirmation. |

### Administration

| Route | Screen and actions | Authoritative effect |
| --- | --- | --- |
| `/admin` | Readiness KPIs/navigation; run all/per-shop sync. | PostgreSQL; simulation runs explicitly non-publishing. |
| `/admin/ads` | Pending/all URL filter; approve/reject/pause/resume/delete. | PostgreSQL `Ad` mutations. |
| `/admin/config` | Edit/toggle/save typed feature, SMTP, OTP, sync and runtime settings. Secret fields are redacted. | PostgreSQL `SiteConfig`; SMTP readiness resolved server-side. |
| `/admin/feedback` | Feedback/Reports URL tabs; status actions. | PostgreSQL moderation. |
| `/admin/products` | Products/Categories URL tabs and filters; activate/hide/reject. | PostgreSQL product/category moderation. |
| `/admin/shops` | Claim decision; status/mode/interval/sync toggle; run; external site. | PostgreSQL shop/claim/sync; simulation is admin-only. |
| `/admin/sources` | Submissions/Directory URL tabs and filters; expand/note/approve/reject/run; provider claim actions. | PostgreSQL source/provider/shop/claim/sync mutations. |
| `/admin/support` | Tickets/Outbox URL tabs and filters; expand/reply/priority/resolve/reopen; retry delivery. | PostgreSQL tickets/messages/email delivery state. |
| `/admin/sync` | Runs/Adapters URL tabs and filters; refresh/run; adapter selection/edit; guarded preview; deterministic/AI mapping; save live mapping. | PostgreSQL + guarded external fetch/AI; only reviewed live mode may publish. |
| `/admin/users` | Promote/demote; enable/disable. | PostgreSQL with self-lockout protection. |

## Shared interaction surfaces

| Surface | Complete reusable action family | Reality |
| --- | --- | --- |
| Header | Direct Trends/Marketplace/Community/Activity links; active/hover/focus icon reveal; constrained anchored flyouts; category/product/offer marketplace panel; search combobox + keyboard selection; country, locale, cart, notification, theme, account, mobile drawer, logout. | PostgreSQL for market/search/notifications/auth; cookies for country/locale; browser storage for theme/cart; navigation/flyout state otherwise URL/ephemeral. |
| Icon rails | Active item shows icon+label; inactive items icon-only; hovered/focused item becomes the sole expanded label; keyboard focus and 44 px targets. | URL navigation + ephemeral reveal. |
| Site modal host | Social composer; submit shop/provider; support; feedback; ad contact; service request/listing. Route changes close state except explicit modal deep links. | Every completed form reaches its real API/PostgreSQL workflow. |
| Auth dialog | Existing-account email flow; new-account phone + optional name; OTP verify. | PostgreSQL + configured email delivery. Development code returned only for `admin@mypricelens.com`. |
| AI assistant | Page-aware prompt, suggestions, send, support handoff. | Grounded PostgreSQL catalog mode always works; configured local Z-AI adds external completion with timeout and truthful fallback. |
| Confirmations | Cart clear, API-key revoke, service removal, cost delete, claim rejection. | Shared accessible dialog; the confirmed action performs the original PostgreSQL/browser-local mutation. |
| PWA/toast/dialog | Install/dismiss; status feedback; Escape/outside/focus behavior. | Browser or ephemeral UI; OTP toast includes code only for the one demo account in development. |

## API inventory and effects

The original handlers are mapped below. The authentication expansion adds
password and phone delivery contracts; the final inventory must include them.

| Family | Routes | Reads/writes |
| --- | --- | --- |
| Auth | `/api/auth/{me,logout,otp/request,otp/verify}`, `/api/mobile/auth/otp/verify` | PostgreSQL code/session/user lifecycle; HMAC codes, atomic one-use claim, replacement invalidation. |
| Activity/community | `/api/community/posts`, `/api/activity/social`, `/api/comments`, `/api/reports`, `/api/content-reports`, `/api/feedback`, `/api/follow`, `/api/products/community`, `/api/categories` | PostgreSQL UGC, social, moderation, follow, product/category writes. |
| Market/read models | `/api/search`, `/api/country-meta`, `/api/country/[country]/product/[slug]`, `/api/cart/summary`, `/api/offline/snapshot`, `/api/mobile/discover`, `/api/health` | Fresh public PostgreSQL reads; cache output public-only. |
| Account/tools | `/api/me`, `/api/favorites`, `/api/notifications`, `/api/track`, `/api/calculator`, `/api/calculator/plan`, `/api/costs`, `/api/partner/{keys,prices}` | Authorized PostgreSQL reads/mutations. |
| Providers/services | `/api/source-submissions`, `/api/providers/claim`, `/api/services`, `/api/services/request` | PostgreSQL intake, claims, service CRUD/conversations. |
| Exchange | `/api/exchange`, `/api/exchange/{bid,action,order}` | PostgreSQL offer, bid and order state machine. |
| Support/email | `/api/tickets`, `/api/tickets/[id]` | PostgreSQL tickets/messages plus SMTP/HTTP outbox transitions. |
| Ads | `/api/ads`, `/api/ads/click`, `/api/ads/submit` | PostgreSQL reads, metrics and submissions. |
| AI/scraping/scheduler | `/api/chat`, `/api/scrape/{preview,map}`, `/api/cron/sync` | Grounded catalog/external AI; guarded external preview; authenticated scheduled live sync. |
| Admin | `/api/admin/ads`, `/api/admin/categories/[id]`, `/api/admin/comments/[id]`, `/api/admin/config`, `/api/admin/feedback`, `/api/admin/images`, `/api/admin/products/[id]`, `/api/admin/providers/[id]`, `/api/admin/shops/[id]`, `/api/admin/submissions/[id]`, `/api/admin/sync`, `/api/admin/users/[id]` | Admin-authorized PostgreSQL configuration/moderation/sync. |
| Compatibility data | `/api/dash` | Authorized PostgreSQL dashboard response used by existing clients. |

## Data-reality conclusions

- Public current prices accept only fresh `SYNC`, `API`, or `MANUAL` records.
  `SEED` and `SIMULATION` fixtures never power price cards, trends, alerts,
  cart totals, AI claims, or public Activity price events.
- Simulation remains useful in admin but writes `SIMULATION`, cannot add catalog
  rows, cannot overwrite a same-day published row, and never sends alerts.
- Provider snapshots (`PriceRecord`) and community reports (`UserReport`) remain
  separate at schema, query, chart, copy, and API boundaries.
- SMTP is configurable from `/admin/config`; secrets are redacted and never
  returned. Delivery is attempted immediately, persisted as SENT/FAILED, and
  retried from the durable outbox. OTP fails closed if it cannot be delivered.
- Standalone serving enables exactly one internal scheduler by default and uses
  a process-local credential when no external `CRON_SECRET` is supplied.
- AI never presents an unavailable button: grounded catalog mode is functional;
  the ignored local Z-AI config enables external completion with a deadline and
  falls back to catalog truth on provider failure.
- Theme is system-first; locale updates `<html lang>`; meaningful tabs/filters
  survive reload/back in the URL; reduced motion and semantic chart tokens are
  implemented.

## Resolution ledger

| Original priority/finding | Resolution | Proof gate |
| --- | --- | --- |
| P0 OTP boolean bug | One typed policy used by all six routes; production closed; exact demo email allowlist. | `audit:email-otp` |
| P1 simulated public prices | Provenance source + run FK; simulation writes excluded from public queries and alerts; stale cutoff. | `audit:provenance`, web/mobile |
| P1 AI 500 | Runtime readiness, grounded catalog response, local provider deadline/fallback. | chat browser/API check |
| P1 email queued/unconfigured | Admin SMTP fields, redaction, real TCP SMTP delivery test, retry and discard semantics. | `audit:email-otp`, workflows |
| P1 scheduler unavailable | Standalone internal scheduler and protected endpoint use one secret; readiness is truthful. | production start + web cron assertion |
| P1 nondeterministic seed | Random dates removed; reset wipe includes all tables; logical fingerprint includes relationships. | two seed/fingerprint cycles |
| P2 client-only meaningful state | Product/admin/trend/activity state moved to canonical query parameters. | browser reload/back checks |
| P2 theme/fonts | System theme and DM Sans/DM Mono/Noto Sans Bengali. | browser + build |
| P2 document locale | Server cookie + immediate client `<html lang>` update. | browser locale reload |
| P2 stale modal state | Route-change close with explicit modal deep-link exception. | browser modal/deep-link checks |
| P2 native confirmation | Shared accessible confirm dialog. | interaction/browser + static scan |
| P2 broad transitions | Relevant shared primitives use explicit transition properties and reduced-motion rules. | lint/static/browser |
| P2 raw chart colors | Semantic CSS chart tokens in light/dark themes. | static/build/browser |
| Added Community/header scope | Direct Community root, one icon rail, direct nav links, constrained keyboard-dismissable menus, marketplace category/product/offer grouping. | desktop/mobile browser checks |
| Added Activity social scope | URL views/filter, real post/comment/reaction writes, canonical activity-item shares, loading/error/empty states. | `audit:activity-social` + browser |
| Added intake/auth scope | `/submit/shop` opens wide shared modal; all discovered submit-shop actions use modal launchers; one multi-role demo account; phone-only required profile field. | OTP + browser + route audit |

## Validation matrix

Run in project order. A milestone is complete only after every applicable row is
green, the mutation audits leave no residue, and the commit is pushed.

| Gate | Current evidence |
| --- | --- |
| `npm run db:validate` | Pass on 2026-09-05. |
| `npm run db:generate` | Pass on 2026-09-05 after stopping the stale project runtime. |
| `npm run db:migrate` | Pass on 2026-09-05: 11 migrations, none pending. |
| Two `db:seed` + `audit:seed` cycles | Pass: identical logical fingerprint `d668304c19eeaf47ceaa328b6a3f617620d777aec967b09be6846ab6af4cd0c2`, 8,426 FK references checked each run. Stable slug ordering fixes randomized metric assignment; pending submission types also use stable ordering. |
| `npx tsc --noEmit` | Pass after integrated UI/social/auth changes. |
| `npm run lint` | Pass on 2026-09-05 after integrated fixes. |
| `npm run audit:startup` | Pass: missing, non-PostgreSQL, and non-loopback URLs fail before migrations or serving. |
| `npm run build` + artifact secret scan | Compilation passed; packaging exposed an external Prisma junction. Materialization fix passed artifact scan: 2,397 files, 11 matching migrations, no environment/database files or configured secret values. Rebuild pending latest browser fixes. |
| `npm run audit:email-otp` | Pass: TCP SMTP, secret redaction, fail-closed delivery, phone-only profile requirement, demo-only code, atomic verification. |
| `npm run audit:activity-social` | Pass: post/comment/reaction create/change/remove, visibility, invalid target rejection, cleanup. |
| `npm run audit:provenance` | Pass: simulation isolation, fresh public sources, separate reports, disabled live defaults. |
| `npm run audit:workflows` | Pass: claims, services, exchange, notifications and email states. |
| `npm run audit:mobile-api` | Pass against packaged runtime. |
| `npm run audit:web` | Latest 72 combinations: duplicate main landmarks on login/profile and native-share test mismatch. Four-width shell checks and revised auth checks are pending a fresh build. |
| Git milestone commit + upstream push | `330f7a8` pushed, but its completion wording overstated validation. Follow-up fixes and full certification remain pending. |

## Release plan

1. Finish the ordered schema, generated-client, migration, type, lint, and build
   gates.
2. Start the packaged production runtime on port 3012; verify database, AI,
   email, and scheduler readiness without exposing credentials.
3. Run workflow, mobile, provenance, OTP, social, and exhaustive route/action
   browser audits. Capture and inspect the changed Community, header,
   Marketplace, Activity, composer, submission, and account-creation states.
4. Reconcile any failures into this ledger, rerun affected and upstream gates,
   then commit and push the validated milestone.

## Certification boundary

“Real” means a control performs its stated job at its correct persistence
boundary. It does not mean every display preference must write PostgreSQL.
No certification is granted while any row in the validation matrix is pending
or failing.
