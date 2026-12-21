import React, { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons.jsx";

function hexToRgba(hex, alpha) {
  const value = String(hex || "#000000").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function assetUrl(projectId, assetId, suffix = "file") {
  return `/cutflow/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/${suffix}`;
}

function useStageScale(width, height) {
  const wrapRef = useRef(null);
  const [scale, setScale] = useState(0.35);
  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const availableW = Math.max(1, rect.width - 32);
      const availableH = Math.max(1, rect.height - 28);
      setScale(Math.max(0.02, Math.min(availableW / width, availableH / height)));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [width, height]);
  return [wrapRef, scale];
}

function VideoSurface({ clip, projectId, active, playing, timeMs, seekVersion, preload }) {
  const ref = useRef(null);
  const targetRef = useRef(0);
  const [failed, setFailed] = useState(false);
  const targetSec = Math.max(0, ((clip.sourceInMs ?? 0) + (timeMs - clip.startMs)) / 1000);
  targetRef.current = targetSec;
  const src = assetUrl(projectId, clip.assetId);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
    const target = targetRef.current;
    if (!active) {
      if (!video.paused) video.pause();
      return;
    }
    if (!playing) {
      if (!video.paused) video.pause();
      if (video.readyState > 0 && Math.abs(video.currentTime - target) > 0.018) {
        try { video.currentTime = target; } catch { /* metadata may still be loading */ }
      }
      return;
    }
    if (Math.abs(video.currentTime - target) > 0.09) {
      try { video.currentTime = target; } catch { /* onLoadedMetadata retries */ }
    }
    const promise = video.play();
    if (promise?.catch) promise.catch(() => {});
  }, [active, playing, clip.id, clip.volume, seekVersion]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !active) return;
    const target = targetRef.current;
    if (!playing) {
      if (video.readyState > 0 && Math.abs(video.currentTime - target) > 0.018) {
        try { video.currentTime = target; } catch { /* ignore */ }
      }
    } else if (video.readyState >= 2 && Math.abs(video.currentTime - target) > 0.48) {
      try { video.currentTime = target; } catch { /* ignore */ }
    }
  }, [timeMs, active, playing]);

  useEffect(() => () => {
    const video = ref.current;
    if (!video) return;
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch { /* decoder is already gone */ }
  }, []);

  return (
    <>
      <video
        ref={ref}
        className="cf-media"
        style={{ objectFit: clip.fit === "cover" ? "cover" : "contain" }}
        src={src}
        preload={preload}
        playsInline
        muted={false}
        draggable={false}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          try { video.currentTime = targetRef.current; } catch { /* ignore */ }
          video.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
          if (active && playing) {
            const promise = video.play();
            if (promise?.catch) promise.catch(() => {});
          }
        }}
        onError={() => setFailed(true)}
      />
      {failed && active ? (
        <div className="cf-media-fallback">
          <Icon name="alert" size={18} />
          <span>浏览器无法解码这个视频</span>
        </div>
      ) : null}
    </>
  );
}

function VisualLayer({ clip, asset, projectId, timeMs, playing, seekVersion, canvas, preload }) {
  const active = timeMs >= clip.startMs && timeMs < clip.startMs + clip.durationMs;
  const frame = clip.frame || { x: 0, y: 0, w: 1, h: 1 };
  const style = {
    position: "absolute",
    left: `${frame.x * 100}%`,
    top: `${frame.y * 100}%`,
    width: `${frame.w * 100}%`,
    height: `${frame.h * 100}%`,
    opacity: clip.opacity ?? 1,
    display: active ? "block" : "none",
    overflow: "hidden",
    pointerEvents: "none",
  };
  if (!asset) {
    return active ? (
      <div className="cf-missing-layer" style={style}>
        <Icon name="alert" size={20} /> 素材缺失
      </div>
    ) : null;
  }
  return (
    <div className={`cf-visual-layer cf-visual-${clip.track}`} style={style} data-clip-id={clip.id}>
      {clip.type === "video" ? (
        <VideoSurface clip={clip} projectId={projectId} active={active} playing={playing} timeMs={timeMs} seekVersion={seekVersion} preload={preload} />
      ) : (
        <img className="cf-media" style={{ objectFit: clip.fit === "cover" ? "cover" : "contain" }} src={assetUrl(projectId, clip.assetId)} alt="" draggable={false} />
      )}
    </div>
  );
}

