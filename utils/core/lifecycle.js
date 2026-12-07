// One process-level signal handler coordinates all active Vibe servers. The
// handler closes listeners but never calls process.exit(); once active handles
// are gone, Node exits naturally and applications retain control of exit code.
const servers = new Set();
let installed = false;

function removeSignalHandlers() {
  if (!installed) return;
  process.removeListener("SIGINT", shutdown);
  process.removeListener("SIGTERM", shutdown);
  installed = false;
}

function unregisterServer(server) {
  servers.delete(server);
  if (servers.size === 0) removeSignalHandlers();
}

function shutdown() {
  removeSignalHandlers();

  for (const server of servers) {
    if (!server.listening || server._vibeClosing) continue;
    server._vibeClosing = true;
    // Stop accepting work immediately while allowing active requests to finish.
    server.close(() => unregisterServer(server));
    server.closeIdleConnections?.();
  }
}

/**
 * Enables graceful SIGINT/SIGTERM shutdown for a server instance.
 * @param {import("http").Server} server
 */
export function registerGracefulShutdown(server) {
  servers.add(server);
  server.once("close", () => unregisterServer(server));
  server.once("error", () => {
    // A startup failure does not emit close, so release the registry entry and
    // its process handlers instead of retaining a failed server forever.
    if (!server.listening) unregisterServer(server);
  });

  if (!installed) {
    installed = true;
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}
