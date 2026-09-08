# PriceLens importer runtime

This directory is the independently installed importer deployment. It owns
provider HTTP/browser harvesting, catalog and price persistence, change-only
proof processing, retries, leases, and worker registration. The central
Next.js application only creates queue rows, approves/merges inventory, and
reads status.

## Direct installation

Install Node 20+, PostgreSQL client access, and Chromium on the worker host:

```powershell
cd imports
npm ci
npm run db:generate
$env:DATABASE_URL = "postgresql://...@127.0.0.1:55432/pricelens"
$env:IMPORT_WORKER_ID = "bd-worker-01"
$env:IMPORT_WORKER_CONCURRENCY = "1"
$env:IMPORT_WORKER_CAPABILITIES = "CATALOG_DISCOVERY,PRICE_REFRESH"
npm start
```

The default is one sequential worker. Run multiple installations only when
the central worker registry assigns distinct shops or queue capabilities.
`IMPORT_WORKER_CAPABILITIES` may contain any subset of `CATALOG_DISCOVERY`,
`PRICE_REFRESH`, `PREVIEW`, `IMAGE_AUDIT`, `ARTICLE_HARVEST`, `FX_REFRESH`, and
`PARTNER_PRICE_PUSH`; unsupported values fail startup instead of silently
claiming the wrong work.
`IMPORT_ALLOW_REMOTE_DATABASE=true` is required for a non-loopback database;
an SSH tunnel to a local port is preferred. Never place credentials in logs.

Importer definitions may configure a public JSON endpoint under `config.api`
with `url`, `method`, safe non-secret `headers`, an optional JSON `body`,
`itemsPath`, `fields`, and cursor paths. The shared handler always tries this
bounded API path before HTML/browser catalog discovery. Setting `session: true`
and `bootstrapUrl` lets Playwright establish a normal provider session once;
the worker then reuses that context's cookies for the smaller API call. Session
state is written only below `IMPORT_SESSION_DIR` (default `.sessions`), is
git-ignored, and is never sent to the central database, dashboard, logs, Drive,
or Archive.org. Authorization, Cookie, Host, and forwarding headers are
rejected from database definitions. CAPTCHA is reported for operator action,
never bypassed.

Example database-owned API configuration:

```json
{
  "hosts": ["shop.example", "api.shop.example"],
  "discovery": "category",
  "discoveryUrl": "https://shop.example/grocery",
  "api": {
    "url": "https://api.shop.example/v1/products?offset={offset}&limit={limit}",
    "method": "GET",
    "session": true,
    "bootstrapUrl": "https://shop.example/grocery",
    "itemsPath": "data.products",
    "fields": {
      "name": ["name", "title"],
      "price": ["salePrice", "price.amount"],
      "inStock": ["available", "inventory.inStock"],
      "url": "url",
      "image": "image.url",
      "unit": "unit",
      "brand": "brand.name",
      "sku": "sku",
      "barcode": "gtin",
      "category": "category.name"
    },
    "nextCursorPath": "data.nextCursor"
  }
}
```

The optional operational dashboard is separate from harvesting:

```powershell
$env:IMPORT_DASHBOARD_PORT = "3013"
$env:IMPORT_DASHBOARD_HOST = "127.0.0.1"
$env:IMPORT_DASHBOARD_USER = "admin"
$env:IMPORT_DASHBOARD_PASSWORD = "use-a-long-secret"
npm run dashboard
```

The dashboard binds to loopback by default. Its Basic Auth is not transport
encryption: expose it only through an HTTPS reverse proxy or a private
VPN/SSH tunnel. Binding to another interface requires a password of at least
20 characters; never publish the raw HTTP port to the internet.

It shows this worker's heartbeat and queue state and can enqueue bounded
operations. Product approval, product merge, category decisions, and public
Activity remain central-admin workflows.

Screenshots are written to `IMPORT_PROOF_DIR` on the worker only. The central
database stores hashes, change metadata, and the preferred Archive.org URL;
the importer never captures proof for an initial or unchanged observation.

Optional Google Drive mirroring keeps a worker-local screenshot reachable from
the central Activity page when Archive.org cannot capture the changed page.
Configure only on workers, never in the web process:

```powershell
$env:GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON = '@C:\secrets\pricelens-drive.json'
$env:GOOGLE_DRIVE_FOLDER_ID = 'drive-folder-id'
$env:GOOGLE_DRIVE_PUBLIC_PROOFS = 'true'
```

The service account needs Drive API access to the target folder. Drive is a
fallback mirror, not the primary proof: Archive.org is attempted first, and
the database stores the Drive file ID/link, upload time, and any error.
Exchange rates use the same worker boundary. A scheduled `FX_REFRESH` job
stores a daily USD snapshot in `ExchangeRateSnapshot`; cross-country pages may
show an explicitly approximate conversion only while that snapshot is fresh.
Native country prices are never converted or overwritten.

## One-time Wayback history backfill

Existing captures can seed historical observations for already-approved
listings. The command is dry-run by default and checks the archived page for a
matching product identity and parsable price before it can write anything:

```powershell
npm run archive:backfill -- --shop=chaldal --from=2020 --to=202609 --limit=100 --captures=40
npm run archive:backfill -- --shop=chaldal --from=2020 --to=202609 --limit=100 --captures=40 --apply
```

Run one shop at a time. It queries the public CDX index, collapses duplicate
captures, follows CDX resumption keys in bounded 100-capture pages, waits
between replay requests, retries transient rate-limit/server failures, and
resumes safely by skipping an existing
listing/day record. `--captures` is the total per-listing ceiling (up to
10,000), not a CDX page size. Use the full oldest-to-newest date range; the
script orders captures chronologically and selects the latest verified replay
per UTC day because `PriceRecord` is daily.

Only active, approved products/listings are eligible. The canonical listing
URL is preferred; an active source explicitly marked primary is used for shops
whose price lives on a shared list page or API endpoint. Source-level field-map
overrides are honored. Imported observations use source `ARCHIVE` and never
update a listing's current `lastSeenAt` or stock flag. Product name and unit
must match and the price must parse before a capture is accepted.

Out-of-stock observations are retained as raw history, but never create a
price-change claim. An in-stock price change creates its `PriceChangeLog` in
the same transaction, with the Wayback replay URL owned by that change row so
Activity can link to the proof. Dry-run writes nothing and reports predicted
changes; `--apply` is required for any database write. Re-running the same
range is idempotent at the listing/day boundary.
