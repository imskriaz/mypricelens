# PriceLens performance and stack decision plan

Audit date: 2026-09-08. Source baseline: `6744799`. Status: audit and plan complete; the implementation milestones below remain open. This second audit does not count earlier optimization work as proof that the current stack is optimal.

Objective: make the website faster and reduce browser, web-server, PostgreSQL, importer, and storage costs while preserving every existing route, UI element, form, API contract, and workflow. Keep provider snapshots and community reports separate. PostgreSQL remains the runtime database.

## Evidence and limits

Read-only HTTP samples against the existing production server on port 3012:

| Route, anonymous request | HTML bytes | Initial scripts | Raw script bytes | Estimated gzip script bytes |
| --- | ---: | ---: | ---: | ---: |
| `/bd` | 83,044 | 16 | 827,000 | 255,917 |
| `/bd/marketplace/products` | 79,678 | 17 | 881,880 | 271,678 |
| `/bd/activity` | 68,827 | 16 | 833,272 | 257,994 |
| `/admin` | 71,046 | 16 | 885,909 | 274,861 |

Method: six sequential full-response fetches per route, parse unique initial HTML script URLs, fetch each script, and gzip its decoded body locally. These gzip totals are estimates, not observed wire transfer. They exclude post-hydration downloads, prefetches, CSS, fonts, images, and service-worker requests. Anonymous `/admin` is not a benchmark of an authenticated admin dashboard.

The six `/bd` response times were 1,081 / 70 / 53 / 62 / 147 / 51 ms. The first sample was not a controlled cold-process test. Web process working set after the samples was 215,019,520 bytes (about 205 MiB); this excludes PostgreSQL, workers and Chromium. Concurrent workstation activity can affect these numbers.

The local database currently contains five countries but **zero products, listings, price records, user reports, and community posts**. Therefore these timings cannot establish real catalog throughput, capacity, or the benefit of a rewrite. PostgreSQL sequential-scan counters on this tiny database do not establish missing indexes.

The current release contains 177,952 bytes of CSS and 231,128 bytes of font files in total; these are artifact totals, not per-page transfer. Its largest JS file is 410,346 bytes even though the largest initial `/bd` script is smaller. Deferred downloads must be included in the next measurement.

`scripts/audit-market-performance.ts:68` mocks the cache, and `:87` replaces the database loader with an in-memory fixture. Its 174 output comparisons are useful correctness checks. Its timing excludes DB I/O, cache loading, browser execution and production throughput, and `:137` explicitly enforces no timing threshold.

## Findings to address

