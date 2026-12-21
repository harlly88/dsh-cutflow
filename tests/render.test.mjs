import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, rm, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { CutflowHost } from "../src/host/app.js";
import { buildAss } from "../src/host/ass.js";
import { applyOperations, createInitialProject } from "../src/host/engine.js";
import { buildRenderPlan } from "../src/host/render.js";
import { makeFixtures, tempDir, waitForJob } from "./helpers.mjs";

const execFileAsync = promisify(execFile);

test("ASS layer renders Chinese captions and escapes override syntax", () => {
  let project = createInitialProject({ id: "prj_ass00001" });
  project = applyOperations(project, [
    { type: "add_clip", id: "clip_title", track: "title", text: "第一章 {不是标签}", startMs: 0, durationMs: 2000 },
    { type: "add_clip", id: "clip_cap", track: "caption", text: "第一行\n第二行", startMs: 500, durationMs: 1500, style: { bold: true, color: "#FFE066" } },
  ]).project;
  const ass = buildAss(project);
  assert.match(ass, /PlayResX: 1920/);
  assert.match(ass, /Microsoft YaHei/);
  assert.match(ass, /第一章 ｛不是标签｝/);
  assert.match(ass, /第一行\\N第二行/);
  assert.match(ass, /&H0066E0FF/);
  assert.match(ass, /Dialogue: 0,0:00:00\.50,0:00:02\.00/);
});

test("pure render plan describes a native ffmpeg graph without executing it", () => {
  let project = createInitialProject({ id: "prj_plan0001", name: "Plan" });
  project.assets.push({ id: "a_img", name: "图", kind: "image", ext: ".png", mime: "image/png", durationMs: null, hasVideo: true, hasAudio: false });
  project = applyOperations(project, [
    { type: "add_clip", id: "clip_pic", track: "overlay", assetId: "a_img", startMs: 1000, durationMs: 1500 },
    { type: "add_clip", id: "clip_cap", track: "caption", text: "字幕", startMs: 1000, durationMs: 1200 },
  ]).project;
  const plan = buildRenderPlan(project, new Map([["a_img", "C:\\media\\insert.png"]]), { outputPath: "C:\\exports\\out.mp4" });
  assert.match(plan.ass, /字幕/);
  const graph = plan.args[plan.args.indexOf("-filter_complex") + 1];
  assert.equal(graph.includes("overlay=x=0:y=0:eof_action=pass:repeatlast=0"), true);
  assert.equal(plan.args.includes("libx264"), true);
  assert.equal(plan.args.includes("aac"), true);
  assert.ok(graph.includes("ass=filename=captions.ass"));
  assert.equal(plan.args.at(-1), "C:\\exports\\out.mp4");
  assert.ok(plan.args.indexOf("-i") > 0);
  assert.equal(plan.durationMs, 2500);
});

test("cover mode fills a portrait canvas with a center crop instead of letterboxing", () => {
  let project = createInitialProject({ id: "prj_cover001", width: 1080, height: 1440 });
  project.assets.push({ id: "a_video", name: "竖屏素材", kind: "video", ext: ".mp4", mime: "video/mp4", durationMs: 5000, hasVideo: true, hasAudio: false });
  project = applyOperations(project, [
    { type: "add_clip", id: "clip_main", track: "video", assetId: "a_video", startMs: 0, durationMs: 5000, fit: "cover" },
  ]).project;
  assert.equal(project.canvas.width, 1080);
  assert.equal(project.canvas.height, 1440);
  const plan = buildRenderPlan(project, new Map([["a_video", "C:\\media\\portrait.mp4"]]), { outputPath: "C:\\exports\\vertical.mp4" });
  const graph = plan.args[plan.args.indexOf("-filter_complex") + 1];
  assert.match(graph, /scale=1080:1440:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1440/);
  assert.equal(graph.includes("pad=1080:1440"), false);
  assert.equal(graph.includes("scale=1080:1440:force_original_aspect_ratio=decrease"), false);
});