function TextLayer({ clip, canvas }) {
  const style = clip.style;
  const alignItems = style.align === "top" ? "flex-start" : style.align === "center" ? "center" : "flex-end";
  const fontSize = Math.max(12, style.fontSize);
  const opaqueBox = style.backgroundOpacity > 0.001;
  return (
    <div
      className="cf-text-layer"
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        justifyContent: "center",
        alignItems,
        padding: `${canvas.height * 0.065}px ${canvas.width * 0.055}px`,
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: 20,
      }}
    >
      <div
        className="cf-text-render"
        style={{
          maxWidth: "100%",
          color: style.color,
          backgroundColor: opaqueBox ? hexToRgba(style.background, style.backgroundOpacity) : "transparent",
          fontSize: `${fontSize}px`,
          lineHeight: 1.32,
          fontWeight: style.bold ? 800 : 500,
          fontFamily: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
          letterSpacing: "0.01em",
          textAlign: "center",
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          padding: opaqueBox ? "0.2em 0.54em 0.24em" : "0 0.08em",
          borderRadius: opaqueBox ? "0.23em" : 0,
          textShadow: opaqueBox ? "none" : `0 ${Math.max(1, Math.round(fontSize * 0.045))}px ${Math.max(2, Math.round(fontSize * 0.1))}px rgba(0,0,0,.72)`,
        }}
      >
        {clip.text}
      </div>
    </div>
  );
}

export function Stage({ project, timeMs, playing, seekVersion, t, onTogglePlay, onEmptyImport, onEmptyCaption }) {
  const { width, height, background } = project.canvas;
  const [wrapRef, scale] = useStageScale(width, height);
  const clips = project.clips;
  const orderedVisuals = useMemo(() => [
    ...clips.filter((clip) => clip.track === "video" && (clip.type === "video" || clip.type === "image")).map((clip, index) => ({ clip, rank: 0, index })),
    ...clips.filter((clip) => clip.track === "overlay" && (clip.type === "video" || clip.type === "image")).map((clip, index) => ({ clip, rank: 1, index })),
  ].sort((a, b) => a.rank - b.rank || a.clip.startMs - b.clip.startMs || a.index - b.index), [clips]);
  const assets = useMemo(() => new Map(project.assets.map((asset) => [asset.id, asset])), [project.assets]);
  const activeVisuals = orderedVisuals.filter(({ clip }) => timeMs >= clip.startMs && timeMs < clip.startMs + clip.durationMs);
  // A 150-shot jump-cut project must never mount 150 <video> decoders. Keep only what is on
  // screen; while playing, warm at most the next video of each visual track for a clean cut.
  const activeIds = new Set(activeVisuals.map(({ clip }) => clip.id));
  let visibleVisuals = activeVisuals;
  if (playing) {
    const upcomingIds = new Set();
    for (const track of ["video", "overlay"]) {
      const next = orderedVisuals.find(({ clip }) => clip.track === track && clip.type === "video"
        && clip.startMs > timeMs && clip.startMs - timeMs <= 1500);
      if (next) upcomingIds.add(next.clip.id);
    }
    if (upcomingIds.size > 0) visibleVisuals = orderedVisuals.filter(({ clip }) => activeIds.has(clip.id) || upcomingIds.has(clip.id));
  }
  const activeTexts = clips.filter((clip) => clip.type === "text" && timeMs >= clip.startMs && timeMs < clip.startMs + clip.durationMs);
  const isBlank = clips.length === 0;
  const gap = !isBlank && activeVisuals.length === 0 && activeTexts.length === 0;
  const logicalW = Math.max(1, Math.round(width * scale));
  const logicalH = Math.max(1, Math.round(height * scale));
  return (
    <div className="cf-monitor-area">
      <div className={`cf-stage-fit${isBlank ? " is-empty" : ""}`} ref={wrapRef} onClick={onTogglePlay} role="presentation">
        <div className="cf-stage-frame" style={{ width: logicalW, height: logicalH }}>
          <div
            className="cf-stage"
            style={{ width, height, backgroundColor: background, transform: `scale(${scale})` }}
            data-testid="preview-stage"
          >
            {visibleVisuals.map(({ clip }) => (
              <VisualLayer
                key={clip.id}
                clip={clip}
                asset={assets.get(clip.assetId)}
                projectId={project.id}
                timeMs={timeMs}
                playing={playing}
                seekVersion={seekVersion}
                canvas={project.canvas}
                preload={activeIds.has(clip.id) || playing ? "auto" : "metadata"}
              />
            ))}
            {activeTexts.map((clip) => <TextLayer key={clip.id} clip={clip} canvas={project.canvas} />)}
          </div>
        </div>
        {isBlank ? (
          <div className="cf-stage-empty">
            <div className="cf-empty-orbit"><Icon name="film" size={27} /></div>
            <strong>{t("stageEmptyTitle")}</strong>
            <span>{t("stageEmptyHint")}</span>
            <div className="cf-empty-actions">
              <button type="button" className="cf-empty-import" data-testid="empty-import" onClick={(event) => { event.stopPropagation(); onEmptyImport?.(); }}><Icon name="link" size={15} />{t("referenceMedia")}</button>
              <button type="button" className="cf-empty-caption" data-testid="empty-caption" onClick={(event) => { event.stopPropagation(); onEmptyCaption?.(); }}><Icon name="captions" size={15} />{t("addFirstCaption")}</button>
            </div>
          </div>
        ) : null}
        {gap ? (
          <div className="cf-stage-gap"><Icon name="film" size={18} /><span>{t("stageBlank")}</span></div>
        ) : null}
      </div>
    </div>
  );
}
