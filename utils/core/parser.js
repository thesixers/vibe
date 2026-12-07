import busboy from "busboy";
import fs from "fs";
import crypto from "crypto";
import path from "path";

/**
 * Default streaming threshold (1MB)
 */
const DEFAULT_STREAM_THRESHOLD = 1024 * 1024;

/**
 * Parses incoming request bodies.
 * Supports JSON and multipart/form-data (file uploads).
 *
 * Streaming mode: For large files, emits events instead of buffering:
 * - req.emit("file", fieldName, stream, info) for each file
 *
 * @param {import("../vibe.js").VibeRequest} req - Incoming request
 * @param {import("../vibe.js").VibeResponse} res - Response object
 * @param {import("../vibe.js").MediaOptions} [media={}] - Route-specific file config
 * @param {import("../vibe.js").VibeConfig} [options={}] - Global framework config
 * @returns {Promise<void>} Resolves when parsing completes
 */
export default function bodyParser(req, res, media = {}, options = {}) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers["content-type"];
    if (!contentType) return resolve();

    req.body ||= {};
    req.files ||= [];

    /* ---------- Multipart / File Uploads ---------- */
    if (contentType.includes("multipart/form-data")) {
      // SECURITY: Only allow file uploads if media config is explicitly set
      // This prevents attackers from uploading files to routes that don't expect them
      if (!media || Object.keys(media).length === 0) {
        return reject(new Error("File uploads not allowed on this route"));
      }
      parseMultipart(req, res, media, options, resolve, reject);
      return;
    }

    /* ---------- JSON ---------- */
    if (contentType.includes("application/json")) {
      parseJson(req, res, media, options, resolve, reject);
      return;
    }

    // Other content-types are ignored
    resolve();
  });
}

/**
 * Parse multipart/form-data with optional streaming support
 */
function parseMultipart(req, res, media, options, resolve, reject) {
  let bb;
  const streaming = media.streaming === true;
  let pendingWrites = 0;
  let busboyFinished = false;
  let settled = false;
  const activeWrites = new Map();
  const createdFiles = new Set();

  const removeFile = (filePath, attempts = 4) => {
    fs.unlink(filePath, () => {
      // A write stream can create its path just after an early unlink attempt.
      // Briefly retry existence checks to cover that open/create race.
      if (attempts <= 0) return;
      setTimeout(() => {
        fs.access(filePath, fs.constants.F_OK, (accessErr) => {
          if (!accessErr) removeFile(filePath, attempts - 1);
        });
      }, 5).unref();
    });
  };

  const cleanupFiles = () => {
    for (const filePath of createdFiles) removeFile(filePath);
    for (const { file, writeStream, filePath } of activeWrites.values()) {
      file.unpipe(writeStream);
      // createWriteStream may not have opened the file yet. Retry deletion
      // after close so a delayed open cannot leave a partial upload behind.
      writeStream.once("close", () => removeFile(filePath));
      writeStream.destroy();
      file.resume();
      removeFile(filePath);
    }
    activeWrites.clear();
  };

  const rejectNow = (err) => {
    if (settled) return;
    settled = true;
    cleanupFiles();
    req.unpipe(bb);
    req.resume();
    reject(err);
  };

  const checkComplete = () => {
    if (!settled && busboyFinished && pendingWrites === 0) {
      settled = true;
      resolve();
    }
  };

  try {
    bb = busboy({
      headers: req.headers,
      limits: {
        fileSize: media.maxSize || 10 * 1024 * 1024,
      },
    });
  } catch (err) {
    options.logger?.error(err, "[VIBE] Busboy init failed");
    return rejectNow(new Error("Invalid multipart request"));
  }

  bb.on("field", (name, value) => {
    req.body[name] = value;
  });

  bb.on("file", (name, file, info) => {
    const { filename, mimeType } = info;
    if (!filename) return file.resume();
    if (settled) return file.resume();

    // File type validation - support wildcards like "image/*"
    if (media.allowedTypes && Array.isArray(media.allowedTypes)) {
      const isAllowed = media.allowedTypes.some((allowed) => {
        if (allowed.endsWith("/*")) {
          return mimeType.startsWith(allowed.slice(0, -1));
        }
        return allowed === mimeType;
      });
      if (!isAllowed) {
        file.resume();
        return rejectNow(
          new Error(
            `File type '${mimeType}' not allowed. Allowed: ${media.allowedTypes.join(", ")}`,
          ),
        );
      }
    }

    // STREAMING MODE: Emit file event, let handler deal with it
    if (streaming) {
      req.emit("file", name, file, { filename, mimeType });
      return;
    }

    // BUFFERING MODE: Write to disk
    pendingWrites++;

    const parent = media.public ? options.publicFolder || "" : "";
    const dest = path.resolve(
      path.join(parent, media.dest || (media.public ? "uploads" : "private")),
    );

    // Prevent path traversal
    if (
      media.public &&
      !dest.startsWith(path.resolve(options.publicFolder || ""))
    ) {
      options.logger?.warn(
        { dest, publicFolder: options.publicFolder },
        "[VIBE] Attempted upload outside public folder, skipping",
      );
      file.resume();
      return rejectNow(new Error("Upload destination escapes public folder"));
    }

    try {
      if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    } catch (err) {
      options.logger?.error(err, "[VIBE] Failed to create upload folder");
      file.resume();
      return rejectNow(new Error("Unable to create upload destination"));
    }

    const ext =
      path.extname(filename) ||
      (mimeType?.includes("/") ? "." + mimeType.split("/")[1] : "");

    const safeName = `${path.basename(filename, ext)}-${crypto
      .randomBytes(3)
      .toString("hex")}${ext}`;
    const filePath = path.join(dest, safeName);

    const writeStream = fs.createWriteStream(filePath);
    activeWrites.set(filePath, { file, writeStream, filePath });
    let size = 0;
    let truncated = false;

    file.on("data", (d) => (size += d.length));

    // Handle file size limit exceeded
    file.on("limit", () => {
      truncated = true;
      const err = new Error(
        `File '${filename}' exceeds max size of ${media.maxSize || 10 * 1024 * 1024} bytes`,
      );
      file.unpipe(writeStream);
      writeStream.destroy();
      file.resume();
      removeFile(filePath);
      rejectNow(err);
    });

    file.on("error", (err) => {
      options.logger?.error(err, "[VIBE] File stream error");
      rejectNow(err);
    });

    writeStream.on("error", (err) => {
      options.logger?.error(err, "[VIBE] Write stream error");
      rejectNow(err);
    });

    writeStream.on("finish", () => {
      activeWrites.delete(filePath);
      if (!truncated) {
        createdFiles.add(filePath);
        req.files.push({
          filename: safeName,
          originalName: filename,
          type: mimeType,
          filePath,
          size,
        });
      }
      pendingWrites--;
      checkComplete();
    });

    file.pipe(writeStream);
  });

  bb.on("error", (err) => {
    options.logger?.error(err, "[VIBE] Busboy error");
    rejectNow(err);
  });

  bb.on("finish", () => {
    busboyFinished = true;
    checkComplete();
  });

  req.pipe(bb);
}

