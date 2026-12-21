import React from "react";
import { CutflowApp } from "./App.jsx";
import { NS, en, zh } from "./i18n.js";
import { styles } from "./styles.js";

export const inject = ["slots", "locale"];

class ViewBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="cutflow-root cf-centered" role="alert">
          <strong>Cutflow 界面遇到了问题</strong>
          <p>{String(this.state.error?.message || this.state.error)}</p>
          <button type="button" className="cf-btn cf-btn-primary" onClick={() => window.location.reload()}>重新加载</button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Uses only the two snapshot selectors documented for conversation views.
 * All editing state comes from Cutflow's own local API, so a missing optional
 * field can never stop the rest of the workspace from rendering.
 */
function SessionView(props) {
  const sessionId = String(props.sessionId ?? "");
  let workspacePath;
  let sessionTitle;
  try {
    const workspace = props.useWorkspaces((snapshot) => snapshot.items.find((item) => item.sessionIds?.includes(sessionId)));
    workspacePath = workspace?.path;
  } catch { /* workspace metadata is optional */ }
  try {
    const session = props.useSessions((snapshot) => snapshot.byId?.[sessionId]);
    sessionTitle = session?.displayTitle || session?.title || undefined;
  } catch { /* title is optional */ }
  return <CutflowApp sessionId={sessionId} workspacePath={workspacePath} sessionTitle={sessionTitle} t={props.__cutflowT} />;
}

export function CutflowView(props) {
  return <ViewBoundary><SessionView {...props} /></ViewBoundary>;
}

export function apply(ctx) {
  const slots = ctx.get("slots");
  const locale = ctx.get("locale");
  if (!slots || !locale) return;
  ctx.effect(() => locale.register(NS, { zh, en }), "cutflow: locale dictionaries");
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.dshCutflow = "";
    style.textContent = styles;
    document.head.append(style);
    return () => style.remove();
  }, "cutflow: scoped theme-aware styles");
  const t = locale.bind(NS);
  const View = (props) => <CutflowView {...props} __cutflowT={t} />;
  slots.inject("conversation.view", () => slots.register({
    name: "conversation.view",
    id: "cutflow",
    order: 30,
    locale: NS,
    label: () => t("tab"),
  }, View));
}
