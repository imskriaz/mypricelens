# MyPriceLens

MyPriceLens is a market-intelligence and marketplace application for comparing
provider snapshots, community reports, price history, and market trends while
connecting people with products, services, and providers across countries.

## Stack

- Next.js 16, React 19, TypeScript, Tailwind CSS
- Prisma 6 with PostgreSQL (the only supported runtime database)
- Passwordless email-code authentication and an installable PWA
- Default local/standalone serving port: `3012`

## Local setup

1. Install Node.js 20+ and PostgreSQL 16+.
   Node.js with npm is the supported runtime and package manager.
2. For the disposable local PostgreSQL cluster used in this workspace, keep
   `.env.local` set to:

   ```text
   DATABASE_URL=postgresql://postgres@127.0.0.1:55432/mypricelens_local?sslmode=disable
   PORT=3012
   ```

   `.env.local` is ignored and is the only database environment file used by
   the project. Create it from the local template if needed:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   Remote database hosts are rejected. `PORT=3012` is documented in the
   template and can be overridden. Initialize or restart the disposable
   workspace database with:

   ```powershell
   npm run db:local:init   # first use only; also starts the cluster
   npm run db:local:start  # later sessions
   npm run db:local:status
   ```
3. Install dependencies and prepare Prisma:

   ```sh
   npm install
   npm run db:generate
   npm run db:validate
   npm run db:migrate
   ```

4. Start the app at [http://localhost:3012](http://localhost:3012):

   ```sh
   npm run dev
   ```

`AUTH_CODE_SECRET` is required to HMAC one-time sign-in codes at rest. Keep it
stable across every web and worker process and never reuse the SMTP password.

`npm run db:seed` loads deterministic seed data and is destructive. Use it
only with a new or explicitly disposable database—never with production data.

### Local administrator account

Set `DEV_SEED_PASSWORD` in the ignored `.env.local` file before running the
seed. The seed hashes that value and enables password sign-in for the single
local administrator:

| Email | Password | Roles |
| --- | --- | --- |
| `info@mypricelens.com` | value of `DEV_SEED_PASSWORD` | Super admin |

The seed hashes the password and does not print it. The real-data baseline does
not create demo products, prices, reports, or customer accounts; provider data
must enter through the reviewed real importer and user flows.

## Database workflow

Schema changes belong in `prisma/schema.prisma` and a committed directory under
`prisma/migrations`. Create a migration with `npm run db:migrate:dev`; apply
one with `npm run db:migrate`. `prisma db push`, SQLite, local `.db` files, and
file-URL fallbacks are intentionally unsupported.

## Production-style local run

```sh
npm run db:validate
npm run db:generate
npm run db:migrate
npm run build
npm start
```

Startup requires a loopback `postgresql://` or `postgres://` `DATABASE_URL` and
defaults to port `3012` when `PORT` is not supplied. The standalone build
contains the application, never a database file or an `.env` file. `npm start`
loads the ignored `.env.local` and applies committed PostgreSQL migrations before
starting the server. Migration failure prevents traffic from being served. The
package includes the schema and migration history; the startup wrapper uses the
installed project Prisma CLI.

### Scheduled provider synchronization

Provider imports are isolated from the web control plane. The Next.js server
only adds durable `ImportJob` rows and displays queue/run state. Start the
separately deployable worker with `npm run worker:imports`; it claims jobs and
owns fetching, parsing, matching, price persistence, change-only proof capture,
heartbeats, and retry outcomes. A worker on another computer can reach the
project-owned loopback PostgreSQL through a secure SSH tunnel, so its local
`DATABASE_URL` remains loopback and database credentials never cross the web
API. Run at least one worker whenever schedules or manual imports are enabled.
Workers are installed directly with Node on their own hosts; Docker is not required.

Each worker can be assigned one or more shops by the central registry, and
multiple workers can run in parallel without provider code in the web process.

On a remote machine, supervise the SSH tunnel as a service before starting the
worker. The web cache has a maximum 30-second TTL, so cross-machine writes
become visible without relying on process-local invalidation. See
[imports/README.md](imports/README.md) for worker credentials, Google Drive
proof mirroring, and the FX snapshot policy.

The standalone server can run the scheduler itself. Set
`INTERNAL_SCHEDULER_ENABLED=true` and optionally
`INTERNAL_SCHEDULER_INTERVAL_MINUTES=5`. It creates a process-local secret and
checks the protected `/api/cron/sync` endpoint at that interval; only configured
live shops run when their own interval is due. Set the internal scheduler to
`false` and configure a long random `CRON_SECRET` when an external hosting
scheduler invokes the endpoint with `x-cron-secret` or a
Bearer token. Concurrent calls in one server process are rejected.

## Cloudflare Tunnel

The tunnel/public hostname must route to the complete Next.js site, not an
API-only process:

```yaml
ingress:
  - hostname: mypricelens.com
    service: http://127.0.0.1:3012
  - service: http_status:404
```

After starting the app with `npm start`, verify the local origin first:
`curl http://127.0.0.1:3012/`. A JSON response such as `Route GET:/ not found`
is a Fastify/API origin and indicates that the tunnel is pointed at the wrong
service or port.

Only one site should own port `3012`. If the check returns that Fastify JSON,
find the process currently bound to the port, stop or move that unrelated
service, then start MyPriceLens and recheck the HTML response before restarting
the tunnel.

## Validation

Run the project checks in this order:

```sh
npm run db:validate
npm run db:generate
npm run db:migrate
npx tsc --noEmit
npm run lint
npm run build
```

The PostgreSQL runtime contract is enforced by the schema and loopback runtime
guards. UI and API smoke checks should
exercise a country home page, product search/detail, authentication write path,
and the admin/community workflows against PostgreSQL.

After building, run `audit:email-otp`, `audit:activity-social`,
`audit:provenance`, and `audit:workflows` serially; their temporary fixtures share
the local database. With `npm start` running, follow with `audit:mobile-api` and
`audit:web`. The build also scans the standalone artifact for environment files,
database files, configured secrets, and missing migrations.

See [INTERACTION_AUDIT.md](INTERACTION_AUDIT.md) for the complete interaction
inventory and current release evidence.

## Repository conventions

Read [AGENTS.md](AGENTS.md) for the non-negotiable project rules, including UI
preservation, clean seed data, source separation, secret handling, and
serving requirements. Operational database details are in
[DATABASE.md](DATABASE.md).
