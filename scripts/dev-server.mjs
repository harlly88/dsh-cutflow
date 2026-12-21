import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CutflowHost } from "../src/host/app.js";
import { buildDevBundle } from "./build.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const DEV_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Cutflow · 协作剪辑台</title>
  <style>html,body,#root{height:100%;margin:0;background:#0d1117}body{overflow:hidden}#root{display:flex}</style>
</head>
<body>
  <div id="root"></div>
  <script src="/dev-bundle.js"></script>
</body>
</html>`;

/**
 * Standalone loopback harness for developing and browser-testing the exact
 * same React editor and Host API. It is not the DSH installation path.
 */
export async function startDevServer({ port = 0, dataDir, workspacePath, ffmpegPath, ffprobePath, subtitlePollMs } = {}) {
  const host = await new CutflowHost({ dataDir, ffmpegPath, ffprobePath, ...(subtitlePollMs !== undefined ? { subtitlePollMs } : {}) }).init();
  let bundlePromise;
  const getBundle = () => {
    if (!bundlePromise) bundlePromise = buildDevBundle();
    return bundlePromise;
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname === "/dev-bundle.js") {
        const body = Buffer.from(await getBundle());
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        const body = Buffer.from(DEV_HTML);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      if (url.pathname === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (url.pathname.startsWith("/cutflow/")) {
        await host.handler(req, res);
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(error?.message || "error");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const workspace = workspacePath || path.join(root, "tests", ".workspace");
  return {
    origin,
    port: address.port,
    host,
    workspace,
    url(session = "cutflow-dev-session", language) {
      const query = new URLSearchParams({ session, workspace });
      if (language) query.set("lang", language);
      return `${origin}/?${query}`;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      server.closeAllConnections?.();
      await host.dispose();
    },
  };
}
