import { randomUUID } from "node:crypto";
import {
  DEFAULT_CANVAS,
  MAX_ASSET_NAME,
  MAX_TEXT_LENGTH,
  MAX_TIMELINE_MS,
  MIN_CLIP_MS,
  SCHEMA_VERSION,
  TEXT_TRACKS,
  TRACK_IDS,
  VISUAL_TRACKS,
} from "./constants.js";
import { CutflowError, fail } from "./errors.js";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const CLIP_ID = /^[A-Za-z][A-Za-z0-9_-]{1,63}$/;
const REQUEST_ID = /^[A-Za-z0-9_.:-]{4,160}$/;
const PATCH_KEYS = new Set([
  "name", "startMs", "durationMs", "sourceInMs", "text", "volume", "opacity", "frame", "fit", "style",
]);

export function nowIso() {
  return new Date().toISOString();
}

export function newClipId() {
  return `clip_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

export function newAssetId() {
  return `asset_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

export function newProjectId() {
  return `prj_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertObject(value, label) {
  if (!isObject(value)) fail(`${label} 必须是对象`, { code: "INVALID_ARGUMENT" });
}

function assertNoUnknown(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail(`${label} 不支持字段 ${key}`, { code: "INVALID_ARGUMENT" });
  }
}

function intInRange(value, label, { min = 0, max = MAX_TIMELINE_MS } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(`${label} 必须是 ${min}–${max} 之间的整数`, { code: "INVALID_ARGUMENT" });
  }
  return value;
}

function numberInRange(value, label, { min = 0, max = 1 } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    fail(`${label} 必须是 ${min}–${max} 之间的数字`, { code: "INVALID_ARGUMENT" });
  }
  return value;
}

function cleanName(value, label, maxLength) {
  if (typeof value !== "string") fail(`${label} 必须是字符串`, { code: "INVALID_ARGUMENT" });
  const text = value.trim();
  if (!text) fail(`${label} 不能为空`, { code: "INVALID_ARGUMENT" });
  if (text.length > maxLength) fail(`${label} 不能超过 ${maxLength} 个字符`, { code: "INVALID_ARGUMENT" });
  return text;
}

function cleanText(value, label = "文本") {
  if (typeof value !== "string") fail(`${label} 必须是字符串`, { code: "INVALID_ARGUMENT" });
  if (!value.trim()) fail(`${label} 不能为空`, { code: "INVALID_ARGUMENT" });
  if (value.length > MAX_TEXT_LENGTH) fail(`${label} 不能超过 ${MAX_TEXT_LENGTH} 个字符`, { code: "INVALID_ARGUMENT" });
  return value;
}

function cleanColor(value, label) {
  if (typeof value !== "string" || !HEX_COLOR.test(value)) {
    fail(`${label} 必须是 #RRGGBB 颜色`, { code: "INVALID_ARGUMENT" });
  }
  return value.toUpperCase();
}

export function defaultTextStyle(track, canvas = DEFAULT_CANVAS) {
  const base = Math.min(canvas.width, canvas.height);
  if (track === "title") {
    return {
      fontSize: Math.round((base * 0.086) / 2) * 2,
      color: "#FFFFFF",
      background: "#0B1220",
      backgroundOpacity: 0,
      bold: true,
      align: "top",
    };
  }
  return {
    fontSize: Math.round((base * 0.056) / 2) * 2,
    color: "#FFFFFF",
    background: "#0B1220",
    backgroundOpacity: 0.72,
    bold: false,
    align: "bottom",
  };
}

export function defaultFrame() {
  return { x: 0, y: 0, w: 1, h: 1 };
}

