import assert from "node:assert/strict";
import test from "node:test";
import { PassThrough } from "node:stream";
import bodyParser from "../utils/core/parser.js";

function jsonRequest(chunks) {
  const req = new PassThrough();
  req.headers = { "content-type": "application/json" };
  queueMicrotask(() => {
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
  return req;
}

test("JSON parser rejects malformed JSON instead of silently replacing it", async () => {
  const req = jsonRequest(['{"name":']);

  await assert.rejects(bodyParser(req, {}, {}, {}), /Invalid JSON body/);
});

test("JSON parser measures byte length and rejects oversized payloads", async () => {
  const req = jsonRequest([Buffer.from('{"emoji":"😀"}')]);

  await assert.rejects(
    bodyParser(req, {}, {}, { maxJsonSize: 10 }),
    /JSON payload exceeds max size of 10 bytes/,
  );
});

test("JSON parser parses valid request bodies", async () => {
  const req = jsonRequest(['{"name":"Vibe"}']);

  await bodyParser(req, {}, {}, {});
  assert.deepEqual(req.body, { name: "Vibe" });
});