| Priority | Verified source finding | Consequence and planned action |
| --- | --- | --- |
| P1 | `src/lib/market.ts:181` loads all active country listings, their products/categories, 45 days of provider records, recent community reports and metrics. `:487` creates and sorts cards before slicing the requested page. | Request memory and cold-cache cost grow with the country catalog. Introduce purpose-specific list, detail, search, facet and trend reads; avoid loading all history for a page of results. Preserve global sort/filter semantics before pagination. |
| P1 | `src/components/site/site-frame.tsx:21` waits for the complete mega-menu model. `src/lib/market.ts:1642` derives it from category and home models. | Account/support/admin shells can trigger market aggregation. Create a lightweight navigation model and load expanded data on intent, with keyboard/touch support and all menu content preserved. |
| P1 | Product metadata and body both call `getProductDetail` (`src/app/[country]/marketplace/products/[slug]/page.tsx:36,59`). Detail loads other countries sequentially (`src/lib/market.ts:961`). `getCurrentUser` is repeated across shell and pages. | Use a small metadata projection, request-scoped public detail/session deduplication and targeted, bounded-parallel cross-country queries. Keep viewer-specific watch/identity data separate from public caches. |
| P1 | `imports/src/sync.ts:260` fetches every active shop listing and source before slicing a configured batch at `:278`. Whole-catalog maps and completion scans also occur later. | Move batch selection into SQL and fetch only relevant targets/match keys. Define stable cursor behavior when listings change during a run. |
| P1 | Each idle worker slot polls every two seconds (`imports/src/worker.ts:14,37`). Each claim runs four maintenance UPDATEs plus the candidate query (`imports/src/queue.ts:23`). | Code-derived estimate: approximately 150 SQL statements/minute at one idle slot, or 1,200 at eight, excluding transaction control and heartbeats. Separate maintenance from claiming; use adaptive backoff/jitter and timely wake-up. Measure actual query volume. |
| P1 | `imports/src/scraper.ts:157` decompresses synchronously before checking the 2 MB output limit. Socket timeout at `:169` is not a total operation deadline. | Bound decompression output during decoding and enforce a total deadline, including redirect/DNS work. Validate oversized compressed and slow-stream fixtures. |
| P1/P2 | Cron enqueues article work before testing enablement/due state (`src/app/api/cron/sync/route.ts:78`). Even no-op non-preview completions advance the global market revision (`imports/src/queue.ts:92`). | Avoid unnecessary jobs and invalidation. Advance revisions for relevant committed changes, scoped by data domain/country where justified. Preserve freshness after all supported write paths. |
| P2 | `src/lib/activity.ts:31` launches nine source queries; kind/focus filters apply after mapping at `:273`. Many relations use broad includes. | Skip irrelevant sources, push applicable filters into queries and select only consumed fields. Keep mixed-feed ordering, moderation and actor visibility unchanged. |
| P2 | `header.tsx` is a large client boundary. `modal-host.tsx` loads dialog/tabs infrastructure globally. `lazy-charts.tsx` renders dynamic charts immediately; optional global widgets load on a fixed 1.5-second timer. | Split stable markup from interactive controls. Gate heavy chart/panel code by actual visibility or intent, retaining accessible placeholders and visible controls. Measure five-second total bytes and interaction latency, not just initial scripts. |
| P2 | Global CSS imports telephone-input styles (`src/app/globals.css:2`), and root layout configures three font families. Product images request original remote URLs (`product-image.tsx`). | Inspect CSS/font usage and preload policy by language; scope form assets where supported. Measure real provider image sizes and prefer verified provider thumbnail URLs. Preserve Bengali rendering, phone behavior, image fallback and the URL-only image policy. Do not add an image proxy automatically. |
| P2 | Article fetches use unbounded `Promise.all` (`imports/src/articles.ts:178`). DNS Map entries expire logically but unique hosts are never evicted (`imports/src/scraper.ts:33,103`). | Bound feed concurrency and DNS cache size; deduplicate in-flight resolutions and reclaim expired hosts. Avoid silently dropping configured feeds. |
| P2 | Price completion waits for serial screenshot proofs (`imports/src/sync.ts:691`; `imports/src/price-proof.ts:136`). | Separate durable proof work into a bounded capability/lane, retain pending status and retry historical pending work. Preserve evidence requirements and lease fencing. |
| P2 | `public/sw.js` has no cache entry/age cap and uses fixed version `pricelens-v4`. | Add storage limits, release-aware asset rotation and freshness-aware offline warm-up. Preserve account exclusions and clearly dated offline prices. |
| P2 | Startup accepts the newest directory containing `standalone/server.js`, then promotes and removes older releases without an HTTP health gate (`scripts/start.mjs:20,49`). | Add a completion marker after packaging/audit, verify health before promotion, and retain one rollback release. Align the active marker with the served release before cleanup. |

Already present: standalone importer runtime, durable leased jobs, shared bounded market cache, bounded image-check cache, delayed auth forms, dynamic chart chunks, debounced/abortable header search, visibility-aware notification polling, lightweight SVG sparklines, strict TypeScript and artifact audits. These are useful foundations; their existence does not settle the stack decision.

## Implementation milestones