export function createInitialProject({
  id = newProjectId(),
  name = "未命名剪辑",
  width = DEFAULT_CANVAS.width,
  height = DEFAULT_CANVAS.height,
  fps = DEFAULT_CANVAS.fps,
  background = DEFAULT_CANVAS.background,
  sessionId,
  workspacePath,
} = {}) {
  if (!CLIP_ID.test(id) && !/^prj_[A-Za-z0-9_-]{1,58}$/.test(id)) {
    fail("工程 ID 格式无效", { code: "INVALID_ARGUMENT" });
  }
  const now = nowIso();
  const project = {
    schemaVersion: SCHEMA_VERSION,
    id,
    name: cleanName(name, "工程名称", 120),
    revision: 1,
    createdAt: now,
    updatedAt: now,
    canvas: { width, height, fps, background },
    assets: [],
    clips: [],
    appliedRequests: [],
  };
  if (typeof sessionId === "string" && sessionId.length > 0 && sessionId.length <= 240) {
    project.sessionId = sessionId;
  }
  if (typeof workspacePath === "string" && workspacePath.length > 0) {
    project.workspacePath = workspacePath;
  }
  validateCanvas(project.canvas);
  return project;
}

function validateCanvas(canvas) {
  assertObject(canvas, "canvas");
  const { width, height, fps, background } = canvas;
  if (!Number.isInteger(width) || width < 16 || width > 7680 || width % 2 !== 0) {
    fail("画布宽度必须是 16–7680 之间的偶数", { code: "INVALID_ARGUMENT" });
  }
  if (!Number.isInteger(height) || height < 16 || height > 7680 || height % 2 !== 0) {
    fail("画布高度必须是 16–7680 之间的偶数", { code: "INVALID_ARGUMENT" });
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > 120) {
    fail("帧率必须是 1–120 之间的整数", { code: "INVALID_ARGUMENT" });
  }
  cleanColor(background, "画布背景色");
}

function validateFrame(frame) {
  assertObject(frame, "frame");
  assertNoUnknown(frame, ["x", "y", "w", "h"], "frame");
  const next = {
    x: numberInRange(frame.x, "frame.x", { min: 0, max: 1 }),
    y: numberInRange(frame.y, "frame.y", { min: 0, max: 1 }),
    w: numberInRange(frame.w, "frame.w", { min: 0.02, max: 1 }),
    h: numberInRange(frame.h, "frame.h", { min: 0.02, max: 1 }),
  };
  if (next.x + next.w > 1.000001 || next.y + next.h > 1.000001) {
    fail("画面位置和尺寸不能超出画布", { code: "INVALID_ARGUMENT" });
  }
  return next;
}

function validateFit(value) {
  if (value !== "contain" && value !== "cover") {
    fail("fit 必须是 contain（完整适应）或 cover（裁切填充）", { code: "INVALID_ARGUMENT" });
  }
  return value;
}

function validateStyle(style) {
  assertObject(style, "style");
  assertNoUnknown(style, ["fontSize", "color", "background", "backgroundOpacity", "bold", "align"], "style");
  const next = {
    fontSize: style.fontSize,
    color: cleanColor(style.color, "文字颜色"),
    background: cleanColor(style.background, "文字背景色"),
    backgroundOpacity: numberInRange(style.backgroundOpacity, "文字背景透明度"),
    bold: style.bold,
    align: style.align,
  };
  if (!Number.isInteger(next.fontSize) || next.fontSize < 12 || next.fontSize > 400) {
    fail("字号必须是 12–400 之间的整数", { code: "INVALID_ARGUMENT" });
  }
  if (typeof next.bold !== "boolean") fail("粗体设置必须是布尔值", { code: "INVALID_ARGUMENT" });
  if (!["top", "center", "bottom"].includes(next.align)) {
    fail("文字对齐必须是 top、center 或 bottom", { code: "INVALID_ARGUMENT" });
  }
  return next;
}

function findAsset(project, assetId, label = "素材") {
  if (typeof assetId !== "string" || !assetId) fail(`${label} ID 不能为空`, { code: "INVALID_ARGUMENT" });
  const asset = project.assets.find((item) => item.id === assetId);
  if (!asset) fail(`${label} ${assetId} 不存在`, { code: "NOT_FOUND" });
  return asset;
}

function assertVisualKind(asset, track) {
  if (asset.kind !== "video" && asset.kind !== "image") {
    fail(`${asset.kind === "audio" ? "音频" : asset.kind}素材「${asset.name}」不能放到${track === "video" ? "主画面" : "叠加画面"}轨道`, {
      code: "INVALID_ASSET",
    });
  }
}

