# Benchmarks

Vibe benchmarks are reproducible workload reports, not universal performance
claims. The default runner (`benchmarks/run.js`) measures Vibe only over real
localhost HTTP connections; peer-framework comparisons should use equivalent
route definitions, runtime versions, response bodies, and server settings, then
publish the same environment and dependency metadata.

## Requirements

- Node `22.23.1` (see `.nvmrc`; Vibe itself supports `>=18`)
- A quiet machine with no competing benchmark workload
- Localhost networking available

## Run

```bash
npm run benchmark
```

Each scenario runs a warm-up pass (default `250` requests), then records `5`
samples of `1,000` requests at concurrency `25` against a 55-route Vibe app
(so routes exceeding the `40`-route threshold exercise the `RouteTrie` matcher).
Override parameters only when reporting the changed values:

```bash
VIBE_BENCH_REQUESTS=5000 VIBE_BENCH_SAMPLES=7 VIBE_BENCH_CONCURRENCY=50 npm run benchmark
```

Write a machine-readable JSON report outside source control:

```bash
npm run benchmark -- --json benchmarks/results/local.json
```

## Scenarios

The repeatable HTTP runner (`benchmarks/run.js`) covers:

- `static GET` (`GET /` -> `200`, static fast-path text response)
- `dynamic route GET` (`GET /users/123` -> `200`, parameterized JSON response)
- `JSON POST` (`POST /echo` -> `200`, JSON body parsing + JSON response)
- `route middleware GET` (`GET /middleware` -> `200`, per-route interceptor)
- `404 GET` (`GET /missing` -> `404`, unmatched route path)
- `error route GET` (`GET /error` -> `500`, default error handler path)
- `55-route table GET` (`GET /catalog/49/item` -> `200`, trie-backed multi-route lookup)
- `multi-route mixed` (mixed rotation across static, dynamic param, JSON POST, middleware, catalog trie routes, 404, and 500 error routes)

## Recorded Report Metadata

Every console and `--json` report records:

- Timestamp (`generatedAt`)
- Exact command (`command`, plus `invokedArgs` in JSON)
- Git revision (`gitRevision`) and dirty working-tree flag (`gitDirty`)
- Framework package name and version (`framework`)
- Runtime dependency and devDependency versions (declared and installed in `node_modules`)
- Node and V8 versions (`runtime`)
- Operating system, platform, architecture, CPU model/core count, and total memory (`system`)
- Workload configuration (`requests`, `warmupRequests`, `samples`, `concurrency`, `routeCount`)
- Per-scenario sample count, request count, error count, median RPS, and median `p50`/`p95`/`p99` latency (in milliseconds)

## Synthetic Microbenchmarks

Do **not** treat synthetic microbenchmarks as equivalent to end-to-end HTTP
application benchmarks:

- `tests/benchmark.js` — **[Synthetic Microbenchmark]** Isolates in-memory
  `RouteTrie.match()` vs linear regex matching across generated route tables
  without HTTP, socket, or body-parsing overhead.

## Regression Policy

Do not compare a report from a different machine, Node version, or workload as
though it were directly equivalent. Benchmarks are kept separate from `npm test`
CI; review sustained median regressions manually rather than gating ordinary
CI on noisy single-run timing results.
