# Vibe

**A lightweight Node.js web framework optimized for low-overhead HTTP APIs (v4.x production preview).**

![License](https://img.shields.io/badge/license-MIT-green)

Vibe pairs an `O(1)` static-route fast path and a `RouteTrie` dynamic matcher
(enabled above 40 routes) with route/global interceptors, JSON and multipart
body parsing (`busboy`), response caching, rate limiting, structured logging,
and clustering utilities.

> **Status: v4.x Production Preview**
> Vibe `4.3.2` is a production-preview release for early-adopter evaluation.
> Core routing, parsing, plugin prefix isolation, and shutdown behavior are
> backed by unit and HTTP integration tests; see
> [Release Notes](./RELEASES.md) and the
> [Package & Release Checklist](./docs/release-checklist.md) for compatibility
> and known limitations.

---

## Performance & Benchmarks

Rather than making universal "fastest framework" claims, Vibe documents
reproducible, single-process HTTP benchmarks (`benchmarks/run.js`) across specific
workloads:

- **Static `GET` fast path:** `O(1)` `Map` lookup and pre-serialized responses
  for parameterless `GET` routes without middleware
- **Dynamic & multi-route tables:** `O(log n)` `RouteTrie` matching once a
  server exceeds `40` routes (`55-route table GET` and `multi-route mixed`
  scenarios)
- **API request paths:** `JSON POST` parsing, route-level middleware
  (`intercept`), `404` handling, and error-path handling (`500`)

Run the repeatable benchmark suite locally (requires Node `>=18`, tested on
Node `22.23.1` per `.nvmrc`):

```bash
npm run benchmark
```

Every report records Node/V8 versions, OS, CPU, memory, command, declared and
installed dependency versions, git revision, warm-up count, multi-sample median
throughput, and `p50`/`p95`/`p99` latencies. See
[Benchmark methodology](./docs/benchmarks.md) for full details and why
synthetic microbenchmarks (`tests/benchmark.js`) are labeled separately.

---

## Quick Start

```bash
npm install vibe-gx
```

```js
// ESM (default)
import vibe from "vibe-gx";

const app = vibe();
app.get("/", () => ({ message: "Hello from Vibe!" }));
app.listen(3000);
```

CommonJS (`require("vibe-gx")`) is also supported via the bundled `dist/vibe.cjs`
export.

---

## Compatibility & Dependencies

- **Node.js:** `>=18` (tested and pinned for benchmarks on `22.23.1`)
- **Runtime dependency:** `busboy` (`^1.6.0`) for `multipart/form-data` uploads
- **Module formats:** Native ESM (`vibe.js`), CommonJS bundle (`dist/vibe.cjs`),
  and TypeScript declarations (`vibe.d.ts`)

---

## Complete Documentation

- [Documentation Index](./docs/index.md)
- [Getting Started](./docs/getting-started.md)
- [Benchmarks](./docs/benchmarks.md)
- [Release Notes](./RELEASES.md)
- [Release Checklist](./docs/release-checklist.md)
- Online docs: **[genesix.hkai.site/vibegx](https://genesix.hkai.site/vibegx)**

---

## License

Part of the **GeNeSix** brand. Created by **NA**.

MIT License.
