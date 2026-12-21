import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./icons.jsx";

export const PIP_FRAME = Object.freeze({ x: 0.64, y: 0.08, w: 0.32, h: 0.30 });
const CENTER_FRAME = Object.freeze({ x: 0.25, y: 0.20, w: 0.50, h: 0.50 });
const FULL_FRAME = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

function sameFrame(a, b) {
  return Math.abs(a.x - b.x) < 0.001 && Math.abs(a.y - b.y) < 0.001 && Math.abs(a.w - b.w) < 0.001 && Math.abs(a.h - b.h) < 0.001;
}

function formatSeconds(ms, digits = 2) {
  return (ms / 1000).toFixed(digits).replace(/\.?0+$/, "") || "0";
}

export function formatClock(ms) {
  const safe = Math.max(0, Math.round(ms || 0));
  const m = Math.floor(safe / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const tenth = Math.floor((safe % 1000) / 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenth}`;
}

function Field({ label, children, className = "", hint }) {
  return (
    <label className={`cf-field ${className}`}>
      <span className="cf-field-label">{label}</span>
      {children}
      {hint ? <span className="cf-field-hint">{hint}</span> : null}
    </label>
  );
}

function StringInput({ value, onCommit, placeholder, ariaLabel }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = async () => {
    const next = draft.trim();
    if (!next) { setDraft(value); return; }
    if (next === value) return;
    await onCommit(next);
    setDraft(value);
  };
  return (
    <input
      className="cf-input" type="text" value={draft} placeholder={placeholder} aria-label={ariaLabel}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } if (event.key === "Escape") { setDraft(value); event.currentTarget.blur(); } }}
    />
  );
}

function NumberBox({ value, onCommit, min, max, step = 1, decimals = 0, suffix, ariaLabel }) {
  const format = (input) => {
    if (!Number.isFinite(input)) return "";
    return decimals > 0 ? String(Number(input.toFixed(decimals))) : String(Math.round(input));
  };
  const [draft, setDraft] = useState(format(value));
  useEffect(() => { setDraft(format(value)); }, [value, decimals]);
  const commit = async () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || draft.trim() === "") { setDraft(format(value)); return; }
    const clamped = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, parsed));
    if (Math.abs(clamped - value) < 1e-9) { setDraft(format(value)); return; }
    try { await onCommit(clamped); } finally { setDraft(format(value)); }
  };
  return (
    <span className="cf-number-wrap">
      <input
        className="cf-input cf-number-input" type="number" value={draft} min={min} max={max} step={step} aria-label={ariaLabel}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } if (event.key === "Escape") { setDraft(format(value)); event.currentTarget.blur(); } }}
      />
      {suffix ? <span className="cf-number-suffix">{suffix}</span> : null}
    </span>
  );
}

function RangeInput({ value, onCommit, min = 0, max = 1, step = 0.01, format }) {
  const [draft, setDraft] = useState(value);
  const draggingRef = useRef(false);
  const latestRef = useRef(value);
  useEffect(() => { if (!draggingRef.current) { setDraft(value); latestRef.current = value; } }, [value]);
  const commit = async () => {
    draggingRef.current = false;
    const next = Number(latestRef.current.toFixed(4));
    if (Math.abs(next - value) < 1e-6) return;
    try { await onCommit(next); } catch { setDraft(value); }
  };
  return (
    <div className="cf-range-row">
      <input
        className="cf-range" type="range" min={min} max={max} step={step} value={draft}
        style={{ "--cf-range-progress": `${((draft - min) / (max - min)) * 100}%` }}
        onPointerDown={() => { draggingRef.current = true; }}
        onInput={(event) => { const next = Number(event.currentTarget.value); latestRef.current = next; setDraft(next); }}
        onChange={(event) => { const next = Number(event.target.value); latestRef.current = next; setDraft(next); if (!draggingRef.current) { draggingRef.current = true; queueMicrotask(commit); } }}
        onPointerUp={commit}
        onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) commit(); }}
        onBlur={() => { if (draggingRef.current) commit(); }}
      />
      <span className="cf-range-value">{format ? format(draft) : `${Math.round(draft * 100)}%`}</span>
    </div>
  );
}

function TextEditor({ clipId, value, onPatch, placeholder }) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const committedRef = useRef(value);
  const timerRef = useRef(null);
  useEffect(() => {
    clearTimeout(timerRef.current);
    setDraft(value);
    draftRef.current = value;
    committedRef.current = value;
    return () => clearTimeout(timerRef.current);
  }, [clipId, value]);
  const flush = () => {
    clearTimeout(timerRef.current);
    const next = draftRef.current;
    if (next.trim().length === 0 || next === committedRef.current) return;
    committedRef.current = next;
    onPatch({ text: next });
  };
  return (
    <textarea
      className="cf-textarea" rows={3} value={draft} placeholder={placeholder}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        draftRef.current = next;
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(flush, 180);
      }}
      onBlur={flush}
      onKeyDown={(event) => { if (event.key === "Escape") { clearTimeout(timerRef.current); setDraft(committedRef.current); draftRef.current = committedRef.current; event.currentTarget.blur(); } }}
    />
  );
}

const TRACK_META = {
  video: { key: "trackVideo", icon: "film" },
  overlay: { key: "trackOverlay", icon: "layers" },
  title: { key: "trackTitle", icon: "type" },
  caption: { key: "trackCaption", icon: "captions" },
  audio: { key: "trackAudio", icon: "music" },
};

function Section({ title, icon, children, extra }) {
  return (
    <section className="cf-insp-section">
      <div className="cf-insp-heading"><span><Icon name={icon} size={14} />{title}</span>{extra}</div>
      {children}
    </section>
  );
}

function ProjectSettings({ project, onCanvas, onRename, t }) {
  const duration = project.clips.reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0);
  const { width, height, fps } = project.canvas;
  const presets = [
    { key: "canvasLandscape", width: 1920, height: 1080, ratio: "16:9", box: [26, 15] },
    { key: "canvasPortrait", width: 1080, height: 1920, ratio: "9:16", box: [12, 21] },
    { key: "canvasSquare", width: 1080, height: 1080, ratio: "1:1", box: [18, 18] },
  ];
  return (
    <>
      <Section title={t("projectSettings")} icon="settings">
        <Field label={t("projectName")}>
          <StringInput value={project.name} ariaLabel={t("projectName")} onCommit={(name) => onRename(name)} />
        </Field>
        <div className="cf-field-label cf-field-label-gap">{t("canvas")}</div>
        <div className="cf-aspect-grid">
          {presets.map((preset) => {
            const active = width === preset.width && height === preset.height;
            return (
              <button key={preset.ratio} type="button" className={`cf-aspect-btn${active ? " is-active" : ""}`} onClick={() => onCanvas({ width: preset.width, height: preset.height })} title={t(preset.key)}>
                <span className="cf-aspect-icon" style={{ width: preset.box[0], height: preset.box[1] }} />
                <strong>{preset.ratio}</strong>
                <span>{width === preset.width && height === preset.height ? `${width}×${height}` : t(preset.key).split(" ").slice(-1)[0]}</span>
              </button>
            );
          })}
        </div>
        <div className="cf-field-grid-two">
          <Field label={t("resolution")}>
            <div className="cf-readonly">{width} × {height} px</div>
          </Field>
          <Field label={t("frameRate")}>
            <select className="cf-select" value={fps} onChange={(event) => onCanvas({ fps: Number(event.target.value) })} aria-label={t("frameRate")}>
              {[24, 25, 30, 50, 60].map((value) => <option key={value} value={value}>{value} fps</option>)}
              {![24, 25, 30, 50, 60].includes(fps) ? <option value={fps}>{fps} fps</option> : null}
            </select>
          </Field>
        </div>
      </Section>
      <Section title={t("timelineInfo")} icon="info">
        <div className="cf-stat-grid">
          <div className="cf-stat"><span>{t("totalDuration")}</span><strong>{formatClock(duration)}</strong></div>
          <div className="cf-stat"><span>{t("clipCount")}</span><strong>{project.clips.length}</strong></div>
          <div className="cf-stat"><span>{t("revision")}</span><strong>r{project.revision}</strong></div>
          <div className="cf-stat"><span>{t("renderCount")}</span><strong>0</strong></div>
        </div>
        <div className="cf-rule-callout"><span className="cf-rule-icon"><Icon name="sparkles" size={15} /></span><div><strong>{t("renderRule")}</strong><p>{t("renderRuleBody")}</p></div></div>
      </Section>
      <div className="cf-empty-selection"><Icon name="info" size={15} /><span>{t("noSelectionHint")}</span></div>
    </>
  );
}

export const Inspector = React.memo(function Inspector({ project, clip, onPatch, onCanvas, onRename, t, aiTouched = false, onCopyAiPrompt }) {
  const scrollRef = useRef(null);
  const clipId = clip?.id;
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [clipId]);
  const asset = clip?.assetId ? project.assets.find((item) => item.id === clip.assetId) : undefined;
  const subtitleSource = clip?.subtitleAssetId ? project.assets.find((item) => item.id === clip.subtitleAssetId) : undefined;
  const meta = clip ? TRACK_META[clip.track] : undefined;
  const endMs = clip ? clip.startMs + clip.durationMs : 0;
  const patchStyle = (partial) => onPatch(clip.id, { style: partial });
  const patchFrame = (partial) => onPatch(clip.id, { frame: partial });
  const setTime = async (field, seconds) => {
    const ms = Math.max(0, Math.round(seconds * 1000));
    if (!Number.isFinite(ms) || ms === clip[field]) return false;
    await onPatch(clip.id, { [field]: ms });
    return true;
  };
  return (
    <aside className="cf-inspector">
      <div className="cf-panel-head cf-inspector-head">
        <div className="cf-panel-title"><Icon name="settings" size={17} /><span>{t("inspector")}</span></div>
        {clip ? <span className={`cf-type-badge cf-type-${clip.type}`}><Icon name={meta.icon} size={12} />{t(meta.key)}</span> : <span className="cf-subtle">{t("projectSettings")}</span>}
      </div>
      <div className="cf-inspector-scroll" ref={scrollRef}>
        {!clip ? <ProjectSettings project={project} onCanvas={onCanvas} onRename={onRename} t={t} /> : (
          <>
            <div className="cf-clip-identity">
              <span className={`cf-clip-avatar cf-type-${clip.type}`}><Icon name={meta.icon} size={18} /></span>
              <div>
                <strong>{t("clipSettings")}</strong>
                <code title={clip.id}>{clip.id}</code>
                {aiTouched ? <span className="cf-ai-touch-badge"><Icon name="sparkles" size={11} />{t("aiJustEdited")}</span> : null}
              </div>
            </div>
            {clip.subtitleAssetId ? (
              <div className="cf-subtitle-source-note" data-testid="subtitle-source-note">
                <Icon name="captions" size={15} />
                <span>{t("subtitleSourceNote")}{subtitleSource ? ` · ${subtitleSource.name}${subtitleSource.ext}` : ""}</span>
              </div>
            ) : null}
            <button type="button" className="cf-ai-prompt-btn" onClick={() => onCopyAiPrompt?.(clip)} data-testid="copy-ai-prompt"><Icon name="sparkles" size={15} /><span>{t("copyAiPrompt")}</span></button>
            <Section title={t("clipName")} icon="drag">
              <StringInput value={clip.name} ariaLabel={t("clipName")} onCommit={(name) => onPatch(clip.id, { name })} />
            </Section>
            <Section title={t("timing")} icon="film">
              <div className="cf-field-grid-two">
                <Field label={`${t("start")} (${t("seconds")})`}>
                  <NumberBox value={clip.startMs / 1000} decimals={2} min={0} step={0.05} suffix="s" ariaLabel={t("start")} onCommit={(value) => setTime("startMs", value)} />
                </Field>
                <Field label={`${t("duration")} (${t("seconds")})`}>
                  <NumberBox value={clip.durationMs / 1000} decimals={2} min={0.1} step={0.05} suffix="s" ariaLabel={t("duration")} onCommit={(value) => setTime("durationMs", value)} />
                </Field>
              </div>
              {["video", "audio"].includes(clip.type) ? (
                <Field label={`${t("sourceIn")} (${t("seconds")})`} hint={asset ? `${asset.name} · ${formatClock(asset.durationMs)}` : undefined}>
                  <NumberBox value={clip.sourceInMs / 1000} decimals={2} min={0} max={Math.max(0, ((asset?.durationMs ?? clip.sourceInMs + clip.durationMs) - clip.durationMs) / 1000)} step={0.05} suffix="s" ariaLabel={t("sourceIn")} onCommit={(value) => setTime("sourceInMs", value)} />
                </Field>
              ) : null}
              <div className="cf-end-row"><span>{t("end")}</span><strong>{formatClock(endMs)}</strong></div>
            </Section>
            {clip.type === "text" ? (
              <>
                <Section title={clip.track === "caption" ? t("captionText") : t("titleText")} icon="type">
                  <TextEditor clipId={clip.id} value={clip.text} placeholder={t("textPlaceholder")} onPatch={(patch) => onPatch(clip.id, patch)} />
                </Section>
                <Section title={t("typography")} icon="sparkles">
                  <div className="cf-field-grid-two">
                    <Field label={t("fontSize")}>
                      <NumberBox value={clip.style.fontSize} min={12} max={400} step={2} suffix="px" ariaLabel={t("fontSize")} onCommit={(value) => patchStyle({ fontSize: Math.round(value) })} />
                    </Field>
                    <Field label={t("color")}>
                      <div className="cf-color-field"><input type="color" value={clip.style.color} onChange={(event) => patchStyle({ color: event.target.value.toUpperCase() })} aria-label={t("color")} /><code>{clip.style.color}</code></div>
                    </Field>
                  </div>
                  <div className="cf-field-grid-two">
                    <Field label={t("background")}>
                      <div className="cf-color-field"><input type="color" value={clip.style.background} onChange={(event) => patchStyle({ background: event.target.value.toUpperCase() })} aria-label={t("background")} /><code>{clip.style.background}</code></div>
                    </Field>
                    <Field label={t("bold")}>
                      <button type="button" role="switch" aria-checked={clip.style.bold} className={`cf-switch${clip.style.bold ? " is-on" : ""}`} onClick={() => patchStyle({ bold: !clip.style.bold })}><span className="cf-switch-track"><span className="cf-switch-thumb" /></span><span>{clip.style.bold ? t("bold") : t("regular")}</span></button>
                    </Field>
                  </div>
                  <Field label={t("backgroundOpacity")} hint={clip.style.backgroundOpacity === 0 ? t("noBackground") : undefined}>
                    <RangeInput value={clip.style.backgroundOpacity} min={0} max={1} step={0.05} onCommit={(value) => patchStyle({ backgroundOpacity: value })} />
                  </Field>
                  {clip.track === "caption" && clip.style.backgroundOpacity < 0.25 ? (
                    <div className="cf-readability-warning" role="status">
                      <Icon name="alert" size={15} />
                      <div><span>{t("captionLowContrast")}</span><button type="button" onClick={() => patchStyle({ color: "#FFFFFF", background: "#0B1220", backgroundOpacity: 0.72 })}>{t("restoreReadable")}</button></div>
                    </div>
                  ) : null}
                  <div className="cf-field">
                    <span className="cf-field-label">{t("align")}</span>
                    <div className="cf-segmented">
                      {[["top", "alignTop", "↑"], ["center", "alignCenter", "↕"], ["bottom", "alignBottom", "↓"]].map(([value, key]) => (
                        <button key={value} type="button" className={clip.style.align === value ? "is-active" : ""} onClick={() => patchStyle({ align: value })}><span className="cf-align-glyph">{iconAlign(value)}</span>{t(key)}</button>
                      ))}
                    </div>
                  </div>
                </Section>
              </>
            ) : null}
            {["video", "image"].includes(clip.type) ? (
              <>
                {clip.track === "overlay" ? (
                  <Section title={t("layout")} icon="layers">
                    <p className="cf-section-note">{t("layoutHint")}</p>
                    <div className="cf-frame-presets">
                      <button type="button" className={sameFrame(clip.frame, PIP_FRAME) ? "is-active" : ""} onClick={() => patchFrame(PIP_FRAME)}><Icon name="layers" size={13} /><span>{t("presetPip")}</span></button>
                      <button type="button" className={sameFrame(clip.frame, CENTER_FRAME) ? "is-active" : ""} onClick={() => patchFrame(CENTER_FRAME)}><span className="cf-frame-center-glyph" /> <span>{t("presetCenter")}</span></button>
                      <button type="button" className={sameFrame(clip.frame, FULL_FRAME) ? "is-active" : ""} onClick={() => patchFrame(FULL_FRAME)}><Icon name="film" size={13} /><span>{t("resetFrame")}</span></button>
                    </div>
                    <div className="cf-field-grid-four">
                      <Field label={`${t("x")} %`}><NumberBox value={clip.frame.x * 100} min={0} max={98} step={1} suffix="%" ariaLabel={t("x")} onCommit={(value) => patchFrame({ x: value / 100 })} /></Field>
                      <Field label={`${t("y")} %`}><NumberBox value={clip.frame.y * 100} min={0} max={98} step={1} suffix="%" ariaLabel={t("y")} onCommit={(value) => patchFrame({ y: value / 100 })} /></Field>
                      <Field label={`${t("width")} %`}><NumberBox value={clip.frame.w * 100} min={2} max={100} step={1} suffix="%" ariaLabel={t("width")} onCommit={(value) => patchFrame({ w: value / 100 })} /></Field>
                      <Field label={`${t("height")} %`}><NumberBox value={clip.frame.h * 100} min={2} max={100} step={1} suffix="%" ariaLabel={t("height")} onCommit={(value) => patchFrame({ h: value / 100 })} /></Field>
                    </div>
                    <div className="cf-frame-diagram" aria-hidden="true"><span style={{ left: `${clip.frame.x * 100}%`, top: `${clip.frame.y * 100}%`, width: `${clip.frame.w * 100}%`, height: `${clip.frame.h * 100}%` }} /></div>
                  </Section>
                ) : null}
                <Section title={t("visual")} icon="image">
                  <div className="cf-field">
                    <span className="cf-field-label">{t("fillMode")}</span>
                    <div className="cf-segmented cf-segmented-two">
                      <button type="button" className={(clip.fit ?? "contain") === "contain" ? "is-active" : ""} onClick={() => onPatch(clip.id, { fit: "contain" })}>{t("fitContain")}</button>
                      <button type="button" className={(clip.fit ?? "contain") === "cover" ? "is-active" : ""} onClick={() => onPatch(clip.id, { fit: "cover" })}>{t("fitCover")}</button>
                    </div>
                  </div>
                  <Field label={t("opacity")}>
                    <RangeInput value={clip.opacity ?? 1} min={0} max={1} step={0.01} onCommit={(value) => onPatch(clip.id, { opacity: value })} />
                  </Field>
                  {clip.type === "video" && asset?.hasAudio ? (
                    <Field label={t("volume")} hint={t("volumeHint")}>
                      <RangeInput value={clip.volume ?? 1} min={0} max={1} step={0.01} onCommit={(value) => onPatch(clip.id, { volume: value })} />
                    </Field>
                  ) : null}
                </Section>
              </>
            ) : null}
            {clip.type === "audio" ? (
              <Section title={t("volume")} icon="volume">
                <div className="cf-volume-big"><Icon name={(clip.volume ?? 1) === 0 ? "volumeOff" : "volume"} size={20} /><RangeInput value={clip.volume ?? 1} min={0} max={1} step={0.01} onCommit={(value) => onPatch(clip.id, { volume: value })} /></div>
                {asset ? <div className="cf-source-note"><Icon name="music" size={13} /><span>{asset.name} · {formatClock(asset.durationMs)}</span></div> : null}
              </Section>
            ) : null}
            <div className="cf-inspector-foot">{t("shortcutHint")}</div>
          </>
        )}
      </div>
    </aside>
  );
});

function iconAlign(value) {
  if (value === "top") return "▔";
  if (value === "center") return "═";
  return "▁";
}
