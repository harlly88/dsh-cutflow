export const SCHEMA_VERSION = 1;
export const MIN_CLIP_MS = 100;
export const MAX_TIMELINE_MS = 6 * 60 * 60 * 1000;
export const MAX_TEXT_LENGTH = 5000;
export const MAX_ASSET_NAME = 180;
export const MAX_REQUEST_BYTES = 1024 * 1024;

export const TRACK_IDS = ["video", "overlay", "title", "caption", "audio"];
export const VISUAL_TRACKS = new Set(["video", "overlay"]);
export const TEXT_TRACKS = new Set(["title", "caption"]);

export const DEFAULT_CANVAS = Object.freeze({
  width: 1920,
  height: 1080,
  fps: 30,
  background: "#101418",
});

export const MIME_TYPES = Object.freeze({
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".mpg": "video/mpeg",
  ".mpeg": "video/mpeg",
  ".ts": "video/mp2t",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".srt": "application/x-subrip; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
});

export const VIDEO_EXTENSIONS = new Set([
  ".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi", ".mpg", ".mpeg", ".ts",
]);
export const AUDIO_EXTENSIONS = new Set([
  ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus",
]);
export const IMAGE_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp",
]);
export const SUBTITLE_EXTENSIONS = new Set([".srt", ".vtt"]);
