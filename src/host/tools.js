import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { applyOperations, summarizeProject, timelineDurationMs, validateRequestId } from "./engine.js";
import { CutflowError, fail } from "./errors.js";

const jsonOutput = Object.freeze({
  schema: { type: "object", additionalProperties: true },
  render: (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

function plainObject(properties = {}, required = []) {
  return { type: "object", properties, required, additionalProperties: false };
}

function text(value) {
  return { type: "string", description: value };
}

function isInside(root, candidate) {
  const delta = path.relative(root, candidate);
  return delta === "" || (!delta.startsWith(`..${path.sep}`) && delta !== ".." && !path.isAbsolute(delta));
}

async function allowedImportRoots(host, project, exec) {
  const configured = [...host.config.allowedRoots];
  const sessionCwd = exec?.agent?.session?.header?.cwd;
  if (typeof sessionCwd === "string") configured.push(sessionCwd);
  if (typeof project.workspacePath === "string") configured.push(project.workspacePath);
  const roots = [];
  for (const item of configured) {
    try {
      roots.push(await realpath(path.resolve(item)));
    } catch {
      // An unavailable configured root simply grants nothing.
    }
  }
  return [...new Set(roots.map((item) => path.resolve(item)))];
}

export function inspectView(project) {
  return {
    projectId: project.id,
    name: project.name,
    revision: project.revision,
    updatedAt: project.updatedAt,
    canvas: project.canvas,
    timelineDurationMs: timelineDurationMs(project),
    assets: project.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      durationMs: asset.durationMs,
      ...(asset.width !== undefined ? { width: asset.width } : {}),
      ...(asset.height !== undefined ? { height: asset.height } : {}),
      ...(asset.cueCount !== undefined ? { cueCount: asset.cueCount } : {}),
      hasAudio: asset.hasAudio,
      hasVideo: asset.hasVideo,
      sourceType: asset.sourceType ?? "managed",
      ...(asset.sourcePath ? { sourcePath: asset.sourcePath } : {}),
    })),
    ...(project.subtitleSource ? { subtitleSource: project.subtitleSource } : {}),
    clips: project.clips,
    notes: [
      "时间统一使用毫秒（ms），startMs/durationMs/sourceInMs 均为整数。",
      "video/overlay 轨道可放视频和图片；audio 轨道放音频；title/caption 轨道放文字。",
      "字幕文件素材 kind=subtitle。引用 .srt/.vtt 后字幕轨由该文件生成；用户手动保存原文件时 Cutflow 会自动重新加载字幕轨（revision 会增加）。",
      "编辑只更新工程，不会启动渲染。只有显式调用 cutflow_export_video 才会编码 MP4。",
    ],
  };
}

