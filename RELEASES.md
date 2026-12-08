# Vibe Framework Releases

## v4.3.2 (v4.x Production Preview)

**Bug Fixes & Developer Experience**

- **[Fix] `app.listen()` Auto-Waits for `app.register()`:** `app.listen()` now awaits all pending top-level and nested `app.register()` plugin promises before building the request listener (`useTrieMatching`, `interceptors`, `decorators`) and binding the port—so `await` before `app.register()` is optional. Rejected un-awaited plugins emit `"error"` on the returned `http.Server` instead of starting with missing routes.
- **[Fix] Deterministic Multipart Cleanup:** `parseMultipart()` now awaits active `WriteStream` `"close"` and `fs.unlink()` completion before rejecting on size-limit or stream errors, eliminating open/unlink races under load.
- **[Tests & Docs] Boilerplate & Plugin Coverage:** Updated [docs/plugins.md](./docs/plugins.md), refreshed `dist/vibe.cjs`, and added HTTP integration coverage for un-awaited async/nested plugins, `cors()`, `rateLimit()`, `setErrorHandler()`, and `async` route handlers.

---

## v4.3.1 (v4.x Production Preview)

> **Maturity:** `v4.x production preview` — Core routing, parsing, plugin scoping,
> graceful shutdown, TypeScript declarations, and HTTP integration tests are in
> place for early-adopter evaluation. Vibe keeps the `production preview` label
> until it accumulates sustained external production feedback.

### Highlights & Correctness Hardening

- **Dual ESM + CommonJS Bundle Refresh:** Rebuilt `dist/vibe.cjs` (`esbuild`) so both `import vibe from "vibe-gx"` and `require("vibe-gx")` receive all `4.3.1` hardening fixes alongside updated TypeScript definitions (`vibe.d.ts`).
- **Routing Parity & Precedence:**
  - Escaped regex-significant characters in literal route segments (`PathToRegex`), so paths like `/v1.0` match literally under the linear matcher.
  - Aligned wildcard parameter naming (`wildcard`) and dynamic route specificity/precedence (static > parameter > wildcard, most recently registered equivalent dynamic route wins) across both linear and `RouteTrie` matchers.
  - Duplicate `listen()` calls no longer register duplicate static-folder routes or mutate the route table on invalid `listen()` arguments.
- **Scoped Async Plugins:** `app.register()` now isolates prefix context per registration scope so async plugins with `await` retain their prefix without leaking into concurrent registrations, and rejected plugins do not corrupt subsequent route registrations.
- **Deterministic Body Parsing & Upload Cleanup:**
  - `maxJsonSize` is measured in UTF-8 bytes and returns deterministic `413 Payload Too Large` (or `400 Bad Request` on malformed JSON) without leaving hanging requests.
  - Multipart uploads reject disallowed MIME types (`415`) before writing files, clean up partial files on oversized (`413`) or failed uploads, and block destination paths that escape the configured public folder (`400`).
- **Lifecycle & Shutdown Ownership:**
  - Removed module-level `uncaughtException` / `unhandledRejection` hijacking and hidden `process.exit()` calls from framework code.
  - Added idempotent graceful shutdown (`gracefulShutdown` config, default `true`) via `utils/core/lifecycle.js` that cleans up signal listeners when servers close.
  - `app.listen()` returns the underlying `http.Server` instance so callers and tests can bind port `0`, inspect errors, and `close()` deterministically.

### Authoritative Tests & Public Contract Alignment

- Added `node --test` unit and real localhost HTTP integration suites (`npm test`, `npm run test:unit`, `npm run test:integration`, `npm run test:all`) using ephemeral port `0` via `tests/helpers/server.js`.
- Reconciled `vibe.d.ts` and `docs/` with runtime behavior (including lazy incrementing numeric `req.id` by default, `maxJsonSize`, `gracefulShutdown`, `busboy` dependency disclosure, and `app.logRoutes()` return value).

### Reproducible Benchmarks & Scoped Claims

- Replaced unpinned single-run default benchmark script with `benchmarks/run.js` (`npm run benchmark`), featuring warm-up passes, multiple samples, median RPS, `p50`/`p95`/`p99` latencies, error counts, and full environment/dependency/git metadata in console and `--json` reports.
- Added scenarios for static `GET`, dynamic params, `JSON POST`, route middleware, `404`, `500` error route, 55-route trie table, and mixed multi-route workloads.
- Labeled `tests/benchmark.js` as a synthetic in-memory microbenchmark and removed the legacy unpinned comparison and standalone test scripts from `tests/`.
- Updated `README.md` to reference specific benchmark scenarios rather than universal superiority claims.

### Compatibility & Known Limitations

