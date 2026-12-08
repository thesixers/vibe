import assert from "node:assert/strict";
import test from "node:test";
import vibe, { cors, rateLimit } from "../vibe.js";
import { startServer, withServer } from "./helpers/server.js";

async function createApp() {
  const app = vibe({ logger: false, maxJsonSize: 32 });
  app.get("/", "Hello Vibe!");
  app.get("/json", { message: "works" });
  app.get("/users/:id", (req) => ({ userId: req.params.id }));
  app.post("/echo", (req) => ({ received: req.body }));
  app.get("/protected", { intercept: (req, res) => {
    if (!req.headers.authorization) return res.unauthorized("No token");
  } }, () => ({ secret: "data" }));
  app.get("/cookies/set", (req, res) => {
    res.setCookie("theme", "midnight").setCookie("session", "xyz", { httpOnly: true });
    return { ok: true };
  });
  app.get("/cookies/read", (req) => ({ cookies: req.cookies }));
  await app.register(async (api) => {
    await Promise.resolve();
    api.get("/status", { status: "ok" });
  }, { prefix: "/api" });
  return app;
}

test("HTTP integration covers routing, parsing, middleware, plugins, and cookies", async () => {
  await withServer(await createApp(), async (baseUrl) => {
    let response = await fetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "Hello Vibe!");

    response = await fetch(`${baseUrl}/users/123`);
    assert.deepEqual(await response.json(), { userId: "123" });

    response = await fetch(`${baseUrl}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ framework: "vibe" }),
    });
    assert.deepEqual(await response.json(), { received: { framework: "vibe" } });

    response = await fetch(`${baseUrl}/protected`);
    assert.equal(response.status, 401);
    response = await fetch(`${baseUrl}/protected`, { headers: { authorization: "Bearer test" } });
    assert.deepEqual(await response.json(), { secret: "data" });

    response = await fetch(`${baseUrl}/api/status`);
    assert.deepEqual(await response.json(), { status: "ok" });

    response = await fetch(`${baseUrl}/cookies/set`);
    assert.equal(response.headers.getSetCookie().length, 2);
    response = await fetch(`${baseUrl}/cookies/read`, { headers: { cookie: "theme=midnight; session=xyz" } });
    assert.deepEqual(await response.json(), { cookies: { theme: "midnight", session: "xyz" } });
  });
});

test("HTTP integration turns invalid request bodies into documented errors", async () => {
  await withServer(await createApp(), async (baseUrl) => {
    let response = await fetch(`${baseUrl}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    assert.equal(response.status, 400);

    response = await fetch(`${baseUrl}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload: "this body exceeds thirty-two bytes" }),
    });
    assert.equal(response.status, 413);
  });
});

test("listen waits for un-awaited async and nested register() plugins", async () => {
  const app = vibe({ logger: false, gracefulShutdown: false });

  app.register(async (api) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    api.decorateRequest("fromAsyncPlugin", "ready");
    api.plugin((req, res) => {
      res.setHeader("x-async-plugin", "active");
    });

    // Nested un-awaited registration inside an async plugin
    api.register(async (nested) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      nested.get("/nested/:id", (req) => ({
        id: req.params.id,
        flag: req.fromAsyncPlugin,
      }));
    }, { prefix: "/v2" });

    // Cross the 40-route trie threshold asynchronously
    for (let i = 0; i < 45; i++) {
      api.get(`/bulk/${i}/:item`, (req) => ({ i, item: req.params.item }));
    }
  }, { prefix: "/api" });

  await withServer(app, async (baseUrl) => {
    const nestedRes = await fetch(`${baseUrl}/api/v2/nested/42`);
    assert.equal(nestedRes.status, 200);
    assert.equal(nestedRes.headers.get("x-async-plugin"), "active");
    assert.deepEqual(await nestedRes.json(), { id: "42", flag: "ready" });

    const bulkRes = await fetch(`${baseUrl}/api/bulk/44/item-9`);
    assert.equal(bulkRes.status, 200);
    assert.deepEqual(await bulkRes.json(), { i: 44, item: "item-9" });
  });
});

test("listen emits an error if an un-awaited plugin rejects", async () => {
  const app = vibe({ logger: false, gracefulShutdown: false });

  app.register(async () => {
    await Promise.resolve();
    throw new Error("async plugin failure");
  });

  await assert.rejects(startServer(app), /async plugin failure/);
});

test("boilerplate pattern works end-to-end with sync/async routes, cors, rateLimit, and error handler", async () => {
  const app = vibe({
    logger: false,
    maxJsonSize: 1_000_000,
    gracefulShutdown: false,
  });

  app.plugin(cors({ origin: "*" }));
  app.plugin(rateLimit({ max: 100, window: 60_000 }));

  app.setErrorHandler((err, req, res) => {
    if (res.headersSent) return;
    res.status(500).json({ error: "Internal Server Error", message: err.message });
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.register(
    (api) => {
      api.get("/me", async (req) => ({
        me: true,
        hasReqId: typeof req.id === "number",
      }));

      api.get("/users/:id", async (req) => ({
        id: req.params.id,
        reqId: req.id,
      }));

      api.post("/echo", (req, res) => {
        if (!req.body) return res.badRequest("Request body is required");
        return { received: req.body };
      });

      api.get("/boom", async () => {
        throw new Error("boom");
      });
    },
    { prefix: "/api/v1" },
  );

  await withServer(app, async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: { origin: "https://example.com" },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get("access-control-allow-origin"), "*");
    assert.equal(healthRes.headers.get("x-ratelimit-limit"), "100");
    assert.deepEqual(await healthRes.json(), { status: "ok" });

    const meRes = await fetch(`${baseUrl}/api/v1/me`);
    assert.equal(meRes.status, 200);
    assert.deepEqual(await meRes.json(), { me: true, hasReqId: true });

    const userRes = await fetch(`${baseUrl}/api/v1/users/99`);
    assert.equal(userRes.status, 200);
    const userJson = await userRes.json();
    assert.equal(userJson.id, "99");
    assert.equal(typeof userJson.reqId, "number");

    const emptyPostRes = await fetch(`${baseUrl}/api/v1/echo`, { method: "POST" });
    assert.equal(emptyPostRes.status, 400);

    const echoRes = await fetch(`${baseUrl}/api/v1/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hello: "vibe" }),
    });
    assert.equal(echoRes.status, 200);
    assert.deepEqual(await echoRes.json(), { received: { hello: "vibe" } });

    const boomRes = await fetch(`${baseUrl}/api/v1/boom`);
    assert.equal(boomRes.status, 500);
    assert.deepEqual(await boomRes.json(), {
      error: "Internal Server Error",
      message: "boom",
    });
  });
});
