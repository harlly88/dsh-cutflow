import React, { useEffect, useRef } from "react";
import { Icon } from "./icons.jsx";
import { formatClock } from "./Inspector.jsx";

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const ExportDialog = React.memo(function ExportDialog({ open, job, starting, error, project, t, onStart, onCancel, onClose, returnFocusRef }) {
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const active = job && (job.status === "queued" || job.status === "rendering");
  const status = starting ? "starting" : job?.status ?? "ready";
  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = returnFocusRef?.current || document.activeElement;
    const dialog = dialogRef.current;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((element) => element.getClientRects().length > 0);
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) requestAnimationFrame(() => { try { previous.focus(); } catch { /* ignore */ } });
    };
  }, [open, onClose, returnFocusRef]);
  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const preferred = dialog.querySelector("[data-autofocus]");
      const target = preferred && !preferred.disabled ? preferred : dialog.querySelector("button:not([disabled]),a[href]") || dialog;
      target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, status]);
  if (!open) return null;
  const duration = job?.durationMs ?? project.clips.reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0);
  const statusLabel = {
    ready: "", starting: t("exportPreparing"), queued: t("exportQueued"), rendering: t("exportRendering"),
    completed: t("exportCompleted"), failed: t("exportFailed"), cancelled: t("exportCancelled"),
  }[status] || "";
  const progress = job?.progress ?? 0;
  return (
    <div className="cf-modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="cf-modal" role="dialog" aria-modal="true" aria-labelledby="cf-export-title" data-testid="export-dialog" ref={dialogRef} tabIndex={-1}>
        <div className="cf-modal-head">
          <div className="cf-modal-title">
            <span className="cf-modal-icon"><Icon name="download" size={19} /></span>
            <div><h2 id="cf-export-title">{t("exportTitle")}</h2><p>{t("exportSubtitle")}</p></div>
          </div>
          <button type="button" className="cf-icon-btn" onClick={onClose} aria-label={t("exportClose")}><Icon name="x" size={18} /></button>
        </div>
        <div className="cf-modal-body">
          {status === "ready" || status === "starting" ? (
            <>
              <div className="cf-export-summary">
                <div className="cf-export-poster" style={{ aspectRatio: `${project.canvas.width} / ${project.canvas.height}` }}>
                  <Icon name="film" size={28} />
                  <span>{duration > 0 ? formatClock(duration) : t("stageBlank")}</span>
                </div>
                <div className="cf-export-facts">
                  <div><span>{t("projectName")}</span><strong>{project.name}</strong></div>
                  <div><span>{t("exportSnapshot")}</span><strong>r{project.revision}</strong></div>
                  <div><span>{t("resolution")}</span><strong>{project.canvas.width} × {project.canvas.height} · {project.canvas.fps} fps</strong></div>
                  <div><span>{t("exportFormat")}</span><strong>H.264 + AAC · MP4</strong></div>
                </div>
              </div>
              <div className="cf-export-rule"><Icon name="info" size={15} /><span>{t("exportNote")}</span></div>
              {error ? <div className="cf-alert cf-alert-error"><Icon name="alert" size={16} /><span>{error}</span></div> : null}
              <div className="cf-modal-actions">
                <button type="button" className="cf-btn cf-btn-ghost" onClick={onClose} disabled={starting}>{t("exportClose")}</button>
                <button type="button" className="cf-btn cf-btn-primary cf-btn-lg" onClick={onStart} disabled={starting || project.clips.length === 0} data-testid="start-export" data-autofocus>
                  {starting ? <span className="cf-spinner cf-spinner-sm" /> : <Icon name="download" size={17} />}
                  <span>{starting ? t("exportPreparing") : t("exportStart")}</span>
                </button>
              </div>
            </>
          ) : null}
          {active ? (
            <div className="cf-export-progress" data-testid="export-progress">
              <div className={`cf-export-animation${job.status === "rendering" ? " is-encoding" : ""}`}>
                <div className="cf-export-filmstrip"><span /><span /><span /><span /><span /></div>
                <div className="cf-export-status-orb">{job.status === "rendering" ? <Icon name="film" size={30} /> : <span className="cf-spinner cf-spinner-lg" />}</div>
              </div>
              <div className="cf-export-status-row"><strong>{statusLabel}</strong><span>{job.progress ?? 0}%</span></div>
              <div className={`cf-progress-bar${job.status === "rendering" && progress === 0 ? " is-indeterminate" : ""}`}><div style={{ width: `${job.status === "queued" ? 3 : Math.max(3, progress)}%` }} /></div>
              <p className="cf-export-live-note"><span className="cf-pulse-dot" />{t("exportingNote")}</p>
              <div className="cf-modal-actions">
                <button type="button" className="cf-btn cf-btn-ghost" onClick={onClose} data-autofocus>{t("exportClose")}</button>
                <button type="button" className="cf-btn cf-btn-danger-ghost" onClick={() => onCancel(job.id)} data-testid="cancel-export"><Icon name="x" size={15} />{t("exportCancel")}</button>
              </div>
            </div>
          ) : null}
          {status === "completed" ? (
            <div className="cf-export-result is-success" data-testid="export-result">
              <div className="cf-result-orb"><Icon name="check" size={30} /></div>
              <h3>{t("exportCompleted")}</h3>
              <p>{project.name} · r{job.projectRevision} · {formatClock(job.durationMs)} · {job.width}×{job.height}{job.size ? ` · ${formatBytes(job.size)}` : ""}</p>
              <div className="cf-result-actions">
                <a className="cf-btn cf-btn-primary cf-btn-lg cf-download-btn" href={job.url} download data-testid="download-export" data-autofocus><Icon name="download" size={17} />{t("exportDownload")}</a>
                <button type="button" className="cf-btn cf-btn-ghost" onClick={onStart}>{t("exportAgain")}</button>
                <button type="button" className="cf-btn cf-btn-ghost" onClick={onClose}>{t("exportClose")}</button>
              </div>
              <div className="cf-export-rule"><Icon name="info" size={15} /><span>{t("exportingNote")}</span></div>
            </div>
          ) : null}
          {status === "failed" || status === "cancelled" ? (
            <div className={`cf-export-result ${status === "failed" ? "is-failed" : "is-cancelled"}`} data-testid="export-result">
              <div className="cf-result-orb"><Icon name={status === "failed" ? "alert" : "x"} size={28} /></div>
              <h3>{statusLabel}</h3>
              <p className="cf-export-error-detail">{status === "failed" ? (job.error || error || t("errorGeneric")) : t("exportCancelled")}</p>
              <div className="cf-result-actions">
                <button type="button" className="cf-btn cf-btn-primary" onClick={onStart} data-autofocus><Icon name="refresh" size={16} />{t("exportAgain")}</button>
                <button type="button" className="cf-btn cf-btn-ghost" onClick={onClose}>{t("exportClose")}</button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
});
