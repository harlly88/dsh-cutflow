const ROOT = "/cutflow";

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson(path, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${ROOT}${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("无法连接 Cutflow 本地服务，请确认插件仍在运行。", { code: "NETWORK" });
  }
  const text = await response.text();
  let value;
  try {
    value = text ? JSON.parse(text) : null;
  } catch {
    value = null;
  }
  if (!response.ok) {
    throw new ApiError(value?.error || `请求失败（HTTP ${response.status}）`, {
      status: response.status, code: value?.code, details: value?.details,
    });
  }
  return value;
}

export const api = {
  listProjects(sessionId, signal) {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    return requestJson(`/api/projects${query}`, { signal });
  },
  createProject(input, signal) {
    return requestJson("/api/projects", { method: "POST", body: input, signal });
  },
  getProject(projectId, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}`, { signal });
  },
  edit(projectId, { expectedRevision, operations, requestId, dryRun }, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/edit`, {
      method: "POST",
      body: { expectedRevision, operations, requestId, ...(dryRun ? { dryRun: true } : {}) },
      signal,
    });
  },
  async undo(projectId, expectedRevision, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/undo`, { method: "POST", body: { expectedRevision }, signal });
  },
  async redo(projectId, expectedRevision, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/redo`, { method: "POST", body: { expectedRevision }, signal });
  },
  async uploadAsset(projectId, file, signal) {
    const name = encodeURIComponent(file.name || "upload");
    let response;
    try {
      response = await fetch(`${ROOT}/api/projects/${encodeURIComponent(projectId)}/assets?name=${name}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
        signal,
      });
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      throw new ApiError("上传中断：无法连接 Cutflow 本地服务。", { code: "NETWORK" });
    }
    const value = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(value?.error || `导入失败（HTTP ${response.status}）`, { status: response.status, code: value?.code, details: value?.details });
    return value;
  },
  referenceAsset(projectId, filePath, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/assets/reference`, {
      method: "POST", body: { path: filePath }, signal,
    });
  },
  loadSubtitle(projectId, assetId, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/subtitle/load`, {
      method: "POST", body: {}, signal,
    });
  },
  getSubtitle(projectId, assetId, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/subtitle`, { signal });
  },
  saveSubtitle(projectId, assetId, { text, baseHash }, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/subtitle`, {
      method: "PUT", body: { text, baseHash }, signal,
    });
  },
  listDirectory(dirPath, signal) {
    return requestJson(`/api/fs/list?path=${encodeURIComponent(dirPath || "")}`, { signal });
  },
  getActivity(projectId, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/activity`, { signal });
  },
  async startExport(projectId, expectedRevision) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/render`, { method: "POST", body: { expectedRevision } });
  },
  getJob(jobId) {
    return requestJson(`/api/jobs/${encodeURIComponent(jobId)}`);
  },
  cancelJob(jobId) {
    return requestJson(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST", body: {} });
  },
  listJobs(projectId, signal) {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/jobs`, { signal });
  },
};

export function eventsUrl(projectId) {
  return `${ROOT}/api/projects/${encodeURIComponent(projectId)}/events`;
}
