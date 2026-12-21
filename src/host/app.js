import { CutflowError, fail } from "./errors.js";
import { MAX_REQUEST_BYTES, MIME_TYPES } from "./constants.js";
import { access, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { receiveUpload, readJsonBody, sendJson, serveFile } from "./http.js";
import { ProjectStore } from "./store.js";
import { ExportManager } from "./exporter.js";
import { exportFileName } from "./render.js";
import { mediaKindForExtension, safeExtension } from "./media.js";

export const PREFIX = "/cutflow";
export const VERSION = "0.2.1";

function defaultDataDir() {
  return `${process.env.DSH_HOME || `${process.env.USERPROFILE || process.env.HOME || "."}/.dsh`}/cutflow`;
}

async function directoryListing(input) {
  const roots = [];
  if (process.platform === "win32") {
    for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      const root = `${letter}:\\`;
      try { await access(root); roots.push(root); } catch { /* unavailable drive */ }
    }
  } else {
    roots.push("/");
  }
  if (!input) return { path: "", parent: null, roots, entries: [], truncated: false };
  let resolved = path.resolve(input);
  let info;
  try {
    info = await stat(resolved);
  } catch (error) {
    fail(error?.code === "ENOENT" ? `找不到目录：${input}` : `无法读取目录：${input}`, { code: "FS_NOT_FOUND", status: 404 });
  }
  if (info.isFile()) resolved = path.dirname(resolved);
  else if (!info.isDirectory()) fail("路径既不是文件也不是目录", { code: "INVALID_ARGUMENT" });
  let children;
  try {
    children = await readdir(resolved, { withFileTypes: true });
  } catch (error) {
    fail(`无法读取目录：${input}${error?.code === "EACCES" || error?.code === "EPERM" ? "（没有权限）" : ""}`, { code: "FS_UNREADABLE", status: 403 });
  }
  const entries = [];
  for (const entry of children) {
    const full = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      entries.push({ name: entry.name, path: full, kind: "directory", size: 0 });
    } else if (entry.isFile()) {
      const kind = mediaKindForExtension(safeExtension(entry.name));
      if (!kind) continue;
      try {
        const fileInfo = await stat(full);
        entries.push({ name: entry.name, path: full, kind, size: fileInfo.size });
      } catch { /* file vanished while browsing */ }
    }
  }
  entries.sort((a, b) => {
    if ((a.kind === "directory") !== (b.kind === "directory")) return a.kind === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  });
  const parentDir = path.dirname(resolved);
  return {
    path: resolved,
    parent: parentDir === resolved ? null : parentDir,
    roots, entries: entries.slice(0, 500), truncated: entries.length > 500,
  };
}

/**
 * Framework-neutral Cutflow host: a durable project store, a local HTTP API
 * and an explicit export queue. DSH mounts `handler` as one authenticated route;
 * the standalone development server uses the exact same application object.
 */
export class CutflowHost {
  constructor(config = {}) {
    this.config = {
      dataDir: config.dataDir || process.env.CUTFLOW_DATA_DIR || defaultDataDir(),
      ffmpegPath: config.ffmpegPath || process.env.CUTFLOW_FFMPEG || "ffmpeg",
      ffprobePath: config.ffprobePath || process.env.CUTFLOW_FFPROBE || "ffprobe",
      maxUploadBytes: Number(config.maxUploadBytes) > 0 ? Number(config.maxUploadBytes) : 4 * 1024 * 1024 * 1024,
      preset: config.preset || "veryfast",
      crf: Number.isInteger(config.crf) ? config.crf : 23,
      allowedRoots: Array.isArray(config.allowedRoots) ? config.allowedRoots.filter((item) => typeof item === "string") : [],
      subtitlePollMs: config.subtitlePollMs === undefined ? 500 : Number(config.subtitlePollMs),
    };
    this.store = new ProjectStore({
      dataDir: this.config.dataDir,
      ffmpegPath: this.config.ffmpegPath,
      ffprobePath: this.config.ffprobePath,
      subtitlePollMs: this.config.subtitlePollMs,
    });
    this.exporter = new ExportManager({
      store: this.store,
      ffmpegPath: this.config.ffmpegPath,
      preset: this.config.preset,
      crf: this.config.crf,
    });
    this.exporter.onEvent = (event) => {
      try { this.store.recordActivity(event.projectId, event); } catch { /* progress mirror is best-effort */ }
    };
    this.handler = this.handler.bind(this);
  }

  async init() {
    await this.store.init();
    return this;
  }

