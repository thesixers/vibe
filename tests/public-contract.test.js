import assert from "node:assert/strict";
import test from "node:test";
import { PassThrough } from "node:stream";
import vibe, { parseJsonStream } from "../vibe.js";

test("logRoutes returns the registered public route inventory", () => {
  const app = vibe({ logger: false });
  app.get("/status", "ok");
  const originalLog = console.log;
  console.log = () => {};
  try {
    assert.deepEqual(app.logRoutes(), [{ method: "GET", path: "/status" }]);
  } finally {
    console.log = originalLog;
  }
});

test("parseJsonStream returns a promise for the parsed JSON value", async () => {
  const stream = new PassThrough();
  const parsed = parseJsonStream(stream);
  stream.end('{"framework":"vibe"}');
  assert.deepEqual(await parsed, { framework: "vibe" });
});