test("dense jump cuts use one-input split/trim/concat script that fits Windows argv limits", () => {
  let project = createInitialProject({ id: "prj_jumpcuts1", name: "口播精剪", width: 1080, height: 1440 });
  project.assets.push({ id: "a_talk", name: "口播", kind: "video", ext: ".mp4", mime: "video/mp4", durationMs: 300000, width: 1080, height: 1920, hasVideo: true, hasAudio: true });
  const ops = [];
  let outStart = 0;
  for (let i = 0; i < 150; i += 1) {
    const durationMs = 800 + (i % 5) * 37;
    ops.push({ type: "add_clip", id: `clip_talk${i}`, track: "video", assetId: "a_talk", startMs: outStart, durationMs, sourceInMs: i * 1000, fit: "cover" });
    outStart += durationMs;
  }
  ops.push({ type: "add_clip", id: "clip_cap", track: "caption", text: "一条字幕", startMs: 100, durationMs: 1500 });
  project = applyOperations(project, ops).project;
  const plan = buildRenderPlan(project, new Map([["a_talk", "C:\\media\\talk.mp4"]]), { outputPath: "C:\\exports\\edited.mp4" });
  assert.equal(plan.mode, "jump-cut-concat");
  assert.equal(plan.inputCount, 1);
  assert.equal(plan.args.filter((arg) => arg === "-i").length, 1);
  assert.ok(plan.args.join(" ").length < 32000, `argv length ${plan.args.join(" ").length}`);
  assert.equal(plan.args[plan.args.indexOf("-/filter_complex") + 1], "cutflow-filter.txt");
  assert.ok(plan.filterScript.length > 5000);
  const graph = plan.filterScript;
  assert.match(graph, /\[0:v\]split=150\[vs0\]/);
  assert.match(graph, /trim=start_frame=\d+:end_frame=\d+/);
  assert.match(graph, /atrim=start_sample=\d+:end_sample=\d+/);
  assert.match(graph, /concat=n=150:v=1:a=0\[vcat\]/);
  assert.match(graph, /concat=n=150:v=0:a=1\[acat\]/);
  assert.match(graph, /\[vcat\]setpts=N\/\(30\*TB\),/);
  assert.match(graph, /\[acat\]asetpts=N\/SR\/TB,volume=1\[aout\]/);
  assert.match(graph, /ass=filename=captions\.ass\[vout\]/);
  assert.match(graph, /crop=1080:1440/);
});

test("dense jump cuts with static transparent image overlays stay on the single-decode fast path", () => {
  let project = createInitialProject({ id: "prj_graphics1", name: "口播加图解", width: 1080, height: 1440 });
  project.assets.push(
    { id: "a_talk", name: "口播", kind: "video", ext: ".mp4", mime: "video/mp4", durationMs: 300000, width: 1080, height: 1920, hasVideo: true, hasAudio: true },
    { id: "a_card", name: "爻辞卡", kind: "image", ext: ".png", mime: "image/png", durationMs: null, width: 1000, height: 450, hasVideo: true, hasAudio: false },
  );
  const ops = [];
  let outStart = 0;
  for (let i = 0; i < 20; i += 1) {
    ops.push({ type: "add_clip", id: `clip_talk${i}`, track: "video", assetId: "a_talk", startMs: outStart, durationMs: 1200, sourceInMs: i * 1000, fit: "cover" });
    outStart += 1200;
  }
  ops.push({ type: "add_clip", id: "clip_card", track: "overlay", assetId: "a_card", startMs: 3300, durationMs: 4000, frame: { x: 0.1, y: 0.5, w: 0.8, h: 0.3 } });
  ops.push({ type: "add_clip", id: "clip_cap", track: "caption", text: "字幕总在最上层", startMs: 100, durationMs: 1500 });
  project = applyOperations(project, ops).project;
  const plan = buildRenderPlan(project, new Map([["a_talk", "C:\\media\\talk.mp4"], ["a_card", "C:\\media\\card.png"]]), { outputPath: "C:\\exports\\graphics.mp4" });
  assert.equal(plan.mode, "jump-cut-concat");
  assert.equal(plan.inputCount, 2);
  assert.equal(plan.args.filter((arg) => arg === "-loop").length, 1);
  const graph = plan.filterScript;
  assert.match(graph, /\[vcat\]setpts=N\/\(30\*TB\),scale=1080:1440:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1440,setsar=1,format=rgba\[basev\];/);
  assert.match(graph, /\[1:v\]setpts=PTS-STARTPTS,fps=30,scale=864:432:force_original_aspect_ratio=decrease:flags=lanczos,pad=864:432/);
  assert.match(graph, /\[basev\]\[ov0\]overlay=x=108:y=720:eof_action=pass:repeatlast=0:enable='between\(t,3\.3,7\.3\)'\[comp0\];/);
  assert.match(graph, /\[comp0\]format=yuv420p,ass=filename=captions\.ass\[vout\];/);
  assert.ok(graph.indexOf("[ov0]") < graph.indexOf("ass=filename=captions.ass"), "burned captions are applied after transparent graphics");
});

