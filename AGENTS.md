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
- Apply migrations before serving traffic. Seed only the explicitly disposable
  local database.
- Serve the project on port `3012` by default; keep `PORT` configurable for
  local environments and keep proxy/health-check targets aligned.
