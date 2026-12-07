// vibe.d.ts

/// <reference types="node" />

import { IncomingMessage, Server, ServerResponse } from "http";

// ==========================================
// Core Data Structures
// ==========================================

/**
 * Represents a file uploaded via multipart/form-data.
 */
export interface UploadedFile {
  /** The name of the file as saved on disk (e.g., "image-a7x92b.png") */
  filename: string;
  /** The original name of the uploaded file */
  originalName?: string;
  /** MIME type of the file (e.g., "image/png") */
  type: string;
  /** Absolute or relative path to the file on disk */
  filePath: string;
  /** File size in bytes */
  size: number;
}

/**
 * Configuration for file uploads on a specific route.
 *
 * @example
 * {
 *   dest: "uploads",
 *   maxSize: 5 * 1024 * 1024,  // 5MB
 *   allowedTypes: ["image/jpeg", "image/png"],
 *   public: true
 * }
 */
export interface MediaOptions {
  /** Save file inside the configured public folder. Default: true */
  public?: boolean;
  /** Subfolder destination for uploads (e.g., "uploads/avatars") */
  dest?: string;
  /** Maximum allowed file size in bytes. Default: 10 MB (10485760) */
  maxSize?: number;
  /**
   * Allowed MIME types. Supports wildcards like "image/*"
   * @example ["image/jpeg", "image/png", "application/pdf"]
   */
  allowedTypes?: string[];
}

/**
 * JSON Schema property definition for schema-based serialization.
 */
export interface JsonSchemaProperty {
  /** The type of the property */
  type:
    | "string"
    | "number"
    | "integer"
    | "boolean"
    | "object"
    | "array"
    | "null";
  /** Nested properties (for type: "object") */
  properties?: Record<string, JsonSchemaProperty>;
  /** Item schema (for type: "array") */
  items?: JsonSchemaProperty;
}

/**
 * JSON Schema definition for response serialization.
 *
 * @example
 * {
 *   type: "object",
 *   properties: {
 *     id: { type: "number" },
 *     name: { type: "string" },
 *     active: { type: "boolean" }
 *   }
 * }
 */
export interface JsonSchema extends JsonSchemaProperty {
  type: "object" | "array";
}

/**
 * Schema options for a route.
 * Used for pre-compiled response serialization (2-3x faster than JSON.stringify).
 *
 * @example
 * {
 *   response: {
 *     type: "object",
 *     properties: {
 *       id: { type: "number" },
 *       name: { type: "string" }
 *     }
 *   }
 * }
 */
export interface SchemaOptions {
  /** Response schema for pre-compiled JSON serialization */
  response?: JsonSchema;
}

/**
 * Options for registering a route.
 *
 * @example
 * // With interceptor only
 * { intercept: authMiddleware }
 *
 * @example
 * // With file upload
 * {
 *   intercept: authMiddleware,
 *   media: {
 *     dest: "uploads",
 *     maxSize: 10 * 1024 * 1024,
 *     allowedTypes: ["image/*"]
 *   }
 * }
 */
export interface RouteOptions {
  /**
   * Middleware function(s) to run before the handler.
   * Return false to stop execution.
   * @example
   * intercept: (req, res) => {
   *   if (!req.headers.authorization) {
   *     res.unauthorized();
   *     return false;
   *   }
   *   return true;
   * }
   */
  intercept?: Interceptor | Interceptor[];
  /**
   * Configuration for file uploads (multipart/form-data).
   * Files will be available in req.files array.
   */
  media?: MediaOptions;
  /**
   * JSON Schema for pre-compiled response serialization.
   * Generates a zero-overhead serializer at route registration time.
   *
   * @example
   * schema: {
   *   response: {
   *     type: "object",
   *     properties: {
   *       id: { type: "number" },
   *       name: { type: "string" }
   *     }
   *   }
   * }
   */
  schema?: SchemaOptions;
}

/**
 * Options for cookie serialization.
 */
