import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { startDevServer } from "../scripts/dev-server.mjs";
import { tempDir } from "./helpers.mjs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitUntil(probe, { timeout = 10_000, interval = 60, label = "condition" } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(interval);
  }
}

test("subtitle file in the library: reference -> live captions -> external save auto reloads -> manual reload -> bad save keeps last good captions", { timeout: 60_000 }, async (t) => {
  assert.ok(existsSync(EDGE), "Microsoft Edge is required for the browser test");
  const root = await tempDir("cutflow-subtitle-e2e-");
  const srtPath = path.join(root, "直播口播.srt");
  const v1 = "1\n00:00:00,500 --> 00:00:02,200\n第一句 原稿\n\n2\n00:00:02,500 --> 00:00:04,000\n第二句 原稿\n";
  const v2 = v1.replace("第一句 原稿", "第一句 已改");
  const v3 = v2.replace("第一句 已改", "第一句 已修复");
  await writeFile(srtPath, v1, "utf8");
  const server = await startDevServer({ dataDir: path.join(root, "data"), workspacePath: root, subtitlePollMs: 70 });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" && !/frame was detached/i.test(message.text())) consoleErrors.push(message.text()); });
  t.after(async () => {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });

  await page.goto(server.url("subtitle-e2e"), { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cutflow-app"]');
  const projectId = await page.locator(".cutflow-root").getAttribute("data-project-id");
  const project = () => server.host.store.getProject(projectId);
  const revision = () => page.locator(".cutflow-root").getAttribute("data-revision");

  // The regular reference dialog now lists subtitle files, picks .srt and loads it automatically.
  await page.locator('[data-testid="import-button"]').click();
  await page.waitForSelector('[data-testid="reference-dialog"]');
  const row = page.locator(".cf-reference-row", { hasText: "直播口播.srt" });
  await row.waitFor();
  assert.equal(await row.getAttribute("data-kind"), "subtitle");
  await row.click();
  await page.locator('[data-testid="reference-confirm"]').click();
  const linked = await waitUntil(async () => { const p = await project(); return p.assets.length === 1 && p.clips.length === 2 ? p : null; }, { label: "subtitle reference to auto-load captions" });
  assert.equal(linked.assets[0].kind, "subtitle");
  assert.equal(linked.assets[0].sourceType, "reference");
  assert.equal(linked.assets[0].cueCount, 2);
  assert.equal(linked.subtitleSource.assetId, linked.assets[0].id);
  assert.deepEqual(linked.clips.map((clip) => clip.text), ["第一句 原稿", "第二句 原稿"]);
  assert.equal(linked.clips.every((clip) => clip.subtitleAssetId === linked.assets[0].id), true);
  assert.deepEqual(await readdir(path.join(root, "data", "assets")), [], "subtitle reference copies no bytes into the library");
  await page.waitForSelector(".cf-asset-thumb-subtitle");
  assert.match(await page.locator(".cf-asset-card").innerText(), /字幕文件/);
  assert.match(await page.locator(".cf-asset-card").innerText(), /2 条/);
  assert.equal(await page.locator(".cf-asset-synced").innerText(), "自动同步中");
  assert.equal(await page.locator('[data-testid="subtitle-load"]').innerText(), "重新载入");
  await page.waitForFunction((expected) => document.querySelector(".cutflow-root")?.dataset.revision === expected, String(linked.revision));

  // Human previews the linked captions on the real Stage and sees the source warning in Inspector.
  const ruler = await page.locator('[data-testid="timeline-ruler"]').boundingBox();
  await page.mouse.click(ruler.x + 60, ruler.y + ruler.height / 2);
  await page.waitForFunction(() => document.querySelector(".cf-text-render")?.innerText.includes("第一句 原稿"));
  await page.locator(".cf-clip-track-caption").first().click();
  await page.waitForSelector('[data-testid="subtitle-source-note"]');
  assert.match(await page.locator('[data-testid="subtitle-source-note"]').innerText(), /打开.*编辑原文件.*刷新字幕轨/);

  // Edit the original subtitle file externally. No Cutflow UI action: watcher + SSE refresh captions.
  await writeFile(srtPath, v2, "utf8");
  await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent.includes("字幕轨已自动重新加载"), null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector(".cf-text-render")?.innerText.includes("第一句 已改"), null, { timeout: 5000 });
  assert.equal(await revision(), String(linked.revision + 1));
  const v2Project = await project();
  assert.equal(v2Project.clips.find((clip) => clip.startMs === 500).text, "第一句 已改");
  assert.equal(v2Project.clips.find((clip) => clip.startMs === 500).style.fontSize, 60, "default caption style survives reload");
  assert.equal(await page.locator(".cf-asset-card").count(), 1, "reload updates in place, does not duplicate the asset card");

  // Explicit button re-reads the same file again and bumps revision; no new asset/caption duplicates.
  await page.locator('[data-testid="subtitle-load"]').click();
  await waitUntil(async () => (await project()).revision === linked.revision + 2, { label: "manual reload endpoint" });
  assert.equal(await page.locator(".cf-asset-card").count(), 1);
  assert.equal((await project()).clips.filter((clip) => clip.track === "caption").length, 2);

  // A malformed intermediate save shows an error but never destroys the last good caption track.
  const goodRevision = (await project()).revision;
  await writeFile(srtPath, "这不是字幕", "utf8");
  await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent.includes("字幕文件加载失败"), null, { timeout: 5000 });
  const duringBad = await project();
  assert.equal(duringBad.revision, goodRevision);
  assert.equal(duringBad.clips.find((clip) => clip.startMs === 500).text, "第一句 已改");
  assert.match(await page.locator(".cf-text-render").innerText(), /第一句 已改/);

  // Fixing and saving the original file recovers automatically with the corrected text.
  await writeFile(srtPath, v3, "utf8");
  await page.waitForFunction(() => document.querySelector(".cf-text-render")?.innerText.includes("第一句 已修复"), null, { timeout: 5000 });
  assert.equal((await project()).revision, goodRevision + 1);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
});