/** Register Cutflow's deterministic editing tools on the running DSH Host. */
export function registerCutflowTools(ctx, host) {
  const disposers = [];
  const iso = () => new Date().toISOString();
  const taskPolicies = {
    cutflow_inspect_project: {
      started: () => ({ label: "AI 正在查看工程", detail: "读取时间线、素材与当前修订" }),
      completed: (result) => ({ label: "工程已读取", detail: `r${result.revision} · ${result.clips.length} 个片段 · ${result.assets.length} 个素材` }),
    },
    cutflow_import_asset: {
      started: (args) => ({ label: "AI 正在定位素材", detail: path.basename(String(args.path ?? "")) }),
      completed: (result) => ({
        label: result.reused ? "素材已在工程中" : "素材引用完成",
        detail: `${result.asset.name} · ${result.subtitleAttached ? `字幕 ${result.cueCount} 条已载入字幕轨，自动同步` : result.asset.sourceType === "reference" ? "只读引用，未复制原文件" : "已保存入库"} · r${result.revision}`,
      }),
    },
    cutflow_edit: {
      started: (args) => ({
        label: args.dryRun ? "AI 正在预演编辑" : "AI 正在编辑时间线",
        detail: `${Array.isArray(args.operations) ? args.operations.length : 0} 个操作${args.dryRun ? " · 仅预演，不写入" : ""}`,
      }),
      completed: (result, args) => ({
        label: args.dryRun ? "编辑预演完成" : result.duplicate ? "该编辑已处理过" : "编辑已同步到画面",
        detail: `${result.duplicate ? "幂等重试，未重复修改" : (result.summaries?.slice(0, 2).join("；") || "时间线已更新")}${result.summaries?.length > 2 ? ` 等 ${result.summaries.length} 项` : ""} · r${result.revision ?? result.predictedRevision}`,
      }),
    },
  };
  const register = (definition) => {
    const policy = taskPolicies[definition.name];
    if (!policy || typeof definition.execute !== "function") {
      disposers.push(ctx.tools.register(definition));
      return;
    }
    const original = definition.execute;
    disposers.push(ctx.tools.register({
      ...definition,
      async execute(args, exec) {
        const projectId = typeof args?.projectId === "string" ? args.projectId : null;
        if (!projectId) return original(args, exec);
        const id = `task_${randomUUID()}`;
        const started = policy.started(args ?? {});
        host.store.recordActivity(projectId, {
          id, actor: "ai", type: "task", tool: definition.name, phase: "started", status: "running",
          ...started, at: iso(),
        });
        try {
          const result = await original(args, exec);
          host.store.recordActivity(projectId, {
            id, actor: "ai", type: "task", tool: definition.name, phase: "finished", status: "completed",
            ...policy.completed(result, args ?? {}), at: iso(),
          });
          return result;
        } catch (error) {
          host.store.recordActivity(projectId, {
            id, actor: "ai", type: "task", tool: definition.name, phase: "finished", status: "failed",
            label: started.label.replace(/^AI 正在/, "未能"), detail: error?.message || String(error), at: iso(),
          });
          throw error;
        }
      },
    }));
  };

  register({
    name: "cutflow_create_project",
    description: "新建一个空白 Cutflow 本地视频工程并返回 projectId、revision。用户明确要求「新建一个剪辑工程」时使用；创建后可在剪辑台看到它。可选设置名称、画布宽高和帧率（横屏 1920×1080、竖屏 1080×1920、方形 1080×1080）。工程会继承当前 DSH 会话的工作区，用于后续 cutflow_import_asset 的路径边界。",
    parameters: plainObject({
      name: text("工程名称；省略时为「AI 新建剪辑」"),
      width: { type: "integer", description: "画布宽度，偶数，默认 1920" },
      height: { type: "integer", description: "画布高度，偶数，默认 1080" },
      fps: { type: "integer", description: "帧率，默认 30" },
    }),
    output: jsonOutput,
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      const agent = exec?.agent;
      const sessionId = agent?.session?.id ?? agent?.id;
      const workspacePath = agent?.session?.header?.cwd;
      const options = { name: args.name ?? "AI 新建剪辑" };
      if (typeof sessionId === "string" && sessionId) options.sessionId = sessionId;
      if (typeof workspacePath === "string" && workspacePath) options.workspacePath = workspacePath;
      if (args.width !== undefined) options.width = args.width;
      if (args.height !== undefined) options.height = args.height;
      if (args.fps !== undefined) options.fps = args.fps;
      const project = await host.store.createProject({ ...options, actor: "ai" });
      return {
        projectId: project.id,
        revision: project.revision,
        name: project.name,
        canvas: project.canvas,
        message: "空白工程已创建。下一步可让用户在前台「剪辑」视图导入素材，或调用 cutflow_import_asset；编辑前先 cutflow_inspect_project。",
      };
    },
  });

  register({
    name: "cutflow_list_projects",
    description: "列出 Cutflow 剪辑台上保存在本机的全部视频工程。每个结果包含 projectId、名称、修订号 revision、时长和画幅。修改前先用它找到目标工程。",
    parameters: plainObject(),
    output: jsonOutput,
    isConcurrencySafe: () => true,
    async execute() {
      const projects = await host.store.listProjects();
      return projects.length === 0
        ? { projects, hint: "还没有工程。请用户在 DSH 的「剪辑」标签中新建，或让用户导入素材。" }
        : { projects };
    },
  });

  register({
    name: "cutflow_inspect_project",
    description: "读取 Cutflow 工程的完整可编辑时间线：revision、画布、素材清单（asset id、类型、时长）和片段（clip id、轨道、type、起止时间、文字等）。字幕/标题片段 type=text，其 text 即字幕文字。每次修改前必须先读取，并用返回的 revision 作为 expectedRevision。",
    parameters: plainObject({ projectId: text("cutflow_list_projects 返回的工程 ID") }, ["projectId"]),
    output: jsonOutput,
    isConcurrencySafe: () => true,
    async execute(args) {
      return inspectView(await host.store.getProject(args.projectId));
    },
  });

  register({
    name: "cutflow_import_asset",
    description: "把当前工程工作区内（或 Cutflow 配置 allowedRoots 中）的视频、图片、音频或字幕文件注册为 Cutflow 的只读引用素材。projectId 必填，path 是源文件的绝对路径。只写入素材元数据和小缩略图，绝不复制或修改原文件。字幕文件支持 .srt/.vtt：引用后会把其中的 cue 作为可编辑 caption 载入字幕轨（保留现有字幕样式），随后用户手动保存原字幕文件时 Cutflow 会自动重新加载字幕轨并增加 revision。其他媒体不修改时间线；预览/导出直接读取原路径。返回 asset.id（sourceType=reference、sourcePath）、新 revision；同一路径重复引用会复用已有素材。成功后需用新 revision 继续编辑。若原文件被移动或删除，预览/导出会报素材丢失。",
    parameters: plainObject({
      projectId: text("目标工程 ID"),
      path: text("允许目录内的源媒体文件绝对路径"),
    }, ["projectId", "path"]),
    output: jsonOutput,
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      const project = await host.store.getProject(args.projectId);
      if (typeof args.path !== "string" || !path.isAbsolute(args.path)) fail("path 必须是绝对路径", { code: "INVALID_ARGUMENT" });
      let candidate;
      try {
        candidate = await realpath(path.resolve(args.path));
        if (!(await stat(candidate)).isFile()) fail("path 不是文件", { code: "INVALID_ARGUMENT" });
      } catch (error) {
        if (error instanceof CutflowError) throw error;
        fail(`找不到可导入的文件：${args.path}`, { code: "ASSET_NOT_FOUND", status: 404 });
      }
      const roots = await allowedImportRoots(host, project, exec);
      if (!roots.some((root) => isInside(root, candidate))) {
        fail("该路径不在当前工程允许的工作区或 allowedRoots 内。请把素材放到工程工作区，或让用户在剪辑台直接导入文件。", {
          code: "PATH_FORBIDDEN", status: 403,
        });
      }
      exec?.signal?.throwIfAborted?.();
      const result = await host.store.referenceAssetFromPath(project.id, candidate, { actor: "ai" });
      return {
        projectId: project.id,
        asset: result.asset,
        revision: result.project.revision,
        reused: result.reused ?? false,
        ...(result.subtitleAttached ? { subtitleAttached: true, cueCount: result.cueCount, durationMs: result.durationMs } : {}),
        message: result.reused
          ? `该原始文件已被本工程引用，未重复添加；工程仍为 revision ${result.project.revision}。`
          : result.subtitleAttached
            ? `字幕文件已引用（未复制、未修改）并自动载入字幕轨：${result.cueCount} 条，工程 revision 从 ${project.revision} 变为 ${result.project.revision}。之后保存原 .srt/.vtt 会自动重新加载字幕轨。`
            : `素材已引用原文件（未复制、未修改），工程 revision 从 ${project.revision} 变为 ${result.project.revision}。`,
      };
    },
  });

  register({
    name: "cutflow_edit",
    description: [
      "以事务方式批量编辑 Cutflow 时间线。所有操作要么全部成功，要么全部不生效；编辑只改工程 JSON 并即时同步到用户界面，绝不触发视频渲染或导出。",
      "必须提供读取工程时得到的 expectedRevision。单次 operations 示例：",
      '{"type":"update_clip","clipId":"clip_xxx","patch":{"text":"新的字幕"}} 修改字幕文字；',
      '{"type":"update_clip","clipId":"clip_xxx","patch":{"startMs":1200,"durationMs":2800}} 调时；',
      '{"type":"add_clip","track":"overlay","assetId":"asset_xxx","startMs":3000,"durationMs":2500,"frame":{"x":0.1,"y":0.1,"w":0.8,"h":0.8}} 在指定时刻叠加图片/视频（立即显示，不移动主轨）；',
      "画面片段可用 fit：contain（默认，完整适应画布）或 cover（等比放大铺满 frame，再居中裁切溢出，适合把横/竖素材裁成目标画幅）；",
      '{"type":"add_clip","track":"caption","text":"新字幕","startMs":500,"durationMs":2500} 加字幕；',
      '{"type":"split_clip","clipId":"clip_xxx","atMs":4000} 在播放头毫秒处分割；',
      '{"type":"remove_clip","clipId":"clip_xxx"} 删除；',
      '{"type":"duplicate_clip","clipId":"clip_xxx","startMs":9000} 复制到新位置；',
      '{"type":"set_canvas","width":1080,"height":1920} 改画幅；{"type":"rename_project","name":"新名称"}。',
      "insert 画面时：overlay 轨道可在不打断主视频的情况下覆盖展示图片/视频，主轨音频会继续播放；若用户要求插入后把后续内容整体后移，可先在 atMs 分割主轨、再更新后续片段 startMs、再 add_clip 到 video 轨道。",
      "可更新字段 patch：name、startMs、durationMs、sourceInMs、text、volume、opacity、frame{x,y,w,h}、fit、style{fontSize,color,background,backgroundOpacity,bold,align}。",
      "传 dryRun=true 仅预演并返回摘要，不写入工程；确认无误后省略 dryRun 或传 false 再应用。若返回 REVISION_CONFLICT，请重新 inspect 后基于新 revision 合并修改。",
    ].join("\n"),
    parameters: plainObject({
      projectId: text("目标工程 ID"),
      expectedRevision: { type: "integer", description: "上次读取或写入后返回的工程 revision" },
      operations: {
        type: "array",
        minItems: 1,
        maxItems: 200,
        description: "按顺序在同一事务中执行的操作列表",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["add_clip", "update_clip", "remove_clip", "duplicate_clip", "split_clip", "set_canvas", "rename_project"] },
          },
          required: ["type"],
          additionalProperties: true,
        },
      },
      dryRun: { type: "boolean", description: "仅预演，不写入" },
      requestId: text("可选幂等键；相同 requestId 重试不会重复修改"),
    }, ["projectId", "expectedRevision", "operations"]),
    output: jsonOutput,
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      const { projectId, expectedRevision, operations, dryRun = false, requestId } = args;
      if (!Number.isInteger(expectedRevision)) fail("expectedRevision 必须是整数", { code: "INVALID_ARGUMENT" });
      if (dryRun) {
        const current = await host.store.getProject(projectId);
        if (current.revision !== expectedRevision) {
          fail(`工程已被更新（当前修订 ${current.revision}，提交基于修订 ${expectedRevision}）。请重新读取后再合并。`, {
            code: "REVISION_CONFLICT", details: { currentRevision: current.revision },
          });
        }
        validateRequestId(requestId);
        const predicted = applyOperations(current, operations);
        return {
          projectId,
          dryRun: true,
          applied: false,
          baseRevision: current.revision,
          predictedRevision: current.revision + 1,
          summaries: predicted.summaries,
          changedClipIds: predicted.changedClipIds,
          renderJobsStarted: 0,
        };
      }
      const result = await host.store.applyOperations(projectId, { expectedRevision, operations, requestId, actor: "ai" });
      return {
        projectId,
        dryRun: false,
        duplicate: result.duplicate,
        revision: result.project.revision,
        summaries: result.summaries,
        changedClipIds: result.changedClipIds,
        renderJobsStarted: result.renderJobsStarted,
        timelineDurationMs: timelineDurationMs(result.project),
        ...(result.duplicate ? { message: "相同 requestId 已处理过，本次为幂等重试，没有重复修改。" } : { message: "已保存并实时同步到剪辑台；未触发任何渲染。" }),
        history: result.history,
      };
    },
  });

  register({
    name: "cutflow_export_video",
    description: "用户明确要求导出成片时才调用：把当前已保存的 Cutflow 工程快照提交到后台 FFmpeg 导出队列，生成 H.264/AAC MP4。返回 jobId；之后用 cutflow_export_status 查询进度。普通字幕/画面编辑不要调用本工具。",
    parameters: plainObject({
      projectId: text("要导出的工程 ID"),
      expectedRevision: { type: "integer", description: "可选；确认导出的是这个修订，不一致会拒绝" },
    }, ["projectId"]),
    output: jsonOutput,
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      const job = await host.exporter.start(args.projectId, { expectedRevision: args.expectedRevision });
      return { ...job, next: "每隔约 2 秒调用 cutflow_export_status 查询，直到 completed 或 failed；completed 时 url 是 MP4 下载地址。" };
    },
  });

  register({
    name: "cutflow_export_status",
    description: "查询 Cutflow 导出任务的状态和进度；传 cancel=true 可取消尚未完成的导出。completed 时返回的 url 是可下载的 MP4 地址（相对于当前 DSH 地址）。",
    parameters: plainObject({
      jobId: text("cutflow_export_video 返回的 jobId"),
      cancel: { type: "boolean", description: "可选；true 表示取消任务" },
    }, ["jobId"]),
    output: jsonOutput,
    isConcurrencySafe: () => true,
    async execute(args) {
      return args.cancel ? host.exporter.cancel(args.jobId) : host.exporter.get(args.jobId);
    },
  });

  return () => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
  };
}
