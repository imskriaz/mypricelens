# Neutral stack benchmark

This isolated harness compares one equivalent, read-only marketplace listing
path through four lanes:

1. Prisma ORM plus the native benchmark renderer.
2. Parameterized SQL through Prisma plus the same native renderer.
3. Direct `pg` plus the same native renderer.
4. Direct `pg` plus a cached EJS template.

All lanes use one database connection, the same country/page/cutoff, the same
published provider sources, and byte-for-byte HTML and normalized-data parity
assertions. Each cold sample runs in a fresh process. The report includes cold
readiness, warm p50/p95, CPU per request, and process RSS. Process RSS is not a
substitute for total-system memory.

Run against the project-owned loopback PostgreSQL database:

```powershell
npx tsx scripts/stack-benchmark/run.ts
```

Useful controls are `STACK_BENCHMARK_SAMPLES`, `STACK_BENCHMARK_ITERATIONS`,
`STACK_BENCHMARK_WARMUPS`, `STACK_BENCHMARK_COUNTRY`,
`STACK_BENCHMARK_LIMIT`, `STACK_BENCHMARK_OFFSET`, and
`STACK_BENCHMARK_CUTOFF`. `STACK_BENCHMARK_DATABASE_URL` may point to an
existing disposable benchmark database, but only a loopback PostgreSQL URL is
accepted. The URL is never printed.

The route gate mirrors the plan's 30% resource threshold and guards latency,
but the production rewrite decision deliberately remains `HOLD`. A single
listing path cannot prove parity for home, product detail, a signed-in form,
browser behavior, error rate, total-system resource use, or migration cost. A
catalog below 100 products is also marked inadequate rather than producing a
false stack decision.