test("subtitle asset card opens a built-in editor; explicit save writes the original SRT, refreshes captions and rejects invalid drafts", { timeout: 60_000 }, async (t) => {
  assert.ok(existsSync(EDGE), "Microsoft Edge is required for the browser test");
  const root = await tempDir("cutflow-subtitle-editor-e2e-");
  const srtPath = path.join(root, "可编辑字幕.srt");
  const v1 = "1\n00:00:00,500 --> 00:00:02,200\n第一句 原稿\n\n2\n00:00:02,500 --> 00:00:04,000\n第二句 原稿";
  const v2 = v1.replace("第一句 原稿", "第一句 库里改好了");
  const v3 = v2.replace("第二句 原稿", "第二句 也改好了");
  await writeFile(srtPath, v1, "utf8");
  const server = await startDevServer({ dataDir: path.join(root, "data"), workspacePath: root, subtitlePollMs: 80 });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" && !/frame was detached/i.test(message.text())) consoleErrors.push(message.text()); });
  t.after(async () => {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });

  await page.goto(server.url("subtitle-editor-e2e"), { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cutflow-app"]');
  const projectId = await page.locator(".cutflow-root").getAttribute("data-project-id");
  const project = () => server.host.store.getProject(projectId);
  const linked = await server.host.store.referenceAssetFromPath(projectId, srtPath);
  await page.waitForFunction((rev) => document.querySelector(".cutflow-root")?.dataset.revision === String(rev), linked.revision);
  await page.waitForSelector('[data-testid="subtitle-open"]');
  assert.equal(await page.locator('[data-testid="subtitle-open"]').innerText(), "打开");

  // Open the card's editor: raw SRT text is loaded from the original disk file.
  await page.locator('[data-testid="subtitle-open"]').click();
  await page.waitForSelector('[data-testid="subtitle-editor"]');
  await page.waitForSelector('[data-testid="subtitle-editor-textarea"]');
  const dialogBox = await page.locator('[data-testid="subtitle-editor"]').boundingBox();
  const saveBox = await page.locator('[data-testid="subtitle-save"]').boundingBox();
  assert.ok(dialogBox.y >= 0 && dialogBox.y + dialogBox.height <= 900, "editor modal fits the viewport from its header through its actions");
  assert.ok(saveBox.y + saveBox.height <= 900, "save button is visible without scrolling the modal");
  const textarea = page.locator('[data-testid="subtitle-editor-textarea"]');
  assert.equal(await textarea.inputValue(), v1);
  assert.match(await page.locator(".cf-subtitle-editor-meta").innerText(), /可编辑字幕\.srt/);
  assert.equal(await page.locator('[data-testid="subtitle-save"]').isDisabled(), true, "save disabled until text changes");

  // A human fixes a word inside Cutflow, saves -> original file is written, caption track refreshes.
  await textarea.fill(v2);
  await page.waitForSelector(".cf-subtitle-unsaved");
  assert.equal(await page.locator('[data-testid="subtitle-save"]').isEnabled(), true);
  await page.locator('[data-testid="subtitle-save"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="toast"]')?.textContent.includes("已保存字幕文件并刷新字幕轨"), null, { timeout: 5000 });
  await page.waitForFunction((rev) => document.querySelector(".cutflow-root")?.dataset.revision === String(rev), linked.revision + 1);
  await page.waitForSelector(".cf-subtitle-saved");
  assert.equal(await readFile(srtPath, "utf8"), v2, "in-app save writes the exact edited SRT to its original path");
  assert.equal((await project()).clips.find((clip) => clip.startMs === 500).text, "第一句 库里改好了");
  assert.equal(await page.locator('[data-testid="subtitle-save"]').isDisabled(), true, "saved draft is clean");
  await page.locator('[data-testid="subtitle-editor-close"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="subtitle-editor"]'));

  // Preview reflects the saved original after close, without any re-import or manual reload.
  const ruler = await page.locator('[data-testid="timeline-ruler"]').boundingBox();
  await page.mouse.click(ruler.x + 60, ruler.y + ruler.height / 2);
  await page.waitForFunction(() => document.querySelector(".cf-text-render")?.innerText.includes("第一句 库里改好了"));

  // Invalid draft: stays in the editor, shows a helpful error, does not write the original or bump revision.
  const revisionBeforeBad = (await project()).revision;
  await page.locator('[data-testid="subtitle-open"]').click();
  await page.waitForFunction((expected) => document.querySelector('[data-testid="subtitle-editor-textarea"]')?.value === expected, v2, { timeout: 5000 });
  await page.locator('[data-testid="subtitle-editor-textarea"]').fill("这不是合法字幕");
  await page.locator('[data-testid="subtitle-save"]').click();
  await page.waitForSelector('[data-testid="subtitle-editor-error"]');
  assert.match(await page.locator('[data-testid="subtitle-editor-error"]').innerText(), /字幕文件无效/);
  assert.equal(await page.locator('[data-testid="subtitle-editor-textarea"]').inputValue(), "这不是合法字幕", "human draft remains editable after validation error");
  assert.equal(await readFile(srtPath, "utf8"), v2);
  assert.equal((await project()).revision, revisionBeforeBad);

  // Fix the second line in the same open editor and save again.
  await textarea.fill(v3);
  await page.locator('[data-testid="subtitle-save"]').click();
  await page.waitForFunction((rev) => document.querySelector(".cutflow-root")?.dataset.revision === String(rev), revisionBeforeBad + 1);
  assert.equal(await readFile(srtPath, "utf8"), v3);
  assert.deepEqual((await project()).clips.filter((clip) => clip.track === "caption").map((clip) => clip.text), ["第一句 库里改好了", "第二句 也改好了"]);
  await page.locator('[data-testid="subtitle-editor-close"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="subtitle-editor"]'));
  await page.waitForFunction(() => document.querySelector(".cf-text-render")?.innerText.includes("第一句 库里改好了"));
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors.filter((text) => !/status of 422/i.test(text)), [], "only the intentional invalid-save 422 may appear in the console");
});
