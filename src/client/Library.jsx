import React, { useRef, useState } from "react";
import { Icon } from "./icons.jsx";

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function kindLabel(asset, t) {
  if (asset.kind === "video") return t("assetVideo");
  if (asset.kind === "image") return t("assetImage");
  if (asset.kind === "subtitle") return t("assetSubtitle");
  return t("assetAudio");
}

function eventTime(at) {
  if (!at) return "";
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function AiTaskPanel({ activities, project, t }) {
  const running = activities.filter((activity) => activity.status === "running");
  const recent = activities.filter((activity) => activity.status !== "running").slice(0, 4);
  const statusLabel = (status) => status === "running" ? t("aiTaskRunning") : status === "failed" ? t("aiTaskFailed") : status === "cancelled" ? t("aiTaskCancelled") : t("aiTaskCompleted");
  return (
    <section className={`cf-ai-monitor${running.length > 0 ? " is-active" : ""}`} data-testid="ai-task-panel" aria-live="polite">
      <div className="cf-ai-tip-head">
        <span className="cf-ai-orb"><Icon name="sparkles" size={14} /></span>
        <div className="cf-ai-monitor-heading"><strong>{t("aiTaskTitle")}</strong><span>{running.length > 0 ? `${running.length} ${t("aiTaskRunning")}` : t("aiTaskRecent")}</span></div>
        <span className={`cf-ai-badge${running.length > 0 ? " is-active" : ""}`}><span className={`cf-dot ${running.length > 0 ? "cf-dot-live" : "cf-dot-success"}`} />{running.length > 0 ? t("aiTaskLive") : "AI"}</span>
      </div>
      {running.length > 0 ? (
        <div className="cf-ai-running-list">
          {running.map((activity) => (
            <div className="cf-ai-running" key={activity.id}>
              <span className="cf-spinner cf-spinner-sm" />
              <div><strong>{activity.label}</strong><span>{activity.detail}</span>
                {typeof activity.progress === "number" && activity.jobId ? <div className="cf-ai-mini-progress" aria-label={`${activity.progress}%`}><div style={{ width: `${Math.max(2, activity.progress)}%` }} /></div> : null}
              </div>
              {typeof activity.progress === "number" && activity.jobId ? <em>{activity.progress}%</em> : null}
            </div>
          ))}
        </div>
      ) : null}
      {recent.length > 0 ? (
        <div className="cf-ai-feed" aria-label={t("aiTaskRecent")}>
          {recent.map((activity) => (
            <div className={`cf-ai-activity-item is-${activity.status || "completed"}`} key={activity.id}>
              <span className="cf-ai-activity-icon">{activity.status === "running" ? <span className="cf-spinner cf-spinner-xs" /> : <Icon name={activity.status === "failed" ? "alert" : activity.status === "cancelled" ? "x" : "check"} size={12} />}</span>
              <div>
                <strong>{activity.label}</strong>
                {activity.detail ? <p title={activity.detail}>{activity.detail}</p> : null}
                <span>{statusLabel(activity.status)}{activity.revision ? ` · r${activity.revision}` : ""}{activity.at ? ` · ${eventTime(activity.at)}` : ""}</span>
              </div>
            </div>
          ))}
        </div>
      ) : running.length === 0 ? (
        <div className="cf-ai-idle"><strong>{t("aiTaskIdleTitle")}</strong><p>{t("aiTaskIdleBody")}</p></div>
      ) : null}
      <p className="cf-ai-conversation-hint"><Icon name="info" size={12} /><span>{t("aiTaskConversationHint")}</span></p>
      <div className="cf-project-id" title={project.id}><Icon name="sparkles" size={12} /><span>{t("smartTipId")}</span><code>{project.id}</code></div>
    </section>
  );
}

function AssetThumb({ asset, projectId, t }) {
  const [broken, setBroken] = useState(false);
  const icon = asset.kind === "video" ? "film" : asset.kind === "image" ? "image" : asset.kind === "subtitle" ? "captions" : "music";
  const url = asset.kind === "video"
    ? `/cutflow/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(asset.id)}/poster`
    : `/cutflow/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(asset.id)}/file`;
  const showImage = !broken && (asset.kind === "video" || asset.kind === "image");
  return (
    <div className={`cf-asset-thumb cf-asset-thumb-${asset.kind}`}>
      <span className="cf-asset-thumb-icon"><Icon name={icon} size={22} /></span>
      {showImage ? <img src={url} alt="" draggable={false} onError={() => setBroken(true)} /> : null}
      {asset.kind === "video" ? <span className="cf-asset-play"><Icon name="play" size={11} /></span> : null}
      <span className="cf-asset-kind-tag">{kindLabel(asset, t)}</span>
    </div>
  );
}

export const Library = React.memo(function Library({ project, importing, onImport, onOpenReference, onAdd, onLoadSubtitle, onOpenSubtitle, t, inputRef: externalInputRef, activities = [] }) {
  const localInputRef = useRef(null);
  const inputRef = externalInputRef || localInputRef;
  const [dragOver, setDragOver] = useState(false);
  const usage = new Map();
  for (const clip of project.clips) {
    const assetId = clip.assetId || clip.subtitleAssetId;
    if (assetId) usage.set(assetId, (usage.get(assetId) || 0) + 1);
  }
  const chooseFiles = (files) => {
    const list = Array.from(files || []);
    if (list.length > 0) onImport(list);
  };
  return (
    <aside
      className={`cf-library${dragOver ? " is-dragover" : ""}`}
      onDragOver={(event) => { if (event.dataTransfer?.types?.includes("Files")) { event.preventDefault(); setDragOver(true); } }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false); }}
      onDrop={(event) => { event.preventDefault(); setDragOver(false); chooseFiles(event.dataTransfer?.files); }}
    >
      <div className="cf-panel-head">
        <div className="cf-panel-title"><Icon name="film" size={17} /><span>{t("library")}</span><span className="cf-count-pill">{project.assets.length}</span></div>
        <button type="button" className="cf-btn cf-btn-primary cf-btn-sm" onClick={onOpenReference} disabled={Boolean(importing)} data-testid="import-button" title={t("referenceNoCopy")}>
          {importing ? <span className="cf-spinner cf-spinner-sm" /> : <Icon name="link" size={15} />}
          <span>{importing ? t("importing") : t("referenceMedia")}</span>
        </button>
        <input
          ref={inputRef} type="file" multiple hidden data-testid="file-input"
          accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,audio/*,image/png,image/jpeg,image/webp,image/gif,image/bmp,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.wav,.m4a,.aac,.flac,.ogg,.png,.jpg,.jpeg,.webp,.gif,.bmp,.srt,.vtt,application/x-subrip,text/vtt"
          onChange={(event) => { chooseFiles(event.target.files); event.target.value = ""; }}
        />
      </div>
      <div className="cf-library-sub">
        <span>{t("dropHint")}</span>
        <span className="cf-local-mark"><span className="cf-dot cf-dot-success" />{t("localOnly")}</span>
      </div>
      {importing ? (
        <div className="cf-uploading" role="status">
          <span className="cf-spinner" />
          <div><strong>{t("importing")}</strong><span>{importing.name}</span></div>
          {importing.index && importing.total > 1 ? <em>{importing.index}/{importing.total}</em> : null}
        </div>
      ) : null}
      <AiTaskPanel activities={activities} project={project} t={t} />
      <div className="cf-library-list">
        {project.assets.length === 0 && !importing ? (
          <div className="cf-library-empty">
            <div className="cf-empty-reel"><Icon name="upload" size={23} /></div>
            <strong>{t("libraryEmpty")}</strong>
            <p>{t("libraryEmptyHint")}</p>
            <button type="button" className="cf-btn cf-btn-ghost cf-btn-sm" onClick={onOpenReference}><Icon name="link" size={14} />{t("referenceMedia")}</button>
          </div>
        ) : null}
        {project.assets.map((asset) => {
          const used = usage.get(asset.id) || 0;
          const activeSubtitle = asset.kind === "subtitle" && project.subtitleSource?.assetId === asset.id;
          return (
            <article className="cf-asset-card" key={asset.id} data-asset-id={asset.id} data-source-type={asset.sourceType || "managed"} title={asset.sourcePath || asset.name}>
              <AssetThumb asset={asset} projectId={project.id} t={t} />
              <div className="cf-asset-info">
                <div className="cf-asset-name" title={asset.name}>{asset.name}</div>
                <div className="cf-asset-meta">
                  <span>{kindLabel(asset, t)}</span>
                  {asset.kind === "image" ? <span>{asset.width}×{asset.height}</span> : asset.kind === "subtitle" ? <span>{asset.cueCount ?? "?"} {t("subtitleCueUnit")} · {formatDuration(asset.durationMs)}</span> : <span>{formatDuration(asset.durationMs)}</span>}
                  {activeSubtitle ? <span className="cf-asset-synced" title={t("subtitleSyncHint")}><Icon name="refresh" size={10} />{t("subtitleSynced")}</span> : asset.sourceType === "reference" ? <span className="cf-asset-linked" title={asset.sourcePath || t("referenceBadgeTitle")}><Icon name="link" size={10} />{t("referenceBadge")}</span> : null}
                  {used > 0 && asset.kind !== "subtitle" ? <span className="cf-asset-used">×{used}</span> : null}
                </div>
                <div className="cf-asset-actions">
                  {asset.kind === "video" ? (
                    <>
                      <button type="button" className="cf-chip-btn cf-chip-primary" onClick={() => onAdd(asset, "video")} title={t("addMain")}><Icon name="plus" size={13} />{t("addMainShort")}</button>
                      <button type="button" className="cf-chip-btn" onClick={() => onAdd(asset, "overlay")} title={t("addOverlay")}><Icon name="layers" size={12} />{t("addOverlayShort")}</button>
                    </>
                  ) : null}
                  {asset.kind === "image" ? (
                    <>
                      <button type="button" className="cf-chip-btn cf-chip-primary" onClick={() => onAdd(asset, "overlay")} title={t("addOverlay")}><Icon name="layers" size={12} />{t("addOverlayShort")}</button>
                      <button type="button" className="cf-chip-btn" onClick={() => onAdd(asset, "video")} title={t("addMain")}><Icon name="plus" size={13} />{t("addMainShort")}</button>
                    </>
                  ) : null}
                  {asset.kind === "audio" ? (
                    <button type="button" className="cf-chip-btn cf-chip-primary" onClick={() => onAdd(asset, "audio")} title={t("addAudio")}><Icon name="plus" size={13} />{t("addAudioShort")}</button>
                  ) : null}
                  {asset.kind === "subtitle" ? (
                    <>
                      <button type="button" className="cf-chip-btn cf-chip-primary" onClick={() => onOpenSubtitle?.(asset)} title={t("subtitleOpenTitle")} data-testid="subtitle-open">
                        <Icon name="edit" size={13} />{t("subtitleOpen")}
                      </button>
                      <button type="button" className={`cf-chip-btn${activeSubtitle ? "" : " cf-chip-primary"}`} onClick={() => onLoadSubtitle?.(asset)} title={activeSubtitle ? t("subtitleReloadTitle") : t("subtitleLoadTitle")} data-testid="subtitle-load">
                        <Icon name={activeSubtitle ? "refresh" : "captions"} size={13} />{activeSubtitle ? t("subtitleReload") : t("subtitleLoad")}
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </aside>
  );
});