1. **M0 — Establish a representative baseline.** Create a separate, explicitly disposable benchmark database in the project-owned loopback PostgreSQL cluster. Use deterministic fixtures at 1k and 10k products, multiple shops/listings, 45 days of snapshots, community reports, social data and cross-country matches; add 100k scale only within the measured hardware budget. Do not reset the current application database. Record row counts and remove temporary fixtures/DB only after verifying the exact target. Instrument route duration, query count/time/rows, cache hit/miss, process CPU, working set/heap, event-loop delay, pool pressure and DB size without credentials or private payloads. Run warm, cold-process and post-invalidation tests at concurrency 1/5/20. Sample guest, signed-in, admin, product, search, cart, activity and mobile API paths. Keep a 30-minute soak and worker idle/active/proof scenarios. Measure browser cold/warm navigation, LCP, CLS, interaction latency and transfer through five seconds on desktop and throttled mobile. Deliver a reproducible harness with a regression threshold, not just timing printouts.

2. **M1 — Bound importer resource use.** Implement SQL-side batches, decoupled queue maintenance, adaptive polling, safe bounded decompression, total deadlines and bounded feed/DNS work. Initial acceptance targets: at least 90% fewer idle SQL statements; idle pickup p95 at most 10 seconds and busy pickup at most 2 seconds under the benchmark workload; listing rows loaded proportional to batch size; no duplicate claims, expired-lease writes, skipped cursor targets or memory growth across the soak. If polling cannot meet latency and query targets together, evaluate PostgreSQL notifications with bounded polling fallback.

3. **M2 — Reduce public read volume and duplicate work.** Build targeted product/metadata/search/list models, request deduplication and source-filtered activity reads. Profile the expensive queries with `EXPLAIN (ANALYZE, BUFFERS)` on realistic fixtures. Evaluate matched indexes and SQL aggregation only where plans demonstrate a benefit. Keep existing indexed paths that already work. Apply filtering and ranking over the full eligible set before paging; fetch chart history only for displayed products. Include facets, consensus tie-breaks, no-price/out-of-stock cases and cross-country currency handling in parity checks. Initial target: at least 30% lower p95 request duration and CPU/request on the same loaded fixture, with bounded application row materialization and no memory regression.

4. **M3 — Make invalidation precise.** Gate article enqueueing by due/enabled state; associate revisions with actual committed changes. Separate public cached models from session, roles, favorites and actors. Test writes during in-flight loads, worker-to-web propagation, multiple web processes and TTL expiry. No-op jobs should cause zero market reloads. Target visibility of relevant committed updates within the existing approximately one-second revision polling window on the next read; never extend price freshness merely to improve benchmark scores. Consider broader anonymous HTML caching only after country/language/session variation is explicitly safe.

5. **M4 — Reduce browser work.** Split the shared header/modal client graph, load expanded menus and charts when needed, and scope form/font assets using the installed Next.js guides. Keep all entry points immediately discoverable and all controls usable with keyboard/touch. Initial target: at least 25% lower initial compressed JS on representative public routes, with no increase in five-second total transfer or first-use interaction delay. Record separate budgets for authenticated admin pages. Target mobile LCP <=2.5 seconds, CLS <=0.1 and field INP <=200 ms; use lab interaction latency until enough field data exists. These are proposed acceptance targets, not achieved results.

6. **M5 — Run the stack comparison and record a decision.** Use the experiment below after the baseline and targeted query shapes are available. Start small enough that implementation cost remains bounded. Choose the architecture from the measurements and full migration costs, including auth, forms, charts, navigation, SEO, accessibility, offline behavior and APIs.

7. **M6 — Finish worker/browser/deployment lifecycle.** Add the durable proof lane and recovery, bounded browser caches, freshness-aware offline warm-up, completed-release markers and health-gated promotion/rollback. Measure web, worker, PostgreSQL and Chromium together. Document retention/archive requirements for jobs/logs/proofs; deleting history is not an automatic optimization. Dependency cleanup should follow import and standalone-trace evidence; an installed package is not necessarily shipped to browsers.

