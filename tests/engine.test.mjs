import assert from "node:assert/strict";
import test from "node:test";
import { applyOperations, createInitialProject, defaultTextStyle, timelineDurationMs } from "../src/host/engine.js";

function fixtureProject() {
  const project = createInitialProject({ id: "prj_engine001", name: "引擎测试", sessionId: "session-1", workspacePath: "C:\\work\\demo" });
  project.assets.push(
    { id: "asset_video", name: "访谈", kind: "video", ext: ".mp4", mime: "video/mp4", durationMs: 10000, width: 1920, height: 1080, hasVideo: true, hasAudio: true },
    { id: "asset_image", name: "插图", kind: "image", ext: ".png", mime: "image/png", durationMs: null, width: 1200, height: 800, hasVideo: true, hasAudio: false },
    { id: "asset_audio", name: "配乐", kind: "audio", ext: ".wav", mime: "audio/wav", durationMs: 8000, hasVideo: false, hasAudio: true },
  );
  return project;
}

test("initial project has a versioned, normalized timeline", () => {
  const project = fixtureProject();
  assert.equal(project.schemaVersion, 1);
  assert.equal(project.revision, 1);
  assert.deepEqual(project.canvas, { width: 1920, height: 1080, fps: 30, background: "#101418" });
  assert.deepEqual(project.clips, []);
  assert.equal(timelineDurationMs(project), 0);
});

test("one transaction adds every track type and derives sensible text defaults", () => {
  const original = fixtureProject();
  const { project, summaries, changedClipIds } = applyOperations(original, [
    { type: "add_clip", id: "clip_main", track: "video", assetId: "asset_video", startMs: 0, durationMs: 10000 },
    { type: "add_clip", id: "clip_title", track: "title", text: "第一章 · 出发", startMs: 500, durationMs: 2500 },
    { type: "add_clip", id: "clip_cap", track: "caption", text: "这是一句需要反复推敲的字幕", startMs: 1000, durationMs: 3000 },
    { type: "add_clip", id: "clip_pic", track: "overlay", assetId: "asset_image", startMs: 3000, durationMs: 1800, frame: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 }, opacity: 0.9 },
    { type: "add_clip", id: "clip_bgm", track: "audio", assetId: "asset_audio", startMs: 500, durationMs: 7000, volume: 0.35 },
  ]);
  assert.equal(original.clips.length, 0, "pure kernel must not mutate its input");
  assert.equal(project.clips.length, 5);
  assert.equal(changedClipIds.length, 5);
  assert.equal(summaries.length, 5);
  const title = project.clips.find((clip) => clip.id === "clip_title");
  const caption = project.clips.find((clip) => clip.id === "clip_cap");
  assert.equal(title.type, "text");
  assert.equal(title.style.align, "top");
  assert.equal(title.style.bold, true);
  assert.equal(caption.style.align, "bottom");
  assert.equal(caption.style.backgroundOpacity, 0.72);
  assert.deepEqual(defaultTextStyle("caption"), caption.style);
  const pic = project.clips.find((clip) => clip.id === "clip_pic");
  assert.equal(pic.type, "image");
  assert.equal(pic.frame.w, 0.6);
  assert.equal(pic.opacity, 0.9);
  assert.equal(timelineDurationMs(project), 10000);
  assert.equal("sourceInMs" in pic, false, "images have no source offset");
});

test("editing one caption is a tiny pure JSON change, no render path involved", () => {
  const base = fixtureProject();
  const first = applyOperations(base, [{ type: "add_clip", id: "clip_cap", track: "caption", text: "旧字幕", startMs: 1000, durationMs: 3000 }]).project;
  const second = applyOperations(first, [{ type: "update_clip", clipId: "clip_cap", patch: { text: "只改这一句字幕", style: { color: "#FFE066", fontSize: 72 } } }]).project;
  assert.equal(first.clips[0].text, "旧字幕");
  assert.equal(second.clips[0].text, "只改这一句字幕");
  assert.equal(second.clips[0].style.color, "#FFE066");
  assert.equal(second.clips[0].style.fontSize, 72);
  assert.equal(second.clips[0].style.backgroundOpacity, first.clips[0].style.backgroundOpacity);
  assert.deepEqual(second.assets, first.assets, "editing a subtitle does not touch media");
  assert.deepEqual(second.canvas, first.canvas);
});

