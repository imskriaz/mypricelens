# MyPriceLens handover

Updated: 2026-09-06. Repository: `D:\Projects\mypricelens`.

## Objective and current status

Complete every handover requirement and certify real PostgreSQL/API/external
effects or explicit browser-local behavior. The active goal is **complete**.

The UI, authentication, provenance, and release-audit corrections are
certified against the current production bundle and pushed in the final
milestone.

## Expanded user requirements

- Every page shares the website header/footer, container alignment, content
  width, and tab-area pattern. Preserve admin controls within the shared shell.
- Ads belong in a common desktop sidebar and a deliberate mobile placement,
  without inconsistent ad rows inside tab content.
  The home page keeps full-width content and places its ad below the content;
  the user objected to the home page being narrowed by a sidebar.
- Login keeps four staged choices: email OTP, phone OTP, email/password, and
  phone/password. Phone OTP must not silently become email delivery.
- The default admin is `admin@domain.com`. It and the documented customer,
  shop-owner, and producer fixtures receive the password supplied through
  `DEV_SEED_PASSWORD` in the ignored `.env.local`. The documented disposable
  fixture password is listed in `README.md`; seed logs never print it. Password
  verification and session authorization must be real and the password
  changeable.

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
- Activity uses Pulse/Articles, filtering before the composer, and a wide
  Update / Shop-provider modal. `/submit/shop` opens the shared submission modal;
  retired redirect shells remain removed.
- New account profile requires phone; name is optional. Keep registration and
  sign-in distinct. Development OTP appears only in a toast for the single local
  account under the existing explicit development policy.
- Admin SMTP uses durable redacted outbox state. SMS has a real configured
  delivery path and truthful failure when unavailable.
- Preserve workflows and backwards-compatible API consumers. Follow current
  `AGENTS.md`; commit and push after relevant checks pass.

## Evidence and remaining verification

`INTERACTION_AUDIT.md` owns the action inventory and validation ledger. The
current source and production bundle have passed the listed gates.

The corrective milestone includes safe rate-limited password login, unambiguous
phone identity and SMS OTP, the requested local admin, staged auth UI, one shared
page shell/ad rail, and a four-width browser audit. Verify native-share handoff
and clipboard fallback separately.

Schema validation, generation, migrations, TypeScript, lint, production build,
serial mutation audits, fixture/config cleanup, and four-width browser
inspection are complete. The evidence documents record the observed results.