- **Node.js:** Requires `Node >= 18` (`package.json` `engines`); benchmarked and tested on `Node 22.23.1` (`.nvmrc`).
- **Operating Systems:** Tested on Linux; pure Node/JS runtime with `busboy` (`^1.6.0`) for multipart parsing.
- **Semver Policy (v4.x Preview):** Public API breaking changes are avoided within `v4.x` unless documented in release notes; pre-1.0-style stabilization fixes may tighten invalid-input error paths.
- **Known Limitations / Caveats:**
  - `HEAD` requests do not automatically fall back to `GET` handlers unless a `HEAD` route is registered.
  - Proxy IP resolution reads `x-forwarded-for` / `x-real-ip` directly without a trusted-proxy allowlist; ensure your edge proxy strips spoofed headers.
  - `vibe.d.ts` should be validated with `tsc --noEmit` in CI/consumer projects (verified with `tsc` + `@types/node`; see [Release Checklist](./docs/release-checklist.md)).

### Earlier v4.2.x–v4.3.0 Milestones

- **v4.3.0:** Added dual ESM + CommonJS (`dist/vibe.cjs`) package support via `esbuild`.
- **v4.2.2–v4.2.3:** Exposed the `http.Server` instance from `app.listen()`.
- **v4.2.1:** Optimized memory allocations, lazy request getters, and route matching.
- **v4.2.0:** Added built-in cookie parsing (`req.cookies`) and cookie helpers (`res.setCookie()`, `res.clearCookie()`), plus logger API consistency fixes.

---

## v4.1.3

**Bug Fixes & Breaking Changes**

- **[Fix] Plugin Prefix Isolation:** `app.register()` with a `prefix` option no longer bleeds its prefix into subsequent un-awaited `register()` calls. The prefix is now restored synchronously after invoking the plugin function, so registration order no longer affects route paths.
- **[Fix] `req.ip` on Sync Fast Path:** `req.ip` is now resolved at the top of every request — including the sync GET fast path — so all handlers always have access to the real client IP.
- **[Fix] Process Listener Leak:** `uncaughtException` and `unhandledRejection` listeners are now registered only once via a module-level guard, preventing accumulation when `vibe()` is called multiple times (e.g. in tests).
- **[Removed] `autoRestart` config option:** Removed `{ autoRestart: true }` from `vibe()` config. It spawned a hidden cluster manager inside the process, doubling memory usage and conflicting with external process managers like PM2. Use PM2 or a similar tool for crash recovery in production. The `clusterize` export remains available for manual multi-core scaling.

**Features**

- **[New] Built-in CORS:** Added `cors()` — a zero-dependency CORS interceptor. Handles OPTIONS preflight automatically, supports wildcard, single/multiple origins, and dynamic origin functions. Options: `origin`, `methods`, `allowedHeaders`, `exposedHeaders`, `credentials`, `maxAge`.
- **[New] Built-in Rate Limiter:** Added `rateLimit()` — a zero-dependency sliding window rate limiter. Works as a global plugin or per-route interceptor. Keys by `req.ip` by default (proxy-aware), supports custom `keyBy`, `skip`, `message`, and `statusCode` options. Sets `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` headers automatically.
- **[Perf] Lazy `req.id` and `req.log`:** UUID generation and child logger creation are now deferred until first access. Routes that never touch `req.id` or `req.log` pay zero cost.
- **[Perf] Trie threshold lowered to 40:** Route matching switches to O(log n) trie matching earlier, benefiting apps with 40+ routes sooner.
- **[Improvement] Proxy-aware `req.ip`:** `req.ip` now checks `x-forwarded-for` and `x-real-ip` headers before falling back to `socket.remoteAddress`, so the real client IP is always correct behind Nginx or any reverse proxy.

## v4.1.2

**Features & Enhancements**

- **Logging Subsystem:** Color terminal output activated by default in development. Added support for native file streaming using `logFile` and unified `dest` routing.
- **Request Tracing:** Vibe HTTP lifecycle requests now include exact URI `url`, HTTP `method`, and requesting `sender` IP coordinates.
- **Auto-Crash Recovery:** Introduced `{ autoRestart: true }` in core Vibe configuration. This spins up a supervised abstraction layer on top of native `clusterize` methods. Uncaught exceptions gracefully cycle the process instead of destroying the runtime.
- **Documentation & Types:** `vibe.d.ts` expanded to cover new configurations.

## v4.1.1

- Fastify parity release introducing internal logger decorators and `req.log`.
- Refactored internal architecture for static paths against O(n) linear matching versus O(log n) `RouteTrie` arrays depending on scale threshold.

## v4.0.0

- Core rewrite focusing on zero-dependency footprint.
- Introduction of compiled schema serialization yielding 3x faster response times over native `JSON.stringify()`.
- Built-in LRU Cache and native cluster modules.
