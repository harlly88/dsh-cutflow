import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { CutflowError, fail } from "./errors.js";

export function sendJson(res, status, value, headers = {}) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(body);
}

export function sendEmpty(res, status, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-store", ...headers });
  res.end();
}

export async function readJsonBody(req, limit = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) {
      fail("请求体过大", { code: "PAYLOAD_TOO_LARGE", status: 413 });
    }
    chunks.push(chunk);
  }
  if (total === 0) fail("请求体不能为空", { code: "INVALID_JSON", status: 400 });
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      fail("请求体必须是 JSON 对象", { code: "INVALID_JSON", status: 400 });
    }
    return value;
  } catch (error) {
    if (error instanceof CutflowError) throw error;
    fail("请求体不是有效的 JSON", { code: "INVALID_JSON", status: 400 });
  }
}

export async function receiveUpload(req, tempPath, maxBytes) {
  await mkdir(path.dirname(tempPath), { recursive: true });
  let received = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        callback(new CutflowError(`素材超过上传上限 ${maxBytes} 字节`, { code: "UPLOAD_TOO_LARGE", status: 413 }));
      } else {
        callback(null, chunk);
      }
    },
  });
  try {
    await pipeline(req, limiter, createWriteStream(tempPath, { flags: "wx" }));
    if (received === 0) fail("上传的素材为空文件", { code: "INVALID_MEDIA", status: 415 });
    return received;
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    if (error instanceof CutflowError) throw error;
    if (error?.code === "EEXIST") throw new CutflowError("上传临时文件已存在，请重试", { code: "CONFLICT", status: 409 });
    throw new CutflowError(`上传中断：${error?.message || error}`, { code: "UPLOAD_FAILED", status: 400 });
  }
}

/**
 * RFC 9110 single-range media response. Browsers rely on 206 responses to seek
 * inside local MP4/WebM/audio files without copying or transcoding them.
 */
export async function serveFile(req, res, filePath, { contentType, downloadName, cacheControl = "private, max-age=3600" } = {}) {
  let info;
  try {
    info = await stat(filePath);
    if (!info.isFile()) throw Object.assign(new Error("not a file"), { code: "ENOENT" });
  } catch (error) {
    if (error?.code === "ENOENT") fail("文件不存在", { code: "FILE_NOT_FOUND", status: 404 });
    throw error;
  }
  const size = info.size;
  const headers = {
    "Content-Type": contentType || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "Last-Modified": info.mtime.toUTCString(),
    "X-Content-Type-Options": "nosniff",
  };
  if (downloadName) {
    const ascii = downloadName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    headers["Content-Disposition"] = `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  }
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!match || (match[1] === "" && match[2] === "")) {
      res.writeHead(416, { "Content-Range": `bytes */${size}`, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    let start;
    let end;
    if (match[1] === "") {
      const suffix = Number(match[2]);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) {
        res.writeHead(416, { "Content-Range": `bytes */${size}`, "Cache-Control": "no-store" });
        res.end();
        return;
      }
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(match[1]);
      end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}`, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    headers["Content-Length"] = end - start + 1;
    res.writeHead(206, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    await new Promise((resolve) => {
      const stream = createReadStream(filePath, { start, end });
      stream.on("error", () => res.destroy());
      res.on("close", resolve);
      stream.on("end", resolve);
      stream.pipe(res);
    });
    return;
  }
  headers["Content-Length"] = size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  await new Promise((resolve) => {
    const stream = createReadStream(filePath);
    stream.on("error", () => res.destroy());
    res.on("close", resolve);
    stream.on("end", resolve);
    stream.pipe(res);
  });
}
