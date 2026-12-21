import { CutflowHost } from "./src/host/app.js";
import { registerCutflowTools } from "./src/host/tools.js";

export const name = "cutflow";
export const inject = ["webServer", "tools"];

/**
 * DeepSeek Harness Host entry. All runtime behavior lives in the framework-
 * neutral host so the same engine can be exercised without DSH.
 */
export async function apply(ctx, config = {}) {
  const host = await new CutflowHost(config).init();
  ctx.effect(() => registerCutflowTools(ctx, host), "cutflow: deterministic editing tools");
  ctx.effect(() => {
    const unregister = ctx.webServer.register({
      kind: "prefix",
      path: "/cutflow",
      handler: host.handler,
      auth: "required",
    });
    return async () => {
      unregister();
      await host.dispose();
    };
  }, "cutflow: authenticated local API and export queue");
}
