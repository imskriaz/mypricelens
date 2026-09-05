# PriceLens handover

Updated: 2026-09-05  
Repository: `D:\Projects\mypricelens`

## Objective

Finish the end-to-end interaction audit and certify that every user-facing action either performs its documented PostgreSQL/API/external effect or is explicitly browser-local/ephemeral. Preserve country rules and separate user, shop, and provider entities. Do not certify until the final browser audit is green.

## Conversation handover

The user’s final direction is to make the system real end to end, then hand it to a new session with evidence. The important decisions from the conversation are:

- Start with a complete inventory of screens, routes, controls, and actions; test against that inventory.
- Keep the design simple and systemic: compact layered UI, useful controls, real workflows, and no fake UI-only actions.
- Preserve all existing country rules. A person may own providers in multiple countries, but each provider/shop is a separate country-level entity.
- A signed-in person may switch identity like Facebook/LinkedIn: personal user, an owned shop, or an approved provider. The selected identity must be visible in the avatar menu, composer, comments, and reactions.
- A user or switched identity can comment, reply, and react to any eligible activity across countries. The server must verify ownership/approval; never trust client-supplied identity IDs.
- Multiple reaction kinds may coexist; toggling one must not remove another.
- People remains a directory submission surface; provider creation is the path that preserves the user-to-provider map.
- Community must use direct country links, including `/{country}/community`; Marketplace, Trends, Activity, and Community use compact icon rails with active/hover disclosure.
- Activity uses Pulse, News, and Reviews, with the filter control before the composer. The composer is a Facebook-style wide modal supporting Update and Shop/provider posting.
- `/submit-source` is retired in favor of `/submit/shop`, which opens the shared wide modal.
- New account creation requires phone as the only mandatory profile field; name is optional. Email remains the authentication identifier where applicable.
- Development OTP may be exposed only in the toast for the single demo account `admin@mypricelens.com`; do not add a demo-account chooser or expose credentials.
- SMTP must be configurable by an administrator and must use durable delivery/outbox behavior.
- Do not alter country behavior, add SQLite, weaken PostgreSQL/migration rules, or retain dead compatibility shells.

The user later said to forget the temporary request to add extra project rules. Treat `AGENTS.md` and this handover as the active source of truth; do not invent additional policy files.

## Current state

- Last committed revision: `8317e3d docs: inventory interactions and data reality`.
- The worktree contains a large uncommitted implementation spanning auth/OTP, SMTP, provenance, AI, scheduler, social identity, community, activity, modal, navigation, seed, audit scripts, and migrations.
- `INTERACTION_AUDIT.md` is the detailed inventory and validation ledger.
- PostgreSQL is the only supported database. Local cluster: `127.0.0.1:55432`, database `mypricelens_local`.
- App port is `3012`.
- Demo development identity: `admin@mypricelens.com`. Never print secrets or OTP/API credentials.

## Implemented behavior

- OTP codes are HMAC-backed, single-use, replacement-invalidated, and fail closed when delivery is unavailable. Development OTP exposure is restricted to the demo email.
- Admin-configurable SMTP uses durable outbox state, redaction, delivery attempts, and retry behavior.
- Public price claims exclude seed/simulation/stale records. Provider snapshots and community reports remain separate.
- Seed data is deterministic; previous audit fingerprint: `23339459...725a8426` (full value is in `INTERACTION_AUDIT.md`).
- Users can act as themselves or as owned shops/approved providers. Provider/shop entities remain separate and retain their home-country URLs.
- Activity posts, comments, replies, reactions, product comments, and cross-country switched identities are PostgreSQL-backed. Reaction kinds are independent and toggle separately.
- Community root is direct `/{country}/community`; submission entry is `/submit/shop` and opens the shared wide modal.
- Activity has Pulse, News, and Reviews views with URL-backed filtering and a Facebook-style composer.
- Header and section rails use direct links, constrained menus, keyboard Escape handling, and active/hover icon-label disclosure.

## Verified gates

Passing evidence currently includes:

```text
npm run db:validate
npm run db:migrate                 # 11 migrations, no pending migrations
npm run audit:activity-social
npm run audit:provenance
npx tsc --noEmit                   # previously passed before latest integration
```

The social audit currently proves provider/shop authorization, cross-country comments and reactions, multiple reaction kinds, visibility filtering, and cleanup. The provenance audit proves simulation isolation and fresh-source selection.

## Known blockers / unverified work

1. `npm run db:generate` previously failed with Windows `EPERM` because a running Node process locked `query_engine-windows.dll.node`. Stop only stale project Node processes before rerunning it.
2. The last production browser audit reported 20 HTTP 500 navigations on Marketplace, Trends, and Community. Cause: Lucide icon functions were passed from server components to a client icon rail. Source fixes now render icons before crossing the client boundary, but they require a fresh build and browser proof.
3. Header menu Escape dismissal and asynchronous share clipboard timing were fixed in source but have not been re-certified against a rebuilt runtime.
4. The latest build was interrupted/needs a clean rerun.
5. Full final gates, packaged-runtime checks, artifact scan, workflow audit, mobile audit, and browser audit are not yet all green.
6. No post-implementation milestone commit/push has been made.

## Exact resume sequence

Run from the repository root in PowerShell:

```powershell
npm run db:local:status
# If stale project Node processes hold Prisma, stop those specific PIDs only.
npm run db:validate
npm run db:generate
npm run db:migrate
npx tsc --noEmit
npm run lint
npm run build
```

Start the packaged runtime, then run:

```powershell
npm run audit:email-otp
npm run audit:activity-social
npm run audit:provenance
npm run audit:workflows
npm run audit:mobile-api
npm run audit:web
```

Inspect every `audit:web` failure. The browser run must cover desktop/mobile routes, direct header links, mega menus, rail disclosure, URL tabs/filters, modal open/close/Escape/outside click, actor switching, comment/reply/reaction/share, OTP, `/submit/shop`, theme, locale, and no console/page errors.

## Release procedure

After all applicable gates pass:

1. Update `INTERACTION_AUDIT.md` with actual current evidence and remove stale “pending” claims only when proven.
2. Run `git diff --check` and inspect the complete diff for unrelated or credential-bearing changes.
3. Commit a focused milestone, for example:

   ```text
   git add .
   git commit -m "feat: certify real end-to-end interactions"
   git push
   ```

4. Report the commit and push result separately. If push fails, say “committed but unpushed.”

## Guardrails

- Read `AGENTS.md` before changing code; its PostgreSQL, migration, validation, and milestone rules are mandatory.
- Use `apply_patch` for edits.
- Do not use `prisma db push`, SQLite, database files, remote databases, or compatibility redirect shells for retired routes.
- Preserve unrelated user changes in the dirty worktree.
- Do not claim that a build proves runtime behavior; distinguish build, start, rendered route, mutation, cleanup, and regression evidence.
- Do not mark the project complete while any validation row in `INTERACTION_AUDIT.md` is pending, failed, or only indirectly inferred.