export interface CookieOptions {
  /** Max age in seconds. Takes priority over expires. */
  maxAge?: number;
  /** Expiry date */
  expires?: Date;
  /** Cookie path. Default: "/" */
  path?: string;
  /** Cookie domain */
  domain?: string;
  /** Send only over HTTPS */
  secure?: boolean;
  /** Inaccessible to client-side JavaScript */
  httpOnly?: boolean;
  /** SameSite policy */
  sameSite?: "Strict" | "Lax" | "None";
}

/**
 * Options for registering a plugin.
 */
export interface RegisterOptions {
  /** Route prefix for all routes defined in this plugin */
  prefix?: string;
  /** Additional options passed to the plugin */
  [key: string]: any;
}

// ==========================================
// Logging System
// ==========================================

export interface LoggerConfig {
  /** If true, automatically logs request lifecycle hooks (Incoming Request, Request Completed) */
  lifecycle?: boolean;
  /** If true, formats JSON output into human-readable Vibe-styled terminal lines (like pino-pretty) */
  prettyPrint?: boolean;
  /** If true, applies ANSI color formatting to terminal logs. Default: true (unless overridden) */
  colors?: boolean;
  /** Destination for the logs. Accepts "console", "file", or "both". Default: "console" */
  dest?: "console" | "file" | "both";
  /** Absolute or relative path to the target log file. Active when dest is "file" or "both" */
  logFile?: string;
  /** Custom writable stream to output logs to (defaults to process.stdout) */
  stream?: NodeJS.WritableStream;
}

/**
 * Fastify/Pino-compatible structured logger API.
 *
 * All methods accept a message string OR a structured object (Pino-style).
 * An optional color string can be passed as the last argument — in prettyPrint
 * mode it will colorize the terminal output, in production mode it writes as
 * a plain JSON `{ color: "..." }` key for log pipelines.
 *
 * @example
 * req.log.info("Processing payment");
 * req.log.info({ userId: 42, amount: 100 }, "Payment initiated");
 * req.log.error(new Error("DB timeout"));
 * req.log.warn("Slow query detected", "yellow");  // color override
 */
export interface LoggerAPI {
  trace(obj: object | string | Error, msg?: string, color?: ColorName): void;
  debug(obj: object | string | Error, msg?: string, color?: ColorName): void;
  info(obj: object | string | Error, msg?: string, color?: ColorName): void;
  warn(obj: object | string | Error, msg?: string, color?: ColorName): void;
  error(obj: object | string | Error, msg?: string, color?: ColorName): void;
  fatal(obj: object | string | Error, msg?: string, color?: ColorName): void;
  /** Returns a child logger with merged bindings (e.g., { reqId }) */
  child(bindings: Record<string, any>): LoggerAPI;
}

export interface VibeConfig {
  /** Configuration for the native Vibe terminal logger */
  logger?: LoggerConfig | boolean;
  /** Maximum JSON request-body size in bytes. Default: 1,000,000 */
  maxJsonSize?: number;
  /** Custom generator for request IDs. Defaults to an incrementing number. */
  genReqId?: (req: IncomingMessage) => string | number;
  /** Close active Vibe servers on SIGINT/SIGTERM without forcing process exit. Default: true. */
  gracefulShutdown?: boolean;
}

// ==========================================
// Request & Response Extensions
// ==========================================

/**
 * Extended Vibe request object.
 */
export interface VibeRequest extends IncomingMessage {
  /** Route parameters extracted from the URL (e.g., `/users/:id`) */
  params: Record<string, string>;
  /** Query string parameters (e.g., `?page=2`) */
  query: Record<string, string>;
  /** Parsed body of the request */
  body: Record<string, any>;
  /** Uploaded files array (if multipart/form-data) */
  files?: UploadedFile[];
  /** Real client IP — first entry from x-forwarded-for, x-real-ip, or socket address */
  ip?: string;
  /** Parsed cookies from the Cookie header (lazily evaluated on first access) */
  cookies: Record<string, string>;
  /** Automatically generated incrementing ID, or a custom generated value */
  id: string | number;
  /** Context-bound logger automatically stamped with the req.id constraint */
  log: LoggerAPI;
  /** Custom properties added via decorateRequest */
  [key: string]: any;
}

/**
 * Extended Vibe response object.
 */
