# PriceLens project instructions

## Scope and non-negotiable behavior

- Preserve all existing UI elements, routes, navigation, forms, labels, and
  user workflows unless the user explicitly asks for a UI change. Database or
  performance work must not remove or hide UI functionality.
- Keep provider snapshots and community reports separate. Do not merge,
  overwrite, or silently reinterpret either data source.
- Keep seed data deterministic and clean: rerunning the demo seed may reset only
  the explicitly disposable demo database, and must leave referentially valid
  rows with the documented counts and relationships.
- Keep API request/response contracts backward-compatible unless a breaking
  change is explicitly requested.
- Prefer clean source-of-truth changes over compatibility shims. Remove dead
  runtimes, legacy assets, generated evidence, and fallback paths instead of
  keeping them solely to preserve an obsolete implementation.

## Database

- PostgreSQL is the only supported runtime database. Do not add SQLite,
  `better-sqlite3`, `sqlite3`, `file:` URLs, local `.db` files, or a database
  file fallback.
- Store schema changes in `prisma/schema.prisma` and a committed directory under
  `prisma/migrations`. Use `npm run db:migrate:dev` to create migrations and
  `npm run db:migrate` (`prisma migrate deploy`) to apply them.
- Do not use `prisma db push` in development or deployment scripts; migration
  history is the source of truth.
- Use only the project-owned PostgreSQL cluster on loopback. Keep its URL in the
  ignored `.env.local`; do not configure or fall back to a remote database.
- Never print, commit, or include database credentials in screenshots, logs,
  test output, or documentation.
- Prefer indexes that match real filters, joins, and ordering. Avoid speculative
  denormalization or caching that can make prices stale or mix data sources.

## Code quality and validation

- Use sub-agents freely for independent, bounded workstreams when parallelism
  can shorten delivery time. Use as many as are usefully available, assign
  non-overlapping ownership, require evidence-backed handoffs, and have the
  primary agent integrate and verify all results so speed never reduces quality.

- Treat each implementation milestone as a Git milestone: after its relevant
  validation passes, commit the milestone with a focused message and push it to
  the configured upstream before calling the milestone complete. If a push
  fails, report the milestone as committed but unpushed; never imply remote
  delivery succeeded.

- Keep TypeScript strict for application code; do not restore
  `ignoreBuildErrors` to hide failures.
- Use the shared Prisma client from `src/lib/db.ts`; do not instantiate ad-hoc
  database clients in request handlers.
- Validate changes in this order when applicable:

  ```sh
  npm run db:validate
  npm run db:generate
  npm run db:migrate
  npx tsc --noEmit
  npm run lint
  npm run build
  ```

- For database changes, test both read and write paths against PostgreSQL and
  verify that temporary test rows are removed. Compare important seed counts
  and check foreign-key/relation integrity.
- For UI/runtime changes, verify rendered pages and API responses in the local
  browser. Report any pre-existing lint or utility-script failures separately;
  do not claim full validation when a relevant check is missing.

## Serving

- Build artifacts must contain the app and migration history, never a database
  file or environment file. Startup must fail clearly when `DATABASE_URL` is
  missing, is not PostgreSQL, or does not target loopback.
- If the local UI server returns an error, becomes unresponsive, or cannot
  serve the requested page, restart it automatically and continue validation.
  Confirm the intended project port and preserve unrelated user-owned processes.
- Apply migrations before serving traffic. Seed only the explicitly disposable
  local database.
- Serve the project on port `3012` by default; keep `PORT` configurable for
  local environments and keep proxy/health-check targets aligned.

## Account information architecture

- Keep authenticated account capabilities under `/me` as context-aware tabs
  with clean canonical paths: `/me/activity`, `/me/dashboard`, and
  `/me/tools/{budget|tracker}`. Render them inside the shared website
  header/footer shell.
- Keep country navigation intentionally small: Trends, Marketplace, Community,
  and Activity. Marketplace sections use `/[country]/marketplace/{products|services|offers}`;
  Community uses direct `/[country]/community/{provider-type|people|provider-slug}`
  paths; Trends uses `/[country]/trends/{overview|changes}`.
- Support and feedback remain shared, guest-capable entry points and open as
  site modals where a modal host is mounted; do not embed them inside `/me`.
- Do not preserve retired `/dash`, `/tools`, `/feedback`, `/me`, country-level
  `/products`, `/providers`, `/market`, `/trends`, or query-string tab pages as
  redirect compatibility shells. Update internal links and workflows to
  canonical destinations instead.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
