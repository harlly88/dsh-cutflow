/** Stable, user-presentable failures raised by Cutflow's host engine. */
export class CutflowError extends Error {
  constructor(message, { code = "CUTFLOW_ERROR", status = 400, details } = {}) {
    super(message);
    this.name = "CutflowError";
    this.code = code;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

export function fail(message, options) {
  throw new CutflowError(message, options);
}
