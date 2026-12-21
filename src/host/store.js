import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  copyFile, mkdir, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile,
} from "node:fs/promises";
import path from "node:path";
import { MIME_TYPES, SCHEMA_VERSION } from "./constants.js";
import {
  applyOperations, createInitialProject, defaultTextStyle, newAssetId, newClipId, newProjectId, nowIso,
  summarizeProject, timelineDurationMs, validateRequestId,
} from "./engine.js";
import { CutflowError, fail } from "./errors.js";
import { makePoster, mediaKindForExtension, probeMedia, safeExtension } from "./media.js";
import {
  decodeSubtitleBuffer, detectSubtitleEncoding, encodeSubtitleText, normalizeSubtitleText,
  parseSubtitleBuffer, parseSubtitleText, subtitleFormatForExtension,
} from "./subtitles.js";

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const REQUEST_HISTORY = 160;
const UNDO_DEPTH = 80;

function cleanFileName(input) {
  const base = path.basename(String(input ?? "").replaceAll("\\", "/"));
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").trim();
  if (!cleaned) fail("素材文件名不能为空", { code: "INVALID_ARGUMENT" });
  return cleaned.length > 220 ? `${cleaned.slice(0, 190)}${path.extname(cleaned).slice(-24)}` : cleaned;
}

function assetDisplayName(fileName) {
  const ext = path.extname(fileName);
  const stem = path.basename(fileName, ext).trim();
  return (stem || fileName).slice(0, 180);
}

function assertId(id, label = "ID") {
  if (typeof id !== "string" || !ID_RE.test(id)) fail(`${label} 格式无效`, { code: "INVALID_ARGUMENT" });
  return id;
}

