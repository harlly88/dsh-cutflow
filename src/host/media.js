import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";
import {
  AUDIO_EXTENSIONS,
  IMAGE_EXTENSIONS,
  MIME_TYPES,
  SUBTITLE_EXTENSIONS,
  VIDEO_EXTENSIONS,
} from "./constants.js";
import { CutflowError, fail } from "./errors.js";
import { parseSubtitleBuffer } from "./subtitles.js";

const execFileAsync = promisify(execFile);

export function mediaKindForExtension(ext) {
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (SUBTITLE_EXTENSIONS.has(ext)) return "subtitle";
  return undefined;
}

export function safeExtension(fileName) {
  return path.extname(String(fileName ?? "")).toLowerCase();
}

export async function probeMedia(filePath, originalName, ffprobePath = "ffprobe") {
  const ext = safeExtension(originalName);
  const kind = mediaKindForExtension(ext);
  if (!kind) {
    fail(`不支持的素材类型 ${ext || "(无扩展名)"}。支持 MP4/MOV/WebM/MKV、MP3/WAV/M4A/FLAC/OGG、PNG/JPG/WebP，以及 SRT/VTT 字幕文件。`, {
      code: "UNSUPPORTED_MEDIA",
      status: 415,
    });
  }
  if (kind === "subtitle") {
    let parsed;
    try {
      parsed = parseSubtitleBuffer(await readFile(filePath), ext);
    } catch (error) {
      if (error?.code === "INVALID_SUBTITLE") throw error;
      throw new CutflowError(`无法读取字幕文件「${originalName}」：${error?.message || error}`, {
        code: "INVALID_SUBTITLE",
        status: 422,
      });
    }
    return {
      kind,
      ext,
      mime: MIME_TYPES[ext],
      durationMs: parsed.durationMs,
      cueCount: parsed.cueCount,
      subtitleFormat: parsed.format,
      hasVideo: false,
      hasAudio: false,
    };
  }
  let raw;
  try {
    const { stdout } = await execFileAsync(
      ffprobePath,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 60_000 },
    );
    raw = JSON.parse(stdout);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new CutflowError("找不到 ffprobe。请安装 FFmpeg，或在插件配置中设置 ffprobePath。", {
        code: "FFPROBE_MISSING",
        status: 503,
      });
    }
    throw new CutflowError(`无法解析素材「${originalName}」：文件可能损坏或编码不受支持。`, {
      code: "INVALID_MEDIA",
      status: 415,
      details: { cause: String(error?.stderr || error?.message || error).slice(0, 500) },
    });
  }
  const streams = Array.isArray(raw.streams) ? raw.streams : [];
  const videoStream = streams.find((stream) => stream.codec_type === "video");
  const audioStream = streams.find((stream) => stream.codec_type === "audio");
  if (kind === "video" && !videoStream) fail(`「${originalName}」中没有可用的视频流`, { code: "INVALID_MEDIA", status: 415 });
  if (kind === "audio" && !audioStream) fail(`「${originalName}」中没有可用的音频流`, { code: "INVALID_MEDIA", status: 415 });
  if (kind === "image" && !videoStream) fail(`「${originalName}」不是可识别的图片`, { code: "INVALID_MEDIA", status: 415 });

  let durationMs = null;
  if (kind !== "image") {
    const durationSec = Number(raw.format?.duration ?? videoStream?.duration ?? audioStream?.duration);
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      fail(`无法读取「${originalName}」的时长`, { code: "INVALID_MEDIA", status: 415 });
    }
    durationMs = Math.max(1, Math.round(durationSec * 1000));
  }
  let width = videoStream ? Number(videoStream.width) : undefined;
  let height = videoStream ? Number(videoStream.height) : undefined;
  const rotationEntry = Array.isArray(videoStream?.side_data_list)
    ? videoStream.side_data_list.find((entry) => typeof entry?.rotation === "number")
    : undefined;
  if (rotationEntry && Math.abs(rotationEntry.rotation) % 180 === 90) {
    [width, height] = [height, width];
  }
  return {
    kind,
    ext,
    mime: MIME_TYPES[ext],
    durationMs,
    width: Number.isFinite(width) && width > 0 ? width : undefined,
    height: Number.isFinite(height) && height > 0 ? height : undefined,
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
  };
}

/** Produce a small poster for timeline/asset browsers. Failure is non-fatal. */
export async function makePoster(filePath, posterPath, ffmpegPath = "ffmpeg") {
  try {
    await execFileAsync(
      ffmpegPath,
      [
        "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
        "-ss", "0", "-i", filePath, "-frames:v", "1",
        "-vf", "scale=480:-2:force_original_aspect_ratio=decrease",
        "-q:v", "4", posterPath,
      ],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 45_000 },
    );
    return true;
  } catch {
    return false;
  }
}