test("dense jump cuts can open with a silent still cover card without leaving the single-decode fast path", () => {
  let project = createInitialProject({ id: "prj_coverr14", name: "片头封面口播", width: 1080, height: 1440 });
  project.assets.push(
    { id: "a_talk", name: "口播", kind: "video", ext: ".mp4", mime: "video/mp4", durationMs: 300000, width: 1080, height: 1920, hasVideo: true, hasAudio: true },
    { id: "a_cover", name: "封面", kind: "image", ext: ".jpg", mime: "image/jpeg", durationMs: null, width: 1080, height: 1440, hasVideo: true, hasAudio: false },
    { id: "a_card", name: "图解", kind: "image", ext: ".png", mime: "image/png", durationMs: null, width: 460, height: 380, hasVideo: true, hasAudio: false },
  );
  const ops = [
    { type: "add_clip", id: "clip_cover", track: "video", assetId: "a_cover", startMs: 0, durationMs: 2000, fit: "cover" },
  ];
  let outStart = 2000;
  for (let i = 0; i < 10; i += 1) {
    ops.push({ type: "add_clip", id: `clip_talk${i}`, track: "video", assetId: "a_talk", startMs: outStart, durationMs: 1200, sourceInMs: i * 1000, fit: "cover" });
    outStart += 1200;
  }
  ops.push({ type: "add_clip", id: "clip_card", track: "overlay", assetId: "a_card", startMs: 5300, durationMs: 3000, frame: { x: 0.3, y: 0.6, w: 0.4, h: 0.25 } });
  ops.push({ type: "add_clip", id: "clip_cap", track: "caption", text: "封面后口播字幕", startMs: 2200, durationMs: 1500 });
  project = applyOperations(project, ops).project;
  const plan = buildRenderPlan(project, new Map([["a_talk", "C:\\media\\talk.mp4"], ["a_cover", "C:\\media\\cover.jpg"], ["a_card", "C:\\media\\card.png"]]), { outputPath: "C:\\exports\\cover.mp4" });
  assert.equal(plan.mode, "jump-cut-concat");
  assert.equal(plan.inputCount, 3);
  assert.equal(plan.durationMs, 14000);
  const graph = plan.filterScript;
  assert.match(graph, /\[1:v\]setpts=PTS-STARTPTS,fps=30,scale=1080:1440:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1440,setsar=1,format=rgba\[intro0\];/);
  assert.match(graph, /\[vcat\]setpts=N\/\(30\*TB\),scale=1080:1440:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1440,setsar=1,format=rgba\[mainbase\];/);
  assert.match(graph, /\[intro0\]\[mainbase\]concat=n=2:v=1:a=0\[basev\];/);
  assert.match(graph, /\[2:v\]setpts=PTS-STARTPTS,fps=30,scale=432:360:/);
  assert.match(graph, /\[acat\]asetpts=N\/SR\/TB,volume=1,adelay=2000:all=1\[aout\]/);
  assert.match(graph, /ass=filename=captions\.ass\[vout\]/);
  assert.equal(plan.args.filter((arg) => arg === "-loop").length, 2, "cover and overlay are both still-image inputs");
});

