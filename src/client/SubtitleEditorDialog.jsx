import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { Icon } from "./icons.jsx";

/**
 * Open a referenced .srt/.vtt as editable text. Saving writes the original file explicitly,
 * then the Host reparses the same content and reloads the caption track (revision + undo).
 */
export function SubtitleEditorDialog({ open, projectId, asset, t, onClose, onSaved }) {
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const textareaRef = useRef(null);
  const requestCloseRef = useRef(() => {});
  const [text, setText] = useState("");
  const [loadedText, setLoadedText] = useState("");
  const [baseHash, setBaseHash] = useState("");
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const dirty = text !== loadedText;

  const load = useCallback(async (signal) => {
    if (!projectId || !asset?.id) return;
    setLoading(true);
    setError("");
    setSavedNotice(false);
    try {
      const data = await api.getSubtitle(projectId, asset.id, signal);
      if (signal?.aborted) return;
      setInfo(data);
      setText(data.text);
      setLoadedText(data.text);
      setBaseHash(data.baseHash);
    } catch (loadError) {
      if (loadError?.name === "AbortError") return;
      setError(loadError?.message || t("subtitleEditorLoadFailed"));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [projectId, asset?.id, t]);

  useEffect(() => {
    if (!open || !asset?.id) return undefined;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
    // Only a new open/asset starts a fresh disk read; the current draft must survive project SSE revisions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId, asset?.id]);

  const requestClose = () => {
    if (saving) return;
    if (dirty && !window.confirm(t("subtitleDiscardConfirm"))) return;
    onClose();
  };
  requestCloseRef.current = requestClose;

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    const dialog = dialogRef.current;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        requestCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll('button:not([disabled]),textarea:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((element) => element.getClientRects().length > 0);
      if (items.length === 0) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    const frame = requestAnimationFrame(() => { dialog?.focus({ preventScroll: true }); });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) requestAnimationFrame(() => { try { previous.focus(); } catch { /* ignore */ } });
    };
  }, [open]);

  if (!open || !asset) return null;

  const save = async () => {
    if (loading || saving || !dirty) return;
    setSaving(true);
    setError("");
    setSavedNotice(false);
    try {
      const result = await api.saveSubtitle(projectId, asset.id, { text, baseHash });
      setLoadedText(result.text ?? text);
      setBaseHash(result.sourceHash);
      setInfo((previous) => ({ ...previous, cueCount: result.cueCount, durationMs: result.durationMs, size: result.project?.subtitleSource?.sourceSize ?? previous?.size }));
      setSavedNotice(true);
      onSaved?.(result);
    } catch (saveError) {
      setError(saveError?.message || t("errorGeneric"));
    } finally {
      setSaving(false);
    }
  };

  const reloadFromDisk = async () => {
    if (saving || loading) return;
    if (dirty && !window.confirm(t("subtitleDiscardConfirm"))) return;
    await load();
  };

  const onDialogKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void save();
    }
  };

  const pathLabel = info?.sourcePath || asset.sourcePath || `${asset.name}${asset.ext}`;
  return (
    <div className="cf-modal-backdrop cf-subtitle-editor-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div className="cf-modal cf-subtitle-editor-modal" role="dialog" aria-modal="true" aria-labelledby="cf-subtitle-editor-title" data-testid="subtitle-editor" ref={dialogRef} tabIndex={-1} onKeyDown={onDialogKeyDown}>
        <div className="cf-modal-head">
          <div className="cf-modal-title">
            <span className="cf-modal-icon"><Icon name="captions" size={19} /></span>
            <div><h2 id="cf-subtitle-editor-title">{t("subtitleEditorTitle")}</h2><p>{t("subtitleEditorSubtitle")}</p></div>
          </div>
          <button type="button" className="cf-icon-btn" onClick={requestClose} disabled={saving} aria-label={t("subtitleEditorClose")} data-testid="subtitle-editor-close"><Icon name="x" size={18} /></button>
        </div>
        <div className="cf-modal-body">
          {loading ? (
            <div className="cf-subtitle-editor-loading" role="status"><span className="cf-spinner" /><span>{t("subtitleEditorLoading")}</span></div>
          ) : (
            <>
              <div className="cf-subtitle-editor-meta">
                <span>{t("subtitleEditorPath")}</span><code title={pathLabel}>{pathLabel}</code>
                <span className="cf-subtitle-editor-count">{info?.cueCount ?? asset.cueCount ?? "?"} {t("subtitleCueUnit")}{typeof info?.durationMs === "number" ? ` · ${(info.durationMs / 1000).toFixed(3)}s` : ""}</span>
              </div>
              <textarea
                ref={textareaRef} className="cf-subtitle-editor-textarea" data-testid="subtitle-editor-textarea"
                value={text} onChange={(event) => { setText(event.target.value); setSavedNotice(false); setError(""); }}
                spellCheck="false" autoCapitalize="off" autoCorrect="off" wrap="off" aria-label={t("subtitleEditorTitle")}
                readOnly={saving} placeholder={t("subtitleEditorPlaceholder")}
              />
              <div className="cf-subtitle-editor-hint"><Icon name="info" size={14} /><span>{t("subtitleEditorHint")}</span></div>
              {dirty ? <div className="cf-subtitle-unsaved" role="status"><span className="cf-dot cf-dot-warn" />{t("subtitleEditorUnsaved")}</div> : savedNotice ? <div className="cf-subtitle-saved" role="status"><Icon name="check" size={13} />{t("subtitleEditorSaved")}</div> : null}
              {error ? <div className="cf-alert cf-alert-error" role="alert" data-testid="subtitle-editor-error"><Icon name="alert" size={16} /><span>{error}</span></div> : null}
            </>
          )}
          <div className="cf-modal-actions cf-subtitle-editor-actions">
            <button type="button" className="cf-btn cf-btn-ghost cf-btn-sm" onClick={reloadFromDisk} disabled={loading || saving}><Icon name="refresh" size={14} />{t("subtitleEditorReload")}</button>
            <span className="cf-reference-action-spacer" />
            <button type="button" className="cf-btn cf-btn-ghost" onClick={requestClose} disabled={saving}>{t("subtitleEditorClose")}</button>
            <button type="button" className="cf-btn cf-btn-primary" onClick={save} disabled={loading || saving || !dirty} data-testid="subtitle-save">
              {saving ? <span className="cf-spinner cf-spinner-sm" /> : <Icon name="check" size={16} />}
              <span>{saving ? t("subtitleEditorSaving") : t("subtitleEditorSave")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