test("split, duplicate, move, trim and delete preserve non-destructive source offsets", () => {
  let project = fixtureProject();
  project = applyOperations(project, [{ type: "add_clip", id: "clip_main", track: "video", assetId: "asset_video", startMs: 1000, durationMs: 9000, sourceInMs: 500 }]).project;
  const split = applyOperations(project, [{ type: "split_clip", clipId: "clip_main", atMs: 4000, id: "clip_right" }]);
  project = split.project;
  const left = project.clips.find((clip) => clip.id === "clip_main");
  const right = project.clips.find((clip) => clip.id === "clip_right");
  assert.equal(left.startMs, 1000);
  assert.equal(left.durationMs, 3000);
  assert.equal(left.sourceInMs, 500);
  assert.equal(right.startMs, 4000);
  assert.equal(right.durationMs, 6000);
  assert.equal(right.sourceInMs, 3500);
  project = applyOperations(project, [
    { type: "update_clip", clipId: "clip_right", patch: { startMs: 5500, durationMs: 4500, sourceInMs: 5000 } },
    { type: "duplicate_clip", clipId: "clip_right", id: "clip_copy", startMs: 11000 },
    { type: "remove_clip", clipId: "clip_main" },
  ]).project;
  assert.deepEqual(project.clips.map((clip) => clip.id), ["clip_right", "clip_copy"]);
  assert.equal(project.clips[1].sourceInMs, 5000);
  assert.equal(timelineDurationMs(project), 15500);
});

test("a failed operation rolls back the entire transaction", () => {
  const project = fixtureProject();
  const before = structuredClone(project);
  assert.throws(
    () => applyOperations(project, [
      { type: "add_clip", id: "clip_cap", track: "caption", text: "第一步本应成功", startMs: 0, durationMs: 1000 },
      { type: "update_clip", clipId: "missing", patch: { text: "失败" } },
    ]),
    (error) => error.code === "NOT_FOUND",
  );
  assert.deepEqual(project, before);
});

test("invalid media ranges and wrong tracks are rejected with readable errors", () => {
  const project = fixtureProject();
  assert.throws(
    () => applyOperations(project, [{ type: "add_clip", track: "video", assetId: "asset_video", startMs: 0, durationMs: 5000, sourceInMs: 7000 }]),
    (error) => error.code === "SOURCE_RANGE" && /最多可用 3000 ms/.test(error.message),
  );
  assert.throws(
    () => applyOperations(project, [{ type: "add_clip", track: "audio", assetId: "asset_video", startMs: 0, durationMs: 1000 }]),
    (error) => error.code === "INVALID_ASSET",
  );
  assert.throws(
    () => applyOperations(project, [{ type: "add_clip", track: "overlay", assetId: "asset_audio", startMs: 0, durationMs: 1000 }]),
    (error) => error.code === "INVALID_ASSET",
  );
  assert.throws(
    () => applyOperations(project, [{ type: "set_canvas", width: 1081, height: 1920 }]),
    (error) => error.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => applyOperations(project, [{ type: "add_clip", track: "caption", text: "   ", startMs: 0, durationMs: 1000 }]),
    (error) => error.code === "INVALID_ARGUMENT",
  );
});

test("canvas presets change dimensions without rewriting normalized clip geometry", () => {
  let project = fixtureProject();
  project = applyOperations(project, [
    { type: "add_clip", id: "clip_pic", track: "overlay", assetId: "asset_image", startMs: 0, durationMs: 3000, frame: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 } },
    { type: "set_canvas", width: 1080, height: 1920, fps: 24, background: "#000000" },
    { type: "rename_project", name: "竖版短片" },
  ]).project;
  assert.deepEqual(project.canvas, { width: 1080, height: 1920, fps: 24, background: "#000000" });
  assert.equal(project.name, "竖版短片");
  assert.deepEqual(project.clips[0].frame, { x: 0.1, y: 0.2, w: 0.5, h: 0.4 });
});

test("visual fill modes: contain is the default and cover enables a center crop for a new aspect ratio", () => {
  let project = fixtureProject();
  project = applyOperations(project, [
    { type: "add_clip", id: "clip_main", track: "video", assetId: "asset_video", startMs: 0, durationMs: 5000 },
    { type: "set_canvas", width: 1080, height: 1440 },
    { type: "update_clip", clipId: "clip_main", patch: { fit: "cover" } },
  ]).project;
  assert.equal(project.clips[0].fit, "cover");
  assert.equal(project.canvas.width, 1080);
  assert.equal(project.canvas.height, 1440);
  assert.throws(
    () => applyOperations(project, [{ type: "update_clip", clipId: "clip_main", patch: { fit: "stretch" } }]),
    (error) => error.code === "INVALID_ARGUMENT" && /contain/.test(error.message),
  );
});