export interface VibeResponse extends ServerResponse {
  json: (data: any) => void;
  send: (data: string | number | boolean | object) => void;
  status: (code: number) => VibeResponse;
  /** Send a file from the public folder */
  sendFile: (filePath: string) => void;
  /** Send any file by absolute path */
  sendAbsoluteFile: (
    absolutePath: string,
    opts?: { download?: boolean; filename?: string },
  ) => void;
  sendHtml: (filename: string) => void;
  redirect: (url: string, code?: number) => void;

  /**
   * Sets a cookie on the response. Chainable.
   * @example
   * res.setCookie("token", "abc", { httpOnly: true, secure: true, maxAge: 3600 });
   * res.setCookie("a", "1").setCookie("b", "2"); // multiple cookies
   */
  setCookie(name: string, value: string, options?: CookieOptions): VibeResponse;

  /**
   * Clears a cookie by expiring it immediately.
   * @example
   * res.clearCookie("token");
   */
  clearCookie(name: string, options?: Omit<CookieOptions, "maxAge" | "expires">): VibeResponse;

  /** Sends a 200 OK response with a success message */
  success: (data?: any, message?: string) => void;
  /** Sends a 201 Created response */
  created: (data?: any, message?: string) => void;
  /** Sends a 400 Bad Request response with optional validation errors */
  badRequest: (message?: string, errors?: any) => void;
  /** Sends a 401 Unauthorized response */
  unauthorized: (message?: string) => void;
  /** Sends a 403 Forbidden response */
  forbidden: (message?: string) => void;
  /** Sends a 404 Not Found response */
  notFound: (message?: string) => void;
  /** Sends a 409 Conflict response */
  conflict: (message?: string) => void;
  /** Sends a 500 Internal Server Error response */
  serverError: (error?: any) => void;
  /** Custom properties added via decorateReply */
  [key: string]: any;
}

// ==========================================
// Handlers & Interceptors
// ==========================================

/** Route handler function */
export type Handler = (req: VibeRequest, res: VibeResponse) => unknown | Promise<unknown>;

/** Middleware/interceptor function */
export type Interceptor = (
  req: VibeRequest,
  res: VibeResponse,
) => boolean | void | Promise<boolean | void>;

/**
 * Scoped app interface passed to register() plugin callbacks.
 * A subset of VibeApp — excludes server-level methods that make no sense
 * inside an encapsulated plugin (listen, logRoutes, setPublicFolder, include).
 */
export interface ScopedVibeApp {
  get: RouteRegistrar;
  post: RouteRegistrar;
  put: RouteRegistrar;
  del: RouteRegistrar;
  patch: RouteRegistrar;
  head: RouteRegistrar;

  /** Register a global interceptor within this plugin scope */
  plugin: (interceptor: Interceptor) => void;

  /** Register a nested plugin */
  register: (fn: PluginCallback, opts?: RegisterOptions) => Promise<void>;

  /** Decorate the app with a custom property */
  decorate: (name: string, value: any) => void;

  /** Decorate request objects with a custom property */
  decorateRequest: (name: string, value: any) => void;

  /** Decorate response objects with a custom property */
  decorateReply: (name: string, value: any) => void;

  /** Override the error handler for this plugin scope */
  setErrorHandler: (
    fn: (error: Error, req: VibeRequest, res: VibeResponse) => void,
  ) => void;

  /** Structured logger — app.log.info(), .warn(), .error() etc. */
  log: LoggerAPI;

  /** Alias for log */
  logger: LoggerAPI;

  /** Legacy colorized string logger */
  logLegacy: (
    value: any,
    typeOrColor?: ColorName | "info" | "error" | "warn" | "req",
  ) => void;

  /** Any decorators registered via decorate() are available as direct properties */
  [key: string]: any;
}

/** Plugin callback function (Fastify-style) */
export type PluginCallback = (
  app: ScopedVibeApp,
  opts: RegisterOptions,
) => void | Promise<void>;

// ==========================================
// Colors Utility
// ==========================================

export type ColorName =
  | "reset"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | "cyan"
  | "dim"
  | "magenta"
  | "black"
  | "gray"
  | "redBright"
  | "greenBright"
  | "yellowBright"
  | "blueBright"
  | "cyanBright"
  | "whiteBright"
  | "magentaBright"
  | "bright";

