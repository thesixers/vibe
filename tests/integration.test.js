import assert from "node:assert/strict";
import test from "node:test";
import vibe from "../vibe.js";
import { withServer } from "./helpers/server.js";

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