/**
 * Parse JSON body with streaming support for large payloads
 */
function parseJson(req, res, media, options, resolve, reject) {
  const limit = options.maxJsonSize || 1e6;
  const streamThreshold = media?.streamThreshold || DEFAULT_STREAM_THRESHOLD;
  const contentLength = parseInt(req.headers["content-length"] || "0", 10);

  // STREAMING MODE: For very large JSON, let handler process incrementally
  if (media?.streaming && contentLength > streamThreshold) {
    req.body = null; // Signal that body should be consumed via stream
    req.emit("jsonStream", req);
    resolve();
    return;
  }

  // BUFFERING MODE: Collect and parse
  let body = "";
  let received = 0;
  let settled = false;

  const fail = (err) => {
    if (settled) return;
    settled = true;
    // Keep consuming the request so the socket can be reused, but do not try
    // to parse or respond a second time after the framework error handler.
    req.resume();
    reject(err);
  };

  req.on("data", (chunk) => {
    if (settled) return;
    received += chunk.length;
    if (received > limit) {
      options.logger?.warn(
        { limit, received },
        "[VIBE] JSON payload too large",
      );
      fail(new Error(`JSON payload exceeds max size of ${limit} bytes`));
      return;
    }
    body += chunk;
  });

  req.on("end", () => {
    if (settled) return;
    try {
      req.body = JSON.parse(body || "{}");
      settled = true;
      resolve();
    } catch {
      fail(new Error("Invalid JSON body"));
    }
  });

  req.on("error", (err) => fail(err));
}

/**
 * Stream JSON parser helper
 * Use with streaming mode to parse large JSON incrementally
 *
 * @param {NodeJS.ReadableStream} stream
 * @returns {Promise<any>}
 */
export async function parseJsonStream(stream) {
  return new Promise((resolve, reject) => {
    let body = "";
    stream.on("data", (chunk) => (body += chunk));
    stream.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    stream.on("error", reject);
  });
}
