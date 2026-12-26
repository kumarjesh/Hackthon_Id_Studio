import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function localVercelApiPlugin(): Plugin {
  return {
    name: "local-vercel-api-bridge",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      for (const [k, v] of Object.entries(env)) {
        if (!(k in process.env)) process.env[k] = v;
      }

      server.middlewares.use(
        "/api/",
        async (req: IncomingMessage, res: ServerResponse, next) => {
          const url = new URL(req.url || "/", "http://127.0.0.1");
          const name = url.pathname.replace(/^\/+/, "").replace(/\/+$/, "");
          if (!name || name.startsWith("_") || !/^[a-zA-Z0-9-]+$/.test(name)) {
            next();
            return;
          }
          try {
            const mod = await server.ssrLoadModule(
              path.posix.join("/api", `${name}.ts`),
            );
            const handler = mod.default;
            if (typeof handler !== "function") {
              next();
              return;
            }
            const query: Record<string, string | string[]> = {};
            url.searchParams.forEach((val, key) => {
              const existing = query[key];
              if (existing === undefined) query[key] = val;
              else if (Array.isArray(existing)) existing.push(val);
              else query[key] = [existing, val];
            });

            const wrappedReq = Object.assign(req, { query });
            const wrappedRes = Object.assign(res, {
              status(code: number) {
                res.statusCode = code;
                return wrappedRes;
              },
              send(body: unknown) {
                if (typeof body === "string" || Buffer.isBuffer(body)) {
                  res.end(body);
                } else {
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify(body));
                }
                return wrappedRes;
              },
              json(body: unknown) {
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(body));
                return wrappedRes;
              },
            });

            await handler(wrappedReq, wrappedRes);
          } catch (err) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : "Local API error",
              }),
            );
          }
        },
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), localVercelApiPlugin()],
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
