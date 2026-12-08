# Plugin System

Plugins let you group related routes and middleware into encapsulated units, optionally scoped under a URL prefix.

## Basic Plugin

```js
app.register(
  async (api) => {
    api.get("/status", () => ({ status: "ok" }));
    api.get("/health", () => ({ healthy: true }));
  },
  { prefix: "/api" },
);

// Routes registered: GET /api/status, GET /api/health
```

## Plugin Callback

The plugin function receives the same API as the main `app`, so you can use all the same methods:

```js
app.register(
  async (api) => {
    // Routes
    api.get("/list", handler);
    api.post("/create", handler);

    // Application-wide interceptor
    api.plugin(authMiddleware);

    // Nested plugins
    api.register(
      async (subApi) => {
        subApi.get("/nested", handler);
      },
      { prefix: "/sub" },
    );
  },
  { prefix: "/v1" },
);
```

## Prefix

All routes inside a registered plugin are prefixed automatically:

```js
app.register(
  async (api) => {
    api.get("/users", listUsers); // GET /admin/users
    api.post("/users", createUser); // POST /admin/users
    api.del("/users/:id", deleteUser); // DELETE /admin/users/:id
  },
  { prefix: "/admin" },
);
```

### Async plugins

Plugin prefixes are bound to the plugin API, not to shared global state. It is
safe to register routes after `await`, nest async plugins, or start separate
`app.register()` calls concurrently:

```js
await app.register(
  async (api) => {
    await connectToService();
    api.get("/ready", () => ({ ready: true })); // GET /api/ready
  },
  { prefix: "/api" },
);
```

`app.register()` resolves when its plugin function resolves, and rejects if the
plugin throws or rejects. `app.listen()` also waits for any pending
`app.register()` calls (including nested plugins) to settle before binding the
port, so `await` on every `app.register()` call is optional unless you need to
handle errors or inspect `app.logRoutes()` before `app.listen()`.

## Interceptors in Plugins

`api.plugin()` registers an application-wide interceptor, just like
`app.plugin()`. To scope middleware to a plugin's routes, attach it with each
route's `intercept` option:

```js
app.register(
  async (api) => {
    api.get("/profile", { intercept: requireAuth }, (req) => req.user);
    api.put("/profile", { intercept: requireAuth }, (req) => updateProfile(req.body));
  },
  { prefix: "/account" },
);

// This route is NOT protected by requireAuth.
app.get("/public", () => ({ open: true }));
```

## Nested Plugins

Plugins can be nested to any depth:

```js
app.register(
  async (v1) => {
    v1.get("/status", () => ({ version: 1 }));

    v1.register(
      async (users) => {
        users.plugin(requireAuth);
        users.get("/", listUsers);
        users.get("/:id", getUser);
        users.post("/", createUser);
      },
      { prefix: "/users" },
    );

    v1.register(
      async (posts) => {
        posts.get("/", listPosts);
        posts.get("/:id", getPost);
      },
      { prefix: "/posts" },
    );
  },
  { prefix: "/api/v1" },
);
```

## Using `include()` (Legacy)

`include()` is an older alternative to `register()` for grouping routes by prefix:

```js
app.include("/users", (router) => {
  router.get("/", listUsers); // GET /users
  router.get("/:id", getUser); // GET /users/:id
  router.post("/", createUser); // POST /users
});
```

## Organizing Large Apps

A recommended pattern for larger codebases:

```js
// routes/users.js
export async function usersPlugin(api) {
  api.get("/", { intercept: requireAuth }, listUsers);
  api.get("/:id", { intercept: requireAuth }, getUser);
  api.post("/", { intercept: requireAuth }, createUser);
}

// routes/posts.js
export async function postsPlugin(api) {
  api.get("/", listPosts);
  api.get("/:id", getPost);
}

// server.js
import { usersPlugin } from "./routes/users.js";
import { postsPlugin } from "./routes/posts.js";

app.register(usersPlugin, { prefix: "/api/users" });
app.register(postsPlugin, { prefix: "/api/posts" });
```