8. **M7 — Verify and deliver.** Repeat the same benchmark matrix, run functional/browser/API and provenance audits, and exercise rollback. Track failures explicitly. For applicable code/schema changes run `db:validate`, `db:generate`, `db:migrate`, TypeScript, lint and build in that order. Run importer type/schema checks and relevant cache/queue/provenance tests. Inspect packaged artifacts for migrations and absence of environment/database files. Validate each milestone, commit and push it before marking it delivered. Mark the overall optimization goal complete only after the chosen implementation and regression/performance gates pass.

M1 and frontend measurement can proceed independently after M0. M2 query semantics must be stable before M3 invalidation changes. M5 consumes the measured read models; M7 follows all selected implementation work.

## Neutral Next.js / EJS / Prisma experiment

EJS and removal of Prisma remain valid candidates. There is currently no measured attribution showing how much of the application's cost belongs to React/Next runtime, Prisma translation/materialization, PostgreSQL execution, or the current query design.

| Candidate | What the comparison isolates | Costs that must also be counted |
| --- | --- | --- |
| Optimized Next + Prisma | Reference with purpose-specific queries and smaller client boundaries | React runtime/hydration and Prisma runtime remain |
| Next + parameterized SQL through the shared Prisma client | Query shape and database aggregation benefits without changing framework | Prisma runtime remains; SQL maintenance increases |
| Isolated Next + direct PostgreSQL driver prototype | Additional ORM runtime overhead with the same SQL, pool limits and responses | Driver lifecycle, typing, error mapping and transaction maintenance |
| Isolated EJS + direct PostgreSQL driver + minimal browser JS | Rendering/hydration/runtime difference using the same data model and SQL | Reimplementation of interactive behavior, templates, routing, auth and asset/deployment tooling |

Use equivalent home, filtered/paginated listing, product-detail and one signed-in form workflow. Match visible content, filters/sorts, price provenance, validation, cookie/CSRF behavior, metadata and accessibility. Run production builds on the same machine and PostgreSQL fixtures, with equal process counts, pool limits and cache rules. Collect warm and cold p50/p95, CPU per 1,000 requests, steady/peak total-system memory, query plans/counts, browser transfer/execution and error rate. Do not compare an empty EJS page against the complete Next page or different SQL against the same SQL and attribute the difference solely to the framework.

Proposed rewrite gate: a repeatable >=30% improvement in the resource metric that limits capacity (CPU per request or total-system memory), with no material latency/browser regression, complete prototype behavior parity, and a route-by-route migration estimate. A smaller change that meets the same budgets should be compared on maintenance cost as well. Thresholds are decision criteria, not promised gains.

If EJS wins, prepare a route/workflow migration inventory, preserve PostgreSQL migration history and all API contracts, replace the runtime in focused milestones, and remove retired implementation paths after parity/rollback validation. A production Prisma removal requires deliberately updating the repository's shared-client convention; isolated benchmarks do not change the running application's database architecture. Do not add Redis, a second database, or a second permanent web runtime without measured justification.

Relevant primary documentation: [Next server/client boundaries](https://nextjs.org/docs/app/getting-started/server-and-client-components) describes narrowing interactive boundaries; [Next lazy loading](https://nextjs.org/docs/app/guides/lazy-loading) describes deferred client code; [Prisma 6 field selection](https://www.prisma.io/docs/orm/v6/prisma-client/queries/select-fields) describes narrower query results; [EJS](https://ejs.co/) documents server templates and template-function caching. None supplies an application-specific performance verdict. Read the installed `node_modules/next/dist/docs/` guides before implementation because this repository uses Next 16.3.x.

## Validation gaps and completion record

This turn checked source, current HTTP responses, build asset sizes, process working set and database counts. It did not run a new browser performance trace, load test, authenticated admin benchmark, populated-data query plan or framework prototype. The SQL/polling and data-volume findings are source-derived; their absolute savings remain to be measured.

Earlier checks reported a live Chaldal `EMPTY_CATALOG_DISCOVERY` failure and a missing tagged verification job for the Bangladesh price-path audit. Those remain separate unresolved validation items; a successful empty-catalog page request does not resolve either.

No runtime code, schema, jobs or business data were changed for this audit. The saved plan is the deliverable; M0-M7 must not be reported as already implemented.
