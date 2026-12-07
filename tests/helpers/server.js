/**
 * Start a Vibe app on an OS-assigned port and reject setup on listen errors.
 * Keeping this in one place prevents tests from accidentally reporting success
 * after a server failed to bind.
 */
export function startServer(app) {
  const server = app.listen(0, "127.0.0.1");

  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    };

    server.once("error", onError);
    server.once("listening", onListening);
  });
}

export function closeServer(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

export async function withServer(app, run) {
  const { server, baseUrl } = await startServer(app);
  try {
    return await run(baseUrl, server);
  } finally {
    await closeServer(server);
  }
}
