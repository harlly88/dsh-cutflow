import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, eventsUrl } from "./api.js";
import { ExportDialog } from "./ExportDialog.jsx";
import { BrandMark, Icon } from "./icons.jsx";
import { Inspector, formatClock, PIP_FRAME } from "./Inspector.jsx";
import { Library } from "./Library.jsx";
import { ReferenceDialog } from "./ReferenceDialog.jsx";
import { Stage } from "./Stage.jsx";
import { SubtitleEditorDialog } from "./SubtitleEditorDialog.jsx";
import { Timeline } from "./Timeline.jsx";

const MIN_CLIP_MS = 100;
const SUBTITLE_RE = /\.(srt|vtt)$/i;

function durationOf(project) {
  let max = 0;
  for (const clip of project?.clips ?? []) max = Math.max(max, clip.startMs + clip.durationMs);
  return max;
}

function makeRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function friendlyActivitySummary(summary) {
  return String(summary)
    .replace(/\s*clip_[A-Za-z0-9_-]+\s*(?=「)/g, " ")
    .replace(/为 clip_[A-Za-z0-9_-]+/g, "为副本")
    .replace(/\s+/g, " ")
    .trim();
}

export function CutflowApp({ sessionId, workspacePath, sessionTitle, t }) {
  const [project, setProject] = useState(null);
  const projectRef = useRef(null);
  const [catalog, setCatalog] = useState([]);
  const [phase, setPhase] = useState("loading");
  const [loadError, setLoadError] = useState("");
  const [loadNonce, setLoadNonce] = useState(0);
  const [connection, setConnection] = useState("connecting");
  const [saveState, setSaveState] = useState("saved");
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  const [selectedClipId, setSelectedClipId] = useState(null);
  const [timeMs, setTimeMs] = useState(0);
  const timeRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [seekVersion, setSeekVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const [importing, setImporting] = useState(null);
  const importingRef = useRef(false);
  const fileInputRef = useRef(null);
  const [aiTouches, setAiTouches] = useState({});
  const [activities, setActivities] = useState([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [subtitleEditingId, setSubtitleEditingId] = useState(null);
  const returnFocusRef = useRef(null);
  const [exportJob, setExportJob] = useState(null);
  const [exportStarting, setExportStarting] = useState(false);
  const [exportError, setExportError] = useState("");
  const saveChain = useRef(Promise.resolve());
  const durationRef = useRef(0);
  const duration = durationOf(project);
  durationRef.current = duration;

  const showToast = useCallback((message, tone = "info") => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now() + Math.random(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), tone === "error" ? 5200 : tone === "ai" ? 3800 : 2800);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const applyProject = useCallback((next) => {
    if (!next?.id) return;
    projectRef.current = next;
    setProject(next);
    const end = durationOf(next);
    const counts = { video: 0, audio: 0, image: 0, text: 0 };
    for (const clip of next.clips) counts[clip.type] = (counts[clip.type] || 0) + 1;
    setCatalog((previous) => {
      const summary = {
        id: next.id, name: next.name, revision: next.revision, updatedAt: next.updatedAt,
        canvas: next.canvas, timelineDurationMs: end, clipCount: next.clips.length,
        assetCount: next.assets.length, counts, ...(next.sessionId ? { sessionId: next.sessionId } : {}),
      };
      const index = previous.findIndex((item) => item.id === next.id);
      if (index < 0) return [summary, ...previous];
      const updated = previous.slice();
      updated[index] = summary;
      return updated;
    });
  }, []);

  const enqueue = useCallback((task) => {
    const next = saveChain.current.catch(() => {}).then(task);
    saveChain.current = next.catch(() => {});
    return next;
  }, []);

  const applyLoaded = useCallback((next) => {
    applyProject(next);
    projectRef.current = next;
    setSelectedClipId(null);
    setPlaying(false);
    timeRef.current = 0;
    setTimeMs(0);
    setSeekVersion((value) => value + 1);
    setExportJob(null);
    setExportError("");
    setSubtitleEditingId(null);
    setHistory({ canUndo: false, canRedo: false });
    setAiTouches({});
    setActivities([]);
  }, [applyProject]);

  // Initial load: find the newest project for this DSH session, or create one.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      setPhase("loading");
      setConnection("connecting");
      setLoadError("");
      try {
        const listed = await api.listProjects(sessionId, controller.signal);
        if (cancelled) return;
        setCatalog(listed.projects);
        let chosen = listed.projects[0];
        if (!chosen) {
          chosen = await api.createProject({
            name: sessionTitle ? `${sessionTitle} · 剪辑` : "我的剪辑",
            ...(sessionId ? { sessionId } : {}),
            ...(workspacePath ? { workspacePath } : {}),
          }, controller.signal);
          if (cancelled) return;
          setCatalog([{
            id: chosen.id, name: chosen.name, revision: chosen.revision, updatedAt: chosen.updatedAt,
            canvas: chosen.canvas, timelineDurationMs: 0, clipCount: 0, assetCount: 0, sessionId: chosen.sessionId,
          }]);
        }
        const full = await api.getProject(chosen.id, controller.signal);
        if (cancelled) return;
        applyLoaded(full);
        setPhase("ready");
      } catch (error) {
        if (cancelled || error?.name === "AbortError") return;
        setLoadError(error?.message || "load failed");
        setPhase("error");
      }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [sessionId, workspacePath, sessionTitle, loadNonce, applyLoaded]);

  // Server-sent project updates keep human and AI edits on one shared timeline.
  useEffect(() => {
    if (phase !== "ready" || !project?.id) return undefined;
    const id = project.id;
    let source;
    let disposed = false;
    source = new EventSource(eventsUrl(id));
    source.onopen = () => { if (!disposed) setConnection("live"); };
    source.onerror = () => { if (!disposed) setConnection("offline"); };
    const onProject = (event) => {
      if (disposed) return;
      try {
        const next = JSON.parse(event.data);
        const current = projectRef.current;
        if (!current || next.id !== current.id) return;
        if (next.revision > current.revision) {
          applyProject(next);
          setHistory({ canUndo: true, canRedo: false });
        }
      } catch { /* ignore malformed event */ }
    };
    const normalizeTask = (meta) => ({
      ...meta,
      id: meta.id || `task_${meta.tool}_${meta.at}`,
      status: meta.status || "completed",
      label: meta.label || friendlyActivitySummary(meta.summaries?.[0] || t("aiUpdated")),
      detail: friendlyActivitySummary(meta.detail || meta.summaries?.[0] || ""),
      updatedAt: meta.updatedAt || meta.at || new Date().toISOString(),
    });
    const mergeTasks = (incoming, replace = false) => {
      setActivities((previous) => {
        const map = new Map(replace ? [] : previous.map((item) => [item.id, item]));
        for (const raw of incoming) {
          const item = normalizeTask(raw);
          map.set(item.id, { ...(map.get(item.id) || {}), ...item });
        }
        return [...map.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 24);
      });
    };
    const adoptExportTask = (meta) => {
      if (meta.type !== "task" || meta.tool !== "cutflow_export_video" || !meta.jobId) return;
      const jobId = meta.jobId;
      if (meta.status === "running") {
        setExportJob((previous) => previous?.id === jobId
          ? { ...previous, progress: meta.progress ?? previous.progress ?? 0 }
          : { id: jobId, projectId: id, projectName: projectRef.current?.name, status: "rendering", progress: meta.progress ?? 0, message: meta.label });
      } else {
        api.getJob(jobId).then((job) => {
          if (!disposed) setExportJob((previous) => (!previous || previous.id === job.id ? job : previous));
        }).catch(() => {});
      }
    };
    const onHistory = (event) => {
      if (disposed) return;
      try {
        const list = JSON.parse(event.data);
        if (!Array.isArray(list)) return;
        mergeTasks(list.filter((item) => item?.type === "task"), true);
        const latestExport = [...list].reverse().find((item) => item?.type === "task" && item.tool === "cutflow_export_video" && item.jobId);
        if (latestExport) adoptExportTask(latestExport);
      } catch { /* ignore malformed history */ }
    };
    const onActivity = (event) => {
      if (disposed) return;
      try {
        const meta = JSON.parse(event.data);
        if (meta?.type === "subtitle-reloaded") {
          showToast(`${t("toastSubtitleAutoReloaded")} · ${meta.cueCount ?? 0} ${t("subtitleCueUnit")}`, "success");
          return;
        }
        if (meta?.type === "subtitle-sync-error") {
          showToast(`${t("toastSubtitleSyncError")} · ${meta.label || ""}`, "error");
          return;
        }
        if (meta?.actor !== "ai") return;
        if (meta.type === "task") {
          mergeTasks([meta]);
          adoptExportTask(meta);
          return;
        }
        const summary = friendlyActivitySummary(meta.summaries?.[0] || t("aiUpdated"));
        if (Array.isArray(meta.changedClipIds) && meta.changedClipIds.length > 0) {
          setAiTouches((previous) => {
            const next = { ...previous };
            for (const clipId of meta.changedClipIds) next[clipId] = meta.revision;
            return next;
          });
        }
        showToast(`${t("aiUpdated")} · ${summary}`, "ai");
      } catch { /* ignore malformed activity */ }
    };
    source.addEventListener("project", onProject);
    source.addEventListener("activity", onActivity);
    source.addEventListener("activity-history", onHistory);
    return () => {
      disposed = true;
      source.removeEventListener("project", onProject);
      source.removeEventListener("activity", onActivity);
      source.removeEventListener("activity-history", onHistory);
      source.close();
    };
  }, [phase, project?.id, applyProject, showToast, t]);

  useEffect(() => {
    if (!project) return;
    if (selectedClipId && !project.clips.some((clip) => clip.id === selectedClipId)) setSelectedClipId(null);
    const end = durationOf(project);
    if (timeRef.current > end + 1) {
      timeRef.current = end;
      setTimeMs(end);
      setSeekVersion((value) => value + 1);
    }
  }, [project, selectedClipId]);

  const refreshAfterConflict = useCallback(async (id) => {
    try {
      const latest = await api.getProject(id);
      applyProject(latest);
      setHistory((previous) => ({ ...previous, canUndo: true }));
    } catch { /* connection problem already reported */ }
  }, [applyProject]);

  const commit = useCallback((operations, { successMessage, onApplied } = {}) => enqueue(async () => {
    const current = projectRef.current;
    if (!current) return null;
    setSaveState("saving");
    try {
      const result = await api.edit(current.id, {
        expectedRevision: current.revision, operations, requestId: makeRequestId(),
      });
      if (!projectRef.current || result.project.revision >= projectRef.current.revision) applyProject(result.project);
      setHistory(result.history ?? { canUndo: true, canRedo: false });
      if (result.changedClipIds?.length) {
        setAiTouches((previous) => {
          let changed = false;
          const next = { ...previous };
          for (const id of result.changedClipIds) {
            if (Object.hasOwn(next, id)) { delete next[id]; changed = true; }
          }
          return changed ? next : previous;
        });
      }
      if (successMessage) showToast(typeof successMessage === "function" ? successMessage(result) : successMessage, "success");
      onApplied?.(result);
      return result;
    } catch (error) {
      if (error?.code === "REVISION_CONFLICT") {
        await refreshAfterConflict(current.id);
        showToast(t("toastSyncConflict"), "info");
      } else {
        showToast(error?.message || t("errorGeneric"), "error");
      }
      return null;
    } finally {
      setSaveState("saved");
    }
  }), [enqueue, applyProject, refreshAfterConflict, showToast, t]);

  const undo = useCallback(() => enqueue(async () => {
    const current = projectRef.current;
    if (!current) return null;
    if (!history.canUndo && current.revision === 1) {
      showToast(t("toastNothingUndo"), "info");
      return null;
    }
    setSaveState("saving");
    try {
      const result = await api.undo(current.id, current.revision);
      if (!projectRef.current || result.project.revision >= projectRef.current.revision) applyProject(result.project);
      setHistory(result.history);
      setAiTouches({});
      showToast(t("toastUndone"), "success");
      return result;
    } catch (error) {
      if (error?.code === "REVISION_CONFLICT") {
        await refreshAfterConflict(current.id);
        showToast(t("toastSyncConflict"), "info");
      } else if (error?.code === "NOTHING_TO_UNDO") {
        setHistory((previous) => ({ ...previous, canUndo: false }));
        showToast(t("toastNothingUndo"), "info");
      } else {
        showToast(error?.message || t("errorGeneric"), "error");
      }
      return null;
    } finally {
      setSaveState("saved");
    }
  }), [enqueue, history.canUndo, applyProject, refreshAfterConflict, showToast, t]);

  const redo = useCallback(() => enqueue(async () => {
    const current = projectRef.current;
    if (!current) return null;
    if (!history.canRedo) {
      showToast(t("toastNothingRedo"), "info");
      return null;
    }
    setSaveState("saving");
    try {
      const result = await api.redo(current.id, current.revision);
      if (!projectRef.current || result.project.revision >= projectRef.current.revision) applyProject(result.project);
      setHistory(result.history);
      setAiTouches({});
      showToast(t("toastRedone"), "success");
      return result;
    } catch (error) {
      if (error?.code === "REVISION_CONFLICT") {
        await refreshAfterConflict(current.id);
        showToast(t("toastSyncConflict"), "info");
      } else if (error?.code === "NOTHING_TO_REDO") {
        setHistory((previous) => ({ ...previous, canRedo: false }));
        showToast(t("toastNothingRedo"), "info");
      } else {
        showToast(error?.message || t("errorGeneric"), "error");
      }
      return null;
    } finally {
      setSaveState("saved");
    }
  }), [enqueue, history.canRedo, applyProject, refreshAfterConflict, showToast, t]);

  // Playback master clock: wall time drives preview only; nothing is captured or encoded.
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const tick = (now) => {
      const delta = Math.min(120, Math.max(0, now - last));
      last = now;
      const total = durationRef.current;
      const next = timeRef.current + delta;
      if (next >= total) {
        timeRef.current = total;
        setTimeMs(total);
        setPlaying(false);
        return;
      }
      timeRef.current = next;
      if (now - lastUi >= 30) {
        lastUi = now;
        setTimeMs(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = useCallback((ms, fromUser = true) => {
    const total = durationRef.current;
    const next = Math.max(0, Math.min(total, ms));
    timeRef.current = next;
    setTimeMs(next);
    if (fromUser) setSeekVersion((value) => value + 1);
  }, []);

  const togglePlay = useCallback(() => {
    if (durationRef.current <= 0) return;
    setPlaying((value) => {
      if (value) return false;
      if (timeRef.current >= durationRef.current - 5) seek(0, true);
      return true;
    });
  }, [seek]);

  const seekBy = useCallback((delta) => {
    seek(Math.round((timeRef.current + delta) / 10) * 10, true);
  }, [seek]);

  const patchClip = useCallback((clipId, patch) => commit([{ type: "update_clip", clipId, patch }]), [commit]);

  const copyAiPrompt = useCallback(async (clip) => {
    const current = projectRef.current;
    const target = current?.clips.find((item) => item.id === clip?.id);
    if (!current || !target) return;
    const context = target.type === "text"
      ? `当前文字：${target.text}\n`
      : `当前片段：「${target.name}」，轨道 ${target.track}，开始 ${target.startMs} ms，时长 ${target.durationMs} ms。\n`;
    const prompt = [
      `请在 Cutflow 工程 ${current.id}（${current.name}，修订 r${current.revision}）中修改片段 ${target.id}。`,
      "请先调用 cutflow_inspect_project 获取最新 revision，再只修改我指定的地方，其他片段保持不变。",
      context + t("aiPromptTask"),
    ].join("\n");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(prompt);
      showToast(t("aiPromptCopied"), "success");
    } catch {
      showToast(t("aiCopyFailed"), "error");
    }
  }, [showToast, t]);

  const addAsset = useCallback(async (asset, target) => {
    const current = projectRef.current;
    if (!current) return;
    const track = target === "audio" ? "audio" : target === "overlay" ? "overlay" : "video";
    let startMs;
    if (track === "video") {
      startMs = current.clips.filter((clip) => clip.track === "video").reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0);
    } else {
      startMs = Math.max(0, Math.floor(timeRef.current / 10) * 10);
    }
    const operation = { type: "add_clip", track, assetId: asset.id, startMs };
    if (asset.kind === "image") operation.durationMs = 3000;
    if (asset.kind === "audio") operation.volume = 0.8;
    if (track === "overlay") operation.frame = { ...PIP_FRAME };
    const message = track === "overlay" ? t("toastOverlay") : t("toastAdded");
    const result = await commit([operation], {
      successMessage: message,
      onApplied: (applied) => { if (applied.changedClipIds?.[0]) setSelectedClipId(applied.changedClipIds[0]); },
    });
    return result;
  }, [commit, t]);

  const addText = useCallback(async (track) => {
    const current = projectRef.current;
    if (!current) return;
    const startMs = Math.max(0, Math.floor(timeRef.current / 10) * 10);
    const isTitle = track === "title";
    const result = await commit([{
      type: "add_clip", track, text: isTitle ? "新标题" : "新字幕", startMs, durationMs: isTitle ? 3000 : 2600,
    }], {
      successMessage: isTitle ? t("toastTitle") : t("toastCaption"),
      onApplied: (applied) => { if (applied.changedClipIds?.[0]) setSelectedClipId(applied.changedClipIds[0]); },
    });
    return result;
  }, [commit, t]);

  const selectedClip = project?.clips.find((clip) => clip.id === selectedClipId);

  const deleteSelected = useCallback(async () => {
    const current = projectRef.current;
    const id = selectedClipId;
    if (!current || !id || !current.clips.some((clip) => clip.id === id)) return;
    await commit([{ type: "remove_clip", clipId: id }], {
      successMessage: t("toastDeleted"), onApplied: () => setSelectedClipId(null),
    });
  }, [selectedClipId, commit, t]);

  const duplicateSelected = useCallback(async () => {
    const current = projectRef.current;
    if (!current || !selectedClipId || !current.clips.some((clip) => clip.id === selectedClipId)) return;
    await commit([{ type: "duplicate_clip", clipId: selectedClipId }], {
      successMessage: t("toastCopy"),
      onApplied: (applied) => { const id = applied.changedClipIds?.at(-1); if (id) setSelectedClipId(id); },
    });
  }, [selectedClipId, commit, t]);

  const splitSelected = useCallback(async () => {
    const current = projectRef.current;
    const clip = current?.clips.find((item) => item.id === selectedClipId);
    if (!current || !clip) return;
    const atMs = Math.round(timeRef.current);
    if (atMs < clip.startMs + MIN_CLIP_MS || atMs > clip.startMs + clip.durationMs - MIN_CLIP_MS) {
      showToast(t("toastNoPlayhead"), "info");
      return;
    }
    await commit([{ type: "split_clip", clipId: clip.id, atMs }], { successMessage: t("toastSplit") });
  }, [selectedClipId, commit, showToast, t]);

  const renameProject = useCallback((name) => commit([{ type: "rename_project", name }]), [commit]);
  const setCanvas = useCallback((patch) => commit([{ type: "set_canvas", ...patch }]), [commit]);

  // Fallback for explicitly uploaded copies. The primary "reference media" flow below only stores
  // an absolute path to the original and never streams/copies the video bytes.
  const importFiles = useCallback(async (files) => {
    const current = projectRef.current;
    if (!current || importingRef.current) return;
    const list = Array.from(files).filter(Boolean);
    if (list.length === 0) return;
    importingRef.current = true;
    let imported = 0;
    try {
      for (let index = 0; index < list.length; index += 1) {
        const file = list[index];
        setImporting({ name: file.name, index: index + 1, total: list.length });
        if (SUBTITLE_RE.test(file.name || "")) {
          showToast(`${file.name}：${t("subtitleUseReference")}`, "error");
          continue;
        }
        try {
          const result = await api.uploadAsset(current.id, file);
          const latest = projectRef.current;
          if (!latest || result.project.revision >= latest.revision) {
            applyProject(result.project);
            setHistory((previous) => ({ ...previous, canUndo: true, canRedo: false }));
          }
          imported += 1;
        } catch (error) {
          showToast(`${file.name}：${error?.message || t("errorGeneric")}`, "error");
        }
      }
      if (imported > 0) showToast(`${t("toastImported")} · ${imported}`, "success");
    } finally {
      importingRef.current = false;
      setImporting(null);
    }
  }, [applyProject, showToast, t]);

  const openReference = useCallback(() => {
    returnFocusRef.current = document.activeElement;
    setReferenceOpen(true);
  }, []);
  const closeReference = useCallback(() => setReferenceOpen(false), []);
  const referenceUploadFallback = useCallback(() => {
    setReferenceOpen(false);
    setTimeout(() => fileInputRef.current?.click(), 0);
  }, []);
  const handleReferenced = useCallback((result) => {
    const latest = projectRef.current;
    if (result?.project && (!latest || result.project.revision >= latest.revision)) {
      applyProject(result.project);
      setHistory((previous) => ({ ...previous, canUndo: true, canRedo: false }));
    }
    setReferenceOpen(false);
    if (result?.asset?.kind === "subtitle" && !result.reused) {
      showToast(`${t("toastSubtitleAttached")} · ${result.cueCount ?? result.project?.subtitleSource?.cueCount ?? 0} ${t("subtitleCueUnit")}`, "success");
    } else {
      showToast(result?.reused ? t("referenceAlreadyLinked") : t("toastReferenced"), "success");
    }
  }, [applyProject, showToast, t]);

  const loadSubtitle = useCallback((asset) => enqueue(async () => {
    const current = projectRef.current;
    if (!current || !asset?.id) return null;
    setSaveState("saving");
    try {
      const result = await api.loadSubtitle(current.id, asset.id);
      if (!projectRef.current || result.project.revision >= projectRef.current.revision) {
        applyProject(result.project);
        setHistory(result.history ?? { canUndo: true, canRedo: false });
      }
      showToast(`${t("toastSubtitleReloaded")} · ${result.cueCount ?? 0} ${t("subtitleCueUnit")}`, "success");
      return result;
    } catch (error) {
      showToast(`${asset.name}：${error?.message || t("errorGeneric")}`, "error");
      return null;
    } finally {
      setSaveState("saved");
    }
  }), [enqueue, applyProject, showToast, t]);

  const openSubtitle = useCallback((asset) => {
    if (!asset?.id) return;
    returnFocusRef.current = document.activeElement;
    setSubtitleEditingId(asset.id);
  }, []);
  const closeSubtitle = useCallback(() => setSubtitleEditingId(null), []);
  const handleSubtitleSaved = useCallback((result) => {
    const latest = projectRef.current;
    if (result?.project && (!latest || result.project.revision >= latest.revision)) {
      applyProject(result.project);
      setHistory(result.history ?? { canUndo: true, canRedo: false });
    }
    showToast(`${t("toastSubtitleSaved")} · ${result?.cueCount ?? 0} ${t("subtitleCueUnit")}`, "success");
  }, [applyProject, showToast, t]);

  // Export is always an explicit action. Pending edits are flushed first so the snapshot is current.
  const openExport = useCallback(() => {
    returnFocusRef.current = document.activeElement;
    clearTimeout(toastTimer.current);
    setToast(null);
    setExportError("");
    setExportJob((job) => job || null);
    setExportOpen(true);
  }, []);
  const closeExport = useCallback(() => setExportOpen(false), []);

  const startExport = useCallback(async () => {
    setExportError("");
    setExportStarting(true);
    try {
      await saveChain.current.catch(() => {});
      const current = projectRef.current;
      if (!current) return;
      const job = await api.startExport(current.id, current.revision);
      setExportJob(job);
      showToast(t("toastExportStarted"), "success");
    } catch (error) {
      setExportError(error?.message || t("errorGeneric"));
    } finally {
      setExportStarting(false);
    }
  }, [showToast, t]);

  const cancelExport = useCallback(async (jobId) => {
    try {
      const job = await api.cancelJob(jobId);
      setExportJob((previous) => (previous?.id === job.id ? { ...previous, ...job } : previous));
    } catch (error) {
      showToast(error?.message || t("errorGeneric"), "error");
    }
  }, [showToast, t]);

  useEffect(() => {
    if (!exportJob?.id || !["queued", "rendering"].includes(exportJob.status)) return undefined;
    let cancelled = false;
    let timer;
    const jobId = exportJob.id;
    const poll = async () => {
      try {
        const job = await api.getJob(jobId);
        if (cancelled) return;
        setExportJob((previous) => (previous?.id === job.id ? job : previous));
        if (["queued", "rendering"].includes(job.status)) timer = setTimeout(poll, 350);
        else if (job.status === "completed") showToast(t("exportCompleted"), "success");
        else if (job.status === "failed") showToast(t("exportFailed"), "error");
      } catch (error) {
        if (!cancelled) timer = setTimeout(poll, 1200);
      }
    };
    timer = setTimeout(poll, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [exportJob?.id, exportJob?.status, showToast, t]);

  const switchProject = useCallback(async (id) => {
    if (!id || id === projectRef.current?.id) return;
    setPlaying(false);
    setPhase("loading");
    setExportOpen(false);
    try {
      const full = await api.getProject(id);
      applyLoaded(full);
      setPhase("ready");
    } catch (error) {
      setLoadError(error?.message || t("errorLoad"));
      setPhase("error");
    }
  }, [applyLoaded, t]);

  const newProject = useCallback(() => enqueue(async () => {
    try {
      const created = await api.createProject({
        name: `新剪辑 ${catalog.length + 1}`,
        ...(sessionId ? { sessionId } : {}),
        ...(workspacePath ? { workspacePath } : {}),
      });
      setPlaying(false);
      setExportOpen(false);
      applyLoaded(created);
      setPhase("ready");
      showToast(t("newProject"), "success");
    } catch (error) {
      showToast(error?.message || t("errorGeneric"), "error");
    }
  }), [enqueue, catalog.length, sessionId, workspacePath, applyLoaded, showToast, t]);

  // Keep shortcut handlers fresh without re-registering the window listener on every frame.
  const shortcuts = useRef({});
  shortcuts.current = { togglePlay, undo, redo, deleteSelected, duplicateSelected, seekBy, exportOpen, referenceOpen, selectedClipId };
  useEffect(() => {
    const onKey = (event) => {
      const current = shortcuts.current;
      if (current.exportOpen || current.referenceOpen) return;
      const target = event.target;
      const tag = (target?.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable;
      const interactive = typing || tag === "button" || tag === "a";
      const mod = event.ctrlKey || event.metaKey;
      if (event.code === "Space" && !interactive) {
        event.preventDefault();
        current.togglePlay();
      } else if ((event.key === "Delete" || event.key === "Backspace") && !interactive) {
        if (current.selectedClipId) { event.preventDefault(); current.deleteSelected(); }
      } else if (mod && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        if (event.shiftKey) current.redo(); else current.undo();
      } else if (mod && event.key.toLowerCase() === "y" && !typing) {
        event.preventDefault();
        current.redo();
      } else if (mod && event.key.toLowerCase() === "d" && !typing) {
        if (current.selectedClipId) { event.preventDefault(); current.duplicateSelected(); }
      } else if (event.key === "ArrowLeft" && !typing) {
        event.preventDefault();
        current.seekBy(-1000);
      } else if (event.key === "ArrowRight" && !typing) {
        event.preventDefault();
        current.seekBy(1000);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (phase === "loading") {
    return (
      <div className="cutflow-root cf-centered" data-testid="cutflow-loading">
        <BrandMark size={52} />
        <span className="cf-spinner cf-spinner-lg" />
        <h2>{t("loading")}</h2>
        <p>{t("loadingHint")}</p>
      </div>
    );
  }
  if (phase === "error" || !project) {
    return (
      <div className="cutflow-root cf-centered" role="alert">
        <div className="cf-error-orb"><Icon name="alert" size={28} /></div>
        <h2>{t("errorLoad")}</h2>
        <p>{loadError}</p>
        <button type="button" className="cf-btn cf-btn-primary" onClick={() => setLoadNonce((value) => value + 1)}><Icon name="refresh" size={16} />{t("retry")}</button>
      </div>
    );
  }

  const exportActive = exportJob && ["queued", "rendering"].includes(exportJob.status);
  const exportLabel = exportActive ? `${t("exporting")} ${exportJob.progress ?? 0}%` : t("export");
  const statusText = saveState === "saving" ? t("saving") : connection === "offline" ? t("offline") : t("saved");
  const subtitleEditingAsset = subtitleEditingId ? project.assets.find((asset) => asset.id === subtitleEditingId && asset.kind === "subtitle") : null;
  const blockingDialogOpen = exportOpen || referenceOpen || Boolean(subtitleEditingAsset);

  return (
    <div className="cutflow-root" data-testid="cutflow-app" data-project-id={project.id} data-revision={project.revision}>
      <header className="cf-header" inert={blockingDialogOpen ? true : undefined}>
        <div className="cf-brand">
          <BrandMark size={31} />
          <div className="cf-brand-text"><strong>{t("brand")}</strong><span>{t("product")}</span></div>
        </div>
        <span className="cf-header-divider" />
        <div className="cf-project-picker" title={t("switchProject")}>
          <Icon name="film" size={15} />
          <select value={project.id} onChange={(event) => switchProject(event.target.value)} aria-label={t("switchProject")}>
            {catalog.some((item) => item.id === project.id) ? null : <option value={project.id}>{project.name}</option>}
            {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <Icon name="chevron" size={14} />
        </div>
        <button type="button" className="cf-icon-btn cf-new-project" onClick={newProject} title={t("newProject")} aria-label={t("newProject")}><Icon name="plus" size={17} /></button>
        <div className="cf-header-story">
          <span className="cf-live-pill"><span className={`cf-dot ${connection === "live" ? "cf-dot-live" : "cf-dot-warn"}`} />{t("livePreview")}</span>
          <span className="cf-render-free"><Icon name="sparkles" size={14} />{t("editNoRender")}</span>
          <span className="cf-ai-status"><Icon name="sparkles" size={13} />{t("aiConnected")}</span>
        </div>
        <div className="cf-header-actions">
          <span className={`cf-save-state${saveState === "saving" ? " is-saving" : ""}${connection === "offline" ? " is-offline" : ""}`} title={connection === "offline" ? t("connectionLost") : undefined}>
            {saveState === "saving" ? <span className="cf-spinner cf-spinner-xs" /> : <Icon name={connection === "offline" ? "alert" : "check"} size={14} />}
            {statusText}
          </span>
          <span className="cf-header-divider cf-header-divider-sm" />
          <button type="button" className="cf-icon-btn" onClick={undo} disabled={saveState === "saving"} title={t("undo")} aria-label={t("undo")} data-testid="undo-button"><Icon name="undo" size={17} /></button>
          <button type="button" className="cf-icon-btn" onClick={redo} disabled={saveState === "saving" || !history.canRedo} title={t("redo")} aria-label={t("redo")} data-testid="redo-button"><Icon name="redo" size={17} /></button>
          <button type="button" className={`cf-btn cf-btn-primary cf-export-btn${exportActive ? " is-running" : ""}`} onClick={openExport} data-testid="open-export">
            {exportActive ? <span className="cf-spinner cf-spinner-sm" /> : <Icon name="download" size={16} />}
            <span>{exportLabel}</span>
          </button>
        </div>
      </header>
      <div className="cf-workspace" inert={blockingDialogOpen ? true : undefined}>
        <Library project={project} importing={importing} onImport={importFiles} onOpenReference={openReference} onAdd={addAsset} onLoadSubtitle={loadSubtitle} onOpenSubtitle={openSubtitle} t={t} inputRef={fileInputRef} activities={activities} />
        <main className="cf-center">
          <section className="cf-monitor">
            <div className="cf-monitor-bar">
              <span className="cf-monitor-title"><span className="cf-monitor-rec" /><Icon name="play" size={12} />{t("monitor")}</span>
              <span className="cf-monitor-meta">{project.canvas.width} × {project.canvas.height} <i /> {project.canvas.fps} fps <i /> r{project.revision}</span>
            </div>
            <Stage project={project} timeMs={timeMs} playing={playing} seekVersion={seekVersion} t={t} onTogglePlay={togglePlay} onEmptyImport={openReference} onEmptyCaption={() => addText("caption")} />
            <div className="cf-transport">
              <div className="cf-transport-left">
                <button type="button" className="cf-icon-btn cf-icon-btn-sm" onClick={() => seek(0, true)} title={t("toStart")} aria-label={t("toStart")}><Icon name="skipBack" size={16} /></button>
                <button type="button" className="cf-icon-btn cf-icon-btn-sm" onClick={() => seekBy(-1000)} title={t("previousFrame")} aria-label={t("previousFrame")}><Icon name="chevronLeft" size={16} /></button>
              </div>
              <button type="button" className="cf-play-btn" onClick={togglePlay} title={playing ? t("pause") : t("play")} aria-label={playing ? t("pause") : t("play")} data-testid="play-button"><Icon name={playing ? "pause" : "play"} size={20} /></button>
              <div className="cf-transport-center">
                <div className="cf-timecode"><span className="cf-time-now" data-testid="timecode">{formatClock(timeMs)}</span><span className="cf-time-slash">/</span><span className="cf-time-total">{formatClock(duration)}</span></div>
                <div className="cf-transport-caption">{playing ? t("livePreview") : t("previewIdle")}</div>
              </div>
              <div className="cf-transport-right">
                <button type="button" className="cf-icon-btn cf-icon-btn-sm" onClick={() => seekBy(1000)} title={t("nextFrame")} aria-label={t("nextFrame")}><Icon name="chevronRight" size={16} /></button>
                <span className="cf-zero-render" title={t("renderRuleBody")}><span className="cf-zero-render-num">0</span><span>{t("renderCount")}</span></span>
              </div>
            </div>
          </section>
          <Timeline
            project={project} timeMs={timeMs} selectedClipId={selectedClipId}
            onSelect={setSelectedClipId} onSeek={seek} onPatch={patchClip}
            onSplit={splitSelected} onDuplicate={duplicateSelected} onDelete={deleteSelected}
            onAddTitle={() => addText("title")} onAddCaption={() => addText("caption")} t={t} aiTouches={aiTouches}
          />
        </main>
        <Inspector project={project} clip={selectedClip} onPatch={patchClip} onCanvas={setCanvas} onRename={renameProject} t={t} aiTouched={Boolean(selectedClip && aiTouches[selectedClip.id] !== undefined)} onCopyAiPrompt={copyAiPrompt} />
      </div>
      <ReferenceDialog
        open={referenceOpen} project={project} workspacePath={workspacePath} t={t}
        onClose={closeReference} onReferenced={handleReferenced} onUploadFallback={referenceUploadFallback}
      />
      <SubtitleEditorDialog
        open={Boolean(subtitleEditingAsset)} projectId={project.id} asset={subtitleEditingAsset} t={t}
        onClose={closeSubtitle} onSaved={handleSubtitleSaved}
      />
      <ExportDialog
        open={exportOpen} job={exportJob} starting={exportStarting} error={exportError} project={project} t={t}
        onStart={startExport} onCancel={cancelExport} onClose={closeExport} returnFocusRef={returnFocusRef}
      />
      {toast ? (
        <div key={toast.id} className={`cf-toast cf-toast-${toast.tone}`} role="status" data-testid="toast">
          <Icon name={toast.tone === "error" ? "alert" : toast.tone === "success" ? "check" : toast.tone === "ai" ? "sparkles" : "info"} size={16} />
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}
