import assert from "node:assert/strict";
import { readFile, readdir, rm } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { CutflowHost } from "../src/host/app.js";
import { registerCutflowTools } from "../src/host/tools.js";
import { makeFixtures, tempDir } from "./helpers.mjs";

test("seven DSH tools share the durable store, reject stale writes and return lossless JSON", async (t) => {
  const root = await tempDir("cutflow-tools-");
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = await makeFixtures(root);
  const host = await new CutflowHost({ dataDir: path.join(root, "data"), allowedRoots: [fixtures.dir] }).init();
  const tools = new Map();
  const ctx = { tools: { register(definition) { tools.set(definition.name, definition); return () => tools.delete(definition.name); } } };
  const dispose = registerCutflowTools(ctx, host);
  t.after(async () => { dispose(); await host.dispose(); });
  assert.deepEqual([...tools.keys()].sort(), [
    "cutflow_create_project", "cutflow_edit", "cutflow_export_status", "cutflow_export_video",
    "cutflow_import_asset", "cutflow_inspect_project", "cutflow_list_projects",
  ]);
  const exec = { signal: new AbortController().signal, agent: { id: "session-tools", session: { id: "session-tools", header: { cwd: fixtures.dir } } } };
  const created = await tools.get("cutflow_create_project").execute({ name: "工具集成", width: 1080, height: 1920 }, exec);
  assert.match(created.projectId, /^prj_/);
  assert.equal(created.revision, 1);
  assert.equal(created.canvas.width, 1080);
  assert.equal(created.canvas.height, 1920);
  assert.equal((await tools.get("cutflow_list_projects").execute({}, exec)).projects.length, 1);
  const emitted = [];
  const unsubscribe = host.store.subscribe(created.projectId, (project, meta) => emitted.push({ revision: project?.revision ?? null, meta }));

  const video = await tools.get("cutflow_import_asset").execute({ projectId: created.projectId, path: fixtures.video }, exec);
  assert.equal(video.asset.kind, "video");
  assert.equal(video.revision, 2);
  assert.equal(video.asset.sourceType, "reference", "AI import links the original instead of copying it");
  assert.equal(video.asset.sourcePath.toLowerCase(), fixtures.video.toLowerCase());
  assert.match(video.message, /未复制/);
  assert.deepEqual(await readdir(host.store.assetsDir), [], "AI reference import copies no media bytes");
  assert.equal(emitted.find((event) => event.meta?.type === "task" && event.meta.tool === "cutflow_import_asset")?.meta.status, "running");
  const audio = await tools.get("cutflow_import_asset").execute({ projectId: created.projectId, path: fixtures.audio }, exec);
  assert.equal(audio.asset.kind, "audio");
  assert.equal(audio.revision, 3);
  assert.equal(emitted.find((event) => event.meta?.type === "asset_imported")?.meta.actor, "ai");
  const inspected = await tools.get("cutflow_inspect_project").execute({ projectId: created.projectId }, exec);
  const audioView = inspected.assets.find((asset) => asset.kind === "audio");
  assert.equal(JSON.stringify(inspected).includes('"width":null'), false);
  assert.equal(Object.hasOwn(audioView, "width"), false, "undefined optional fields must not enter the canonical JSON result");
  assert.equal(inspected.assets.find((asset) => asset.kind === "video").width, 640);
  assert.equal(inspected.assets.find((asset) => asset.kind === "video").sourceType, "reference");
  assert.equal(inspected.clips.length, 0);

  const addCaption = [{ type: "add_clip", track: "caption", text: "旧字幕", startMs: 500, durationMs: 2000 }];
  const dry = await tools.get("cutflow_edit").execute({ projectId: created.projectId, expectedRevision: 3, operations: addCaption, dryRun: true }, exec);
  assert.equal(dry.applied, false);
  assert.equal(dry.predictedRevision, 4);
  assert.equal(dry.renderJobsStarted, 0);
  assert.equal((await tools.get("cutflow_inspect_project").execute({ projectId: created.projectId }, exec)).clips.length, 0);

  const applied = await tools.get("cutflow_edit").execute({ projectId: created.projectId, expectedRevision: 3, operations: addCaption, requestId: "tool-batch-1" }, exec);
  assert.equal(applied.revision, 4);
  assert.equal(applied.duplicate, false);
  assert.equal(applied.renderJobsStarted, 0);
  const clipId = applied.changedClipIds[0];
  const retried = await tools.get("cutflow_edit").execute({ projectId: created.projectId, expectedRevision: 3, operations: addCaption, requestId: "tool-batch-1" }, exec);
  assert.equal(retried.duplicate, true);
  assert.equal(retried.revision, 4);
  const revised = await tools.get("cutflow_edit").execute({ projectId: created.projectId, expectedRevision: 4, operations: [{ type: "update_clip", clipId, patch: { text: "只改字幕" } }], requestId: "tool-batch-2" }, exec);
  assert.equal(revised.revision, 5);
  assert.equal(revised.renderJobsStarted, 0);
  const completedTools = emitted.filter((event) => event.meta?.type === "task" && event.meta.status === "completed");
  assert.ok(completedTools.some((event) => event.meta.tool === "cutflow_edit" && /新字幕|修改字幕|只改字幕/.test(event.meta.detail)));
  assert.ok(completedTools.some((event) => event.meta.tool === "cutflow_import_asset" && /只读引用/.test(event.meta.detail)));
  const editActivity = emitted.find((event) => event.meta?.type === "edited" && event.revision === 5);
  assert.equal(editActivity.meta.actor, "ai");
  assert.deepEqual(editActivity.meta.changedClipIds, [clipId]);
  assert.match(editActivity.meta.summaries[0], /修改/);
  assert.equal(host.exporter.list(created.projectId).length, 0, "editing tools never enqueue renders");
  await assert.rejects(
    () => tools.get("cutflow_edit").execute({ projectId: created.projectId, expectedRevision: 4, operations: [{ type: "rename_project", name: "过期" }], requestId: "tool-batch-3" }, exec),
    (error) => error.code === "REVISION_CONFLICT" && error.details.currentRevision === 5,
  );
  assert.equal(emitted.find((event) => event.meta?.type === "task" && event.meta.tool === "cutflow_edit" && event.meta.status === "failed")?.meta.detail.includes("工程已被更新"), true);
  assert.equal((await tools.get("cutflow_inspect_project").execute({ projectId: created.projectId }, exec)).clips[0].text, "只改字幕");
  await assert.rejects(
    () => tools.get("cutflow_import_asset").execute({ projectId: created.projectId, path: path.join(root, "fixtures", "..", "outside.mp4") }, exec),
    (error) => error.code === "ASSET_NOT_FOUND" || error.code === "PATH_FORBIDDEN",
  );
  dispose();
  assert.equal(tools.size, 0, "unloading removes every registered tool");
  unsubscribe();
});

