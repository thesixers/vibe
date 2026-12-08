import server from "./utils/core/server.js";
import { adapt } from "./utils/helpers/adapt.js";
import { color } from "./utils/helpers/colors.js";
import { RouteTrie } from "./utils/core/trie.js";
import { PathToRegex } from "./utils/core/handler.js";
import { compileSerializer } from "./utils/core/compile-serializer.js";
import { createLogger, Logger } from "./utils/core/logger.js";
import { handleError } from "./utils/core/handler.js";
import { clusterize } from "./utils/scaling/cluster.js";

/**
 * Helper to generate regex for a path
 * @param {string} path
 * @returns {RegExp}
 */
function pathToRegex(path) {
  return PathToRegex(path).pathRegex;
}

/**
 * @typedef {import("http").IncomingMessage} IncomingMessage
 * @typedef {import("http").ServerResponse} ServerResponse
 */

/**
 * Extended request object used by Vibe.
 *
 * @typedef {IncomingMessage & {
 *   params?: Record<string, string>,
 *   query?: Record<string, string>,
 *   body?: any,
 *   files?: Array<{
 *     filename: string,
 *     originalName?: string,
 *     type: string,
 *     filePath: string,
 *     size: number
 *   }>,
 *   ip?: string,
 * }} VibeRequest
 */

/**
 * Extended response object used by Vibe.
 *
 * @typedef {ServerResponse & {
 *   send: (data: any) => void,
 *   json: (data: any) => void,
 *   status: (code: number) => VibeResponse,
 *   sendFile: (filePath: string) => void,
 *   sendHtml: (filename: string) => void,
 *   redirect?: (url: string, status?: number) => void,
 *   success?: (data?: any, message?: string) => void,
 *   created?: (data?: any, message?: string) => void,
 *   badRequest?: (message?: string, errors?: any) => void,
 *   unauthorized?: (message?: string) => void,
 *   forbidden?: (message?: string) => void,
 *   notFound?: (message?: string) => void,
 *   conflict?: (message?: string) => void,
 *   serverError?: (error: Error) => void
 * }} VibeResponse
 */

/**
 * Route handler function.
 * Returning a value implicitly sends a response.
 * @typedef {(req: VibeRequest, res: VibeResponse) => any | Promise<any>} Handler
 */

/**
 * Middleware / interceptor function.
 * Returning or resolving to `false` stops execution.
 * @typedef {(req: VibeRequest, res: VibeResponse) => boolean | void | Promise<boolean | void>} Interceptor
 */

/**
 * File upload configuration for a route.
 * @typedef {Object} MediaOptions
 * @property {boolean} [public=true] Save file under public folder
 * @property {string|null} [dest] Subfolder inside public or root
 * @property {number} [maxSize] Max file size in bytes
 * @property {string[]} [allowedTypes] Allowed MIME types (e.g., ["image/png", "image/jpeg"])
 */

/**
 * Additional route configuration.
 * @typedef {Object} RouteOptions
 * @property {Interceptor | Interceptor[]} [intercept]
 * @property {MediaOptions} [media]
 * @property {{ response?: Object }} [schema] Schema for pre-compiled serialization
 */

/**
 * Internal route representation.
 * @typedef {Object} VibeRoute
 * @property {string} method
 * @property {string} path
 * @property {RegExp | null} pathRegex
 * @property {Handler | string | number | object} handler
 * @property {Interceptor | Interceptor[] | null} intercept
 * @property {((data: any) => string) | null} serialize
 * @property {MediaOptions | null} media
 * @property {boolean} [isStatic]
 * @property {number[] | null} [_matchPriority]
 * @property {number} [_handlerType]
 * @property {string | null} [_prebuilt]
 */

/**
 * Plugin callback function (Fastify-style).
 * @typedef {(app: VibeApp, opts: Object) => void | Promise<void>} PluginCallback
 */

/**
 * Plugin registration options.
 * @typedef {Object} RegisterOptions
 * @property {string} [prefix] Route prefix for all routes in this plugin
 */

/**
 * Router interface exposed to users.
 * @typedef {Object} RouterAPI
 * @property {Function} get
 * @property {Function} post
 * @property {Function} put
 * @property {Function} del
 * @property {Function} patch
 * @property {Function} head
 * @property {(fn: Interceptor) => void} plugin
 * @property {(value: any, color?: string) => void} log
 */

/**
 * Initializes a Vibe application instance.
 * @param {Object} [config={}]
 * @param {Object|boolean} [config.logger] - Logger configuration
 * @returns {VibeApp}
 */