export const color: Record<ColorName, (text: string) => string>;

// ==========================================
// Router & App Interfaces
// ==========================================

/**
 * Route registration function.
 *
 * @example
 * // Simple handler
 * app.get("/path", (req, res) => { ... });
 *
 * @example
 * // Static response
 * app.get("/", "Hello World");
 *
 * @example
 * // With options (interceptor + file upload)
 * app.post("/upload", {
 *   intercept: authMiddleware,
 *   media: {
 *     dest: "uploads",
 *     maxSize: 10 * 1024 * 1024,
 *     allowedTypes: ["image/*"]
 *   }
 * }, handler);
 */
export interface RouteRegistrar {
  /**
   * Register a route with a handler or static response.
   * @param path - Route path (e.g., "/users/:id")
   * @param handler - Handler function, string, number, or object
   */
  (path: string, handler: Handler | string | number | boolean | object): void;

  /**
   * Register a route with options and handler.
   * @param path - Route path (e.g., "/upload")
   * @param options - Route options (intercept, media)
   * @param handler - Handler function
   */
  (
    path: string,
    options: RouteOptions,
    handler: Handler | string | number | boolean | object,
  ): void;
}

/** Sub-router or prefixed router instance */
export interface RouterAPI {
  get: RouteRegistrar;
  post: RouteRegistrar;
  put: RouteRegistrar;
  del: RouteRegistrar;
  patch: RouteRegistrar;
  head: RouteRegistrar;

  /**
   * Pino/Fastify-compatible structured logger.
   * Available inside both `app.register()` plugins and `app.include()` sub-routers.
   * @example
   * api.log.info("Route registered");
   * api.log.warn({ userId: 1 }, "Slow query");
   */
  log: LoggerAPI;

  /** Alias for `log` — consistent with `app.logger` */
  logger: LoggerAPI;

  /**
   * Legacy colorized string logger (plain terminal output).
   * @param value The message to log
   * @param typeOrColor Optional color name (e.g. 'green', 'red')
   */
  logLegacy: (
    value: any,
    typeOrColor?: ColorName | "info" | "error" | "warn" | "req",
  ) => void;

  /** Register a global interceptor */
  plugin: (interceptor: Interceptor) => void;
}

/** Main Vibe application interface */
export interface VibeApp extends RouterAPI {
  /**
   * Start the HTTP server
   * @param port Port to listen on
   * @param host Optional host (e.g. '0.0.0.0' or 'localhost')
   * @param callback Optional callback when server starts
   */
  listen(port: number | string, host?: string, callback?: () => void): Server;
  listen(port: number | string, callback?: () => void): Server;

  /** Logs all registered routes */
  logRoutes: () => Array<{ method: string; path: string }>;

  /** Configure folder for static files (default: "public") */
  setPublicFolder: (foldername: string) => void;

  /**
   * Register an encapsulated plugin (Fastify-style)
   * @param fn Plugin function that receives (app, opts)
   * @param opts Plugin options including optional route prefix
   */
  register: (fn: PluginCallback, opts?: RegisterOptions) => Promise<void>;

  /**
   * Decorate the app instance with a custom property
   * @param name Property name
   * @param value Property value
   */
  decorate: (name: string, value: any) => void;

  /**
   * Decorate request objects with a custom property
   * @param name Property name
   * @param value Property value or factory function
   */
  decorateRequest: (name: string, value: any) => void;

  /**
   * Decorate response objects with a custom property
   * @param name Property name
   * @param value Property value or factory function
   */
  decorateReply: (name: string, value: any) => void;

  /**
   * Group routes under prefix or include sub-router (legacy)
   */
  include: (
    prefixOrFunc: string | ((router: RouterAPI) => void),
    maybeFunc?: (router: RouterAPI) => void,
  ) => void;

  /**
   * Access app decorators
   * @type {Record<string, any>}
   */
  readonly decorators: Record<string, any>;

