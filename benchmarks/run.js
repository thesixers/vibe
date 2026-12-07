import { execFileSync } from "node:child_process";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import vibe from "../vibe.js";

const requests = positiveInt("VIBE_BENCH_REQUESTS", 1_000);
const warmupRequests = positiveInt("VIBE_BENCH_WARMUP", 250);
const samples = positiveInt("VIBE_BENCH_SAMPLES", 5);
const concurrency = positiveInt("VIBE_BENCH_CONCURRENCY", 25);
const jsonOutput = process.argv.indexOf("--json");
const outputPath = jsonOutput >= 0 ? process.argv[jsonOutput + 1] : null;
const repoRoot = new URL("..", import.meta.url);

if (jsonOutput >= 0 && !outputPath) {
  throw new Error("--json requires an output file path");
}

function positiveInt(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function percentile(values, fraction) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function median(values) {
  return percentile(values, 0.5);
}

function gitMetadata() {
  try {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const dirtyOutput = execFileSync("git", ["status", "--porcelain"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return {
      gitRevision: revision,
      gitDirty: dirtyOutput.length > 0,
    };
  } catch {
    return {
      gitRevision: "unavailable",
      gitDirty: null,
    };
  }
}

function resolveDependencyVersions(deps = {}) {
  const resolved = {};
  for (const [name, declared] of Object.entries(deps)) {
    let installed = "not-installed";
    try {
      const depPkgPath = new URL(`../node_modules/${name}/package.json`, import.meta.url);
      const depPkg = JSON.parse(fs.readFileSync(depPkgPath, "utf8"));
      installed = depPkg.version ?? "unknown";
    } catch {
      installed = "not-installed";
    }
    resolved[name] = { declared, installed };
  }
  return resolved;
}

function formatCommand() {
  const envOverrides = [
    "VIBE_BENCH_REQUESTS",
    "VIBE_BENCH_WARMUP",
    "VIBE_BENCH_SAMPLES",
    "VIBE_BENCH_CONCURRENCY",
  ]
    .filter((key) => process.env[key] !== undefined)
    .map((key) => `${key}=${process.env[key]}`);

  const cliArgs = process.argv.slice(2);
  const baseCommand = cliArgs.length > 0
    ? `npm run benchmark -- ${cliArgs.join(" ")}`
    : "npm run benchmark";

  return envOverrides.length > 0
    ? `${envOverrides.join(" ")} ${baseCommand}`
    : baseCommand;
}

function createBenchmarkApp() {
  const app = vibe({ logger: false, gracefulShutdown: false });
  app.get("/", "Hello Vibe");
  app.get("/users/:id", (req) => ({ id: req.params.id, active: true }));
  app.post("/echo", (req) => ({ received: req.body }));
  app.get(
    "/middleware",
    { intercept: (req) => { req.benchmark = true; } },
    (req) => ({ middleware: req.benchmark }),
  );
  app.get("/error", () => {
    throw new Error("Simulated benchmark error");
  });

  // Register enough routes to exercise trie matching in a realistic route table (>40 routes).
  const catalogRouteCount = 50;
  for (let index = 0; index < catalogRouteCount; index++) {
    app.get(`/catalog/${index}/:id`, (req) => ({ catalog: index, id: req.params.id }));
  }

  return { app, routeCount: 5 + catalogRouteCount };
}

function startServer(app) {
  const server = app.listen(0, "127.0.0.1");
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve(server);
    };
    server.once("error", onError);
    server.once("listening", onListening);
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function request(agent, port, target) {
  return new Promise((resolve) => {
    const startedAt = process.hrtime.bigint();
    const req = http.request({
      agent,
      host: "127.0.0.1",
      port,
      path: target.path,
      method: target.method,
      headers: target.body
        ? { "content-type": "application/json", "content-length": Buffer.byteLength(target.body) }
        : undefined,
    }, (res) => {
      res.resume();
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          expectedStatus: target.expectedStatus,
          latencyMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
        });
      });
    });
    req.on("error", (error) => {
      resolve({
        error: error.message,
        expectedStatus: target.expectedStatus,
        latencyMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
      });
    });
    req.setTimeout(10_000, () => req.destroy(new Error("request timeout")));
    if (target.body) req.write(target.body);
    req.end();
  });
}

async function runSample(agent, port, scenario, count) {
  const startedAt = process.hrtime.bigint();
  const results = [];
  let issued = 0;

  while (issued < count) {
    const batchSize = Math.min(concurrency, count - issued);
    const batch = await Promise.all(
      Array.from({ length: batchSize }, (_, offset) => {
        const target = scenario.sequence
          ? scenario.sequence[(issued + offset) % scenario.sequence.length]
          : scenario;
        return request(agent, port, target);
      }),
    );
    results.push(...batch);
    issued += batchSize;
  }

  const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  const latencies = results.map(({ latencyMs }) => latencyMs);
  const errors = results.filter(
    (result) => result.error || result.status !== result.expectedStatus,
  ).length;
  return {
    requestCount: count,
    errors,
    throughputRps: (count / elapsedMs) * 1_000,
    latencyMs: {
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      p99: percentile(latencies, 0.99),
    },
  };
}