const vibe = (config = {}) => {
  // Route trie for O(log n) matching (used when routes > threshold)
  const trie = new RouteTrie();

  // Route array for O(n) matching (used when routes <= threshold)
  const routes = [];

  // Threshold for switching between linear and trie matching
  const TRIE_THRESHOLD = 40;

  // Static routes Map for O(1) lookup (routes without params)
  const staticRoutes = new Map();

  // Logger initialization
  const loggerConfig =
    config.logger !== false ? config.logger || {} : { level: "silent" };
  const appLogger =
    config.logger instanceof Logger
      ? config.logger
      : createLogger(loggerConfig);

  // Internal configuration
  const options = {
    trie,
    routes,
    staticRoutes,
    routeCount: 0,
    trieThreshold: TRIE_THRESHOLD,
    publicFolder: "public",
    interceptors: [],
    decorators: {},
    requestDecorators: {},
    replyDecorators: {},
    logger: appLogger,
    loggerConfig,
    errorHandler: handleError,
    genReqId: config.genReqId,
    maxJsonSize: config.maxJsonSize,
    gracefulShutdown: config.gracefulShutdown !== false,
    pendingRegistrations: new Set(),
  };

  // Helper for lazy trie insertion
  function _addRoute(route) {
    // A later registration of the same method/path replaces the earlier one.
    // This makes Map, linear, and trie matching agree on duplicate routes.
    const existingIndex = routes.findIndex(
      (existing) =>
        existing.method === route.method && existing.path === route.path,
    );

    if (existingIndex >= 0) {
      routes[existingIndex] = route;
      if (options.routeCount >= options.trieThreshold) {
        trie.insert(route.method, route.path, route);
      }
      return;
    }

    routes.push(route);
    options.routeCount++;
    
    if (options.routeCount === options.trieThreshold) {
      // Just crossed threshold: backfill all existing routes into the trie
      for (let i = 0; i < routes.length; i++) {
        trie.insert(routes[i].method, routes[i].path, routes[i]);
      }
    } else if (options.routeCount > options.trieThreshold) {
      // Already crossed: insert new route into trie immediately
      trie.insert(route.method, route.path, route);
    }
  }

  /**
   * Route registration methods
   */
  const get = (p, a, b) => registerRoute("GET", p, a, b);
  const post = (p, a, b) => registerRoute("POST", p, a, b);
  const put = (p, a, b) => registerRoute("PUT", p, a, b);
  const del = (p, a, b) => registerRoute("DELETE", p, a, b);
  const patch = (p, a, b) => registerRoute("PATCH", p, a, b);
  const head = (p, a, b) => registerRoute("HEAD", p, a, b);

  /**
   * Internal function to register a route
   * @param {string} method
   * @param {string} path
   * @param {RouteOptions | Handler} opts
   * @param {Handler} [handler]
   */
  function registerRoute(method, path, opts, handler, prefix = "") {
    const fullPath = prefix + path;

    /** @type {VibeRoute} */
    const route = {
      method,
      path: fullPath,
      pathRegex: null,
      handler: null,
      intercept: null,
      serialize: null,
      media: null, // Only set when explicitly configured
      // Pre-computed handler metadata (avoids typeof checks on hot path)
      _handlerType: 0, // 0=unknown, 1=function, 2=prebuilt-string
      _prebuilt: null, // Pre-stringified response for static handlers
    };

    // Handle overriding root route
    if (fullPath === "/") {
      if (handler !== undefined) {
        if (typeof opts !== "object" || Array.isArray(opts)) {
          throw new Error("Options must be an object when using 3-arg form");
        }
        route.intercept = opts.intercept
          ? wrapIntercepts(opts.intercept)
          : null;
        if (opts.media) {
          route.media = {
            public: true,
            dest: null,
            maxSize: 10 * 1024 * 1024,
            allowedTypes: null,
            ...opts.media,
          };
        }
        if (opts.schema?.response) {
          route.serialize = compileSerializer(opts.schema.response);
        }
        route.handler = handler;
      } else {
        route.handler = opts;
      }
      route.pathRegex = /^\/$/;
      route.isStatic = true;
      finalizeRoute(route);
      staticRoutes.set(method + "/", route);
      _addRoute(route);
      return;
    }

    if (handler !== undefined) {
      if (typeof opts !== "object" || Array.isArray(opts)) {
        throw new Error("Options must be an object when using 3-arg form");
      }
      route.intercept = opts.intercept ? wrapIntercepts(opts.intercept) : null;
      if (opts.media) {
        route.media = {
          public: true,
          dest: null,
          maxSize: 10 * 1024 * 1024,
          allowedTypes: null,
          ...opts.media,
        };
      }
      if (opts.schema?.response) {
        route.serialize = compileSerializer(opts.schema.response);
      }
      route.handler = handler;
    } else {
      route.handler = opts;
    }

    // Check if route is static (no params)
    const isStatic = !fullPath.includes(":") && !fullPath.includes("*");
    route.isStatic = isStatic;

    // Generate regex for linear matching (only if dynamic)
    route.pathRegex = isStatic ? null : pathToRegex(fullPath);

    // Dynamic-route precedence is compared segment by segment when the app is
    // below the trie threshold: static > parameter > wildcard. This mirrors
    // RouteTrie._matchRecursive rather than registration order deciding it.
    route._matchPriority = isStatic
      ? null
      : fullPath
          .split("/")
          .filter(Boolean)
          .map((segment) =>
            segment === "*" ? 0 : segment.startsWith(":") ? 1 : 2,
          );

    // Pre-compute handler type for fast-path dispatch
    finalizeRoute(route);

    // Add to static routes Map for O(1) lookup
    if (isStatic) {
      staticRoutes.set(method + fullPath, route);
    }

    _addRoute(route);
  }

  /**
   * Pre-computes handler type and pre-stringifies static values.
   * This moves work from request-time to registration-time.
   */
  function finalizeRoute(route) {
    const h = route.handler;
    if (typeof h === "function") {
      route._handlerType = 1; // function
    } else if (typeof h === "string") {
      route._handlerType = 2; // pre-built string
      route._prebuilt = h;
    } else if (typeof h === "object" && h !== null) {
      route._handlerType = 2; // pre-built JSON
      route._prebuilt = route.serialize
        ? route.serialize(h)
        : JSON.stringify(h);
    } else if (typeof h === "number" || typeof h === "boolean") {
      route._handlerType = 2; // pre-built primitive
      route._prebuilt = String(h);
    }
  }

  /**
   * Wraps interceptors with adapt() for consistent behavior
   * @param {Interceptor | Interceptor[]} intercept
   * @returns {Interceptor[]}
   */
  function wrapIntercepts(intercept) {
    if (Array.isArray(intercept)) {
      return intercept.map(adapt);
    }
    return [adapt(intercept)];
  }

  /**
   * Starts the HTTP server
   * @param {number} port - The port to listen on
   * @param {string} [host] - Optional host (e.g. '0.0.0.0')
   * @param {() => void} [callback] - Optional callback when server starts
   */
  function listen(port, host, callback) {
    // Check port type
    if (port === undefined) {
      throw new Error("Port number is required to start the server");
    }

    if (typeof port === "string" || typeof port === "number") {
      if (!isNaN(Number(port))) {
        port = Number(port);
      } else {
        throw new Error("Port must be a number or numeric string");
      }
    } else {
      throw new Error("Port must be a number or numeric string");
    }

    // Validate port range
    if (port < 0 || port > 65535) {
      throw new Error("Port must be between 0 and 65535");
    }

    if (typeof host === "function") {
      callback = host;
      host = undefined;
    }

    if (!options.staticRouteAdded) {
      addStatic();
      options.staticRouteAdded = true;
    }

    return server(options, Number(port), host, callback);
  }

  /**
   * Registers an encapsulated plugin (Fastify-style)
   * @param {PluginCallback} fn - Plugin function
   * @param {RegisterOptions} [opts={}] - Plugin options
   */
  function register(fn, opts = {}) {
    return registerPlugin(fn, opts, "");
  }

  /**
   * Registers a plugin against an immutable prefix-bound API. Unlike a shared
   * mutable prefix, this stays correct after await and during concurrent calls.
   * Tracks active registrations so app.listen() waits for async plugins even
   * when callers omit `await` before app.register().
   * @param {PluginCallback} fn
   * @param {RegisterOptions} opts
   * @param {string} parentPrefix
   */
  function registerPlugin(fn, opts, parentPrefix) {
    const prefix = parentPrefix + (opts.prefix || "");
    const route = (method) => (path, a, b) =>
      registerRoute(method, path, a, b, prefix);

    const scopedApp = {
      get: route("GET"),
      post: route("POST"),
      put: route("PUT"),
      del: route("DELETE"),
      patch: route("PATCH"),
      head: route("HEAD"),
      plugin,
      decorate,
      decorateRequest,
      decorateReply,
      register: (nestedFn, nestedOpts = {}) =>
        registerPlugin(nestedFn, nestedOpts, prefix),
      log: appLogger,        // Structured logger (api.log.info / warn / error etc.)
      logger: appLogger,     // Alias — consistent with root app.logger
      logLegacy: log,        // Legacy colorized string logger (api.logLegacy(msg, color))
      setErrorHandler: (fn) => { options.errorHandler = fn; },
      // Expose decorators
      ...options.decorators,
    };

    const registration = (async () => {
      await fn(scopedApp, opts);
    })();

    options.pendingRegistrations.add(registration);
    registration.then(
      () => options.pendingRegistrations.delete(registration),
      () => options.pendingRegistrations.delete(registration),
    );

    return registration;
  }

  /**
   * Groups routes or includes a sub-router (legacy API)
   * @param {string | ((router: RouterAPI) => void)} prefixOrFunc
   * @param {((router: RouterAPI) => void)} [maybeFunc]
   */
  function include(prefixOrFunc, maybeFunc) {
    if (typeof prefixOrFunc === "function") {
      prefixOrFunc(routeAPI(""));
    } else {
      maybeFunc(routeAPI(prefixOrFunc));
    }
  }

  /**
   * Helper to generate a sub-router API with a prefix (legacy)
   * @param {string} prefix
   * @returns {RouterAPI}
   */
  function routeAPI(prefix) {
    const wrap = (method) => (path, a, b) =>
      registerRoute(method, prefix + path, a, b);

    return {
      get: wrap("GET"),
      post: wrap("POST"),
      put: wrap("PUT"),
      del: wrap("DELETE"),
      patch: wrap("PATCH"),
      head: wrap("HEAD"),
      log: appLogger,    // Structured logger — consistent with app.log
      logger: appLogger, // Alias
      logLegacy: log,    // Legacy colorized string logger
      plugin,
    };
  }

  /**
   * Registers a global middleware (interceptor)
   * @param {Interceptor} interceptor
   */
  function plugin(interceptor) {
    options.interceptors.push(adapt(interceptor));
  }

  /**
   * Decorates the app instance with a custom property
   * @param {string} name - Property name
   * @param {any} value - Property value
   */
  function decorate(name, value) {
    if (name in options.decorators) {
      throw new Error(`Decorator '${name}' already exists`);
    }
    options.decorators[name] = value;
    // Also set directly on the app object for easy access (app.name)
    if (app) app[name] = value;
  }

  /**
   * Decorates the request object with a custom property
   * @param {string} name - Property name
   * @param {any} value - Property value (or factory function)
   */
  function decorateRequest(name, value) {
    if (name in options.requestDecorators) {
      throw new Error(`Request decorator '${name}' already exists`);
    }
    options.requestDecorators[name] = value;
  }

  /**
   * Decorates the response object with a custom property
   * @param {string} name - Property name
   * @param {any} value - Property value (or factory function)
   */
  function decorateReply(name, value) {
    if (name in options.replyDecorators) {
      throw new Error(`Reply decorator '${name}' already exists`);
    }
    options.replyDecorators[name] = value;
  }

  /**
   * Logs all registered routes
   */
  function logRoutes() {
    const registeredRoutes = routes.map(({ method, path }) => ({ method, path }));
    console.log(registeredRoutes);
    return registeredRoutes;
  }

  /**
   * Sets the public folder for static files
   * @param {string} foldername
   */
  const setPublicFolder = (foldername) =>
    (options.publicFolder = foldername || "public");

  /**
   * Adds static file serving route
   */
  function addStatic() {
    const routePath = `/${options.publicFolder}/*`;
    const route = {
      method: "GET",
      path: routePath,
      pathRegex: pathToRegex(routePath),
      handler: (req, res) => {
        try {
          const filePath = req.url
            .split("/")
            .filter(Boolean)
            .slice(1)
            .join("/");
          res.sendFile(filePath);
        } catch (err) {
          log(err.message, "red");
          res.status(404).send("Not Found");
        }
      },
      intercept: null,
      media: { public: true, dest: null },
    };
    _addRoute(route);
  }

  /**
   * Log messages out using the Vibe stylized legacy logger.
   * Native string logging bypasses the Pino JSON interface.
   */
  const log = (message, typeOrColor = "reset") => {
    const c = color[typeOrColor] || color.reset;
    process.stdout.write(c(message) + "\n");
  };

  // Build the app object with decorators
  const app = {
    get,
    post,
    put,
    del,
    patch,
    head,
    listen,
    logRoutes,
    log: appLogger, // Standard Fastify-like exposure (app.log.info())
    logger: appLogger,
    logLegacy: log,
    setPublicFolder,
    setErrorHandler: (fn) => {
      options.errorHandler = fn;
    },
    include,
    plugin,
    register,
    decorate,
    decorateRequest,
    decorateReply,
  };

  // Add a getter for decorators
  Object.defineProperty(app, "decorators", {
    get() {
      return options.decorators;
    },
  });

  return app;
};

export default vibe;
export { color, adapt };

// Scalability utilities
export {
  clusterize,
  isPrimary,
  isWorker,
  getWorkerId,
  getWorkerCount,
} from "./utils/scaling/cluster.js";
export { LRUCache, cacheMiddleware } from "./utils/scaling/cache.js";
export { Pool, createPool } from "./utils/scaling/pool.js";
export { parseJsonStream } from "./utils/core/parser.js";
export { rateLimit } from "./utils/scaling/rate-limit.js";
export { cors } from "./utils/helpers/cors.js";
