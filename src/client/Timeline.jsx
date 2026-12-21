import React, { useMemo, useRef, useState } from "react";
import { Icon } from "./icons.jsx";

const TRACKS = [
  { id: "video", key: "trackVideo", icon: "film" },
  { id: "overlay", key: "trackOverlay", icon: "layers" },
  { id: "title", key: "trackTitle", icon: "type" },
  { id: "caption", key: "trackCaption", icon: "captions" },
  { id: "audio", key: "trackAudio", icon: "music" },
];
const LABEL_WIDTH = 106;
const MIN_CLIP_MS = 100;
const MAX_TIMELINE_MS = 6 * 60 * 60 * 1000;
const TICK_INTERVALS = [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function timelineEnd(project, pending) {
  let max = 0;
  for (const clip of project.clips) {
    if (pending && pending.clipId === clip.id) max = Math.max(max, pending.startMs + pending.durationMs);
    else max = Math.max(max, clip.startMs + clip.durationMs);
  }
  return max;
}

function formatTick(ms, interval) {
  const total = ms / 1000;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (interval < 1000) {
    const whole = Math.floor(s);
    const tenth = Math.round((s - whole) * 10);
    return `${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${Math.min(9, tenth)}`;
  }
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(Math.floor(s)).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(Math.floor(s)).padStart(2, "0")}`;
}

function clipIcon(clip) {
  if (clip.type === "text") return clip.track === "title" ? "type" : "captions";
  if (clip.type === "video") return "film";
  if (clip.type === "image") return "image";
  return "music";
}

export function Timeline({
  project, timeMs, selectedClipId, onSelect, onSeek, onPatch,
  onSplit, onDuplicate, onDelete, onAddTitle, onAddCaption, t, aiTouches = {},
}) {
  const [zoom, setZoom] = useState(60);
  const [dragging, setDragging] = useState(null);
  const dragRef = useRef(null);
  const scrubRef = useRef(false);
  const pxPerMs = zoom / 1000;
  const assets = useMemo(() => new Map(project.assets.map((asset) => [asset.id, asset])), [project.assets]);
  const realEnd = timelineEnd(project, null);
  const displayEnd = timelineEnd(project, dragging);
  const totalMs = Math.max(displayEnd + 3000, 12000);
  const totalWidth = Math.round(totalMs * pxPerMs);
  const selected = project.clips.find((clip) => clip.id === selectedClipId);
  const canSplit = Boolean(selected && timeMs >= selected.startMs + MIN_CLIP_MS && timeMs <= selected.startMs + selected.durationMs - MIN_CLIP_MS);
  const interval = TICK_INTERVALS.find((candidate) => candidate * pxPerMs >= 54) ?? TICK_INTERVALS.at(-1);
  const ticks = [];
  for (let ms = 0; ms <= totalMs; ms += interval) ticks.push(ms);
  const endMs = realEnd;

  const previewClip = (clip) => {
    if (!dragging || dragging.clipId !== clip.id) return clip;
    return { ...clip, startMs: dragging.startMs, durationMs: dragging.durationMs, ...(dragging.sourceInMs !== undefined ? { sourceInMs: dragging.sourceInMs } : {}) };
  };

  const timeAtPointer = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ms = Math.round((event.clientX - rect.left) / pxPerMs / 10) * 10;
    return clamp(ms, 0, Math.max(endMs, 0));
  };

  const startScrub = (event, deselect) => {
    if (event.button !== 0) return;
    if (deselect) onSelect(null);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    scrubRef.current = true;
    onSeek(timeAtPointer(event), true);
  };
  const moveScrub = (event) => {
    if (!scrubRef.current) return;
    onSeek(timeAtPointer(event), true);
  };
  const endScrub = (event) => {
    if (!scrubRef.current) return;
    scrubRef.current = false;
    try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
  };

  const beginDrag = (event, clip, mode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    onSelect(clip.id);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    dragRef.current = {
      clipId: clip.id, mode, startX: event.clientX,
      orig: {
        startMs: clip.startMs, durationMs: clip.durationMs, sourceInMs: clip.sourceInMs ?? 0,
        type: clip.type, track: clip.track, assetId: clip.assetId,
      },
      moved: false,
    };
  };

  const computeDrag = (clientX) => {
    const drag = dragRef.current;
    if (!drag) return null;
    const { orig, mode } = drag;
    const rawDelta = (clientX - drag.startX) / pxPerMs;
    let deltaMs = Math.round(rawDelta / 10) * 10;
    const asset = orig.assetId ? assets.get(orig.assetId) : undefined;
    if (mode === "move") {
      const startMs = clamp(orig.startMs + deltaMs, 0, MAX_TIMELINE_MS - orig.durationMs);
      return { clipId: drag.clipId, mode, startMs, durationMs: orig.durationMs, sourceInMs: orig.sourceInMs, changed: startMs !== orig.startMs };
    }
    if (mode === "trim-left") {
      const sourceBack = ["video", "audio"].includes(orig.type) ? orig.sourceInMs : orig.startMs;
      const minDelta = -Math.min(orig.startMs, sourceBack);
      const maxDelta = orig.durationMs - MIN_CLIP_MS;
      deltaMs = clamp(deltaMs, minDelta, maxDelta);
      const startMs = orig.startMs + deltaMs;
      return {
        clipId: drag.clipId, mode, startMs, durationMs: orig.durationMs - deltaMs,
        sourceInMs: ["video", "audio"].includes(orig.type) ? orig.sourceInMs + deltaMs : undefined,
        changed: deltaMs !== 0,
      };
    }
    const maxDuration = ["video", "audio"].includes(orig.type) && asset?.durationMs
      ? Math.min(MAX_TIMELINE_MS - orig.startMs, asset.durationMs - orig.sourceInMs)
      : MAX_TIMELINE_MS - orig.startMs;
    deltaMs = clamp(deltaMs, MIN_CLIP_MS - orig.durationMs, maxDuration - orig.durationMs);
    return { clipId: drag.clipId, mode, startMs: orig.startMs, durationMs: orig.durationMs + deltaMs, sourceInMs: orig.sourceInMs, changed: deltaMs !== 0 };
  };

  const moveDrag = (event) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    const next = computeDrag(event.clientX);
    if (!next) return;
    dragRef.current.moved = dragRef.current.moved || next.changed;
    dragRef.current.last = next;
    setDragging(next);
  };

  const finishDrag = (event, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag) return;
    event.stopPropagation();
    try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
    const next = drag.last;
    dragRef.current = null;
    setDragging(null);
    if (cancelled || !drag.moved || !next?.changed) return;
    const { orig } = drag;
    const patch = {};
    if (next.startMs !== orig.startMs) patch.startMs = next.startMs;
    if (next.durationMs !== orig.durationMs) patch.durationMs = next.durationMs;
    if (next.sourceInMs !== undefined && next.sourceInMs !== orig.sourceInMs) patch.sourceInMs = next.sourceInMs;
    if (Object.keys(patch).length > 0) onPatch(drag.clipId, patch);
  };

  const zoomBy = (delta) => setZoom((value) => clamp(value + delta, 20, 240));

  return (
    <section className="cf-timeline" aria-label={t("tracks")}>
      <div className="cf-tl-toolbar">
        <div className="cf-tl-tool-group">
          <button type="button" className="cf-tool-btn" onClick={onSplit} disabled={!canSplit} title={t("split")}>
            <Icon name="scissors" size={16} /><span>{t("split")}</span>
          </button>
          <button type="button" className="cf-tool-btn" onClick={onDuplicate} disabled={!selected} title={t("duplicate")}>
            <Icon name="copy" size={16} /><span>{t("duplicate")}</span>
          </button>
          <button type="button" className="cf-tool-btn cf-tool-danger" onClick={onDelete} disabled={!selected} title={t("delete")}>
            <Icon name="trash" size={16} /><span>{t("delete")}</span>
          </button>
        </div>
        <span className="cf-tool-sep" />
        <div className="cf-tl-tool-group">
          <button type="button" className="cf-tool-btn cf-tool-add" onClick={onAddTitle}><Icon name="type" size={15} /><span>{t("addTitle")}</span></button>
          <button type="button" className="cf-tool-btn cf-tool-add" onClick={onAddCaption}><Icon name="captions" size={15} /><span>{t("addCaption")}</span></button>
        </div>
        <span className="cf-tl-toolbar-spacer" />
        <span className="cf-tl-hint">{t("timelineHint")}</span>
        <div className="cf-zoom-controls">
          <button type="button" className="cf-icon-btn cf-icon-btn-sm" onClick={() => zoomBy(-10)} disabled={zoom <= 20} aria-label={t("zoomOut")} title={t("zoomOut")}><Icon name="minus" size={15} /></button>
          <div className="cf-zoom-track"><div className="cf-zoom-fill" style={{ width: `${((zoom - 20) / 220) * 100}%` }} /></div>
          <button type="button" className="cf-icon-btn cf-icon-btn-sm" onClick={() => zoomBy(10)} disabled={zoom >= 240} aria-label={t("zoomIn")} title={t("zoomIn")}><Icon name="plus" size={15} /></button>
        </div>
      </div>
      <div className="cf-tl-scroll">
        <div className="cf-tl-content" style={{ width: LABEL_WIDTH + totalWidth }}>
          <div className="cf-tl-ruler-row">
            <div className="cf-tl-track-label cf-tl-corner"><Icon name="drag" size={15} /><span>{t("tracks")}</span></div>
            <div
              className="cf-tl-ruler" style={{ width: totalWidth }}
              onPointerDown={(event) => startScrub(event, false)} onPointerMove={moveScrub} onPointerUp={endScrub} onPointerCancel={endScrub}
              data-testid="timeline-ruler"
            >
              {ticks.map((ms) => (
                <div key={ms} className="cf-tick" style={{ left: Math.round(ms * pxPerMs) }}>
                  <span>{formatTick(ms, interval)}</span>
                </div>
              ))}
            </div>
          </div>
          {TRACKS.map((track) => {
            const clips = project.clips.filter((clip) => clip.track === track.id).map(previewClip);
            return (
              <div className="cf-tl-row" key={track.id}>
                <div className="cf-tl-track-label">
                  <span className={`cf-track-dot cf-track-dot-${track.id}`} />
                  <Icon name={track.icon} size={15} />
                  <span className="cf-track-name">{t(track.key)}</span>
                  <span className="cf-track-count">{project.clips.filter((clip) => clip.track === track.id).length}</span>
                </div>
                <div
                  className={`cf-tl-lane cf-tl-lane-${track.id}`} style={{ width: totalWidth }}
                  onPointerDown={(event) => startScrub(event, true)} onPointerMove={moveScrub} onPointerUp={endScrub} onPointerCancel={endScrub}
                  data-track={track.id}
                >
                  {project.clips.length === 0 && track.id === "video" ? <span className="cf-lane-placeholder">{t("stageEmptyHint")}</span> : null}
                  {clips.map((clip) => {
                    const width = Math.max(10, clip.durationMs * pxPerMs);
                    const selectedCls = selectedClipId === clip.id ? " is-selected" : "";
                    const draggingCls = dragging?.clipId === clip.id ? " is-dragging" : "";
                    const aiCls = aiTouches?.[clip.id] !== undefined ? " is-ai-touched" : "";
                    return (
                      <div
                        key={clip.id}
                        className={`cf-clip cf-clip-${clip.type} cf-clip-track-${clip.track}${selectedCls}${draggingCls}${aiCls}`}
                        style={{ left: Math.round(clip.startMs * pxPerMs), width: Math.round(width) }}
                        data-clip-id={clip.id}
                        role="button"
                        tabIndex={0}
                        aria-label={clip.type === "text" ? clip.text : clip.name}
                        title={clip.type === "text" ? clip.text : clip.name}
                        onPointerDown={(event) => beginDrag(event, clip, "move")}
                        onPointerMove={moveDrag}
                        onPointerUp={(event) => finishDrag(event)}
                        onPointerCancel={(event) => finishDrag(event, true)}
                        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onSelect(clip.id); } }}
                      >
                        <div className="cf-clip-handle cf-clip-handle-left" title={t("dragHandle")} onPointerDown={(event) => beginDrag(event, clip, "trim-left")} onPointerMove={moveDrag} onPointerUp={(event) => finishDrag(event)} onPointerCancel={(event) => finishDrag(event, true)} />
                        <span className="cf-clip-glyph"><Icon name={clipIcon(clip)} size={13} /></span>
                        <span className="cf-clip-title">{clip.type === "text" ? clip.text.replace(/\s+/g, " ") : clip.name}</span>
                        {aiCls ? <span className="cf-ai-clip-mark" title={t("aiJustEdited")}><Icon name="sparkles" size={11} /></span> : null}
                        {width > 150 ? <span className="cf-clip-duration">{(clip.durationMs / 1000).toFixed(1)}s</span> : null}
                        <div className="cf-clip-handle cf-clip-handle-right" title={t("dragHandle")} onPointerDown={(event) => beginDrag(event, clip, "trim-right")} onPointerMove={moveDrag} onPointerUp={(event) => finishDrag(event)} onPointerCancel={(event) => finishDrag(event, true)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="cf-playhead" style={{ left: LABEL_WIDTH + Math.round(timeMs * pxPerMs) }} aria-hidden="true"><span className="cf-playhead-cap" /></div>
        </div>
      </div>
    </section>
  );
}
