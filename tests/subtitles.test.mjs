import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { readFile, rm, writeFile } from "node:fs/promises";
import { CutflowHost } from "../src/host/app.js";
import { ProjectStore } from "../src/host/store.js";
import { decodeSubtitleBuffer, encodeSubtitleText, normalizeSubtitleText, parseSubtitleBuffer, parseSubtitleText } from "../src/host/subtitles.js";
import { tempDir } from "./helpers.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitUntil(probe, { timeout = 6000, interval = 40, label = "condition" } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(interval);
  }
}

test("subtitle parser: SRT/WebVTT, multiline text, BOM/UTF-16, markup and helpful errors", () => {
  const srt = "\uFEFF1\r\n00:00:00,500 --> 00:00:02,250\r\n第一行\r\n第二行\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\n<i>OK</i> & 你好\r\n";
  const parsed = parseSubtitleBuffer(Buffer.from(srt, "utf8"), ".srt");
  assert.equal(parsed.format, "srt");
  assert.equal(parsed.cueCount, 2);
  assert.equal(parsed.durationMs, 4000);
  assert.equal(parsed.cues[0].startMs, 500);
  assert.equal(parsed.cues[0].endMs, 2250);
  assert.equal(parsed.cues[0].text, "第一行\n第二行");
  assert.equal(parsed.cues[1].text, "OK & 你好");

  const vtt = "WEBVTT\n\nNOTE a comment\n\ncue-1\n00:01.000 --> 00:03.500 align:start position:10%\nHello <b>world</b>\nsecond line\n\n00:04.000 --> 00:05.250\n再次\n";
  const web = parseSubtitleBuffer(Buffer.from(vtt, "utf8"), ".vtt");
  assert.equal(web.format, "vtt");
  assert.deepEqual(web.cues.map((cue) => [cue.startMs, cue.endMs, cue.text]), [
    [1000, 3500, "Hello world\nsecond line"],
    [4000, 5250, "再次"],
  ]);

  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("1\n00:00:00,000 --> 00:00:01,000\n中文\n", "utf16le")]);
  assert.equal(parseSubtitleBuffer(utf16, ".srt").cues[0].text, "中文");
  assert.equal(normalizeSubtitleText("\uFEFF一\r\n二\r三"), "一\n二\n三");
  const roundtrip16 = encodeSubtitleText("第一行\n第二行", { encoding: "utf16le", eol: "\r\n" });
  assert.deepEqual([...roundtrip16.subarray(0, 2)], [0xff, 0xfe]);
  assert.equal(decodeSubtitleBuffer(roundtrip16), "第一行\r\n第二行");

  assert.throws(() => parseSubtitleText("1\n00:00:02,000 --> 00:00:01,000\n时间反了\n"), (error) => error.code === "INVALID_SUBTITLE");
  assert.throws(() => parseSubtitleBuffer(Buffer.from("not a subtitle"), ".srt"), (error) => error.code === "INVALID_SUBTITLE");
});

