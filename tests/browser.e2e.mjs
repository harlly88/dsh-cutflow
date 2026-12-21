import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { startDevServer } from "../scripts/dev-server.mjs";
import { makeFixtures, tempDir } from "./helpers.mjs";

const execFileAsync = promisify(execFile);
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

async function waitUntil(probe, { timeout = 10_000, interval = 80, label = "condition" } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

test("full human + AI timeline workflow in the browser: import, native preview, edit, live sync, drag, trim, undo/redo, explicit export", { timeout: 150_000 }, async (t) => {
  assert.ok(existsSync(EDGE), "Microsoft Edge is required for the browser test");
  const root = await tempDir("cutflow-e2e-");
  const fixtures = await makeFixtures(root);
  const server = await startDevServer({ dataDir: path.join(root, "data"), workspacePath: fixtures.dir });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" && !/frame was detached/i.test(message.text())) consoleErrors.push(message.text()); });
  t.after(async () => {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });

  await page.goto(server.url("e2e-session"), { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cutflow-app"]');
  const projectId = await page.locator(".cutflow-root").getAttribute("data-project-id");
  assert.match(projectId, /^prj_[a-z0-9]+$/);
  assert.equal(await page.locator('[data-testid="import-button"]').innerText(), "引用素材");
  assert.equal(await page.locator('[data-testid="empty-import"]').innerText(), "引用素材");
  assert.equal(await page.locator('[data-testid="empty-caption"]').innerText(), "添加第一句字幕");
  assert.equal(await page.locator(".cf-stage-fit").evaluate((el) => getComputedStyle(el).cursor), "default", "empty monitor does not pretend to be playable");
  assert.equal((await server.host.store.getProject(projectId)).clips.length, 0);
  const revision = () => page.locator(".cutflow-root").getAttribute("data-revision");
  const storeProject = async () => server.host.store.getProject(projectId);
  assert.equal(server.host.exporter.list(projectId).length, 0);

  // Primary import: browse the original folder and register the existing video by path.
  // The bytes must remain in the source folder; the managed assets directory stays empty.
  await page.locator('[data-testid="import-button"]').click();
  await page.waitForSelector('[data-testid="reference-dialog"]');
  await page.waitForFunction(() => [...document.querySelectorAll(".cf-reference-row")].some((row) => row.textContent.includes("sample.mp4")));
  await page.locator(".cf-reference-row", { hasText: "sample.mp4" }).click();
  await page.locator('[data-testid="reference-confirm"]').click();
  await waitUntil(async () => (await storeProject()).assets.length === 1, { label: "referenced video asset" });
  const referenced = (await storeProject()).assets[0];
  assert.equal(referenced.sourceType, "reference");
  assert.equal(referenced.sourcePath.toLowerCase(), fixtures.video.toLowerCase());
  assert.equal(referenced.size, (await stat(fixtures.video)).size);
  assert.equal((await readdir(path.join(root, "data", "assets"))).length, 0, "referencing video copies no bytes into the Cutflow asset store");
  assert.equal(await page.locator('.cf-asset-card[data-source-type="reference"] .cf-asset-linked').innerText(), "引用");
  assert.equal(await page.locator('[data-testid="reference-dialog"]').count(), 0);

  // Explicit fallback for the remaining two small files: uploaded copies still work for images/audio.
  await page.locator('[data-testid="file-input"]').setInputFiles([fixtures.image, fixtures.audio]);
  await waitUntil(async () => (await storeProject()).assets.length === 3, { label: "three imported assets", timeout: 30_000 });
  await page.waitForFunction(() => document.querySelectorAll(".cf-asset-card").length === 3 && !document.querySelector(".cf-uploading"));
  assert.deepEqual((await storeProject()).assets.map((asset) => asset.kind).sort(), ["audio", "image", "video"]);
  assert.equal(server.host.exporter.list(projectId).length, 0, "importing media never renders");

  // Human adds a video and checks native playback advances without rendering.
  await page.locator(".cf-asset-card", { hasText: "sample" }).first().locator('button[title="加入主轨"]').click();
  await waitUntil(async () => (await storeProject()).clips.length === 1, { label: "main video clip" });
  await page.waitForSelector(".cf-clip-video");
  await page.waitForFunction(() => { const v = document.querySelector(".cf-visual-video video"); return v && v.readyState >= 2; });
  await page.locator('[data-testid="play-button"]').click();
  await waitUntil(async () => (await page.locator(".cf-visual-video video").evaluate((v) => !v.paused && v.currentTime > 0.25)), { label: "native video playback", timeout: 8000 });
  const playingClock = await page.locator('[data-testid="timecode"]').innerText();
  assert.notEqual(playingClock, "00:00.0", "master clock should advance during playback");
  await page.locator('[data-testid="play-button"]').click();
  await page.waitForTimeout(180);
  const pausedClock = await page.locator('[data-testid="timecode"]').innerText();
  await page.waitForTimeout(280);
  assert.equal(await page.locator('[data-testid="timecode"]').innerText(), pausedClock, "pausing freezes the master clock");
  assert.equal(server.host.exporter.list(projectId).length, 0, "playback never renders");

  // Seek to 1.0 s, add a caption and type its text in the inspector.
  const ruler = await page.locator('[data-testid="timeline-ruler"]').boundingBox();
  await page.mouse.click(ruler.x + 60, ruler.y + ruler.height / 2);
  await page.waitForTimeout(120);
  assert.equal(await page.locator('[data-testid="timecode"]').innerText(), "00:01.0");
  await page.locator(".cf-tool-add").nth(1).click();
  await page.waitForSelector(".cf-textarea");
  await page.locator(".cf-textarea").fill("让 AI 只改这一句字幕，不必重新渲染。");
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.type === "text")?.text === "让 AI 只改这一句字幕，不必重新渲染。", { label: "caption text save" });
  const afterCaption = await storeProject();
  const caption = afterCaption.clips.find((clip) => clip.type === "text");
  assert.equal(caption.track, "caption");
  assert.equal(caption.startMs, 1000);
  assert.equal(await page.locator(".cf-text-render").innerText(), caption.text);
  assert.equal(server.host.exporter.list(projectId).length, 0, "caption edits never render");
  assert.equal(await page.locator(".cf-zero-render-num").innerText(), "0");
  const beforeAiRevision = afterCaption.revision;

  // Simulate the DSH tool actor changing exactly one caption while the page stays open, including
  // the task lifecycle events the real registered tool wrapper emits to the progress mirror.
  const simulatedTaskId = "task_browser_ai_edit";
  server.host.store.recordActivity(projectId, { id: simulatedTaskId, actor: "ai", type: "task", tool: "cutflow_edit", status: "running", phase: "started", label: "AI 正在编辑时间线", detail: "1 个操作", at: new Date().toISOString() });
  await page.waitForFunction(() => document.querySelector(".cf-ai-running")?.textContent.includes("AI 正在编辑时间线"));
  const aiEdit = await server.host.store.applyOperations(projectId, {
    expectedRevision: beforeAiRevision,
    requestId: "browser-ai-simulation-1",
    actor: "ai",
    operations: [{ type: "update_clip", clipId: caption.id, patch: { text: "这是 AI 通过工具改的新字幕，页面自动同步。", style: { color: "#FFE066", fontSize: 72 } } }],
  });
  server.host.store.recordActivity(projectId, { id: simulatedTaskId, actor: "ai", type: "task", tool: "cutflow_edit", status: "completed", phase: "finished", label: "编辑已同步到画面", detail: aiEdit.summaries[0], revision: aiEdit.project.revision, at: new Date().toISOString() });
  await page.waitForFunction((rev) => document.querySelector(".cutflow-root")?.getAttribute("data-revision") === String(rev), aiEdit.project.revision, { timeout: 8000 });
  await waitUntil(async () => (await page.locator(".cf-text-render").innerText()) === "这是 AI 通过工具改的新字幕，页面自动同步。", { label: "live AI caption sync" });
  assert.equal(await page.locator(".cf-textarea").inputValue(), "这是 AI 通过工具改的新字幕，页面自动同步。");
  assert.equal(await page.locator(".cf-text-render").evaluate((el) => getComputedStyle(el).color), "rgb(255, 224, 102)");
  await page.waitForSelector(".cf-ai-activity-item.is-completed");
  const activityText = await page.locator(".cf-ai-activity-item.is-completed").first().innerText();
  assert.match(activityText, /编辑已同步到画面/);
  assert.match(activityText, /修改.*新字幕/);
  assert.match(await page.locator('[data-testid="toast"]').innerText(), /AI 已更新/);
  assert.equal(activityText.includes("clip_"), false, "activity feed hides internal clip IDs");
  assert.match(await page.locator('[data-testid="ai-task-panel"]').innerText(), /完整回复与更多细节请看 DSH 对话/);
  assert.match(await page.locator(".cf-ai-touch-badge").innerText(), /AI 刚刚修改/);
  assert.equal(await page.locator(".cf-ai-clip-mark").count(), 1, "only the clip changed by AI carries the provenance mark");
  await page.locator('[data-testid="copy-ai-prompt"]').click();
  const copiedPrompt = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copiedPrompt, /cutflow_inspect_project/);
  assert.ok(copiedPrompt.includes(projectId) && copiedPrompt.includes(caption.id), "copied prompt carries exact project and clip context");
  assert.match(copiedPrompt, /当前文字：这是 AI 通过工具改的新字幕/);
  assert.equal(server.host.exporter.list(projectId).length, 0, "AI text edits never render");
  assert.equal((await storeProject()).canvas.width, 1920, "single-caption edit leaves the rest of the project untouched");
  assert.equal(beforeAiRevision + 1, aiEdit.project.revision);

  // Seek 2.0 s and overlay an image: visible immediately, main video untouched.
  await page.mouse.click(ruler.x + 120, ruler.y + ruler.height / 2);
  await page.waitForTimeout(120);
  assert.equal(await page.locator('[data-testid="timecode"]').innerText(), "00:02.0");
  await page.locator(".cf-asset-card", { hasText: "insert" }).locator("button.cf-chip-primary").click();
  await waitUntil(async () => (await storeProject()).clips.some((clip) => clip.track === "overlay"), { label: "overlay clip" });
  await waitUntil(async () => (await page.locator(".cf-visual-overlay img").evaluate((img) => img.complete && img.naturalWidth > 0)), { label: "overlay preview image" });
  const overlay = (await storeProject()).clips.find((clip) => clip.track === "overlay");
  assert.equal(overlay.startMs, 2000);
  assert.equal(overlay.durationMs, 3000);
  assert.deepEqual(overlay.frame, { x: 0.64, y: 0.08, w: 0.32, h: 0.30 }, "UI overlay defaults to a readable picture-in-picture frame");
  assert.equal(await page.locator(".cf-visual-overlay").evaluate((el) => el.style.display), "block");
  assert.equal((await storeProject()).clips.find((clip) => clip.track === "video").assetId.startsWith("asset_"), true, "main video remains intact");
  assert.equal(server.host.exporter.list(projectId).length, 0);

  // Drag the overlay +30px (= +500ms at default zoom), then trim its right edge +30px.
  let clipBox = await page.locator(".cf-clip-track-overlay").boundingBox();
  await page.mouse.move(clipBox.x + clipBox.width / 2, clipBox.y + clipBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(clipBox.x + clipBox.width / 2 + 12, clipBox.y + clipBox.height / 2, { steps: 3 });
  await page.mouse.move(clipBox.x + clipBox.width / 2 + 30, clipBox.y + clipBox.height / 2, { steps: 4 });
  await page.mouse.up();
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.id === overlay.id)?.startMs === 2500, { label: "drag commit to 2500ms" });
  clipBox = await page.locator(".cf-clip-track-overlay").boundingBox();
  const rightHandle = await page.locator(".cf-clip-track-overlay .cf-clip-handle-right").boundingBox();
  assert.ok(rightHandle && rightHandle.x > clipBox.x + clipBox.width - 16, "right trim handle sits on the clip edge");
  await page.mouse.move(rightHandle.x + rightHandle.width / 2, rightHandle.y + rightHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(rightHandle.x + rightHandle.width / 2 + 10, rightHandle.y + rightHandle.height / 2, { steps: 3 });
  await page.mouse.move(rightHandle.x + rightHandle.width / 2 + 30, rightHandle.y + rightHandle.height / 2, { steps: 4 });
  await page.mouse.up();
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.id === overlay.id)?.durationMs === 3500, { label: "trim commit to 3500ms" });
  assert.equal((await storeProject()).clips.find((clip) => clip.id === overlay.id).startMs, 2500, "right-edge trim leaves start and source offset intact");
  assert.equal(server.host.exporter.list(projectId).length, 0, "dragging and trimming never render");

  // Keyboard undo, button redo, button undo — all update the live preview and keep media untouched.
  const afterTrimRevision = (await storeProject()).revision;
  await page.keyboard.press("Control+z");
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.id === overlay.id)?.durationMs === 3000, { label: "undo trim" });
  assert.ok((await storeProject()).revision > afterTrimRevision);
  await page.waitForSelector('[data-testid="redo-button"]:not([disabled])');
  await page.locator('[data-testid="redo-button"]').click();
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.id === overlay.id)?.durationMs === 3500, { label: "redo trim" });
  await page.locator('[data-testid="undo-button"]').click();
  await waitUntil(async () => (await storeProject()).clips.find((clip) => clip.id === overlay.id)?.durationMs === 3000, { label: "undo trim again" });
  assert.equal(server.host.exporter.list(projectId).length, 0, "undo/redo never render");

  // Explicit export from the modal; download through the same host route the browser uses.
  const beforeExport = await storeProject();
  const expectedDurationMs = Math.max(...beforeExport.clips.map((clip) => clip.startMs + clip.durationMs));
  assert.equal(server.host.exporter.list(projectId).length, 0, "still zero renders before the explicit export click");
  await page.locator('[data-testid="open-export"]').click();
  await page.waitForSelector('[data-testid="export-dialog"]');
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "start-export");
  assert.equal(await page.locator(".cf-header").evaluate((el) => el.inert), true, "background is inert while the export dialog is open");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector('[data-testid="export-dialog"]'));
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "open-export");
  assert.equal(await page.locator(".cf-header").evaluate((el) => el.inert), false);
  await page.locator('[data-testid="open-export"]').click();
  await page.waitForSelector('[data-testid="export-dialog"]');
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "start-export");
  assert.match(await page.locator('[data-testid="export-dialog"]').innerText(), /r\d+/);
  await page.locator('[data-testid="start-export"]').click();
  await page.waitForSelector('[data-testid="export-result"]', { timeout: 90_000 });
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "download-export");
  const resultText = await page.locator('[data-testid="export-result"]').innerText();
  assert.match(resultText, /导出完成/);
  const jobs = server.host.exporter.list(projectId);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].status, "completed");
  assert.equal(jobs[0].projectRevision, beforeExport.revision);
  const download = page.locator('[data-testid="download-export"]');
  const href = await download.getAttribute("href");
  assert.equal(href, `/cutflow/api/jobs/${jobs[0].id}/download`);
  const response = await page.request.get(`${server.origin}${href}`);
  assert.equal(response.status(), 200);
  assert.match(response.headers()["content-type"], /video\/mp4/);
  assert.match(response.headers()["content-disposition"], /^attachment;/);
  const mp4 = path.join(root, "downloaded.mp4");
  await writeFile(mp4, await response.body());
  const probed = JSON.parse((await execFileAsync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", mp4], { windowsHide: true })).stdout);
  assert.equal(probed.streams.find((stream) => stream.codec_type === "video").codec_name, "h264");
  assert.equal(probed.streams.find((stream) => stream.codec_type === "video").width, 1920);
  assert.equal(probed.streams.find((stream) => stream.codec_type === "video").height, 1080);
  assert.equal(probed.streams.find((stream) => stream.codec_type === "audio").codec_name, "aac");
  assert.ok(Math.abs(Number(probed.format.duration) - expectedDurationMs / 1000) < 0.3, `export duration ${probed.format.duration}s vs timeline ${expectedDurationMs}ms`);
  await writeFile(path.join(root, "export-job.json"), JSON.stringify(jobs[0], null, 2));

  // The project is durable and reopens with the same revision and clips.
  const finalProject = await storeProject();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cutflow-app"]');
  assert.equal(await page.locator(".cutflow-root").getAttribute("data-project-id"), projectId);
  assert.equal(await page.locator(".cutflow-root").getAttribute("data-revision"), String(finalProject.revision));
  assert.equal(await page.locator(".cf-asset-card").count(), 3);
  assert.equal(await page.locator(".cf-clip").count(), finalProject.clips.length);
  await page.waitForSelector(".cf-ai-activity-item.is-completed");
  assert.match(await page.locator('[data-testid="ai-task-panel"]').innerText(), /导出完成/);
  assert.deepEqual(pageErrors, [], `uncaught page errors: ${pageErrors.join(" | ")}`);
  assert.deepEqual(consoleErrors, [], `browser console errors: ${consoleErrors.join(" | ")}`);
  await page.screenshot({ path: path.join(root, "final-dark.png") });
});

test("English locale and light host tokens render without leaking a second root", { timeout: 45_000 }, async (t) => {
  if (!existsSync(EDGE)) return;
  const root = await tempDir("cutflow-e2e-locale-");
  const server = await startDevServer({ dataDir: path.join(root, "data"), workspacePath: root });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  t.after(async () => {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });
  await page.goto(`${server.url("locale-en", "en")}&theme=light`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cutflow-app"]');
  assert.equal(await page.locator(".cutflow-root").count(), 1);
  assert.equal(await page.locator(".cf-brand-text span").innerText(), "Collaborative cutting room");
  assert.equal(await page.locator('[data-testid="import-button"]').innerText(), "Reference media");
  assert.equal(await page.locator(".cf-library-empty strong").innerText(), "Your library is empty");
  assert.equal(await page.locator('[data-testid="open-export"]').innerText(), "Export MP4");
  assert.equal(await page.locator(".cf-zero-render span").last().innerText(), "Auto renders");
  const bg = await page.locator(".cutflow-root").evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(bg, "rgb(243, 245, 249)", "host theme token is inherited");
});
