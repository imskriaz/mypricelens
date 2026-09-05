# PriceLens handover

Updated: 2026-09-05. Repository: `D:\Projects\mypricelens`.

## Objective and current status

Complete every handover requirement and certify real PostgreSQL/API/external
effects or explicit browser-local behavior. The active goal is **not complete**.

`330f7a8` is pushed to main. Its message and earlier summary overstated completion.
The latest production browser run covered 72 route/viewport pairs and found
duplicate main landmarks and a native-share test mismatch. Source corrections
need a fresh build and runtime proof.

## Expanded user requirements

- Every page shares the website header/footer, container alignment, content
  width, and tab-area pattern. Preserve admin controls within the shared shell.
- Ads belong in a common desktop sidebar and a deliberate mobile placement,
  without inconsistent ad rows inside tab content.
  The home page keeps full-width content and places its ad below the content;
  the user objected to the home page being narrowed by a sidebar.
- Login keeps four staged choices: email OTP, phone OTP, email/password, and
  phone/password. Phone OTP must not silently become email delivery.
- The default admin is `admin@domain.com`, with the requested initial password.
  Only the demo admin receives that credential; password verification and
  session authorization must be real and the password changeable.

## Preserved requirements

- PostgreSQL only, project-owned loopback cluster, ignored `.env.local`.
  Migrations are authoritative; no `db push` or database-file fallback.
- Provider snapshots and community reports remain separate. Seed/simulation
  prices never become public live-price claims.
- Users, shops, and providers remain distinct entities. Owned/approved actors
  may comment/reply/react across countries with home-country links; posts retain
  country eligibility checks.
- One visible selected identity is shared by header, composer, comments, and
  reactions. Multiple reaction kinds toggle independently.
- Community root is `/{country}/community`. Country navigation stays compact.
  Account tabs use `/me/activity`, `/me/dashboard`, and `/me/tools/{budget|tracker}`.
- Activity uses Pulse/News/Reviews, filtering before the composer, and a wide
  Update / Shop-provider modal. `/submit/shop` opens the shared submission modal;
  retired redirect shells remain removed.
- New account profile requires phone; name is optional. Keep registration and
  sign-in distinct. Development OTP appears only in a toast for the single demo
  account under the existing explicit development policy.
- Admin SMTP uses durable redacted outbox state. SMS has a real configured
  delivery path and truthful failure when unavailable.
- Preserve workflows and backwards-compatible API consumers. Follow current
  `AGENTS.md`; commit and push after relevant checks pass.

## Evidence and remaining verification

`INTERACTION_AUDIT.md` owns the action inventory and validation ledger. Prior
green social, provenance, workflow, email OTP, mobile, seed, startup, and packaging
results are historical when their source changes; re-run affected gates.

The corrective milestone includes safe rate-limited password login, unambiguous
phone identity and SMS OTP, the requested demo admin, staged auth UI, one shared
page shell/ad rail, and a four-width browser audit. Verify native-share handoff
and clipboard fallback separately.

Run schema validation, generation, migrations, TypeScript, lint, then production
build. Start on port3012 with migrations applied before traffic. Run mutation
audits serially, verify fixture/config cleanup, and inspect routes/interactions
at 390px, tablet, desktop, and wide widths in light/dark/system themes. Update
these documents from actual results, then commit and push. Do not complete the
goal with pending or failing gates.