test("referenced SRT auto-loads to captions, keeps styles/ids and hot-reloads on external saves", async (t) => {
  const root = await tempDir("cutflow-subtitle-store-");
  const store = new ProjectStore({ dataDir: path.join(root, "data"), subtitlePollMs: 30 });
  t.after(async () => { store.dispose(); await rm(root, { recursive: true, force: true }); });
  await store.init();
  const srtPath = path.join(root, "口播字幕.srt");
  const v1 = "1\r\n00:00:00,500 --> 00:00:02,200\r\n第一句\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\n第二句\r\n";
  const v2 = v1.replace("第一句", "第一句 已改");
  const v3 = v2 + "\r\n3\r\n00:00:04,500 --> 00:00:06,000\r\n第三句\r\n";
  const v4 = v3.replace("第一句 已改", "第一句 已修复");
  await writeFile(srtPath, v1, "utf8");
  const project = await store.createProject({ name: "字幕联动" });
  await store.applyOperations(project.id, {
    expectedRevision: 1,
    operations: [{ type: "add_clip", id: "clip_legacy", track: "caption", text: "旧字幕", startMs: 0, durationMs: 900,
      style: { fontSize: 44, color: "#FFEEDD", background: "#112233", backgroundOpacity: 0.5, bold: true, align: "center" } }],
  });
  const events = [];
  store.subscribe(project.id, (current, meta) => events.push({ revision: current?.revision ?? null, meta }));

  const linked = await store.referenceAssetFromPath(project.id, srtPath);
  assert.equal(linked.asset.kind, "subtitle");
  assert.equal(linked.asset.sourceType, "reference");
  assert.equal(linked.asset.cueCount, 2);
  assert.equal(linked.subtitleAttached, true);
  assert.equal(linked.project.revision, 4);
  assert.equal(linked.project.assets.length, 1);
  assert.equal(linked.project.subtitleSource.assetId, linked.asset.id);
  let captions = linked.project.clips.filter((clip) => clip.track === "caption").sort((a, b) => a.startMs - b.startMs);
  assert.equal(captions.length, 2);
  assert.equal(captions[0].id, "clip_legacy", "existing caption ID/style are reused for the first cue");
  assert.equal(captions[0].text, "第一句");
  assert.deepEqual(captions[0].style, { fontSize: 44, color: "#FFEEDD", background: "#112233", backgroundOpacity: 0.5, bold: true, align: "center" });
  assert.equal(captions[1].text, "第二句");
  assert.equal(captions[1].subtitleAssetId, linked.asset.id);
  assert.equal(await readFile(srtPath, "utf8"), v1, "reference never modifies the original subtitle file");
  assert.ok(events.some((event) => event.meta?.type === "subtitle-attached" && event.meta.cueCount === 2));
  assert.equal(store.getActivityHistory(project.id).length, 0, "subtitle saves do not pollute the AI task feed");

  // External editor save -> content hash poll -> same SSE project event -> caption text refreshed.
  await writeFile(srtPath, v2, "utf8");
  const afterV2 = await waitUntil(async () => {
    const current = await store.getProject(project.id);
    return current.clips.find((clip) => clip.id === "clip_legacy")?.text === "第一句 已改" ? current : null;
  }, { label: "watcher to reload modified subtitle" });
  assert.equal(afterV2.revision, 5);
  captions = afterV2.clips.filter((clip) => clip.track === "caption").sort((a, b) => a.startMs - b.startMs);
  assert.equal(captions[0].id, "clip_legacy");
  assert.deepEqual(captions[0].style.fontSize, 44, "restyle or restyle-free caption styling survives a file reload");
  assert.ok(events.some((event) => event.meta?.type === "subtitle-reloaded" && event.revision === 5 && event.meta.actor === "system"));

  // A manual caption added later is not owned by the subtitle file and survives a later reload.
  await store.applyOperations(project.id, {
    expectedRevision: afterV2.revision,
    operations: [{ type: "add_clip", id: "clip_manual", track: "caption", text: "手动补一句", startMs: 8000, durationMs: 1000 }],
  });
  await writeFile(srtPath, v3, "utf8");
  const afterV3 = await waitUntil(async () => {
    const current = await store.getProject(project.id);
    return current.subtitleSource?.cueCount === 3 ? current : null;
  }, { label: "watcher to reload added cue" });
  captions = afterV3.clips.filter((clip) => clip.track === "caption").sort((a, b) => a.startMs - b.startMs);
  assert.deepEqual(captions.map((clip) => clip.text), ["第一句 已改", "第二句", "第三句", "手动补一句"]);
  assert.equal(captions[0].id, "clip_legacy");
  assert.equal(captions.at(-1).id, "clip_manual");
  assert.equal(captions.at(-1).subtitleAssetId, undefined);

  // Broken intermediate save: keep the previous captions untouched, notify once, recover on next valid save.
  const goodRevision = afterV3.revision;
  const goodClips = afterV3.clips;
  await writeFile(srtPath, "这不是字幕，只是一段误保存的文字", "utf8");
  await waitUntil(() => events.some((event) => event.meta?.type === "subtitle-sync-error" && event.meta.assetId === linked.asset.id), { label: "subtitle parse error event" });
  const afterBad = await store.getProject(project.id);
  assert.equal(afterBad.revision, goodRevision, "invalid file must not increment revision");
  assert.deepEqual(afterBad.clips, goodClips, "invalid file leaves the caption track at its last good state");
  assert.ok(events.some((event) => event.meta?.type === "subtitle-sync-error" && /字幕文件无效/.test(event.meta.label)));

  await writeFile(srtPath, v4, "utf8");
  const afterFix = await waitUntil(async () => {
    const current = await store.getProject(project.id);
    return current.clips.find((clip) => clip.id === "clip_legacy")?.text === "第一句 已修复" ? current : null;
  }, { label: "watcher to recover after fix" });
  assert.equal(afterFix.revision, goodRevision + 1);

  await assert.rejects(() => store.importAssetFromPath(project.id, srtPath), (error) => error.code === "SUBTITLE_REFERENCE_ONLY");
  const copySource = path.join(root, "copy-source.srt");
  await writeFile(copySource, v4, "utf8");
  await assert.rejects(() => store.importAssetFromTemp(project.id, copySource, "copy.srt"), (error) => error.code === "SUBTITLE_REFERENCE_ONLY");
  assert.equal(await readFile(srtPath, "utf8"), v4);
});

