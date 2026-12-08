# v4.x Production-Preview Package & Release Checklist

Use this checklist before tagging or publishing a `v4.x` production-preview
release of `vibe-gx`.

## 1. Clean Install & Dependencies

- [ ] Verify Node version matches `.nvmrc` (`22.23.1`) or test across supported `engines.node` (`>=18`).
- [ ] Run a clean install (`npm ci`) and verify `package.json` `dependencies` (`busboy`) and `devDependencies` (`esbuild`) match `package-lock.json`.
- [ ] Confirm `README.md` and `docs/index.md` accurately disclose `busboy` as a runtime dependency (no blanket "zero dependencies" claims).

## 2. Build & Dual-Module Verification

- [ ] Rebuild the CommonJS bundle:
  ```bash
  npm run build
  ```
- [ ] Confirm `dist/vibe.cjs` is up to date with `vibe.js` and `utils/`.
- [ ] Verify both ESM and CommonJS entrypoints resolve and run:
  ```bash
  node -e 'import("./vibe.js").then(m => { if (typeof m.default !== "function") process.exit(1); })'
  node -e 'const vibe = require("./dist/vibe.cjs").default; if (typeof vibe !== "function") process.exit(1);'
  ```

## 3. Unit & Integration Test Suites

- [ ] Run unit and HTTP integration suites:
  ```bash
  npm test
  ```
- [ ] Run full suite including scalability module checks:
  ```bash
  npm run test:all
  ```
- [ ] Verify all tests use ephemeral ports (`0`), fail on listen errors, and exit cleanly without dangling handles or timers.

## 4. TypeScript Declaration Check

- [ ] Validate `vibe.d.ts` against a fresh TypeScript consumer fixture (`tsc --noEmit`) covering `vibe()`, routes, interceptors, `register()`, `listen()`, `req.id`, `req.cookies`, `maxJsonSize`, and `gracefulShutdown`.

## 5. Package Contents & Tarball Smoke Test

- [ ] Inspect tarball contents before publishing:
  ```bash
  npm pack --dry-run
  ```
- [ ] Confirm `files` in `package.json` includes only `vibe.js`, `vibe.d.ts`, `utils/`, and `dist/` (plus standard `package.json`, `README.md`, `LICENCE`) and excludes tests, benchmark outputs, and local uploads.
- [ ] Pack a tarball (`npm pack`) and install it into a fresh consumer directory to verify `import vibe from "vibe-gx"` and `require("vibe-gx")` work outside the repository.

## 6. Documentation, Claims & Release Artifacts

- [ ] Confirm all relative links in `README.md`, `RELEASES.md`, and `docs/*.md` resolve to existing files.
- [ ] Confirm `README.md` benchmark language points to specific benchmark scenarios (`docs/benchmarks.md`) rather than universal superiority claims.
- [ ] Confirm `RELEASES.md` documents the release version, `v4.x production preview` maturity label, compatibility statement, fixes, breaking changes, and known limitations.
- [ ] Generate and archive a tagged benchmark report outside source control:
  ```bash
  npm run benchmark -- --json benchmarks/results/v4.3.2.json
  ```
- [ ] Create and push the matching git tag (`git tag -a v4.3.2 -m "v4.3.2"`).