function summarize(name, samplesList) {
  return {
    name,
    sampleCount: samplesList.length,
    requestCount: samplesList.reduce((total, sample) => total + sample.requestCount, 0),
    errors: samplesList.reduce((total, sample) => total + sample.errors, 0),
    medianThroughputRps: median(samplesList.map((sample) => sample.throughputRps)),
    medianLatencyMs: {
      p50: median(samplesList.map((sample) => sample.latencyMs.p50)),
      p95: median(samplesList.map((sample) => sample.latencyMs.p95)),
      p99: median(samplesList.map((sample) => sample.latencyMs.p99)),
    },
    samples: samplesList,
  };
}

function metadata(routeCount) {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const { gitRevision, gitDirty } = gitMetadata();
  const dependencies = resolveDependencyVersions(pkg.dependencies);
  const devDependencies = resolveDependencyVersions(pkg.devDependencies);

  return {
    generatedAt: new Date().toISOString(),
    command: formatCommand(),
    invokedArgs: process.argv.slice(2),
    gitRevision,
    gitDirty,
    framework: { name: pkg.name, version: pkg.version },
    dependencies,
    devDependencies,
    runtime: { node: process.version, v8: process.versions.v8 },
    system: {
      os: `${os.type()} ${os.release()}`,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? "unknown",
      cpuCores: os.cpus().length,
      memoryBytes: os.totalmem(),
    },
    configuration: { requests, warmupRequests, samples, concurrency, routeCount },
  };
}

function formatDependencies(deps) {
  const entries = Object.entries(deps);
  if (entries.length === 0) return "none";
  return entries
    .map(([name, info]) => `${name}@${info.installed} (declared ${info.declared})`)
    .join(", ");
}

function printReport(report) {
  const { metadata: meta, results } = report;
  const memGiB = (meta.system.memoryBytes / (1024 ** 3)).toFixed(2);
  const dirtyFlag = meta.gitDirty === true ? " (dirty)" : "";

  console.log("\nVibe benchmark report (HTTP workload, single-process localhost)");
  console.log(`Framework:    ${meta.framework.name}@${meta.framework.version}`);
  console.log(`Git revision: ${meta.gitRevision}${dirtyFlag}`);
  console.log(`Timestamp:    ${meta.generatedAt}`);
  console.log(`Command:      ${meta.command}`);
  console.log(`Runtime:      Node ${meta.runtime.node} · V8 ${meta.runtime.v8}`);
  console.log(`System:       ${meta.system.os} (${meta.system.platform}/${meta.system.arch})`);
  console.log(`CPU / RAM:    ${meta.system.cpuModel} (${meta.system.cpuCores} cores) · ${memGiB} GiB`);
  console.log(`Dependencies: ${formatDependencies(meta.dependencies)}`);
  console.log(
    `Workload:     ${meta.configuration.warmupRequests} warm-up + ${meta.configuration.samples} samples × ${meta.configuration.requests} reqs · concurrency ${meta.configuration.concurrency} · ${meta.configuration.routeCount} routes`,
  );
  console.log("\nScenario                  median RPS      p50 ms    p95 ms    p99 ms    errors");
  console.log("--------------------------------------------------------------------------------");
  for (const result of results) {
    const latency = result.medianLatencyMs;
    console.log(
      `${result.name.padEnd(25)} ${result.medianThroughputRps.toFixed(0).padStart(10)} ${latency.p50.toFixed(3).padStart(10)} ${latency.p95.toFixed(3).padStart(9)} ${latency.p99.toFixed(3).padStart(9)} ${String(result.errors).padStart(9)}`,
    );
  }
}

async function main() {
  const { app, routeCount } = createBenchmarkApp();
  const server = await startServer(app);
  const { port } = server.address();
  const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });

  const staticGet = { name: "static GET", method: "GET", path: "/", expectedStatus: 200 };
  const dynamicGet = { name: "dynamic route GET", method: "GET", path: "/users/123", expectedStatus: 200 };
  const jsonPost = { name: "JSON POST", method: "POST", path: "/echo", body: '{"benchmark":true}', expectedStatus: 200 };
  const middlewareGet = { name: "route middleware GET", method: "GET", path: "/middleware", expectedStatus: 200 };
  const notFoundGet = { name: "404 GET", method: "GET", path: "/missing", expectedStatus: 404 };
  const errorGet = { name: "error route GET", method: "GET", path: "/error", expectedStatus: 500 };
  const trieTableGet = { name: `${routeCount}-route table GET`, method: "GET", path: "/catalog/49/item", expectedStatus: 200 };
  const multiRouteMixed = {
    name: "multi-route mixed",
    sequence: [
      staticGet,
      dynamicGet,
      jsonPost,
      middlewareGet,
      { method: "GET", path: "/catalog/12/alpha", expectedStatus: 200 },
      trieTableGet,
      notFoundGet,
      errorGet,
    ],
  };

  const scenarios = [
    staticGet,
    dynamicGet,
    jsonPost,
    middlewareGet,
    notFoundGet,
    errorGet,
    trieTableGet,
    multiRouteMixed,
  ];

  try {
    const results = [];
    for (const scenario of scenarios) {
      await runSample(agent, port, scenario, warmupRequests);
      const scenarioSamples = [];
      for (let index = 0; index < samples; index++) {
        scenarioSamples.push(await runSample(agent, port, scenario, requests));
      }
      results.push(summarize(scenario.name, scenarioSamples));
    }
    const report = { metadata: metadata(routeCount), results };
    printReport(report);

    if (outputPath) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`\nWrote JSON report to ${outputPath}`);
    }
  } finally {
    agent.destroy();
    await closeServer(server);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