test("subtitle HTTP flow: directory lists .srt, reference auto-attaches, in-app editor read/save validates and refreshes, manual reload works, upload copy rejected", async (t) => {
  const root = await tempDir("cutflow-subtitle-http-");
  const host = await new CutflowHost({ dataDir: path.join(root, "data"), subtitlePollMs: 30 }).init();
  const server = http.createServer(host.handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve)); server.closeAllConnections?.();
    await host.dispose(); await rm(root, { recursive: true, force: true });
  });
  const srtPath = path.join(root, "live.srt");
  const srt = "1\n00:00:00,200 --> 00:00:01,400\n文件字幕一\n\n2\n00:00:01,800 --> 00:00:03,200\n文件字幕二\n";
  await writeFile(srtPath, srt, "utf8");
  const json = async (method, pathname, body, headers = {}) => {
    const response = await fetch(`${origin}${pathname}`, { method, headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, value: await response.json() };
  };
  const created = await json("POST", "/cutflow/api/projects", { name: "HTTP 字幕测试", workspacePath: root });
  assert.equal(created.status, 201);
  const id = created.value.id;
  const listing = await json("GET", `/cutflow/api/fs/list?path=${encodeURIComponent(root)}`);
  assert.equal(listing.status, 200);
  assert.equal(listing.value.entries.find((entry) => entry.name === "live.srt")?.kind, "subtitle");

  const linked = await json("POST", `/cutflow/api/projects/${id}/assets/reference`, { path: srtPath });
  assert.equal(linked.status, 201);
  assert.equal(linked.value.asset.kind, "subtitle");
  assert.equal(linked.value.asset.cueCount, 2);
  assert.equal(linked.value.subtitleAttached, true);
  assert.equal(linked.value.project.revision, 3);
  assert.deepEqual(linked.value.project.clips.map((clip) => clip.text), ["文件字幕一", "文件字幕二"]);
  assert.equal(linked.value.project.clips.every((clip) => clip.subtitleAssetId === linked.value.asset.id), true);

  const base = `/cutflow/api/projects/${id}/assets/${linked.value.asset.id}/subtitle`;
  const opened = await json("GET", base);
  assert.equal(opened.status, 200);
  assert.equal(opened.value.text, srt);
  assert.equal(opened.value.cueCount, 2);
  assert.match(opened.value.baseHash, /^[a-f0-9]{64}$/);
  assert.equal(opened.value.sourcePath, srtPath);
  assert.equal((await host.store.getProject(id)).revision, 3, "reading for the editor does not bump revision");

  const invalidText = "1\n00:00:02,000 --> 00:00:01,000\n坏时间\n";
  const invalidSave = await json("PUT", base, { text: invalidText, baseHash: opened.value.baseHash });
  assert.equal(invalidSave.status, 422);
  assert.equal(invalidSave.value.code, "INVALID_SUBTITLE");
  assert.equal(await readFile(srtPath, "utf8"), srt, "invalid editor text is never written to the original");
  assert.equal((await host.store.getProject(id)).revision, 3);

  const editedText = srt.replace("文件字幕一", "文件字幕一 编辑器修改");
  const staleSave = await json("PUT", base, { text: editedText, baseHash: "0".repeat(64) });
  assert.equal(staleSave.status, 409);
  assert.equal(staleSave.value.code, "SUBTITLE_STALE");
  assert.equal(await readFile(srtPath, "utf8"), srt, "a stale editor draft does not overwrite newer disk content");

  const editorSaved = await json("PUT", base, { text: editedText, baseHash: opened.value.baseHash });
  assert.equal(editorSaved.status, 200);
  assert.equal(editorSaved.value.revision, 4);
  assert.equal(editorSaved.value.cueCount, 2);
  assert.equal(await readFile(srtPath, "utf8"), editedText, "explicit editor save writes the original file");
  assert.equal(editorSaved.value.project.clips.find((clip) => clip.startMs === 200).text, "文件字幕一 编辑器修改");
  assert.match(editorSaved.value.summaries[0], /已保存字幕文件并重新载入字幕轨/);
  assert.notEqual(editorSaved.value.sourceHash, opened.value.baseHash);
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await host.store.getProject(id)).revision, 4, "watcher does not double-bump after an in-app save");

  const manual = await json("POST", `${base}/load`, {});
  assert.equal(manual.status, 200);
  assert.equal(manual.value.cueCount, 2);
  assert.equal(manual.value.project.revision, 5);
  assert.match(manual.value.summaries[0], /重新载入字幕轨/);

  const failedUpload = await fetch(`${origin}/cutflow/api/projects/${id}/assets?name=copy.srt`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: Buffer.from(srt) });
  const failedBody = await failedUpload.json();
  assert.equal(failedUpload.status, 415);
  assert.equal(failedBody.code, "SUBTITLE_REFERENCE_ONLY");

  // Editing the original file is observed without any HTTP request from the client.
  await writeFile(srtPath, editedText.replace("文件字幕一 编辑器修改", "文件字幕一 已改"), "utf8");
  const final = await waitUntil(async () => {
    const current = await host.store.getProject(id);
    return current.clips.find((clip) => clip.text.includes("已改")) ? current : null;
  }, { label: "HTTP host watcher to refresh project" });
  assert.equal(final.revision, 6);
  assert.equal(final.clips.find((clip) => clip.startMs === 200).text, "文件字幕一 已改");
});
