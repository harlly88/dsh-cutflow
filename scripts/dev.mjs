import path from "node:path";
import { fileURLToPath } from "node:url";
import { startDevServer } from "./dev-server.mjs";

const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(arg("--port", "4319"));
const dataDir = path.resolve(arg("--data-dir", path.join(root, ".dev-data")));
const workspacePath = path.resolve(arg("--workspace", process.cwd()));
const server = await startDevServer({ port, dataDir, workspacePath });
console.log(`Cutflow standalone editor: ${server.origin}/?session=dev&workspace=${encodeURIComponent(workspacePath)}`);
console.log("This is a development harness; install the bundle in DSH for the native 剪辑 view.");
process.on("SIGINT", async () => { await server.close(); process.exit(0); });
process.on("SIGTERM", async () => { await server.close(); process.exit(0); });