function validateClip(project, clip) {
  const track = clip.track;
  if (!TRACK_IDS.includes(track)) fail(`未知轨道 ${track}`, { code: "INVALID_ARGUMENT" });
  intInRange(clip.startMs, "片段开始时间");
  intInRange(clip.durationMs, "片段时长", { min: MIN_CLIP_MS, max: MAX_TIMELINE_MS });
  if (clip.startMs + clip.durationMs > MAX_TIMELINE_MS) {
    fail("片段结束时间超过工程最大时长", { code: "INVALID_ARGUMENT" });
  }
  if (TEXT_TRACKS.has(track)) {
    if (clip.type !== "text") fail("文字轨道只能包含文字片段", { code: "INVALID_ARGUMENT" });
    cleanText(clip.text);
    clip.style = validateStyle(clip.style);
    if (clip.subtitleAssetId !== undefined) {
      if (typeof clip.subtitleAssetId !== "string") fail("字幕来源素材 ID 必须是字符串", { code: "INVALID_ARGUMENT" });
      const sourceAsset = project.assets.find((item) => item.id === clip.subtitleAssetId);
      if (!sourceAsset || sourceAsset.kind !== "subtitle") fail("字幕片段的来源素材不存在或不是字幕文件", { code: "INVALID_ASSET" });
    }
    delete clip.assetId;
    delete clip.sourceInMs;
    delete clip.frame;
    delete clip.fit;
    delete clip.opacity;
    delete clip.volume;
    return;
  }
  if (clip.type === "text") fail("文字片段只能放在标题或字幕轨道", { code: "INVALID_ARGUMENT" });
  const asset = findAsset(project, clip.assetId, "素材");
  if (clip.type !== asset.kind) fail("片段类型与素材类型不一致", { code: "INVALID_ASSET" });
  delete clip.text;
  delete clip.style;
  if (track === "audio") {
    if (clip.type !== "audio") fail("音频轨道只能放入音频素材", { code: "INVALID_ASSET" });
    numberInRange(clip.volume, "音量");
    delete clip.frame;
    delete clip.fit;
    delete clip.opacity;
    intInRange(clip.sourceInMs, "素材入点");
    if (clip.sourceInMs + clip.durationMs > asset.durationMs + 2) {
      fail(`片段超出素材「${asset.name}」长度：最多可用 ${Math.max(0, asset.durationMs - clip.sourceInMs)} ms`, {
        code: "SOURCE_RANGE",
      });
    }
    return;
  }
  if (track === "video" || track === "overlay") {
    assertVisualKind(asset, track);
    clip.frame = validateFrame(clip.frame);
    clip.fit = validateFit(clip.fit ?? "contain");
    numberInRange(clip.opacity, "不透明度");
    if (clip.type === "video") {
      intInRange(clip.sourceInMs, "素材入点");
      numberInRange(clip.volume, "音量");
      if (clip.sourceInMs + clip.durationMs > asset.durationMs + 2) {
        fail(`片段超出素材「${asset.name}」长度：最多可用 ${Math.max(0, asset.durationMs - clip.sourceInMs)} ms`, {
          code: "SOURCE_RANGE",
        });
      }
    } else {
      delete clip.sourceInMs;
      delete clip.volume;
    }
    return;
  }
  fail(`轨道 ${track} 不接受该片段`, { code: "INVALID_ARGUMENT" });
}

function assertClipIdAvailable(project, id) {
  if (!CLIP_ID.test(id)) fail("片段 ID 必须以字母开头，只含字母、数字、下划线或短横线，长度 2–64", { code: "INVALID_ARGUMENT" });
  if (project.clips.some((clip) => clip.id === id)) fail(`片段 ID ${id} 已存在`, { code: "CONFLICT" });
}

function clipLabel(clip) {
  const short = clip.type === "text" ? clip.text.replace(/\s+/g, " ").slice(0, 16) : clip.name;
  return `${clip.id}「${short}${short.length > 16 ? "…" : ""}」`;
}

function clone(value) {
  return structuredClone(value);
}

/**
 * Pure transactional edit kernel. The input project is never mutated; any failed
 * operation aborts the whole batch by throwing before a caller persists it.
 */
