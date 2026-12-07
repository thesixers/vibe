import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { startServer } from "./helpers/server.js";

test("startServer rejects when listen emits an error", async () => {
  const fakeServer = new EventEmitter();
  const app = {
    listen() {
      queueMicrotask(() => fakeServer.emit("error", new Error("bind failed")));
      return fakeServer;
    },
  };

  await assert.rejects(startServer(app), /bind failed/);
});