  /**
   * Override the default error handler (Fastify-style).
   * Called for any unhandled `throw`, `return new Error()`, or `res.send(error)`.
   * @example
   * app.setErrorHandler((error, req, res) => {
   *   req.log.error(error);
   *   res.status(503).json({ success: false, message: error.message });
   * });
   */
  setErrorHandler(
    fn: (error: Error, req: VibeRequest, res: VibeResponse) => void,
  ): void;

  /**
   * Pino/Fastify-compatible structured logger instance.
   * Use for application-level logging outside of routes.
   * @example
   * app.log.info({ db: "connected" }, "Server ready");
   * app.log.info("Server ready", "green"); // with color in prettyPrint mode
   */
  log: LoggerAPI;

  /** Alias for `app.log` */
  logger: LoggerAPI;

  /**
   * Legacy colorized string logger (plain terminal output).
   * Bypasses the Pino JSON interface — for simple dev-time messages.
   * @param value The message to log
   * @param typeOrColor Optional color name (e.g. 'green', 'red')
   */
  logLegacy: (
    value: any,
    typeOrColor?: ColorName | "info" | "error" | "warn" | "req",
  ) => void;
}

/**
 * Initialize a new Vibe application.
 * @param config Optional application configuration
 * @returns Vibe application instance
 */
export default function vibe(config?: VibeConfig): VibeApp;

// ==========================================
// LRU Cache
// ==========================================

export interface CacheOptions {
  /** Maximum number of entries. Default: 1000 */
  max?: number;
  /** Default TTL in milliseconds. Default: 60000 */
  ttl?: number;
}

export interface CacheEntry {
  value: any;
  expires: number;
  etag: string;
}

export class LRUCache {
  constructor(options?: CacheOptions);

  /** Generate cache key from request */
  static key(method: string, url: string): string;

  /** Generate ETag from value */
  static etag(value: any): string;

  /** Get value from cache */
  get(key: string): CacheEntry | null;

  /** Set value in cache */
  set(key: string, value: any, ttl?: number): CacheEntry;

  /** Delete entry from cache */
  delete(key: string): boolean;

  /** Clear all entries */
  clear(): void;

  /** Get cache size */
  readonly size: number;

  /** Check if key exists and is valid */
  has(key: string): boolean;
}

/**
 * Create cache middleware for route-level caching
 */
export function cacheMiddleware(cache: LRUCache): Interceptor;

// ==========================================
// Connection Pool
// ==========================================

export interface PoolOptions<T> {
  /** Async function to create a new resource */
  create: () => Promise<T>;
  /** Async function to destroy a resource */
  destroy: (resource: T) => Promise<void>;
  /** Function to validate a resource is still usable */
  validate?: (resource: T) => boolean;
  /** Minimum pool size. Default: 0 */
  min?: number;
  /** Maximum pool size. Default: 10 */
  max?: number;
  /** Timeout for acquiring resource (ms). Default: 30000 */
  acquireTimeout?: number;
  /** Time before idle resources are destroyed (ms). Default: 60000 */
  idleTimeout?: number;
}

export interface PoolStats {
  available: number;
  inUse: number;
  waiting: number;
  max: number;
}

export class Pool<T = any> {
  constructor(options: PoolOptions<T>);

  /** Acquire a resource from the pool */
  acquire(): Promise<T>;

  /** Release a resource back to the pool */
  release(resource: T): void;

  /** Execute function with acquired resource (auto-release) */
  use<R>(fn: (resource: T) => Promise<R> | R): Promise<R>;

  /** Close the pool and destroy all resources */
  close(): Promise<void>;

  /** Get pool statistics */
  readonly stats: PoolStats;
}

/**
 * Create a new connection pool
 */
export function createPool<T>(options: PoolOptions<T>): Pool<T>;

// ==========================================
// Cluster Mode
// ==========================================

export interface ClusterOptions {
  /** Number of worker processes. Default: CPU count */
  workers?: number;
  /** Auto-restart crashed workers. Default: true */
  restart?: boolean;
  /** Delay before restarting (ms). Default: 1000 */
  restartDelay?: number;
  /** Called when worker starts */
  onWorkerStart?: (worker: any) => void;
  /** Called when worker exits */
  onWorkerExit?: (worker: any, code: number, signal: string) => void;
}

/**
 * Start the application in cluster mode
 */
