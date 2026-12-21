import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CutflowError, fail } from "./errors.js";
import { buildRenderPlan } from "./render.js";

function iso() {
  return new Date().toISOString();
}

function publicJob(job) {
  return {
    id: job.id,
    projectId: job.projectId,
    projectRevision: job.projectRevision,
    projectName: job.projectName,
    status: job.status,
    progress: job.progress,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    ...(job.startedAt ? { startedAt: job.startedAt } : {}),
    ...(job.finishedAt ? { finishedAt: job.finishedAt } : {}),
    ...(job.error ? { error: job.error } : {}),
    ...(job.status === "completed" ? { url: `/cutflow/api/jobs/${job.id}/download`, size: job.size } : {}),
    width: job.width,
    height: job.height,
    durationMs: job.durationMs,
    preset: job.preset,
    message: job.message,
  };
}

/**
 * Explicit export queue. The only component in Cutflow that launches ffmpeg
 * for encoding; editing tools and the editor's autosave never call it.
 */
export class ExportManager {
  constructor({ store, ffmpegPath = "ffmpeg", preset = "veryfast", crf = 23 }) {
    this.store = store;
    this.ffmpegPath = ffmpegPath;
    this.preset = preset;
    this.crf = crf;
    this.jobs = new Map();
    this.queue = [];
    this.runningJob = null;
    this.running = null;
    this.child = null;
    this.disposed = false;
    this.available = null;
    this.onEvent = null;
  }