function hashBytes(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function captionClipName(text) {
  return text.replace(/\s+/g, " ").slice(0, 28);
}

export class ProjectStore {
  constructor({ dataDir, ffmpegPath = "ffmpeg", ffprobePath = "ffprobe", subtitlePollMs = 500 }) {
    if (!dataDir) throw new Error("Cutflow dataDir is required");
    this.dataDir = path.resolve(dataDir);
    this.projectsDir = path.join(this.dataDir, "projects");
    this.assetsDir = path.join(this.dataDir, "assets");
    this.exportsDir = path.join(this.dataDir, "exports");
    this.jobsDir = path.join(this.dataDir, "jobs");
    this.tmpDir = path.join(this.dataDir, "tmp");
    this.postersDir = path.join(this.dataDir, "cache", "posters");
    this.ffmpegPath = ffmpegPath;
    this.ffprobePath = ffprobePath;
    this.cache = new Map();
    this.queues = new Map();
    this.listeners = new Map();
    this.undoStacks = new Map();
    this.redoStacks = new Map();
    this.activityLogs = new Map();
    this.subtitlePollMs = Number.isFinite(Number(subtitlePollMs)) && Number(subtitlePollMs) > 0 ? Number(subtitlePollMs) : 0;
    this.subtitleTimer = null;
    this.subtitleSeen = new Map();
    this.subtitleCheckRunning = null;
    this._ready = null;
  }

  init() {
    if (!this._ready) {
      this._ready = this.#init().catch((error) => {
        this._ready = null;
        throw error;
      });
    }
    return this._ready;
  }

  async #init() {
    for (const dir of [this.dataDir, this.projectsDir, this.assetsDir, this.exportsDir, this.jobsDir, this.tmpDir, this.postersDir]) {
      await mkdir(dir, { recursive: true });
    }
    const entries = await readdir(this.projectsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.startsWith("prj_") || !entry.name.endsWith(".json")) continue;
      try {
        const project = JSON.parse(await readFile(path.join(this.projectsDir, entry.name), "utf8"));
        if (project?.schemaVersion === SCHEMA_VERSION && typeof project.id === "string" && Array.isArray(project.clips) && Array.isArray(project.assets)) {
          this.cache.set(project.id, project);
        }
      } catch {
        // A corrupt project must not prevent the workspace from opening.
      }
    }
    this.#startSubtitleMonitor();
  }

  #projectPath(id) {
    assertId(id, "工程 ID");
    return path.join(this.projectsDir, `${id}.json`);
  }

  #queue(id, task) {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.catch(() => {});
    this.queues.set(id, tail);
    void tail.finally(() => {
      if (this.queues.get(id) === tail) this.queues.delete(id);
    });
    return run;
  }

  async #load(id) {
    assertId(id, "工程 ID");
    let project = this.cache.get(id);
    if (project) return project;
    try {
      project = JSON.parse(await readFile(this.#projectPath(id), "utf8"));
    } catch (error) {
      if (error?.code === "ENOENT") {
        throw new CutflowError(`工程 ${id} 不存在`, { code: "PROJECT_NOT_FOUND", status: 404 });
      }
      throw error;
    }
    if (project?.schemaVersion !== SCHEMA_VERSION) {
      throw new CutflowError(`工程 ${id} 的格式版本不受支持`, { code: "PROJECT_VERSION", status: 409 });
    }
    this.cache.set(id, project);
    return project;
  }

  async #persist(project) {
    const target = this.#projectPath(project.id);
    const temp = path.join(this.projectsDir, `.${project.id}.${randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify(project, null, 2), "utf8");
    try {
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  #emit(project, meta) {
    const listeners = this.listeners.get(project?.id ?? meta?.projectId);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      try {
        listener(project, meta);
      } catch {
        // A disconnected event subscriber must not affect a committed edit.
      }
    }
  }

  /**
   * Ephemeral, per-project AI task lifecycle feed for the editor UI. The durable source of
   * truth is still the DSH conversation; this log only mirrors tool progress and is cleared
   * when the plugin process restarts.
   */
  recordActivity(projectId, event) {
    assertId(projectId, "工程 ID");
    const at = event.at || nowIso();
    const id = event.id || `task_${randomUUID()}`;
    const log = this.activityLogs.get(projectId) ?? [];
    const index = log.findIndex((item) => item.id === id);
    const previous = index >= 0 ? log[index] : null;
    const item = {
      ...previous,
      ...event,
      id,
      projectId,
      actor: event.actor ?? "ai",
      type: event.type ?? "task",
      at: previous?.at ?? at,
      updatedAt: at,
    };
    if (index >= 0) log[index] = item;
    else log.push(item);
    while (log.length > 80) log.shift();
    this.activityLogs.set(projectId, log);
    this.#emit(null, item);
    return structuredClone(item);
  }

  getActivityHistory(projectId) {
    assertId(projectId, "工程 ID");
    return structuredClone(this.activityLogs.get(projectId) ?? []);
  }

  #pushUndo(project, previous) {
    const stack = this.undoStacks.get(project.id) ?? [];
    stack.push(structuredClone(previous));
    if (stack.length > UNDO_DEPTH) stack.shift();
    this.undoStacks.set(project.id, stack);
    this.redoStacks.set(project.id, []);
  }

  #historyState(id) {
    return {
      canUndo: (this.undoStacks.get(id)?.length ?? 0) > 0,
      canRedo: (this.redoStacks.get(id)?.length ?? 0) > 0,
    };
  }

  subscribe(id, listener) {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  async listProjects() {
    await this.init();
    return [...this.cache.values()]
      .map(summarizeProject)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProject(id) {
    await this.init();
    assertId(id, "工程 ID");
    const project = await this.#load(id);
    return structuredClone(project);
  }

  async createProject(options = {}) {
    await this.init();
    const id = options.id ?? newProjectId();
    assertId(id, "工程 ID");
    return this.#queue(id, async () => {
      if (this.cache.has(id)) fail(`工程 ${id} 已存在`, { code: "CONFLICT", status: 409 });
      const actor = options.actor === "ai" ? "ai" : "human";
      const project = createInitialProject({ ...options, id });
      await this.#persist(project);
      this.cache.set(project.id, project);
      this.#emit(project, { actor, type: "created", revision: project.revision, at: project.updatedAt, summaries: [`创建工程「${project.name}」`], changedClipIds: [] });
      return structuredClone(project);
    });
  }

  async applyOperations(projectId, { expectedRevision, operations, requestId, actor: requestedActor } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    const cleanRequestId = validateRequestId(requestId);
    const actor = requestedActor === "ai" ? "ai" : "human";
    return this.#queue(projectId, async () => {
      const current = await this.#load(projectId);
      if (cleanRequestId && Array.isArray(current.appliedRequests) && current.appliedRequests.includes(cleanRequestId)) {
        return {
          project: structuredClone(current),
          duplicate: true,
          summaries: [],
          changedClipIds: [],
          renderJobsStarted: 0,
          history: this.#historyState(projectId),
        };
      }
      if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
        fail("expectedRevision 必须是工程修订号（整数）", { code: "INVALID_ARGUMENT", status: 400 });
      }
      if (current.revision !== expectedRevision) {
        fail(`工程已被更新（当前修订 ${current.revision}，提交基于修订 ${expectedRevision}）。请先重新读取再合并修改。`, {
          code: "REVISION_CONFLICT",
          status: 409,
          details: { currentRevision: current.revision, expectedRevision },
        });
      }
      const previous = structuredClone(current);
      const result = applyOperations(current, operations);
      const next = result.project;
      next.revision = previous.revision + 1;
      next.updatedAt = nowIso();
      if (cleanRequestId) {
        next.appliedRequests = [...(previous.appliedRequests ?? []), cleanRequestId].slice(-REQUEST_HISTORY);
      }
      await this.#persist(next);
      this.cache.set(projectId, next);
      this.#pushUndo(next, previous);
      this.#emit(next, { actor, type: "edited", revision: next.revision, at: next.updatedAt, summaries: result.summaries, changedClipIds: result.changedClipIds });
      return {
        project: structuredClone(next),
        duplicate: false,
        summaries: result.summaries,
        changedClipIds: result.changedClipIds,
        renderJobsStarted: 0,
        history: this.#historyState(projectId),
      };
    });
  }

  async undo(projectId, { expectedRevision } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    return this.#queue(projectId, async () => {
      const current = await this.#load(projectId);
      if (expectedRevision !== undefined && current.revision !== expectedRevision) {
        fail("工程已被其他地方更新，请刷新后再撤销", { code: "REVISION_CONFLICT", status: 409 });
      }
      const stack = this.undoStacks.get(projectId) ?? [];
      if (stack.length === 0) fail("没有可撤销的操作（撤销历史仅在本次插件运行期间保留）", { code: "NOTHING_TO_UNDO", status: 409 });
      const restored = stack.pop();
      (this.redoStacks.get(projectId) ?? this.redoStacks.set(projectId, []).get(projectId)).push(structuredClone(current));
      restored.revision = current.revision + 1;
      restored.updatedAt = nowIso();
      restored.appliedRequests = current.appliedRequests ?? [];
      await this.#persist(restored);
      this.cache.set(projectId, restored);
      this.#emit(restored, { actor: "human", type: "undo", revision: restored.revision, at: restored.updatedAt, summaries: ["撤销上一步编辑"], changedClipIds: [] });
      return { project: structuredClone(restored), duplicate: false, summaries: ["撤销上一步编辑"], history: this.#historyState(projectId) };
    });
  }

  async redo(projectId, { expectedRevision } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    return this.#queue(projectId, async () => {
      const current = await this.#load(projectId);
      if (expectedRevision !== undefined && current.revision !== expectedRevision) {
        fail("工程已被其他地方更新，请刷新后再重做", { code: "REVISION_CONFLICT", status: 409 });
      }
      const redo = this.redoStacks.get(projectId) ?? [];
      if (redo.length === 0) fail("没有可重做的操作", { code: "NOTHING_TO_REDO", status: 409 });
      const restored = redo.pop();
      (this.undoStacks.get(projectId) ?? this.undoStacks.set(projectId, []).get(projectId)).push(structuredClone(current));
      restored.revision = current.revision + 1;
      restored.updatedAt = nowIso();
      restored.appliedRequests = current.appliedRequests ?? [];
      await this.#persist(restored);
      this.cache.set(projectId, restored);
      this.#emit(restored, { actor: "human", type: "redo", revision: restored.revision, at: restored.updatedAt, summaries: ["重做上一步编辑"], changedClipIds: [] });
      return { project: structuredClone(restored), duplicate: false, summaries: ["重做上一步编辑"], history: this.#historyState(projectId) };
    });
  }

  async #describeAsset(filePath, originalName, ext, assetId, size) {
    const probed = await probeMedia(filePath, originalName, this.ffprobePath);
    const kind = mediaKindForExtension(ext);
    if (kind !== probed.kind) fail("素材扩展名与内容类型不匹配", { code: "INVALID_MEDIA", status: 415 });
    const asset = {
      id: assetId,
      name: assetDisplayName(cleanFileName(originalName)),
      kind: probed.kind,
      mime: MIME_TYPES[ext],
      ext,
      size,
      durationMs: probed.durationMs,
      ...(probed.width ? { width: probed.width } : {}),
      ...(probed.height ? { height: probed.height } : {}),
      hasVideo: probed.hasVideo,
      hasAudio: probed.hasAudio,
      ...(probed.cueCount !== undefined ? { cueCount: probed.cueCount } : {}),
      ...(probed.subtitleFormat ? { subtitleFormat: probed.subtitleFormat } : {}),
      createdAt: nowIso(),
    };
    return asset;
  }

  async #commitAsset(projectId, project, asset, previous, actor) {
    const next = structuredClone(project);
    next.assets.push(asset);
    next.revision = previous.revision + 1;
    next.updatedAt = nowIso();
    next.appliedRequests = previous.appliedRequests ?? [];
    await this.#persist(next);
    this.cache.set(projectId, next);
    this.#pushUndo(next, previous);
    this.#emit(next, {
      actor, type: "asset_imported", revision: next.revision, at: next.updatedAt,
      summaries: [`${asset.sourceType === "reference" ? "引用素材" : "导入素材"}「${asset.name}」`], changedClipIds: [],
    });
    return { project: structuredClone(next), asset: structuredClone(asset) };
  }

  async importAssetFromTemp(projectId, tempPath, originalName, { actor: requestedActor } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    const actor = requestedActor === "ai" ? "ai" : "human";
    try {
      return await this.#queue(projectId, async () => {
        const previous = await this.#load(projectId);
        const cleanName = cleanFileName(originalName);
        const ext = safeExtension(cleanName);
        const kind = mediaKindForExtension(ext);
        if (!kind) fail(`不支持的素材类型 ${ext || "(无扩展名)"}`, { code: "UNSUPPORTED_MEDIA", status: 415 });
        if (kind === "subtitle") {
          fail("字幕文件请用「引用素材」选择硬盘上的原 .srt/.vtt 文件；直接编辑并保存原文件，字幕轨会自动重新加载。上传副本不参与自动同步。", {
            code: "SUBTITLE_REFERENCE_ONLY", status: 415,
          });
        }
        const assetId = newAssetId();
        const finalPath = path.join(this.assetsDir, `${assetId}${ext}`);
        const info = await stat(tempPath);
        if (info.size === 0) fail("上传的素材为空文件", { code: "INVALID_MEDIA", status: 415 });
        try {
          await rename(tempPath, finalPath);
          const asset = await this.#describeAsset(finalPath, cleanName, ext, assetId, info.size);
          if (asset.kind === "video") await makePoster(finalPath, path.join(this.assetsDir, `${assetId}.poster.jpg`), this.ffmpegPath);
          return await this.#commitAsset(projectId, previous, asset, structuredClone(previous), actor);
        } catch (error) {
          await rm(finalPath, { force: true }).catch(() => {});
          await rm(path.join(this.assetsDir, `${assetId}.poster.jpg`), { force: true }).catch(() => {});
          throw error;
        }
      });
    } finally {
      await rm(tempPath, { force: true }).catch(() => {});
    }
  }

  async importAssetFromPath(projectId, sourcePath, { actor: requestedActor } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    const actor = requestedActor === "ai" ? "ai" : "human";
    if (typeof sourcePath !== "string" || !path.isAbsolute(sourcePath)) {
      fail("素材路径必须是绝对路径", { code: "INVALID_ARGUMENT" });
    }
    const originalName = cleanFileName(sourcePath);
    const ext = safeExtension(originalName);
    const kind = mediaKindForExtension(ext);
    if (!kind) fail(`不支持的素材类型 ${ext || "(无扩展名)"}`, { code: "UNSUPPORTED_MEDIA", status: 415 });
    if (kind === "subtitle") {
      fail("字幕文件请用「引用素材」选择硬盘上的原 .srt/.vtt 文件；直接编辑并保存原文件，字幕轨会自动重新加载。上传副本不参与自动同步。", {
        code: "SUBTITLE_REFERENCE_ONLY", status: 415,
      });
    }
    const realSource = await (async () => {
      try {
        const info = await stat(sourcePath);
        if (!info.isFile()) fail("素材路径不是文件", { code: "INVALID_ARGUMENT" });
        return sourcePath;
      } catch (error) {
        if (error instanceof CutflowError) throw error;
        if (error?.code === "ENOENT") fail(`素材文件不存在：${sourcePath}`, { code: "ASSET_NOT_FOUND", status: 404 });
        throw error;
      }
    })();
    return this.#queue(projectId, async () => {
      const previous = await this.#load(projectId);
      const assetId = newAssetId();
      const finalPath = path.join(this.assetsDir, `${assetId}${ext}`);
      const partialPath = `${finalPath}.part`;
      try {
        await copyFile(realSource, partialPath);
        const info = await stat(partialPath);
        await rename(partialPath, finalPath);
        const asset = await this.#describeAsset(finalPath, originalName, ext, assetId, info.size);
        if (asset.kind === "video") await makePoster(finalPath, path.join(this.assetsDir, `${assetId}.poster.jpg`), this.ffmpegPath);
        return await this.#commitAsset(projectId, previous, asset, structuredClone(previous), actor);
      } catch (error) {
        await rm(partialPath, { force: true }).catch(() => {});
        await rm(finalPath, { force: true }).catch(() => {});
        await rm(path.join(this.assetsDir, `${assetId}.poster.jpg`), { force: true }).catch(() => {});
        throw error;
      }
    });
  }

  /**
   * Register an existing local file as a read-only asset. Bytes never enter the Cutflow
   * library; only metadata and a small cached poster are written. The original file can be
   * browsed/streamed by the preview and read by FFmpeg during export in place.
   */
  async referenceAssetFromPath(projectId, sourcePath, { actor: requestedActor } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    const actor = requestedActor === "ai" ? "ai" : "human";
    if (typeof sourcePath !== "string" || !path.isAbsolute(sourcePath)) {
      fail("素材路径必须是绝对路径", { code: "INVALID_ARGUMENT" });
    }
    let realSource;
    let info;
    try {
      realSource = await realpath(path.resolve(sourcePath));
      info = await stat(realSource);
    } catch (error) {
      if (error?.code === "ENOENT") fail(`素材文件不存在：${sourcePath}`, { code: "ASSET_NOT_FOUND", status: 404 });
      throw error;
    }
    if (!info.isFile()) fail("素材路径不是文件", { code: "INVALID_ARGUMENT" });
    if (info.size === 0) fail("素材为空文件", { code: "INVALID_MEDIA", status: 415 });
    const originalName = cleanFileName(realSource);
    const ext = safeExtension(originalName);
    if (!mediaKindForExtension(ext)) fail(`不支持的素材类型 ${ext || "(无扩展名)"}`, { code: "UNSUPPORTED_MEDIA", status: 415 });
    const linked = await this.#queue(projectId, async () => {
      const previous = await this.#load(projectId);
      const existing = previous.assets.find((asset) => asset.sourceType === "reference" && asset.sourcePath && path.resolve(asset.sourcePath) === realSource);
      if (existing) return { project: structuredClone(previous), asset: structuredClone(existing), reused: true };
      const assetId = newAssetId();
      try {
        const asset = await this.#describeAsset(realSource, originalName, ext, assetId, info.size);
        asset.sourceType = "reference";
        asset.sourcePath = realSource;
        asset.linkedAt = nowIso();
        if (asset.kind === "video") await makePoster(realSource, path.join(this.postersDir, `${assetId}.poster.jpg`), this.ffmpegPath);
        const result = await this.#commitAsset(projectId, previous, asset, structuredClone(previous), actor);
        return { ...result, reused: false };
      } catch (error) {
        await rm(path.join(this.postersDir, `${assetId}.poster.jpg`), { force: true }).catch(() => {});
        throw error;
      }
    });
    if (linked.reused || linked.asset.kind !== "subtitle") return linked;
    const attached = await this.attachSubtitleAsset(projectId, linked.asset.id, { actor, reason: "attach" });
    return {
      ...linked,
      project: attached.project,
      revision: attached.revision,
      subtitleAttached: true,
      cueCount: attached.cueCount,
      durationMs: attached.durationMs,
    };
  }

  /**
   * Read one referenced subtitle file and replace the captions owned by that asset.
   * The original file is never written. Identical cue positions keep their clip IDs and styles.
   */
  async #applySubtitleSync(previous, assetId, { actor, reason }) {
    const asset = previous.assets.find((item) => item.id === assetId);
    if (!asset) fail(`素材 ${assetId} 不存在`, { code: "NOT_FOUND", status: 404 });
    if (asset.kind !== "subtitle") fail(`素材「${asset.name}」不是字幕文件`, { code: "INVALID_ASSET", status: 415 });
    const sourceFile = this.getAssetFiles(previous, assetId).file;
    let buffer;
    let info;
    try {
      buffer = await readFile(sourceFile);
      info = await stat(sourceFile);
    } catch (error) {
      if (error?.code === "ENOENT") fail(`字幕文件丢失：${sourceFile}`, { code: "ASSET_MISSING", status: 409 });
      throw error;
    }
    const parsed = parseSubtitleBuffer(buffer, asset.ext);
    const sourceHash = hashBytes(buffer);
    const now = nowIso();
    const next = structuredClone(previous);
    const replaceAll = previous.subtitleSource?.assetId !== asset.id;
    const existing = previous.clips.filter((clip) => clip.track === "caption").sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
    const pool = existing.filter((clip) => replaceAll || clip.subtitleAssetId === asset.id);
    const fallbackStyle = pool.at(-1)?.style ?? defaultTextStyle("caption", next.canvas);
    const reserved = new Set(next.clips.map((clip) => clip.id));
    const newClips = [];
    for (let index = 0; index < parsed.cues.length; index += 1) {
      const cue = parsed.cues[index];
      const template = pool[index];
      let id = template?.id;
      if (!id) {
        do { id = newClipId(); } while (reserved.has(id));
      }
      reserved.add(id);
      const style = structuredClone(template?.style ?? fallbackStyle);
      newClips.push({
        id, track: "caption", type: "text", name: captionClipName(cue.text),
        startMs: cue.startMs, durationMs: cue.endMs - cue.startMs, text: cue.text, style,
        subtitleAssetId: asset.id,
      });
    }
    const oldClipIds = [];
    next.clips = next.clips.filter((clip) => {
      const replaced = clip.track === "caption" && (replaceAll || clip.subtitleAssetId === asset.id);
      if (replaced) oldClipIds.push(clip.id);
      return !replaced;
    });
    next.clips.push(...newClips);
    const nextAsset = next.assets.find((item) => item.id === asset.id);
    nextAsset.cueCount = parsed.cueCount;
    nextAsset.durationMs = parsed.durationMs;
    nextAsset.size = buffer.length;
    nextAsset.mtimeMs = Math.round(info.mtimeMs);
    next.subtitleSource = {
      assetId: asset.id,
      format: parsed.format,
      cueCount: parsed.cueCount,
      durationMs: parsed.durationMs,
      sourceHash,
      sourceSize: buffer.length,
      sourceMtimeMs: Math.round(info.mtimeMs),
      syncedAt: now,
    };
    next.revision = previous.revision + 1;
    next.updatedAt = now;
    next.appliedRequests = previous.appliedRequests ?? [];
    await this.#persist(next);
    this.cache.set(previous.id, next);
    this.#pushUndo(next, previous);
    this.subtitleSeen.set(previous.id, { assetId: asset.id, hash: sourceHash });
    const type = reason === "attach" ? "subtitle-attached" : reason === "watch" ? "subtitle-reloaded" : reason === "edit" ? "subtitle-edited" : "subtitle-linked";
    const verb = reason === "attach" ? "引用并载入字幕轨" : reason === "watch" ? "已自动重新加载字幕轨" : reason === "edit" ? "已保存字幕文件并重新载入字幕轨" : "已重新载入字幕轨";
    const summaries = [`${verb}「${asset.name}${asset.ext}」· ${parsed.cueCount} 条字幕`];
    const changedClipIds = [...new Set([...oldClipIds, ...newClips.map((clip) => clip.id)])];
    this.#emit(next, {
      actor, type, revision: next.revision, at: now, summaries, changedClipIds,
      assetId: asset.id, cueCount: parsed.cueCount, durationMs: parsed.durationMs,
    });
    return {
      project: structuredClone(next), revision: next.revision, cueCount: parsed.cueCount,
      durationMs: parsed.durationMs, changedClipIds, summaries, reason, assetId: asset.id,
      history: this.#historyState(previous.id),
    };
  }

  /** Explicitly load/reload a subtitle asset into the caption track (human UI action). */
  async attachSubtitleAsset(projectId, assetId, { actor: requestedActor, reason = "manual" } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    assertId(assetId, "素材 ID");
    const actor = requestedActor === "ai" ? "ai" : "human";
    return this.#queue(projectId, async () => {
      const previous = await this.#load(projectId);
      try {
        return await this.#applySubtitleSync(previous, assetId, { actor, reason });
      } catch (error) {
        if (error?.code === "INVALID_SUBTITLE") {
          try {
            const files = this.getAssetFiles(previous, assetId);
            this.subtitleSeen.set(projectId, { assetId, hash: hashBytes(await readFile(files.file)) });
          } catch { /* the original error is the useful one */ }
        }
        throw error;
      }
    });
  }

  /** Read a subtitle asset for the in-app text editor. Never changes project revision. */
  async readSubtitleAsset(projectId, assetId) {
    await this.init();
    assertId(projectId, "工程 ID");
    assertId(assetId, "素材 ID");
    const project = await this.#load(projectId);
    const asset = project.assets.find((item) => item.id === assetId);
    if (!asset) fail(`素材 ${assetId} 不存在`, { code: "NOT_FOUND", status: 404 });
    if (asset.kind !== "subtitle") fail(`素材「${asset.name}」不是字幕文件`, { code: "INVALID_ASSET", status: 415 });
    const sourceFile = this.getAssetFiles(project, assetId).file;
    let buffer;
    try {
      buffer = await readFile(sourceFile);
    } catch (error) {
      if (error?.code === "ENOENT") fail(`字幕文件丢失：${sourceFile}`, { code: "ASSET_MISSING", status: 409 });
      throw error;
    }
    const parsed = parseSubtitleBuffer(buffer, asset.ext);
    const decoded = decodeSubtitleBuffer(buffer);
    return {
      projectId, assetId, name: asset.name, ext: asset.ext, sourcePath: sourceFile,
      text: normalizeSubtitleText(decoded), baseHash: hashBytes(buffer),
      encoding: detectSubtitleEncoding(buffer), eol: decoded.includes("\r\n") ? "\r\n" : "\n",
      cueCount: parsed.cueCount, durationMs: parsed.durationMs, size: buffer.length,
    };
  }

  /**
   * Save text typed in Cutflow's own subtitle editor to the referenced original file,
   * then immediately reparse it into the caption track in the same serialized transaction.
   * baseHash guards against clobbering another editor's newer on-disk content.
   */
  async saveSubtitleAsset(projectId, assetId, { text, baseHash } = {}) {
    await this.init();
    assertId(projectId, "工程 ID");
    assertId(assetId, "素材 ID");
    if (typeof text !== "string") fail("字幕文本必须是字符串", { code: "INVALID_ARGUMENT" });
    return this.#queue(projectId, async () => {
      const previous = await this.#load(projectId);
      const asset = previous.assets.find((item) => item.id === assetId);
      if (!asset) fail(`素材 ${assetId} 不存在`, { code: "NOT_FOUND", status: 404 });
      if (asset.kind !== "subtitle") fail(`素材「${asset.name}」不是字幕文件`, { code: "INVALID_ASSET", status: 415 });
      const sourceFile = this.getAssetFiles(previous, assetId).file;
      let before;
      try {
        before = await readFile(sourceFile);
      } catch (error) {
        if (error?.code === "ENOENT") fail(`字幕文件丢失：${sourceFile}`, { code: "ASSET_MISSING", status: 409 });
        throw error;
      }
      const currentHash = hashBytes(before);
      if (typeof baseHash === "string" && baseHash && baseHash !== currentHash) {
        fail("字幕文件已在磁盘上被其他程序修改。请先重新读取最新文件再保存，避免覆盖新内容。", {
          code: "SUBTITLE_STALE", status: 409, details: { currentHash },
        });
      }
      const normalized = normalizeSubtitleText(text);
      // Validate before touching the user's original file: a typo in a timecode must not corrupt it.
      parseSubtitleText(normalized, { format: subtitleFormatForExtension(asset.ext) ?? "auto" });
      const decoded = decodeSubtitleBuffer(before);
      const encoding = detectSubtitleEncoding(before);
      const eol = decoded.includes("\r\n") ? "\r\n" : "\n";
      const bytes = encodeSubtitleText(normalized, { encoding, eol });
      const temp = path.join(path.dirname(sourceFile), `.${path.basename(sourceFile)}.${randomUUID()}.tmp`);
      await writeFile(temp, bytes);
      try {
        await rename(temp, sourceFile);
      } catch (error) {
        await rm(temp, { force: true }).catch(() => {});
        fail(`无法写入字幕文件：${error?.message || error}`, { code: "SUBTITLE_WRITE_FAILED", status: 409 });
      }
      try {
        const result = await this.#applySubtitleSync(previous, assetId, { actor: "human", reason: "edit" });
        return { ...result, text: normalized, sourceHash: hashBytes(bytes), encoding };
      } catch (error) {
        // The pre-write validation makes this unexpected; restore the exact prior bytes if it happens.
        await writeFile(sourceFile, before).catch(() => {});
        throw error;
      }
    });
  }

  /** Poll active subtitle sources by content hash so editors that replace files atomically still work. */
  async checkSubtitleFiles() {
    if (this.subtitleCheckRunning) return this.subtitleCheckRunning;
    const run = (async () => {
      for (const project of [...this.cache.values()]) {
        const source = project.subtitleSource;
        if (!source?.assetId) continue;
        const asset = project.assets.find((item) => item.id === source.assetId && item.kind === "subtitle");
        if (!asset) continue;
        let buffer;
        try {
          buffer = await readFile(this.getAssetFiles(project, asset.id).file);
        } catch (error) {
          const marker = `missing:${error?.code || "error"}`;
          const seen = this.subtitleSeen.get(project.id);
          if (seen?.assetId === source.assetId && seen?.hash === marker) continue;
          this.subtitleSeen.set(project.id, { assetId: source.assetId, hash: marker });
          this.#emit(null, {
            actor: "system", type: "subtitle-sync-error", projectId: project.id, assetId: source.assetId,
            at: nowIso(), label: `字幕文件不可读取：${path.basename(asset.sourcePath || asset.name)}（${error?.code || "读取失败"}）`, summaries: [],
          });
          continue;
        }
        const hash = hashBytes(buffer);
        const seen = this.subtitleSeen.get(project.id);
        if (seen?.assetId === source.assetId) {
          if (seen.hash === hash) continue;
        } else if (source.sourceHash === hash) {
          this.subtitleSeen.set(project.id, { assetId: source.assetId, hash });
          continue;
        }
        this.subtitleSeen.set(project.id, { assetId: source.assetId, hash });
        try {
          await this.#queue(project.id, async () => {
            const current = await this.#load(project.id);
            if (current.subtitleSource?.assetId !== source.assetId) return null;
            // An in-app save may have already applied this exact content while we waited in the queue.
            if (current.subtitleSource.sourceHash === hash) return null;
            return this.#applySubtitleSync(current, source.assetId, { actor: "system", reason: "watch" });
          });
        } catch (error) {
          this.#emit(null, {
            actor: "system", type: "subtitle-sync-error", projectId: project.id, assetId: source.assetId,
            at: nowIso(), label: error?.message || String(error), summaries: [],
          });
        }
      }
    })();
    this.subtitleCheckRunning = run;
    try {
      return await run;
    } finally {
      if (this.subtitleCheckRunning === run) this.subtitleCheckRunning = null;
    }
  }

  #startSubtitleMonitor() {
    if (this.subtitlePollMs <= 0 || this.subtitleTimer) return;
    this.subtitleTimer = setInterval(() => { void this.checkSubtitleFiles().catch(() => {}); }, this.subtitlePollMs);
    this.subtitleTimer.unref?.();
    void this.checkSubtitleFiles().catch(() => {});
  }

  dispose() {
    if (this.subtitleTimer) {
      clearInterval(this.subtitleTimer);
      this.subtitleTimer = null;
    }
  }

  getAssetFiles(project, assetId) {
    const asset = project.assets.find((item) => item.id === assetId);
    if (!asset) throw new CutflowError("素材不存在", { code: "ASSET_NOT_FOUND", status: 404 });
    assertId(asset.id, "素材 ID");
    if (asset.sourceType === "reference") {
      if (typeof asset.sourcePath !== "string" || !path.isAbsolute(asset.sourcePath)) {
        throw new CutflowError(`引用素材「${asset.name}」的原始路径无效`, { code: "ASSET_MISSING", status: 409 });
      }
      return {
        asset,
        file: asset.sourcePath,
        poster: path.join(this.postersDir, `${asset.id}.poster.jpg`),
      };
    }
    return {
      asset,
      file: path.join(this.assetsDir, `${asset.id}${asset.ext}`),
      poster: path.join(this.assetsDir, `${asset.id}.poster.jpg`),
    };
  }

  getTmpPath(originalName) {
    const ext = safeExtension(originalName);
    return path.join(this.tmpDir, `${randomUUID()}${ext}`);
  }

  getExportPath(jobId) {
    assertId(jobId, "任务 ID");
    return path.join(this.exportsDir, `${jobId}.mp4`);
  }

  getJobDir(jobId) {
    assertId(jobId, "任务 ID");
    return path.join(this.jobsDir, jobId);
  }

  // Kept as a small helper for tests and host diagnostics.
  async projectDuration(projectId) {
    return timelineDurationMs(await this.getProject(projectId));
  }
}