export function clusterize(startFn: () => void, options?: ClusterOptions): void;

/** Check if current process is the primary */
export function isPrimary(): boolean;

/** Check if current process is a worker */
export function isWorker(): boolean;

/** Get worker ID (0 for primary) */
export function getWorkerId(): number;

/** Get number of active workers */
export function getWorkerCount(): number;

// ==========================================
// Streaming Utilities
// ==========================================

/**
 * Parse a JSON stream into a JavaScript value.
 */
export function parseJsonStream(stream: NodeJS.ReadableStream): Promise<any>;

// ==========================================
// Rate Limiting
// ==========================================

export interface RateLimitOptions {
  /** Maximum number of requests allowed per window */
  max: number;
  /** Window duration in milliseconds. Default: 60000 (1 minute) */
  window?: number;
  /**
   * Custom function to derive the rate limit key from the request.
   * Defaults to req.ip.
   * @example keyBy: (req) => req.headers["authorization"] // limit per token
   */
  keyBy?: (req: VibeRequest) => string;
  /** Custom message sent when limit is exceeded. Default: "Too Many Requests" */
  message?: string;
  /** HTTP status code when limit is exceeded. Default: 429 */
  statusCode?: number;
  /**
   * Function to skip rate limiting for certain requests.
   * Return true to bypass the limiter.
   * @example skip: (req) => req.ip === "127.0.0.1"
   */
  skip?: (req: VibeRequest) => boolean;
}

/**
 * Creates a sliding window rate limiter interceptor.
 *
 * Works as a global plugin or a per-route interceptor.
 * Sets X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset headers.
 * Returns 429 with a Retry-After header when the limit is exceeded.
 *
 * @example
 * // Global rate limit
 * import { rateLimit } from "vibe-gx";
 * app.plugin(rateLimit({ max: 100, window: 60_000 }));
 *
 * @example
 * // Per-route (tight limit on login)
 * app.post("/auth/login", { intercept: rateLimit({ max: 5, window: 60_000 }) }, handler);
 */
export function rateLimit(options: RateLimitOptions): Interceptor;

// ==========================================
// CORS
// ==========================================

export interface CorsOptions {
  /**
   * Allowed origin(s). Can be:
   * - `"*"` to allow all origins
   * - A single origin string e.g. `"https://myapp.com"`
   * - An array of allowed origins
   * - A function `(origin: string) => boolean` for dynamic allow/deny
   * Default: `"*"`
   */
  origin?: string | string[] | ((origin: string) => boolean);
  /** Allowed HTTP methods. Default: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS */
  methods?: string[];
  /** Headers the browser is allowed to send. Default: Content-Type, Authorization */
  allowedHeaders?: string[];
  /** Headers exposed to the browser in the response */
  exposedHeaders?: string[];
  /** Allow cookies and Authorization headers. Default: false */
  credentials?: boolean;
  /** Seconds to cache the preflight response. Reduces OPTIONS calls from the browser */
  maxAge?: number;
}

/**
 * Creates a CORS interceptor.
 *
 * Handles OPTIONS preflight requests automatically and sets
 * Access-Control-* headers on every cross-origin response.
 *
 * @example
 * import { cors } from "vibe-gx";
 *
 * // Allow all origins
 * app.plugin(cors());
 *
 * // Specific origin with credentials
 * app.plugin(cors({ origin: "https://myapp.com", credentials: true }));
 *
 * // Multiple origins
 * app.plugin(cors({ origin: ["https://myapp.com", "https://admin.myapp.com"] }));
 */
export function cors(options?: CorsOptions): Interceptor;


// ==========================================
// Express Middleware Adapter
// ==========================================

/**
 * Adapt an Express-style middleware to work as a Vibe interceptor.
 * @param mw - Express middleware function (req, res, next)
 * @returns Vibe-compatible interceptor
 *
 * @example
 * import { adapt } from "vibe-gx";
 * import cors from "cors";
 * import cookieParser from "cookie-parser";
 *
 * app.plugin(adapt(cors()));
 * app.plugin(adapt(cookieParser()));
 */
export function adapt(
  mw: (req: any, res: any, next: (err?: any) => void) => void,
): Interceptor;
