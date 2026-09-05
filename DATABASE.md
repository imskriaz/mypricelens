# PostgreSQL operations

PriceLens supports PostgreSQL only. SQLite files are not packaged or used as a
runtime fallback.

## Configuration

Local development in this workspace uses the ignored `.env.local` override and
the disposable PostgreSQL cluster at
`postgresql://postgres@127.0.0.1:55432/mypricelens_local?sslmode=disable`.
Use `npm run db:local:init` once, then `npm run db:local:start` after a reboot.
`npm run db:local:status` and `npm run db:local:stop` inspect and stop only this
project-owned cluster. It listens on loopback only and is ignored by Git.
Remote databases are intentionally unsupported. The app and Prisma tooling
reject non-loopback database hosts so an old environment variable cannot switch
the runtime away from the project-owned cluster. The default local and
standalone serving port is `3012` (override with `PORT`).

## Schema workflow

```sh
npm run db:generate
npm run db:validate
npm run db:migrate
```

Create schema changes locally with `npm run db:migrate:dev`. Commit both the
schema and generated files under `prisma/migrations`. Deployments run
`db:migrate` (`prisma migrate deploy`); they never use `db push`.

`npm run db:seed` is destructive seeded development data initialization: it clears application
tables before loading the deterministic PriceLens data set. Run it only against
a new or explicitly disposable database, never an existing production database.

The schema includes relation and feed/filter indexes for the primary catalog,
price-history, sync, notification, moderation, and account query paths.
