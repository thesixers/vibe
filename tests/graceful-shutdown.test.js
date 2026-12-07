import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { registerGracefulShutdown } from "../utils/core/lifecycle.js";

test("graceful shutdown registration is removed when a server closes", () => {
  const before = {
    sigint: process.listenerCount("SIGINT"),
    sigterm: process.listenerCount("SIGTERM"),
  };
  const server = new EventEmitter();
  server.listening = true;

  registerGracefulShutdown(server);
  assert.equal(process.listenerCount("SIGINT"), before.sigint + 1);
  assert.equal(process.listenerCount("SIGTERM"), before.sigterm + 1);

  server.emit("close");
  assert.equal(process.listenerCount("SIGINT"), before.sigint);
  assert.equal(process.listenerCount("SIGTERM"), before.sigterm);
});
