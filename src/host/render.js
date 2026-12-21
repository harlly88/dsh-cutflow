import path from "node:path";
import { CutflowError } from "./errors.js";
import { buildAss } from "./ass.js";

function sec(ms) {
  return Number((ms / 1000).toFixed(6)).toString();
}

function num(value) {
  return Number(value.toFixed(4)).toString();
}

/**
 * Translate the editable project into one deterministic ffmpeg invocation.
 * This function is pure: no encoding happens until the explicit export queue
 * invokes ffmpeg, and ordinary editing never calls it.
 */
export function buildRenderPlan(project, assetPaths, { outputPath, preset = "veryfast", crf = 23 } = {}) {
  if (!outputPath) throw new Error("outputPath is required");
  if (!project.clips.length) {
    throw new CutflowError("时间线为空，请先添加片段再导出。", { code: "EMPTY_TIMELINE", status: 400 });
  }
  for (const clip of project.clips) {
    if (clip.type === "text") continue;
    if (!assetPaths.has(clip.assetId)) {
      throw new CutflowError(`片段 ${clip.id} 引用的素材不存在：${clip.assetId}`, { code: "ASSET_MISSING", status: 409 });
    }
  }

  const { width: W, height: H, fps, background } = project.canvas;
  const durationMs = Math.max(...project.clips.map((clip) => clip.startMs + clip.durationMs));
  const duration = sec(durationMs);
  const ass = buildAss(project);

  // Fast path for a dense jump-cut interview/edit: one long source with many tightly trimmed
  // segments on the main track. One decode feeds split/asplit -> frame/sample-accurate trim ->
  // concat. The graph lives in a script file, so hundreds of cuts stay below Windows' command-line
  // limit, and captions/titles are still rendered by the same ASS layer as the general timeline path.
  const mainClips = project.clips.filter((clip) => clip.track === "video").sort((a, b) => a.startMs - b.startMs);
  // Optional opening title card(s): opaque stills at the head of the main track. They are
  // prepended to the picture and the original soundtrack is delayed by the same silent intro.
  const leadImages = [];
  let introMs = 0;
  let leadCount = 0;
  while (mainClips[leadCount]?.type === "image" && mainClips[leadCount].startMs === introMs) {
    leadImages.push(mainClips[leadCount]);
    introMs += mainClips[leadCount].durationMs;
    leadCount += 1;
  }
  const mainVideo = mainClips.slice(leadCount);
  const imageOverlays = project.clips.filter((clip) => clip.track === "overlay" && clip.type === "image")
    .sort((a, b) => a.startMs - b.startMs);
  const onlyMainVideoAndText = project.clips.every((clip) => clip.type === "text"
    || (clip.track === "video" && (clip.type === "video" || clip.type === "image"))
    || (clip.track === "overlay" && clip.type === "image"));
  const sourceAssetId = mainVideo[0]?.assetId;
  const sourceAsset = project.assets.find((asset) => asset.id === sourceAssetId);
  let contiguous = mainVideo.length > 0;
  let expectedStart = 0;
  for (const clip of mainClips) {
    if (clip.startMs !== expectedStart) contiguous = false;
    expectedStart += clip.durationMs;
  }
  const jumpCutEligible = mainVideo.length >= 2
    && mainVideo.every((clip) => clip.type === "video")
    && leadImages.every((clip) => clip.type === "image" && (clip.opacity ?? 1) === 1
      && clip.frame?.x === 0 && clip.frame?.y === 0 && clip.frame?.w === 1 && clip.frame?.h === 1)
    && onlyMainVideoAndText && contiguous && expectedStart === durationMs
    && sourceAsset?.hasVideo && sourceAsset?.hasAudio
    && mainVideo.every((clip) => clip.assetId === sourceAssetId && clip.fit === "cover"
      && (clip.opacity ?? 1) === 1 && (clip.volume ?? 1) === 1
      && clip.frame?.x === 0 && clip.frame?.y === 0 && clip.frame?.w === 1 && clip.frame?.h === 1);
  if (jumpCutEligible) {
    const segments = [];
    const AUDIO_RATE = 48000;
    let cumulativeMs = 0;
    let valid = true;
    for (const clip of mainVideo) {
      const before = cumulativeMs;
      cumulativeMs += clip.durationMs;
      const outFrameStart = Math.round((before * fps) / 1000);
      const outFrameEnd = Math.round((cumulativeMs * fps) / 1000);
      const frameCount = outFrameEnd - outFrameStart;
      const srcStartFrame = Math.floor((clip.sourceInMs * fps) / 1000);
      const available = Math.ceil(((clip.sourceInMs + clip.durationMs) * fps) / 1000) - srcStartFrame;
      const outSampleStart = Math.round((before * AUDIO_RATE) / 1000);
      const outSampleEnd = Math.round((cumulativeMs * AUDIO_RATE) / 1000);
      const sampleCount = outSampleEnd - outSampleStart;
      const srcStartSample = Math.floor((clip.sourceInMs * AUDIO_RATE) / 1000);
      const availableSamples = Math.ceil(((clip.sourceInMs + clip.durationMs) * AUDIO_RATE) / 1000) - srcStartSample;
      if (frameCount < 1 || frameCount > available || srcStartFrame < 0 || sampleCount < 1 || sampleCount > availableSamples || srcStartSample < 0) { valid = false; break; }
      segments.push({ videoStart: srcStartFrame, videoEnd: srcStartFrame + frameCount, audioStart: srcStartSample, audioEnd: srcStartSample + sampleCount });
    }
    if (valid) {
      const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`;
      const count = segments.length;
      const lines = [];
      lines.push(`[0:v]split=${count}${segments.map((_, i) => `[vs${i}]`).join("")};`);
      lines.push(`[0:a]aresample=${AUDIO_RATE}:async=0,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=${count}${segments.map((_, i) => `[as${i}]`).join("")};`);
      segments.forEach((segment, i) => {
        lines.push(`[vs${i}]trim=start_frame=${segment.videoStart}:end_frame=${segment.videoEnd},setpts=PTS-STARTPTS[tv${i}];`);
        lines.push(`[as${i}]atrim=start_sample=${segment.audioStart}:end_sample=${segment.audioEnd},asetpts=PTS-STARTPTS[ta${i}];`);
      });
      // Concatenate picture and sound independently. A paired v=1:a=1 concat tries to equalize each
      // child's video/audio duration and can pad or drop audio samples at frame-rounding boundaries.
      lines.push(`${segments.map((_, i) => `[tv${i}]`).join("")}concat=n=${count}:v=1:a=0[vcat];`);
      lines.push(`${segments.map((_, i) => `[ta${i}]`).join("")}concat=n=${count}:v=0:a=1[acat];`);
      // concat preserves each child's end timestamps; rebuild strictly monotonic frame/sample PTS
      // so the AAC encoder does not insert priming-like gaps at edit boundaries.
      // The dense main-track jump cuts are composited first. Static PNG/JPEG overlays (trigram
      // diagrams, scripture cards) are then layered on the continuous RGBA base; ASS captions are
      // applied last so they always stay readable above the graphics. This keeps a 150-cut project
      // on the single-decode fast path even after adding instructional graphics.
      if (leadImages.length > 0) {
        // The main source cuts are unchanged; prepend each opaque cover still (already 3:4) as a
        // perfectly timed silent title card. concat sees identical RGBA/SAR/timebase streams.
        const introLabels = [];
        leadImages.forEach((clip, index) => {
          lines.push(`[${index + 1}:v]setpts=PTS-STARTPTS,fps=${fps},${cover},setsar=1,format=rgba[intro${index}];`);
          introLabels.push(`[intro${index}]`);
        });
        lines.push(`[vcat]setpts=N/(${fps}*TB),${cover},setsar=1,format=rgba[mainbase];`);
        lines.push(`${introLabels.join("")}[mainbase]concat=n=${leadImages.length + 1}:v=1:a=0[basev];`);
      } else {
        lines.push(`[vcat]setpts=N/(${fps}*TB),${cover},setsar=1,format=rgba[basev];`);
      }
      let composite = "basev";
      imageOverlays.forEach((clip, index) => {
        const frame = clip.frame || { x: 0, y: 0, w: 1, h: 1 };
        const fw = Math.max(2, Math.round(W * frame.w));
        const fh = Math.max(2, Math.round(H * frame.h));
        const px = Math.round(W * frame.x);
        const py = Math.round(H * frame.y);
        const start = sec(clip.startMs);
        const end = sec(clip.startMs + clip.durationMs);
        const fit = clip.fit === "cover"
          ? `scale=${fw}:${fh}:force_original_aspect_ratio=increase:flags=lanczos,crop=${fw}:${fh}`
          : `scale=${fw}:${fh}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${fw}:${fh}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
        lines.push(`[${1 + leadImages.length + index}:v]setpts=PTS-STARTPTS,fps=${fps},${fit},setsar=1,format=rgba,colorchannelmixer=aa=${num(clip.opacity ?? 1)},setpts=PTS-STARTPTS+${start}/TB[ov${index}];`);
        const next = `comp${index}`;
        lines.push(`[${composite}][ov${index}]overlay=x=${px}:y=${py}:eof_action=pass:repeatlast=0:enable='between(t,${start},${end})'[${next}];`);
        composite = next;
      });
      // A full-range RGB cover still negotiated through concat would otherwise make the whole
      // encode yuvj420p/pc (bt470bg, unknown primaries). Convert explicitly back to standard
      // video-range BT.709 yuv420p so the title card and following footage share one color space.
      const outputFormat = leadImages.length > 0
        ? "scale=out_range=tv:out_color_matrix=bt709:flags=lanczos,format=yuv420p,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"
        : "format=yuv420p";
      lines.push(`[${composite}]${outputFormat}${ass ? ",ass=filename=captions.ass" : ""}[vout];`);
      lines.push(`[acat]asetpts=N/SR/TB,volume=1${introMs > 0 ? `,adelay=${introMs}:all=1` : ""}[aout]`);
      const filterScript = `${lines.join("\n")}\n`;
      const filterFile = "cutflow-filter.txt";
      const jumpArgs = [
        "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-progress", "pipe:1", "-stats_period", "0.2",
        "-i", assetPaths.get(sourceAssetId),
        ...leadImages.flatMap((clip) => ["-loop", "1", "-framerate", String(fps), "-t", sec(clip.durationMs), "-i", assetPaths.get(clip.assetId)]),
        ...imageOverlays.flatMap((clip) => ["-loop", "1", "-framerate", String(fps), "-t", sec(clip.durationMs), "-i", assetPaths.get(clip.assetId)]),
        "-/filter_complex", filterFile,
        "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(fps),
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-t", duration, "-movflags", "+faststart", "-metadata", `title=${project.name}`,
        outputPath,
      ];
      return { args: jumpArgs, durationMs, ass, assFile: ass ? "captions.ass" : null, inputCount: 1 + leadImages.length + imageOverlays.length, mode: "jump-cut-concat", filterScript, filterFile };
    }
  }

  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-progress", "pipe:1", "-stats_period", "0.2"];
  const filters = [];
  let inputIndex = 0;

  const bg = `0x${background.replace("#", "")}`;
  let currentVideo = "canvas0";
  filters.push(`color=c=${bg}:s=${W}x${H}:r=${fps}:d=${duration},format=rgba[${currentVideo}]`);
  const audioLabels = ["silent0"];
  filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${duration},asetpts=PTS-STARTPTS[${audioLabels[0]}]`);

  const ordered = [
    ...project.clips.filter((clip) => clip.track === "video").map((clip, index) => ({ clip, index, rank: 0 })),
    ...project.clips.filter((clip) => clip.track === "overlay").map((clip, index) => ({ clip, index, rank: 1 })),
  ].sort((a, b) => a.rank - b.rank || a.clip.startMs - b.clip.startMs || a.index - b.index);

  for (const { clip } of ordered) {
    if (clip.type !== "video" && clip.type !== "image") continue;
    const idx = inputIndex;
    inputIndex += 1;
    const assetPath = assetPaths.get(clip.assetId);
    const asset = project.assets.find((item) => item.id === clip.assetId);
    const clipDuration = sec(clip.durationMs);
    const start = sec(clip.startMs);
    const end = sec(clip.startMs + clip.durationMs);
    if (clip.type === "video") {
      args.push("-ss", sec(clip.sourceInMs), "-t", clipDuration, "-i", assetPath);
    } else {
      args.push("-loop", "1", "-framerate", String(fps), "-t", clipDuration, "-i", assetPath);
    }
    const frame = clip.frame;
    const fw = Math.max(2, Math.round(W * frame.w));
    const fh = Math.max(2, Math.round(H * frame.h));
    const px = Math.round(W * frame.x);
    const py = Math.round(H * frame.y);
    const visualLabel = `clip${idx}`;
    const fit = clip.fit === "cover"
      ? `scale=${fw}:${fh}:force_original_aspect_ratio=increase:flags=lanczos,crop=${fw}:${fh}`
      : `scale=${fw}:${fh}:force_original_aspect_ratio=decrease,pad=${fw}:${fh}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
    filters.push(
      `[${idx}:v]setpts=PTS-STARTPTS,fps=${fps},${fit},setsar=1,format=rgba,colorchannelmixer=aa=${num(clip.opacity)},setpts=PTS-STARTPTS+${start}/TB[${visualLabel}]`,
    );
    const nextVideo = `canvas${idx + 1}`;
    filters.push(
      `[${currentVideo}][${visualLabel}]overlay=x=${px}:y=${py}:eof_action=pass:repeatlast=0:enable='between(t,${start},${end})'[${nextVideo}]`,
    );
    currentVideo = nextVideo;

    if (clip.type === "video" && asset?.hasAudio && (clip.volume ?? 1) > 0) {
      const audioLabel = `clipAudio${idx}`;
      filters.push(
        `[${idx}:a]atrim=duration=${clipDuration},asetpts=PTS-STARTPTS,aresample=48000:async=1,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${num(clip.volume ?? 1)},adelay=${clip.startMs}:all=1[${audioLabel}]`,
      );
      audioLabels.push(audioLabel);
    }
  }

  for (const clip of project.clips.filter((item) => item.track === "audio").sort((a, b) => a.startMs - b.startMs)) {
    if (clip.type !== "audio") continue;
    const idx = inputIndex;
    inputIndex += 1;
    args.push("-ss", sec(clip.sourceInMs), "-t", sec(clip.durationMs), "-i", assetPaths.get(clip.assetId));
    const clipDuration = sec(clip.durationMs);
    const audioLabel = `clipAudio${idx}`;
    filters.push(
      `[${idx}:a]atrim=duration=${clipDuration},asetpts=PTS-STARTPTS,aresample=48000:async=1,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${num(clip.volume ?? 1)},adelay=${clip.startMs}:all=1[${audioLabel}]`,
    );
    audioLabels.push(audioLabel);
  }

  if (ass) {
    filters.push(`[${currentVideo}]format=yuv420p,ass=filename=captions.ass[vout]`);
  } else {
    filters.push(`[${currentVideo}]format=yuv420p[vout]`);
  }
  if (audioLabels.length === 1) {
    filters.push(`[${audioLabels[0]}]anull[aout]`);
  } else {
    filters.push(`[${audioLabels.join("][")}]amix=inputs=${audioLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=false[aout]`);
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(fps),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-t", duration, "-movflags", "+faststart", "-metadata", `title=${project.name}`,
    outputPath,
  );
  return { args, durationMs, ass, assFile: ass ? "captions.ass" : null, inputCount: inputIndex, mode: "timeline" };
}

export function exportFileName(project) {
  const safe = project.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().slice(0, 80) || "cutflow";
  return `${safe}.mp4`;
}

export { path };
