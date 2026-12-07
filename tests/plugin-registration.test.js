import assert from "node:assert/strict";
import test from "node:test";
import vibe from "../vibe.js";

function routePaths(app) {
  const originalLog = console.log;
  console.log = () => {};
  try {
    return app.logRoutes().map(({ path }) => path).sort();
  } finally {
    console.log = originalLog;
  }
}

test("plugin prefixes survive awaits and concurrent registration", async () => {
  const app = vibe({ logger: false });
  let releaseFirst;
  const firstReady = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const first = app.register(
    async (api) => {
      await firstReady;
      api.get("/after-await", "first");
    },
    { prefix: "/first" },
  );
  const second = app.register(
    async (api) => {
      api.get("/immediate", "second");
    },
    { prefix: "/second" },
  );

  await second;
  releaseFirst();
  await first;

  assert.deepEqual(routePaths(app), ["/first/after-await", "/second/immediate"]);
});

test("nested async plugins compose prefixes", async () => {
  const app = vibe({ logger: false });

  await app.register(
    async (api) => {
      await Promise.resolve();
      await api.register(
        async (nested) => {
          await Promise.resolve();
          nested.get("/status", "ok");
        },
        { prefix: "/v2" },
      );
    },
    { prefix: "/api" },
  );

  assert.deepEqual(routePaths(app), ["/api/v2/status"]);
});

test("a rejected plugin leaves later registrations usable", async () => {
  const app = vibe({ logger: false });

  await assert.rejects(
    app.register(async () => {
      throw new Error("plugin failed");
    }, { prefix: "/broken" }),
    /plugin failed/,
  );

  await app.register((api) => api.get("/healthy", "ok"), {
    prefix: "/healthy",
  });

  assert.deepEqual(routePaths(app), ["/healthy/healthy"]);
});
