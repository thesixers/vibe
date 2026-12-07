import assert from "node:assert/strict";
import test from "node:test";
import vibe from "../vibe.js";

function routePaths(app) {
  const originalLog = console.log;
  console.log = () => {};
  try {
    return app.logRoutes().map(({ path }) => path);
  } finally {
    console.log = originalLog;
  }
}

test("creating apps does not install process-wide lifecycle listeners", () => {
  const before = {
    exception: process.listenerCount("uncaughtException"),
    rejection: process.listenerCount("unhandledRejection"),
    sigint: process.listenerCount("SIGINT"),
    sigterm: process.listenerCount("SIGTERM"),
  };

  vibe({ logger: false });
  vibe({ logger: false });

  assert.equal(process.listenerCount("uncaughtException"), before.exception);
  assert.equal(process.listenerCount("unhandledRejection"), before.rejection);
  assert.equal(process.listenerCount("SIGINT"), before.sigint);
  assert.equal(process.listenerCount("SIGTERM"), before.sigterm);
});

test("invalid listen calls do not mutate the route table", () => {
  const app = vibe({ logger: false });

  assert.throws(() => app.listen(-1), /between 0 and 65535/);
  assert.deepEqual(routePaths(app), []);
});
