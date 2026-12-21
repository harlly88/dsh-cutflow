/**
 * Plain-text subtitle parsing for Cutflow's editable subtitle assets.
 * Supports SubRip (.srt) and WebVTT (.vtt) with UTF-8/UTF-16/GB18030 input.
 * The parser is intentionally pure so the store and tests can exercise it without a browser.
 */
import { MAX_TEXT_LENGTH, MAX_TIMELINE_MS } from "./constants.js";
import { fail } from "./errors.js";

export function subtitleFormatForExtension(ext) {
  if (ext === ".srt") return "srt";
  if (ext === ".vtt") return "vtt";
  return undefined;
}

function invalid(message, details) {
  fail(`字幕文件无效：${message}`, { code: "INVALID_SUBTITLE", status: 422, ...(details ? { details } : {}) });
}

/** Decode common subtitle encodings for read-only preview, parsing and explicit in-app editing. */
export function decodeSubtitleBuffer(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input ?? []);
  if (buffer.length === 0) invalid("文件为空");
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString("utf8");
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const body = Buffer.from(buffer.subarray(2));
    if (body.length % 2 === 0) body.swap16();
    return body.toString("utf16le");
  }
  let text = buffer.toString("utf8");
  if (text.includes("\uFFFD")) {
    // Legacy Chinese subtitle files are often GB18030/GBK. Prefer it only when UTF-8 fails.
    try {
      const legacy = new TextDecoder("gb18030").decode(buffer);
      if (legacy && !legacy.includes("\uFFFD")) text = legacy;
    } catch { /* TextDecoder without gb18030: keep the UTF-8 interpretation */ }
  }
  return text;
}

export function detectSubtitleEncoding(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input ?? []);
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return "utf8-bom";
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) return "utf16le";
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) return "utf16be";
  const utf8 = buffer.toString("utf8");
  if (!utf8.includes("\uFFFD")) return "utf8";
  try {
    const legacy = new TextDecoder("gb18030").decode(buffer);
    if (legacy && !legacy.includes("\uFFFD")) return "gb18030";
  } catch { /* keep utf8 */ }
  return "utf8";
}

/** Normalize text for a browser textarea / parsing: strip BOM and use LF line endings. */
export function normalizeSubtitleText(input) {
  return String(input ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

/** Encode edited text for writing back through the explicit in-app editor. */
export function encodeSubtitleText(input, { encoding = "utf8", eol = "\n" } = {}) {
  const normalized = normalizeSubtitleText(input).replace(/\n/g, eol === "\r\n" ? "\r\n" : "\n");
  if (encoding === "utf16le") return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(normalized, "utf16le")]);
  if (encoding === "utf16be") {
    const body = Buffer.from(normalized, "utf16le"); body.swap16();
    return Buffer.concat([Buffer.from([0xfe, 0xff]), body]);
  }
  if (encoding === "utf8-bom") return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(normalized, "utf8")]);
  // gb18030 input is decoded for editing; saves use modern UTF-8. UTF-8 BOM/UTF-16 variants are preserved.
  return Buffer.from(normalized, "utf8");
}

function parseTimeMs(raw, label) {
  const value = String(raw ?? "").trim();
  const match = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/.exec(value);
  if (!match) invalid(`${label}时间码无法识别：${value || "(空)"}`);
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) invalid(`${label}时间码超出范围：${value}`);
  const fraction = Number(match[4].padEnd(3, "0"));
  return (((hours * 60 + minutes) * 60 + seconds) * 1000) + fraction;
}

function cleanCueText(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:b|i|u|s|font|span|ruby|rt|v|c|lang)(?:\s+[^>]*)?>/gi, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/\u200B/g, "")
    .split("\n").map((line) => line.trim()).join("\n").trim();
}

/**
 * @param {string} input subtitle text
 * @param {{format?: "srt"|"vtt"|"auto"}} [options]
 */
export function parseSubtitleText(input, { format = "auto" } = {}) {
  let normalized = normalizeSubtitleText(input).trim();
  if (!normalized) invalid("文件为空");
  const detected = /^WEBVTT(?:\s|$)/.test(normalized) ? "vtt" : "srt";
  const actualFormat = format === "auto" || (format === "srt" && detected === "vtt") ? detected : format;
  if (actualFormat !== "srt" && actualFormat !== "vtt") invalid("仅支持 .srt 与 .vtt 字幕");
  const blocks = normalized.split(/\n[ \t]*\n+/);
  const cues = [];
  for (const rawBlock of blocks) {
    const lines = rawBlock.replace(/^\n+|\n+$/g, "").split("\n").map((line) => line.replace(/[ \t]+$/g, ""));
    if (lines.every((line) => !line.trim())) continue;
    if (actualFormat === "vtt") {
      if (/^WEBVTT(?:\s|$)/.test(lines[0])) continue;
      if (/^(NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    }
    const timeIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeIndex < 0) {
      invalid(`第 ${cues.length + 1} 段缺少 --> 时间行`, { block: rawBlock.slice(0, 160) });
    }
    if (timeIndex > 1) invalid(`第 ${cues.length + 1} 段时间行前有多余内容`);
    const arrow = lines[timeIndex].split("-->");
    if (arrow.length < 2) invalid(`第 ${cues.length + 1} 段时间行格式不正确`);
    const startMs = parseTimeMs(arrow[0], `第 ${cues.length + 1} 段开始`);
    const endToken = arrow.slice(1).join("-->").trim().split(/\s+/)[0];
    const endMs = parseTimeMs(endToken, `第 ${cues.length + 1} 段结束`);
    if (endMs <= startMs) invalid(`第 ${cues.length + 1} 段结束时间必须晚于开始时间`);
    if (endMs > MAX_TIMELINE_MS) invalid(`第 ${cues.length + 1} 段超出 Cutflow 最大时间线长度`);
    const text = cleanCueText(lines.slice(timeIndex + 1).join("\n"));
    if (!text) invalid(`第 ${cues.length + 1} 条字幕文字为空`);
    if (text.length > MAX_TEXT_LENGTH) invalid(`第 ${cues.length + 1} 条字幕超过 ${MAX_TEXT_LENGTH} 个字符`);
    cues.push({ index: cues.length + 1, startMs, endMs, durationMs: endMs - startMs, text });
  }
  if (cues.length === 0) invalid("未找到任何字幕条目");
  const durationMs = cues.reduce((max, cue) => Math.max(max, cue.endMs), 0);
  return { format: actualFormat, cues, cueCount: cues.length, durationMs };
}

export function parseSubtitleBuffer(buffer, ext = ".srt") {
  const expected = subtitleFormatForExtension(String(ext ?? "").toLowerCase());
  const text = decodeSubtitleBuffer(buffer);
  return parseSubtitleText(text, { format: expected ?? "auto" });
}