test("authenticated HTTP API: edits, uploads, byte ranges, SSE updates and same-origin enforcement", async (t) => {
  const root = await tempDir("cutflow-http-");
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = await makeFixtures(root);
  const host = await new CutflowHost({ dataDir: path.join(root, "data") }).init();
  const server = http.createServer(host.handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    server.closeAllConnections?.();
    await host.dispose();
  });
  const json = async (method, pathname, body, headers = {}) => {
    const response = await fetch(`${origin}${pathname}`, {
      method,
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, value: await response.json() };
  };

  const health = await json("GET", "/cutflow/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.value.name, "cutflow");
  const created = await json("POST", "/cutflow/api/projects", { name: "HTTP 集成", sessionId: "http-session", workspacePath: fixtures.dir });
  assert.equal(created.status, 201);
  const id = created.value.id;
  assert.equal(created.value.revision, 1);
  assert.equal((await json("GET", `/cutflow/api/projects?sessionId=http-session`)).value.projects.length, 1);
  assert.equal((await json("GET", "/cutflow/api/projects?sessionId=other")).value.projects.length, 0);
  assert.equal((await json("POST", `/cutflow/api/projects/${id}/edit`, {
    expectedRevision: 1, operations: [{ type: "add_clip", track: "caption", text: "初稿", startMs: 0, durationMs: 1000 }],
  })).value.project.revision, 2);
  const conflict = await json("POST", `/cutflow/api/projects/${id}/edit`, {
    expectedRevision: 1, operations: [{ type: "rename_project", name: "不应写入" }],
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.value.code, "REVISION_CONFLICT");
  const forbidden = await json("POST", `/cutflow/api/projects/${id}/edit`, { expectedRevision: 2, operations: [{ type: "rename_project", name: "跨站" }] }, { Origin: "http://evil.invalid" });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.value.code, "ORIGIN_FORBIDDEN");

  const imageBytes = await readFile(fixtures.image);
  const uploadedResponse = await fetch(`${origin}/cutflow/api/projects/${id}/assets?name=insert.png`, {
    method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: imageBytes,
  });
  assert.equal(uploadedResponse.status, 201);
  const uploaded = await uploadedResponse.json();
  assert.equal(uploaded.asset.kind, "image");
  assert.equal(uploaded.project.revision, 3);
  const assetPath = `/cutflow/api/projects/${id}/assets/${uploaded.asset.id}/file`;
  const ranged = await fetch(`${origin}${assetPath}`, { headers: { Range: "bytes=0-15" } });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get("content-range"), `bytes 0-15/${imageBytes.length}`);
  assert.equal(ranged.headers.get("accept-ranges"), "bytes");
  assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), imageBytes.subarray(0, 16));
  const badRange = await fetch(`${origin}${assetPath}`, { headers: { Range: "bytes=999999-" } });
  assert.equal(badRange.status, 416);
  const whole = await fetch(`${origin}${assetPath}`);
  assert.equal(whole.status, 200);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), imageBytes);

  // SSE sends the current project immediately, then pushes the next edit.
  const controller = new AbortController();
  const streamResponse = await fetch(`${origin}/cutflow/api/projects/${id}/events`, { signal: controller.signal });
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type"), /text\/event-stream/);
  const reader = streamResponse.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const readUntil = async (predicate) => {
    const deadline = Date.now() + 5000;
    while (!predicate(buffer)) {
      if (Date.now() > deadline) throw new Error(`SSE timeout; received ${buffer.slice(0, 300)}`);
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
  };
  await readUntil((text) => text.includes('"revision":3'));
  assert.match(buffer, /event: project/);
  const pushed = await json("POST", `/cutflow/api/projects/${id}/edit`, {
    expectedRevision: 3, operations: [{ type: "rename_project", name: "实时同步" }],
  });
  assert.equal(pushed.value.project.revision, 4);
  await readUntil((text) => text.includes("实时同步"));
  await readUntil((text) => text.includes('"actor":"human"'));
  controller.abort();
  await reader.cancel().catch(() => {});
  assert.equal((await json("GET", `/cutflow/api/projects/${id}`)).value.name, "实时同步");

  // Human-facing directory browser and read-only reference import: only metadata is registered.
  const listing = await json("GET", `/cutflow/api/fs/list?path=${encodeURIComponent(fixtures.dir)}`);
  assert.equal(listing.status, 200);
  assert.equal(listing.value.path.toLowerCase(), fixtures.dir.toLowerCase());
  assert.equal(listing.value.entries.some((entry) => entry.name === "sample.mp4" && entry.kind === "video"), true);
  const refProject = await json("POST", "/cutflow/api/projects", { name: "引用路径 API", workspacePath: fixtures.dir });
  const assetsBefore = await readdir(path.join(root, "data", "assets"));
  const linked = await json("POST", `/cutflow/api/projects/${refProject.value.id}/assets/reference`, { path: fixtures.video });
  assert.equal(linked.status, 201);
  assert.equal(linked.value.asset.sourceType, "reference");
  assert.equal(linked.value.asset.sourcePath.toLowerCase(), fixtures.video.toLowerCase());
  assert.equal(linked.value.project.revision, 2);
  assert.deepEqual(await readdir(path.join(root, "data", "assets")), assetsBefore, "reference API writes no video bytes into assets/");
  const linkedStream = await fetch(`${origin}/cutflow/api/projects/${refProject.value.id}/assets/${linked.value.asset.id}/file`, { headers: { Range: "bytes=0-31" } });
  assert.equal(linkedStream.status, 206);
  assert.deepEqual(Buffer.from(await linkedStream.arrayBuffer()), (await readFile(fixtures.video)).subarray(0, 32), "preview streams original bytes in place");
  const againLinked = await json("POST", `/cutflow/api/projects/${refProject.value.id}/assets/reference`, { path: fixtures.video });
  assert.equal(againLinked.value.reused, true);
  assert.equal(againLinked.value.project.revision, 2, "repeated reference registration is idempotent");
  host.store.recordActivity(refProject.value.id, { id: "task_http", status: "running", tool: "cutflow_edit", label: "AI 正在编辑时间线", detail: "1 个操作" });
  host.store.recordActivity(refProject.value.id, { id: "task_http", status: "completed", tool: "cutflow_edit", label: "编辑已同步到画面", detail: "修改字幕", revision: 2 });
  const activity = await json("GET", `/cutflow/api/projects/${refProject.value.id}/activity`);
  assert.equal(activity.status, 200);
  assert.equal(activity.value.activities.length, 1);
  assert.equal(activity.value.activities[0].status, "completed");
  assert.equal((await json("GET", "/cutflow/api/nope")).status, 404);
});
