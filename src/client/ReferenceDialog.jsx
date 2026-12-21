import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { Icon } from "./icons.jsx";

const MEDIA_RE = /\.(mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|aac|flac|ogg|png|jpe?g|webp|gif|bmp|srt|vtt)$/i;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function kindIcon(kind) {
  return kind === "video" ? "film" : kind === "image" ? "image" : kind === "audio" ? "music" : kind === "subtitle" ? "captions" : "folder";
}

/**
 * Pick an existing local file and register its absolute path as a read-only reference.
 * Nothing is uploaded or copied. Browser drag-and-drop cannot expose a filesystem path, so
 * the fallback upload stays available as an explicitly labelled secondary action.
 */
export function ReferenceDialog({ open, project, workspacePath, t, onClose, onReferenced, onUploadFallback }) {
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const controllerRef = useRef(null);
  const [pathInput, setPathInput] = useState("");
  const [listing, setListing] = useState(null);
  const [selectedPath, setSelectedPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [referencing, setReferencing] = useState(false);
  const [error, setError] = useState("");

  const browse = async (target) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError("");
    try {
      const data = await api.listDirectory(target || "", controller.signal);
      if (controller.signal.aborted) return;
      setListing(data);
      setPathInput(data.path || "");
      setSelectedPath("");
      if (data.path) {
        try { localStorage.setItem("cutflow.referenceDir", data.path); } catch { /* storage optional */ }
      }
    } catch (browseError) {
      if (browseError?.name === "AbortError") return;
      setError(browseError?.message || t("referenceBrowseFailed"));
    } finally {
      if (controllerRef.current === controller) setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    let remembered = "";
    try { remembered = localStorage.getItem("cutflow.referenceDir") || ""; } catch { /* storage optional */ }
    const initial = remembered || workspacePath || "";
    setPathInput(initial);
    setListing(null);
    setSelectedPath("");
    setError("");
    setReferencing(false);
    browse(initial);
    return () => controllerRef.current?.abort();
    // The dialog is mounted at app level; only an open transition starts a fresh browse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workspacePath]);

  useEffect(() => {
    if (!open) return undefined;
    const dialog = dialogRef.current;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!referencing) onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((element) => element.getClientRects().length > 0);
      if (items.length === 0) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    const frame = requestAnimationFrame(() => {
      const target = dialog?.querySelector("[data-autofocus]") || dialog;
      target?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) requestAnimationFrame(() => { try { previous.focus(); } catch { /* ignore */ } });
    };
  }, [open, onClose, referencing]);

  if (!open) return null;
  const rows = listing?.entries ?? [];
  const roots = listing?.roots ?? [];
  const candidate = selectedPath || (MEDIA_RE.test(pathInput.trim()) ? pathInput.trim() : "");
  const choose = (entry) => {
    if (entry.kind === "directory") browse(entry.path);
    else setSelectedPath(entry.path);
  };
  const refer = async (explicitPath) => {
    const target = typeof explicitPath === "string" ? explicitPath : candidate;
    if (!target || referencing) {
      if (!target) setError(t("referencePickFile"));
      return;
    }
    setReferencing(true);
    setError("");
    try {
      const result = await api.referenceAsset(project.id, target);
      onReferenced(result);
    } catch (referenceError) {
      setError(referenceError?.message || t("errorGeneric"));
      setReferencing(false);
    }
  };
  const submitPath = async (event) => {
    event.preventDefault();
    const target = pathInput.trim();
    if (!target) { browse(""); return; }
    if (MEDIA_RE.test(target)) { setSelectedPath(target); return; }
    await browse(target);
  };

  return (
    <div className="cf-modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget && !referencing) onClose(); }}>
      <div className="cf-modal cf-reference-modal" role="dialog" aria-modal="true" aria-labelledby="cf-reference-title" data-testid="reference-dialog" ref={dialogRef} tabIndex={-1}>
        <div className="cf-modal-head">
          <div className="cf-modal-title">
            <span className="cf-modal-icon"><Icon name="link" size={19} /></span>
            <div><h2 id="cf-reference-title">{t("referenceTitle")}</h2><p>{t("referenceSubtitle")}</p></div>
          </div>
          <button type="button" className="cf-icon-btn" onClick={onClose} disabled={referencing} aria-label={t("referenceClose")}><Icon name="x" size={18} /></button>
        </div>
        <div className="cf-modal-body">
          <div className="cf-reference-note"><Icon name="info" size={15} /><span>{t("referenceNoCopy")}</span></div>
          <form className="cf-reference-path" onSubmit={submitPath}>
            <label htmlFor="cf-reference-path-input">{t("referencePath")}</label>
            <div className="cf-reference-path-row">
              <input id="cf-reference-path-input" type="text" value={pathInput} onChange={(event) => { setPathInput(event.target.value); setSelectedPath(""); }} placeholder={t("referencePathPlaceholder")} spellCheck="false" autoComplete="off" data-autofocus />
              <button type="submit" className="cf-btn cf-btn-ghost cf-btn-sm" disabled={loading || referencing}><Icon name="folder" size={15} />{t("referenceGo")}</button>
            </div>
          </form>
          <div className="cf-reference-location">
            <button type="button" className="cf-chip-btn" disabled={!listing?.parent || loading || referencing} onClick={() => browse(listing.parent)} title={t("referenceUp")}><Icon name="chevronLeft" size={13} />{t("referenceUp")}</button>
            {listing?.path ? <code title={listing.path}>{listing.path}</code> : <span>{t("referenceChooseDrive")}</span>}
          </div>
          <div className="cf-reference-list" role="list" aria-busy={loading}>
            {loading ? <div className="cf-reference-loading"><span className="cf-spinner" /><span>{t("referenceLoading")}</span></div> : null}
            {!loading && rows.length === 0 && roots.length > 0 ? roots.map((root) => (
              <button type="button" className="cf-reference-row" key={root} onClick={() => browse(root)}><span className="cf-reference-row-icon"><Icon name="folder" size={18} /></span><span className="cf-reference-row-main"><strong>{root}</strong><small>{t("referenceDrive")}</small></span><Icon name="chevronRight" size={14} /></button>
            )) : null}
            {!loading ? rows.map((entry) => {
              const selected = selectedPath === entry.path;
              return (
                <button type="button" role="listitem" className={`cf-reference-row${selected ? " is-selected" : ""}${entry.kind === "directory" ? " is-dir" : ""}`} key={entry.path} onClick={() => choose(entry)} data-kind={entry.kind} aria-pressed={entry.kind === "directory" ? undefined : selected}>
                  <span className="cf-reference-row-icon"><Icon name={kindIcon(entry.kind)} size={18} /></span>
                  <span className="cf-reference-row-main"><strong title={entry.name}>{entry.name}</strong><small>{entry.kind === "directory" ? t("referenceFolder") : `${t(`asset${entry.kind[0].toUpperCase()}${entry.kind.slice(1)}`)} · ${formatBytes(entry.size)}`}</small></span>
                  {entry.kind === "directory" ? <Icon name="chevronRight" size={14} /> : selected ? <span className="cf-reference-chosen"><Icon name="check" size={13} /></span> : null}
                </button>
              );
            }) : null}
            {!loading && rows.length === 0 && roots.length === 0 ? <div className="cf-reference-empty">{t("referenceEmpty")}</div> : null}
          </div>
          {listing?.truncated ? <p className="cf-reference-truncated">{t("referenceTruncated")}</p> : null}
          {error ? <div className="cf-alert cf-alert-error" role="alert"><Icon name="alert" size={16} /><span>{error}</span></div> : null}
          <div className="cf-reference-selected">
            {candidate ? <><Icon name="link" size={14} /><span title={candidate}>{t("referenceSelected")}<code>{candidate}</code></span></> : <span>{t("referencePickFile")}</span>}
          </div>
          <div className="cf-modal-actions cf-reference-actions">
            <button type="button" className="cf-btn cf-btn-ghost cf-btn-sm" onClick={onUploadFallback} disabled={referencing} title={t("referenceUploadHint")}><Icon name="upload" size={14} />{t("referenceUploadFallback")}</button>
            <span className="cf-reference-action-spacer" />
            <button type="button" className="cf-btn cf-btn-ghost" onClick={onClose} disabled={referencing}>{t("exportClose")}</button>
            <button type="button" className="cf-btn cf-btn-primary" onClick={() => refer()} disabled={!candidate || referencing || loading} data-testid="reference-confirm">
              {referencing ? <span className="cf-spinner cf-spinner-sm" /> : <Icon name="link" size={16} />}
              <span>{referencing ? t("referenceImporting") : t("referenceConfirm")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