export function applyOperations(project, operations, { newId = newClipId, now = nowIso } = {}) {
  if (!Array.isArray(operations) || operations.length === 0) {
    fail("operations 必须是非空数组", { code: "INVALID_ARGUMENT" });
  }
  if (operations.length > 200) fail("单次最多提交 200 个操作", { code: "INVALID_ARGUMENT" });
  const draft = clone(project);
  const summaries = [];
  const changedClipIds = new Set();

  for (let index = 0; index < operations.length; index += 1) {
    const op = operations[index];
    const at = `第 ${index + 1} 个操作`;
    assertObject(op, at);
    if (typeof op.type !== "string") fail(`${at}缺少 type`, { code: "INVALID_ARGUMENT" });
    switch (op.type) {
      case "add_clip": {
        assertNoUnknown(op, ["type", "id", "track", "assetId", "text", "startMs", "durationMs", "sourceInMs", "name", "style", "frame", "fit", "opacity", "volume"], at);
        if (!TRACK_IDS.includes(op.track)) fail(`${at}的轨道无效：${String(op.track)}`, { code: "INVALID_ARGUMENT" });
        const id = op.id ?? newId();
        assertClipIdAvailable(draft, id);
        const startMs = op.startMs === undefined ? 0 : intInRange(op.startMs, "startMs");
        let clip;
        if (TEXT_TRACKS.has(op.track)) {
          const text = cleanText(op.text);
          const durationMs = op.durationMs === undefined ? 3000 : intInRange(op.durationMs, "durationMs", { min: MIN_CLIP_MS });
          const defaults = defaultTextStyle(op.track, draft.canvas);
          const style = op.style === undefined ? defaults : validateStyle({ ...defaults, ...op.style });
          clip = {
            id,
            track: op.track,
            type: "text",
            name: op.name === undefined ? text.replace(/\s+/g, " ").slice(0, 28) : cleanName(op.name, "片段名称", MAX_ASSET_NAME),
            startMs,
            durationMs,
            text,
            style,
          };
        } else {
          const asset = findAsset(draft, op.assetId);
          if (op.track === "audio" && asset.kind !== "audio") fail(`${at}：音频轨道只能添加音频素材`, { code: "INVALID_ASSET" });
          if ((op.track === "video" || op.track === "overlay") && asset.kind === "audio") {
            fail(`${at}：音频素材不能添加到画面轨道`, { code: "INVALID_ASSET" });
          }
          const sourceInMs = op.sourceInMs === undefined ? 0 : intInRange(op.sourceInMs, "sourceInMs");
          let durationMs;
          if (asset.kind === "image") {
            durationMs = op.durationMs === undefined ? 3000 : intInRange(op.durationMs, "durationMs", { min: MIN_CLIP_MS });
          } else {
            if (sourceInMs >= asset.durationMs) fail(`${at}：sourceInMs 超出素材长度 ${asset.durationMs} ms`, { code: "SOURCE_RANGE" });
            durationMs = op.durationMs === undefined ? asset.durationMs - sourceInMs : intInRange(op.durationMs, "durationMs", { min: MIN_CLIP_MS });
          }
          clip = {
            id,
            track: op.track,
            type: asset.kind,
            name: op.name === undefined ? asset.name.slice(0, MAX_ASSET_NAME) : cleanName(op.name, "片段名称", MAX_ASSET_NAME),
            assetId: asset.id,
            startMs,
            durationMs,
            sourceInMs,
          };
          if (op.track === "audio") {
            clip.volume = numberInRange(op.volume ?? 1, "volume");
          } else {
            clip.frame = op.frame === undefined ? defaultFrame() : validateFrame({ ...defaultFrame(), ...op.frame });
            clip.fit = op.fit === undefined ? "contain" : validateFit(op.fit);
            clip.opacity = numberInRange(op.opacity ?? 1, "opacity");
            if (asset.kind === "video") clip.volume = numberInRange(op.volume ?? 1, "volume");
          }
        }
        validateClip(draft, clip);
        draft.clips.push(clip);
        changedClipIds.add(clip.id);
        summaries.push(`添加${clip.type === "text" ? (clip.track === "caption" ? "字幕" : "标题") : clip.type === "audio" ? "音频" : clip.type === "image" ? "画面" : "视频"} ${clipLabel(clip)} 到 ${clip.track} 轨道`);
        break;
      }
      case "update_clip": {
        assertNoUnknown(op, ["type", "clipId", "patch"], at);
        if (typeof op.clipId !== "string") fail(`${at}缺少 clipId`, { code: "INVALID_ARGUMENT" });
        const clip = draft.clips.find((item) => item.id === op.clipId);
        if (!clip) fail(`${at}：片段 ${op.clipId} 不存在`, { code: "NOT_FOUND" });
        assertObject(op.patch, `${at}的 patch`);
        if (Object.keys(op.patch).length === 0) fail(`${at}的 patch 不能为空`, { code: "INVALID_ARGUMENT" });
        const fields = [];
        for (const [key, value] of Object.entries(op.patch)) {
          if (!PATCH_KEYS.has(key)) fail(`${at}不支持修改字段 ${key}`, { code: "INVALID_ARGUMENT" });
          if (key === "name") clip.name = cleanName(value, "片段名称", MAX_ASSET_NAME);
          else if (key === "startMs") clip.startMs = intInRange(value, "startMs");
          else if (key === "durationMs") clip.durationMs = intInRange(value, "durationMs", { min: MIN_CLIP_MS });
          else if (key === "sourceInMs") {
            if (!["video", "audio"].includes(clip.type)) fail(`${at}：${clip.type} 片段没有 sourceInMs`, { code: "INVALID_ARGUMENT" });
            clip.sourceInMs = intInRange(value, "sourceInMs");
          } else if (key === "text") {
            if (clip.type !== "text") fail(`${at}：只有文字片段可修改 text`, { code: "INVALID_ARGUMENT" });
            clip.text = cleanText(value);
          } else if (key === "volume") {
            if (!["video", "audio"].includes(clip.type)) fail(`${at}：该片段没有音量`, { code: "INVALID_ARGUMENT" });
            clip.volume = numberInRange(value, "volume");
          } else if (key === "opacity") {
            if (!["video", "image"].includes(clip.type)) fail(`${at}：只有画面片段可修改 opacity`, { code: "INVALID_ARGUMENT" });
            clip.opacity = numberInRange(value, "opacity");
          } else if (key === "frame") {
            if (!["video", "image"].includes(clip.type)) fail(`${at}：只有画面片段可修改 frame`, { code: "INVALID_ARGUMENT" });
            assertObject(value, `${at}的 frame`);
            clip.frame = validateFrame({ ...clip.frame, ...value });
          } else if (key === "fit") {
            if (!["video", "image"].includes(clip.type)) fail(`${at}：只有画面片段可修改 fit`, { code: "INVALID_ARGUMENT" });
            clip.fit = validateFit(value);
          } else if (key === "style") {
            if (clip.type !== "text") fail(`${at}：只有文字片段可修改 style`, { code: "INVALID_ARGUMENT" });
            assertObject(value, `${at}的 style`);
            clip.style = validateStyle({ ...clip.style, ...value });
          }
          fields.push(key);
        }
        validateClip(draft, clip);
        changedClipIds.add(clip.id);
        summaries.push(`修改 ${clipLabel(clip)}：${fields.join("、")}`);
        break;
      }
      case "remove_clip": {
        assertNoUnknown(op, ["type", "clipId"], at);
        const idx = draft.clips.findIndex((item) => item.id === op.clipId);
        if (idx < 0) fail(`${at}：片段 ${String(op.clipId)} 不存在`, { code: "NOT_FOUND" });
        const [removed] = draft.clips.splice(idx, 1);
        changedClipIds.add(removed.id);
        summaries.push(`删除 ${clipLabel(removed)}`);
        break;
      }
      case "duplicate_clip": {
        assertNoUnknown(op, ["type", "clipId", "id", "startMs"], at);
        const source = draft.clips.find((item) => item.id === op.clipId);
        if (!source) fail(`${at}：片段 ${String(op.clipId)} 不存在`, { code: "NOT_FOUND" });
        const id = op.id ?? newId();
        assertClipIdAvailable(draft, id);
        const copy = clone(source);
        copy.id = id;
        copy.startMs = op.startMs === undefined ? source.startMs + source.durationMs : intInRange(op.startMs, "startMs");
        // A duplicated caption is an independent manual clip; only the original belongs to the subtitle source.
        delete copy.subtitleAssetId;
        if (copy.name.length <= 190) copy.name = `${copy.name} · 副本`;
        validateClip(draft, copy);
        draft.clips.push(copy);
        changedClipIds.add(copy.id);
        summaries.push(`复制 ${clipLabel(source)} 为 ${copy.id}`);
        break;
      }
      case "split_clip": {
        assertNoUnknown(op, ["type", "clipId", "atMs", "id"], at);
        const idx = draft.clips.findIndex((item) => item.id === op.clipId);
        if (idx < 0) fail(`${at}：片段 ${String(op.clipId)} 不存在`, { code: "NOT_FOUND" });
        const left = draft.clips[idx];
        intInRange(op.atMs, "atMs");
        const end = left.startMs + left.durationMs;
        if (op.atMs < left.startMs + MIN_CLIP_MS || op.atMs > end - MIN_CLIP_MS) {
          fail(`${at}：分割点必须在片段内部，且两侧都不少于 ${MIN_CLIP_MS} ms`, { code: "INVALID_SPLIT" });
        }
        const id = op.id ?? newId();
        assertClipIdAvailable(draft, id);
        const right = clone(left);
        right.id = id;
        right.startMs = op.atMs;
        right.durationMs = end - op.atMs;
        if (["video", "audio"].includes(left.type)) right.sourceInMs = left.sourceInMs + (op.atMs - left.startMs);
        left.durationMs = op.atMs - left.startMs;
        if (left.name.length <= 190) {
          left.name = `${left.name} · A`;
          right.name = `${right.name} · B`;
        }
        draft.clips.splice(idx + 1, 0, right);
        validateClip(draft, left);
        validateClip(draft, right);
        changedClipIds.add(left.id);
        changedClipIds.add(right.id);
        summaries.push(`在 ${op.atMs} ms 分割 ${clipLabel(left)}，右段为 ${right.id}`);
        break;
      }
      case "set_canvas": {
        assertNoUnknown(op, ["type", "width", "height", "fps", "background"], at);
        const next = { ...draft.canvas };
        for (const key of ["width", "height", "fps", "background"]) {
          if (op[key] !== undefined) next[key] = op[key];
        }
        if (Object.keys(op).length === 1) fail(`${at}没有提供画布设置`, { code: "INVALID_ARGUMENT" });
        validateCanvas(next);
        draft.canvas = next;
        summaries.push(`设置画布为 ${next.width}×${next.height} · ${next.fps} fps`);
        break;
      }
      case "rename_project": {
        assertNoUnknown(op, ["type", "name"], at);
        draft.name = cleanName(op.name, "工程名称", 120);
        summaries.push(`重命名工程为「${draft.name}」`);
        break;
      }
      default:
        fail(`${at}使用了不支持的操作类型 ${op.type}`, { code: "UNSUPPORTED_OPERATION" });
    }
  }
  for (const clip of draft.clips) validateClip(draft, clip);
  draft.updatedAt = typeof now === "function" ? now() : now;
  return { project: draft, summaries, changedClipIds: [...changedClipIds] };
}

export function validateRequestId(requestId) {
  if (requestId === undefined || requestId === null) return undefined;
  if (typeof requestId !== "string" || !REQUEST_ID.test(requestId)) {
    fail("requestId 必须为 4–160 位字母、数字或 _ . : -", { code: "INVALID_ARGUMENT" });
  }
  return requestId;
}

export function timelineDurationMs(project) {
  let max = 0;
  for (const clip of project.clips) max = Math.max(max, clip.startMs + clip.durationMs);
  return max;
}

export function summarizeProject(project) {
  const counts = { video: 0, audio: 0, image: 0, text: 0 };
  for (const clip of project.clips) counts[clip.type] = (counts[clip.type] ?? 0) + 1;
  return {
    id: project.id,
    name: project.name,
    revision: project.revision,
    updatedAt: project.updatedAt,
    canvas: project.canvas,
    timelineDurationMs: timelineDurationMs(project),
    clipCount: project.clips.length,
    assetCount: project.assets.length,
    counts,
    ...(project.sessionId ? { sessionId: project.sessionId } : {}),
  };
}

export { CutflowError };
