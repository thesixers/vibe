import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PassThrough } from "node:stream";
import bodyParser from "../utils/core/parser.js";

function multipartRequest({ filename, mimeType, content }) {
  const boundary = "----vibe-test-boundary";
  const req = new PassThrough();
  req.headers = { "content-type": `multipart/form-data; boundary=${boundary}` };
  const body = [
    `--${boundary}\r\n`,
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n`,
    `Content-Type: ${mimeType}\r\n\r\n`,
    content,
    `\r\n--${boundary}--\r\n`,
  ].join("");
  queueMicrotask(() => req.end(body));
  return req;
}

function tempUploadDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "vibe-upload-test-"));
}

test("multipart MIME rejection writes no file", async () => {
  const tempDir = tempUploadDir();
  try {
    const req = multipartRequest({
      filename: "notes.txt",
      mimeType: "text/plain",
      content: "not an image",
    });

    await assert.rejects(
      bodyParser(req, {}, { public: false, dest: tempDir, allowedTypes: ["image/*"] }, {}),
      /File type 'text\/plain' not allowed/,
    );
    assert.deepEqual(fs.readdirSync(tempDir), []);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("oversized multipart uploads are removed after rejection", async () => {
  const tempDir = tempUploadDir();
  try {
    const req = multipartRequest({
      filename: "large.txt",
      mimeType: "text/plain",
      content: "this is larger than ten bytes",
    });

    await assert.rejects(
      bodyParser(req, {}, { public: false, dest: tempDir, maxSize: 10 }, {}),
      /exceeds max size of 10 bytes/,
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(fs.readdirSync(tempDir), []);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