test("real export: edits stay render-free, explicit MP4 export composites video, image, captions and audio", async (t) => {
  const root = await tempDir();
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = await makeFixtures(root);
  const host = await new CutflowHost({ dataDir: path.join(root, "data") }).init();
  t.after(() => host.dispose());
  let project = await host.store.createProject({ name: "协作成片", workspacePath: root });
  const video = await host.store.importAssetFromPath(project.id, fixtures.video);
  const image = await host.store.importAssetFromPath(project.id, fixtures.image);
  const audio = await host.store.importAssetFromPath(project.id, fixtures.audio);
  project = await host.store.getProject(project.id);
  const edit = await host.store.applyOperations(project.id, {
    expectedRevision: project.revision,
    requestId: "integration-edit-1",
    operations: [
      { type: "add_clip", id: "clip_main", track: "video", assetId: video.asset.id, startMs: 0, durationMs: 3500 },
      { type: "add_clip", id: "clip_title", track: "title", text: "Cutflow 协作剪辑", startMs: 100, durationMs: 1800 },
      { type: "add_clip", id: "clip_cap", track: "caption", text: "改字幕不需要重新渲染。", startMs: 2000, durationMs: 1500 },
      { type: "add_clip", id: "clip_pic", track: "overlay", assetId: image.asset.id, startMs: 1200, durationMs: 900, frame: { x: 0.25, y: 0.2, w: 0.5, h: 0.6 }, opacity: 0.95 },
      { type: "add_clip", id: "clip_bgm", track: "audio", assetId: audio.asset.id, startMs: 500, durationMs: 1800, volume: 0.25 },
    ],
  });
  assert.equal(edit.renderJobsStarted, 0);
  assert.equal(host.exporter.list(project.id).length, 0, "editing must never enqueue a render");
  project = edit.project;

  const changed = await host.store.applyOperations(project.id, {
    expectedRevision: project.revision,
    operations: [{ type: "update_clip", clipId: "clip_cap", patch: { text: "只改字幕，成片导出时才编码。" } }],
  });
  assert.equal(host.exporter.list(project.id).length, 0, "caption edits must not enqueue a render");
  project = changed.project;

  const submitted = await host.exporter.start(project.id, { expectedRevision: project.revision });
  assert.equal(submitted.status === "queued" || submitted.status === "rendering", true);
  assert.ok(submitted.id.startsWith("render_"));
  const job = await waitForJob(host, submitted.id);
  assert.equal(job.status, "completed", job.error || job.message);
  assert.equal(job.progress, 100);
  assert.equal(job.url, `/cutflow/api/jobs/${job.id}/download`);
  const output = host.store.getExportPath(job.id);
  await access(output);
  const info = await stat(output);
  assert.ok(info.size > 20_000, `expected non-trivial MP4, got ${info.size} bytes`);

  const ffprobe = await execFileAsync("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", output,
  ], { windowsHide: true });
  const meta = JSON.parse(ffprobe.stdout);
  const v = meta.streams.find((stream) => stream.codec_type === "video");
  const a = meta.streams.find((stream) => stream.codec_type === "audio");
  assert.equal(v.codec_name, "h264");
  assert.equal(v.width, 1920);
  assert.equal(v.height, 1080);
  assert.equal(a.codec_name, "aac");
  assert.ok(Math.abs(Number(meta.format.duration) - 3.5) < 0.25, `duration ${meta.format.duration}`);

  // Verify the saved snapshot is frozen: changing the live project cannot mutate the completed job.
  assert.equal(host.exporter.get(job.id).projectRevision, project.revision);
  const next = await host.store.applyOperations(project.id, {
    expectedRevision: project.revision,
    operations: [{ type: "update_clip", clipId: "clip_cap", patch: { text: "导出之后继续改字幕" } }],
  });
  assert.ok(next.project.revision > host.exporter.get(job.id).projectRevision);
  assert.equal(host.exporter.get(job.id).status, "completed");
});
