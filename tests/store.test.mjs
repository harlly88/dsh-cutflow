import assert from "node:assert/strict";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { ProjectStore } from "../src/host/store.js";
import { makeFixtures, tempDir } from "./helpers.mjs";

test("store revisions, idempotency, conflicts, undo/redo and persistence", async (t) => {
  const root = await tempDir();
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProjectStore({ dataDir: path.join(root, "data") });
  await store.init();
  const created = await store.createProject({ name: "协作测试", sessionId: "s-abc" });
  assert.equal(created.revision, 1);
  const events = [];
  const unsubscribe = store.subscribe(created.id, (project) => events.push(project.revision));

  const added = await store.applyOperations(created.id, {
    expectedRevision: 1,
    requestId: "request-0001",
    operations: [{ type: "add_clip", id: "clip_cap", track: "caption", text: "第一版", startMs: 0, durationMs: 1500 }],
  });
  assert.equal(added.project.revision, 2);
  assert.equal(added.project.clips[0].text, "第一版");
  assert.equal(added.renderJobsStarted, 0);
  assert.equal(added.history.canUndo, true);
  assert.deepEqual(events, [2]);

  const duplicate = await store.applyOperations(created.id, {
    expectedRevision: 1,
    requestId: "request-0001",
    operations: [{ type: "add_clip", id: "clip_other", track: "caption", text: "不应重复", startMs: 0, durationMs: 1500 }],
  });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.project.clips.length, 1);
  assert.equal(duplicate.project.revision, 2);
  assert.deepEqual(events, [2]);

  await assert.rejects(
    () => store.applyOperations(created.id, { expectedRevision: 1, requestId: "request-0002", operations: [{ type: "rename_project", name: "过期写入" }] }),
    (error) => error.code === "REVISION_CONFLICT" && error.details.currentRevision === 2,
  );

  const edited = await store.applyOperations(created.id, {
    expectedRevision: 2,
    requestId: "request-0003",
    operations: [{ type: "update_clip", clipId: "clip_cap", patch: { text: "只改字幕，不渲染" } }],
  });
  assert.equal(edited.project.revision, 3);
  assert.equal(edited.project.clips[0].text, "只改字幕，不渲染");
  assert.equal(edited.project.assets.length, 0);
  assert.equal(edited.project.canvas.width, 1920);

  const undone = await store.undo(created.id, { expectedRevision: 3 });
  assert.equal(undone.project.revision, 4);
  assert.equal(undone.project.clips[0].text, "第一版");
  assert.equal(undone.history.canRedo, true);
  const redone = await store.redo(created.id, { expectedRevision: 4 });
  assert.equal(redone.project.revision, 5);
  assert.equal(redone.project.clips[0].text, "只改字幕，不渲染");

  const reopened = new ProjectStore({ dataDir: path.join(root, "data") });
  await reopened.init();
  const persisted = await reopened.getProject(created.id);
  assert.equal(persisted.revision, 5);
  assert.equal(persisted.clips[0].text, "只改字幕，不渲染");
  assert.equal((await reopened.listProjects({ sessionId: "s-abc" }))[0].clipCount, 1);
  unsubscribe();
});

test("media import copies into the managed library and probes metadata", async (t) => {
  const root = await tempDir();
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = await makeFixtures(root);
  const store = new ProjectStore({ dataDir: path.join(root, "data") });
  await store.init();
  const project = await store.createProject({ name: "导入测试" });
  const imported = await store.importAssetFromPath(project.id, fixtures.video);
  assert.equal(imported.asset.kind, "video");
  assert.equal(imported.asset.hasAudio, true);
  assert.equal(imported.asset.width, 640);
  assert.equal(imported.asset.height, 360);
  assert.ok(Math.abs(imported.asset.durationMs - 4000) < 80);
  assert.equal(imported.project.revision, 2);
  assert.equal(imported.project.assets.length, 1);
  const files = store.getAssetFiles(imported.project, imported.asset.id);
  assert.equal(files.file.startsWith(store.assetsDir), true);
  assert.notEqual(files.file, fixtures.video, "imported media is copied, not referenced in place");
});

test("reference asset stays on disk: zero copied video bytes, idempotent path registration, cached poster only", async (t) => {
  const root = await tempDir();
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = await makeFixtures(root);
  const before = await stat(fixtures.video);
  const store = new ProjectStore({ dataDir: path.join(root, "data") });
  await store.init();
  const project = await store.createProject({ name: "引用测试" });
  assert.deepEqual(await readdir(store.assetsDir), []);
  const linked = await store.referenceAssetFromPath(project.id, fixtures.video);
  assert.equal(linked.reused, false);
  assert.equal(linked.asset.sourceType, "reference");
  assert.equal(linked.asset.sourcePath.toLowerCase(), fixtures.video.toLowerCase());
  assert.equal(linked.asset.size, before.size);
  assert.equal(linked.asset.width, 640);
  assert.equal(linked.asset.height, 360);
  assert.equal(linked.project.revision, 2);
  assert.deepEqual(await readdir(store.assetsDir), [], "library assets directory has no copied video or poster");
  const files = store.getAssetFiles(linked.project, linked.asset.id);
  assert.equal(files.file, linked.asset.sourcePath);
  assert.ok(files.poster.startsWith(store.postersDir), "small poster lives in the separate cache directory");
  assert.equal((await stat(files.poster)).isFile(), true);
  assert.equal((await stat(fixtures.video)).mtimeMs, before.mtimeMs, "read-only reference never modifies the original");
  const again = await store.referenceAssetFromPath(project.id, fixtures.video);
  assert.equal(again.reused, true);
  assert.equal(again.asset.id, linked.asset.id);
  assert.equal(again.project.revision, 2);
  assert.equal(again.project.assets.length, 1);
});

test("AI task activity updates in place and is replayed per project without touching project revisions", async (t) => {
  const root = await tempDir();
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProjectStore({ dataDir: path.join(root, "data") });
  await store.init();
  const first = await store.createProject({ name: "任务一" });
  const second = await store.createProject({ name: "任务二" });
  const events = [];
  const unsubscribe = store.subscribe(first.id, (project, meta) => events.push({ project, meta }));
  store.recordActivity(first.id, { id: "task_demo", status: "running", tool: "cutflow_edit", label: "AI 正在编辑时间线", detail: "2 个操作" });
  store.recordActivity(first.id, { id: "task_demo", status: "completed", tool: "cutflow_edit", label: "编辑已同步到画面", detail: "修改字幕", revision: 2 });
  assert.equal(events.length, 2);
  assert.equal(events[0].project, null, "task lifecycle events are not project mutation broadcasts");
  assert.deepEqual(events.map((entry) => entry.meta.status), ["running", "completed"]);
  assert.equal(events[0].meta.at, events[1].meta.at, "in-place update keeps the original start time");
  const history = store.getActivityHistory(first.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].status, "completed");
  assert.equal(history[0].detail, "修改字幕");
  assert.deepEqual(store.getActivityHistory(second.id), []);
  assert.equal((await store.getProject(first.id)).revision, 1, "task progress mirroring does not bump the revision");
  unsubscribe();
});
