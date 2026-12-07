# Getting Started

## Installation

```bash
npm install vibe-gx
```

## Your First Server

```js
import vibe from "vibe-gx";

const app = vibe();

app.get("/", () => ({ message: "Hello from Vibe!" }));

app.listen(3000, () => {
  console.log("Server running on port 3000");
});
```

## Configuration

Pass a config object to `vibe()` to configure the app:

```js
const app = vibe({
  logger: {
    lifecycle: true, // Log request start/end times
    prettyPrint: true, // Human-readable terminal output in development
  },
});
```

### Full Config Reference

| Option               | Type                      | Default          | Description                                                            |
| :------------------- | :------------------------ | :--------------- | :--------------------------------------------------------------------- |
| `logger`             | `LoggerConfig \| boolean` | `{}`             | Logger configuration. Set `false` to disable.                          |
| `logger.lifecycle`   | `boolean`                 | `false`          | Auto-log request start and completion                                  |
| `logger.prettyPrint` | `boolean`                 | `false`          | Format logs as readable terminal lines                                 |
| `logger.level`       | `string`                  | `"info"`         | Minimum log level (`trace`, `debug`, `info`, `warn`, `error`, `fatal`) |
| `logger.stream`      | `WritableStream`          | `process.stdout` | Custom output stream                                                   |
| `maxJsonSize`        | `number`                  | `1000000`        | Maximum JSON request size in bytes                                     |
| `gracefulShutdown`   | `boolean`                 | `true`           | Close active Vibe servers on Ctrl+C (`SIGINT`) or `SIGTERM`            |

## Listening

```js
// With port only
app.listen(3000);

// With port, host, and callback
app.listen(3000, "0.0.0.0", () => {
  console.log("Server ready");
});

// Listen on all interfaces (IPv4 + IPv6)
app.listen(3000, "::");

// Use port 0 to let the operating system choose an available port (useful in tests)
const server = app.listen(0);
```

## ES Modules & CommonJS

Vibe is ESM-native (`"type": "module"` in `package.json`) and also ships a
CommonJS bundle (`dist/vibe.cjs`), so both ESM and CJS consumers are supported:

```js
// ESM
import vibe from "vibe-gx";
```

```js
// CommonJS
const { default: vibe } = require("vibe-gx");
```

**Compatibility:** Requires `Node.js >= 18` (tested on `22.23.1` in `.nvmrc`).

## Running with `--watch`

```bash
node --watch server.js
```

## Shutdown

Vibe closes active Vibe servers on `SIGINT` (Ctrl+C) and `SIGTERM`, letting
in-flight requests finish and allowing Node to exit naturally. It never calls
`process.exit()` itself.

Set `gracefulShutdown: false` if your application owns signal handling:

```js
const app = vibe({ gracefulShutdown: false });
const server = app.listen(3000);

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
```

Vibe does not install process-wide exception or rejection handlers.