  #notify(job) {
    if (!this.onEvent) return;
    const active = job.status === "queued" || job.status === "rendering";
    const status = active ? "running" : job.status;
    const label = job.status === "completed" ? "导出完成"
      : job.status === "failed" ? "导出失败"
        : job.status === "cancelled" ? "导出已取消"
          : job.status === "queued" ? "导出任务已排队" : "正在导出成片";
    const detail = job.status === "completed"
      ? `${job.width}×${job.height} · ${job.size ? `${(job.size / 1024 / 1024).toFixed(1)} MiB · ` : ""}r${job.projectRevision}`
      : job.status === "failed" ? (job.error || job.message)
        : job.message || "";
    job.lastNotifiedProgress = job.progress;
    job.updatedAt = job.updatedAt || iso();
    try {
      this.onEvent({
        id: `task_export_${job.id}`, actor: "ai", type: "task", tool: "cutflow_export_video",
        phase: active ? "running" : "finished", status, label, detail,
        progress: job.progress, jobId: job.id, projectId: job.projectId,
        revision: job.projectRevision, at: job.updatedAt,
      });
    } catch {
      // UI progress mirroring must never interrupt an export.
    }
  }

  async #probeExecutable() {
    if (!this.available) {
      this.available = new Promise((resolve, reject) => {
        const child = spawn(this.ffmpegPath, ["-hide_banner", "-version"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
        let stderr = "";
        child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
        child.once("error", (error) => {
          reject(new CutflowError(error?.code === "ENOENT"
            ? "找不到 ffmpeg。请安装 FFmpeg 并加入 PATH，或在 Cutflow 配置中设置 ffmpegPath。"
            : `无法启动 ffmpeg：${error.message}`, { code: "FFMPEG_MISSING", status: 503 }));
        });
        child.once("close", (code) => {
          if (code === 0) resolve(true);
          else reject(new CutflowError(`ffmpeg 不可用：${stderr.trim().slice(0, 300) || `退出码 ${code}`}`, { code: "FFMPEG_MISSING", status: 503 }));
        });
      }).catch((error) => {
        this.available = null;
        throw error;
      });
    }
    return this.available;
  }

  async start(projectId, { expectedRevision } = {}) {
    if (this.disposed) fail("Cutflow 正在关闭，无法开始导出", { code: "DISPOSED", status: 503 });
    const project = await this.store.getProject(projectId);
    if (expectedRevision !== undefined && expectedRevision !== project.revision) {
      fail(`工程已更新（当前修订 ${project.revision}），请按最新修订重新导出。`, {
        code: "REVISION_CONFLICT", status: 409, details: { currentRevision: project.revision },
      });
    }
    if (project.clips.length === 0) fail("时间线为空，请先添加片段再导出。", { code: "EMPTY_TIMELINE", status: 400 });
    const activeCount = [...this.jobs.values()].filter((job) => job.status === "queued" || job.status === "rendering").length;
    if (activeCount >= 3) fail("已经有 3 个导出任务在排队，请等待完成或取消。", { code: "QUEUE_FULL", status: 429 });
    await this.#probeExecutable();
    const now = iso();
    const job = {
      id: `render_${randomUUID().replaceAll("-", "").slice(0, 12)}`,
      projectId: project.id,
      projectRevision: project.revision,
      projectName: project.name,
      status: "queued",
      progress: 0,
      createdAt: now,
      updatedAt: now,
      width: project.canvas.width,
      height: project.canvas.height,
      durationMs: Math.max(...project.clips.map((clip) => clip.startMs + clip.durationMs)),
      preset: this.preset,
      message: "排队等待导出",
    };
    this.jobs.set(job.id, job);
    this.queue.push(job);
    job.lastNotifiedProgress = -100;
    this.#notify(job);
    this.#pump();
    return publicJob(job);
  }

  get(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) fail(`导出任务 ${jobId} 不存在`, { code: "JOB_NOT_FOUND", status: 404 });
    return publicJob(job);
  }

  list(projectId) {
    return [...this.jobs.values()]
      .filter((job) => !projectId || job.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(publicJob);
  }

  getExportFile(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) fail("导出任务不存在", { code: "JOB_NOT_FOUND", status: 404 });
    if (job.status !== "completed") fail("导出尚未完成", { code: "JOB_NOT_READY", status: 409 });
    return this.store.getExportPath(job.id);
  }

  async cancel(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) fail(`导出任务 ${jobId} 不存在`, { code: "JOB_NOT_FOUND", status: 404 });
    if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") return publicJob(job);
    job.cancelRequested = true;
    if (job.status === "queued") {
      job.status = "cancelled";
      job.message = "已取消";
      job.finishedAt = iso();
      job.updatedAt = job.finishedAt;
      this.#notify(job);
      return publicJob(job);
    }
    if (this.runningJob === job && this.child) {
      job.message = "正在取消…";
      job.updatedAt = iso();
      this.#notify(job);
      this.child.kill();
    }
    return publicJob(job);
  }

  #pump() {
    if (this.disposed || this.runningJob) return;
    while (this.queue.length > 0) {
      const next = this.queue.shift();
      if (next.status !== "queued") continue;
      this.runningJob = next;
      this.running = this.#run(next).catch((error) => {
        next.status = "failed";
        next.error = error?.message || String(error);
        next.message = "导出失败";
        next.updatedAt = iso();
        next.finishedAt = next.updatedAt;
        this.#notify(next);
      }).finally(() => {
        this.runningJob = null;
        this.running = null;
        this.child = null;
        this.#pump();
      });
      break;
    }
  }

  async #run(job) {
    job.status = "rendering";
    job.startedAt = iso();
    job.updatedAt = job.startedAt;
    job.message = "正在准备素材";
    this.#notify(job);
    const project = await this.store.getProject(job.projectId);
    const jobDir = this.store.getJobDir(job.id);
    const tempOutput = path.join(jobDir, "output.mp4");
    const finalOutput = this.store.getExportPath(job.id);
    await mkdir(jobDir, { recursive: true });
    try {
      const assetPaths = new Map();
      for (const asset of project.assets) {
        const files = this.store.getAssetFiles(project, asset.id);
        try {
          const info = await stat(files.file);
          if (!info.isFile()) throw new Error("not a file");
        } catch {
          fail(`素材「${asset.name}」的本地文件丢失，无法导出。`, { code: "ASSET_MISSING", status: 409 });
        }
        assetPaths.set(asset.id, files.file);
      }
      const plan = buildRenderPlan(project, assetPaths, {
        outputPath: tempOutput, preset: this.preset, crf: this.crf,
      });
      if (plan.ass) await writeFile(path.join(jobDir, "captions.ass"), plan.ass, "utf8");
      if (plan.filterScript) await writeFile(path.join(jobDir, plan.filterFile || "cutflow-filter.txt"), plan.filterScript, "utf8");
      job.durationMs = plan.durationMs;
      job.message = "正在编码 MP4";
      job.updatedAt = iso();
      this.#notify(job);
      await new Promise((resolve, reject) => {
        if (job.cancelRequested) {
          reject(new CutflowError("导出已取消", { code: "CANCELLED", status: 409 }));
          return;
        }
        const child = spawn(this.ffmpegPath, plan.args, {
          cwd: jobDir, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
        });
        this.child = child;
        let stdout = "";
        let stderr = "";
        let spawnError = null;
        child.stdout.on("data", (chunk) => {
          stdout += chunk.toString();
          const lines = stdout.split(/\r?\n/);
          stdout = lines.pop() ?? "";
          for (const line of lines) {
            const match = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
            if (!match) continue;
            const elapsedMs = Number(match[1]) / 1000;
            if (!Number.isFinite(elapsedMs) || plan.durationMs <= 0) continue;
            const measured = Math.max(0, Math.min(99, Math.round((elapsedMs / plan.durationMs) * 100)));
            if (measured > job.progress) {
              job.progress = measured;
              job.updatedAt = iso();
              if (measured >= (job.lastNotifiedProgress ?? -100) + 2 || measured >= 99) this.#notify(job);
            }
          }
        });
        child.stderr.on("data", (chunk) => {
          stderr = (stderr + chunk.toString()).slice(-12000);
        });
        child.once("error", (error) => {
          spawnError = error;
          reject(new CutflowError(error?.code === "ENOENT" ? "找不到 ffmpeg 可执行文件" : `无法启动 ffmpeg：${error.message}`, {
            code: error?.code === "ENOENT" ? "FFMPEG_MISSING" : "RENDER_FAILED", status: 503,
          }));
        });
        child.once("close", (code) => {
          if (spawnError) return;
          if (job.cancelRequested) {
            reject(new CutflowError("导出已取消", { code: "CANCELLED", status: 409 }));
          } else if (code === 0) {
            resolve();
          } else {
            const tail = stderr.trim().split(/\r?\n/).slice(-5).join(" | ").slice(-700);
            reject(new CutflowError(`导出失败（ffmpeg 退出码 ${code}）：${tail || "未知错误"}`, { code: "RENDER_FAILED", status: 500 }));
          }
        });
      });
      if (job.cancelRequested) fail("导出已取消", { code: "CANCELLED", status: 409 });
      const info = await stat(tempOutput);
      if (!info.isFile() || info.size === 0) fail("ffmpeg 未生成有效的成片文件", { code: "RENDER_FAILED", status: 500 });
      await rename(tempOutput, finalOutput);
      job.status = "completed";
      job.progress = 100;
      job.size = info.size;
      job.message = "导出完成，可下载 MP4";
      job.finishedAt = iso();
      job.updatedAt = job.finishedAt;
    } catch (error) {
      await rm(finalOutput, { force: true }).catch(() => {});
      if (job.cancelRequested || error?.code === "CANCELLED") {
        job.status = "cancelled";
        job.message = "导出已取消";
        job.error = undefined;
      } else {
        job.status = "failed";
        job.message = "导出失败";
        job.error = error?.message || String(error);
      }
      job.finishedAt = iso();
      job.updatedAt = job.finishedAt;
    } finally {
      this.#notify(job);
      await rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async dispose() {
    this.disposed = true;
    for (const job of this.queue) {
      if (job.status === "queued") {
        job.cancelRequested = true;
        job.status = "cancelled";
        job.message = "已取消";
        job.finishedAt = iso();
        job.updatedAt = job.finishedAt;
      }
    }
    this.queue = [];
    if (this.runningJob) {
      this.runningJob.cancelRequested = true;
      this.child?.kill();
      await Promise.race([this.running?.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 5000))]);
    }
  }
}