  async dispose() {
    await this.exporter.dispose();
    this.store.dispose();
  }

  #assertSameOrigin(req) {
    if (req.method === "GET" || req.method === "HEAD") return;
    const origin = req.headers.origin;
    if (!origin) return;
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      host = undefined;
    }
    if (host !== req.headers.host) {
      fail("跨源写入请求被拒绝", { code: "ORIGIN_FORBIDDEN", status: 403 });
    }
  }

  async handler(req, res) {
    try {
      const url = new URL(req.url || "/", "http://cutflow.local");
      if (!url.pathname.startsWith(PREFIX)) fail("Not found", { code: "NOT_FOUND", status: 404 });
      const rest = url.pathname.slice(PREFIX.length);
      let parts;
      try {
        parts = rest.split("/").filter(Boolean).map(decodeURIComponent);
      } catch {
        fail("URL 编码无效", { code: "INVALID_URL", status: 400 });
      }
      this.#assertSameOrigin(req);
      await this.#route(req, res, url, parts);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof CutflowError) {
        sendJson(res, error.status || 400, { error: error.message, code: error.code, ...(error.details ? { details: error.details } : {}) });
      } else {
        console.error("[cutflow] request failed", error);
        sendJson(res, 500, { error: "Cutflow 处理请求时发生内部错误", code: "INTERNAL_ERROR" });
      }
    }
  }

  async #route(req, res, url, parts) {
    const method = req.method || "GET";
    if (parts[0] !== "api") fail("Not found", { code: "NOT_FOUND", status: 404 });
    if (parts[1] === "health" && parts.length === 2 && method === "GET") {
      sendJson(res, 200, { ok: true, name: "cutflow", version: VERSION, profile: "local-first" });
      return;
    }
    if (parts[1] === "fs" && parts[2] === "list" && parts.length === 3 && method === "GET") {
      sendJson(res, 200, await directoryListing(url.searchParams.get("path") || ""));
      return;
    }
    if (parts[1] === "projects") {
      if (parts.length === 2) {
        if (method === "GET") {
          let projects = await this.store.listProjects();
          const sessionId = url.searchParams.get("sessionId");
          if (sessionId) projects = projects.filter((project) => project.sessionId === sessionId);
          sendJson(res, 200, { projects });
          return;
        }
        if (method === "POST") {
          const body = await readJsonBody(req, MAX_REQUEST_BYTES);
          const allowed = new Set(["name", "width", "height", "fps", "background", "sessionId", "workspacePath"]);
          for (const key of Object.keys(body)) if (!allowed.has(key)) fail(`创建工程不支持字段 ${key}`, { code: "INVALID_ARGUMENT" });
          const options = {};
          for (const key of allowed) if (body[key] !== undefined) options[key] = body[key];
          if (options.width === undefined) delete options.width;
          if (options.height === undefined) delete options.height;
          if (options.fps === undefined) delete options.fps;
          if (options.background === undefined) delete options.background;
          const project = await this.store.createProject(options);
          sendJson(res, 201, project);
          return;
        }
      }
      const projectId = parts[2];
      if (parts.length === 3) {
        if (method === "GET") {
          sendJson(res, 200, await this.store.getProject(projectId));
          return;
        }
      }
      if (parts.length === 4) {
        if (parts[3] === "edit" && method === "POST") {
          const body = await readJsonBody(req, MAX_REQUEST_BYTES);
          const result = await this.store.applyOperations(projectId, body);
          sendJson(res, 200, result);
          return;
        }
        if (parts[3] === "undo" && method === "POST") {
          sendJson(res, 200, await this.store.undo(projectId, await readJsonBody(req, MAX_REQUEST_BYTES)));
          return;
        }
        if (parts[3] === "redo" && method === "POST") {
          sendJson(res, 200, await this.store.redo(projectId, await readJsonBody(req, MAX_REQUEST_BYTES)));
          return;
        }
        if (parts[3] === "assets" && method === "POST") {
          await this.store.getProject(projectId);
          const name = url.searchParams.get("name") || "";
          if (!name.trim()) fail("上传需要 name 查询参数提供原始文件名", { code: "INVALID_ARGUMENT" });
          if (/[\\/]/.test(name)) fail("上传文件 name 不能包含路径", { code: "INVALID_ARGUMENT" });
          const declared = req.headers["content-length"];
          if (declared && Number(declared) > this.config.maxUploadBytes) {
            fail(`素材超过上传上限 ${this.config.maxUploadBytes} 字节`, { code: "UPLOAD_TOO_LARGE", status: 413 });
          }
          const tempPath = this.store.getTmpPath(name);
          await receiveUpload(req, tempPath, this.config.maxUploadBytes);
          const result = await this.store.importAssetFromTemp(projectId, tempPath, name);
          sendJson(res, 201, result);
          return;
        }
        if (parts[3] === "render" && method === "POST") {
          const body = await readJsonBody(req, MAX_REQUEST_BYTES);
          const job = await this.exporter.start(projectId, { expectedRevision: body.expectedRevision });
          sendJson(res, 202, job);
          return;
        }
        if (parts[3] === "jobs" && method === "GET") {
          await this.store.getProject(projectId);
          sendJson(res, 200, { jobs: this.exporter.list(projectId) });
          return;
        }
        if (parts[3] === "activity" && method === "GET") {
          await this.store.getProject(projectId);
          sendJson(res, 200, { activities: this.store.getActivityHistory(projectId) });
          return;
        }
        if (parts[3] === "events" && method === "GET") {
          await this.#events(req, res, projectId);
          return;
        }
      }
      if (parts.length === 5 && parts[3] === "assets" && parts[4] === "reference" && method === "POST") {
        const body = await readJsonBody(req, MAX_REQUEST_BYTES);
        const result = await this.store.referenceAssetFromPath(projectId, body.path, { actor: "human" });
        sendJson(res, 201, result);
        return;
      }
      if (parts.length === 6 && parts[3] === "assets" && parts[5] === "subtitle" && (method === "GET" || method === "PUT")) {
        if (method === "GET") {
          sendJson(res, 200, await this.store.readSubtitleAsset(projectId, parts[4]));
          return;
        }
        const body = await readJsonBody(req, MAX_REQUEST_BYTES);
        const result = await this.store.saveSubtitleAsset(projectId, parts[4], { text: body.text, baseHash: body.baseHash });
        sendJson(res, 200, result);
        return;
      }
      if (parts.length === 6 && parts[3] === "assets" && (method === "GET" || method === "HEAD")) {
        const project = await this.store.getProject(projectId);
        const files = this.store.getAssetFiles(project, parts[4]);
        if (parts[5] === "file") {
          await serveFile(req, res, files.file, { contentType: MIME_TYPES[files.asset.ext] || files.asset.mime });
          return;
        }
        if (parts[5] === "poster") {
          await serveFile(req, res, files.poster, { contentType: "image/jpeg" });
          return;
        }
      }
      if (parts.length === 7 && parts[3] === "assets" && parts[5] === "subtitle" && parts[6] === "load" && method === "POST") {
        const result = await this.store.attachSubtitleAsset(projectId, parts[4], { actor: "human", reason: "manual" });
        sendJson(res, 200, result);
        return;
      }
    }
    if (parts[1] === "jobs" && parts.length >= 3) {
      const jobId = parts[2];
      if (parts.length === 3 && method === "GET") {
        sendJson(res, 200, this.exporter.get(jobId));
        return;
      }
      if (parts.length === 4 && parts[3] === "cancel" && method === "POST") {
        sendJson(res, 200, await this.exporter.cancel(jobId));
        return;
      }
      if (parts.length === 4 && parts[3] === "download" && (method === "GET" || method === "HEAD")) {
        const job = this.exporter.get(jobId);
        const file = this.exporter.getExportFile(jobId);
        await serveFile(req, res, file, {
          contentType: "video/mp4",
          downloadName: exportFileName({ name: job.projectName }),
          cacheControl: "private, no-store",
        });
        return;
      }
    }
    fail(`接口不存在：${method} ${url.pathname}`, { code: "NOT_FOUND", status: 404 });
  }

  async #events(req, res, projectId) {
    const project = await this.store.getProject(projectId);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    });
    const writeEvent = (name, value) => {
      if (!res.writableEnded && !res.destroyed) res.write(`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`);
    };
    writeEvent("project", project);
    writeEvent("activity-history", this.store.getActivityHistory(projectId));
    const unsubscribe = this.store.subscribe(projectId, (updated, meta) => {
      if (updated) writeEvent("project", updated);
      if (meta) writeEvent("activity", meta);
    });
    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(": cutflow-heartbeat\n\n");
    }, 15_000);
    heartbeat.unref?.();
    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.once("close", cleanup);
    req.once("aborted", cleanup);
    res.once("close", cleanup);
  }
}

export function createCutflowHost(config) {
  return new CutflowHost(config);
}
