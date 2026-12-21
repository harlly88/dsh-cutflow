import React from "react";
import { createRoot } from "react-dom/client";
import { CutflowApp } from "./App.jsx";
import { en, interpolate, zh } from "./i18n.js";
import { styles } from "./styles.js";

const style = document.createElement("style");
style.dataset.cutflowDev = "";
style.textContent = styles;
document.head.append(style);

const params = new URLSearchParams(window.location.search);
if (params.get("theme") === "light") {
  const tokens = {
    "--dsw-alias-bg-base": "#f3f5f9",
    "--dsw-alias-bg-layer-1": "#ffffff",
    "--dsw-alias-bg-layer-2": "#edf1f7",
    "--dsw-alias-bg-overlay": "#ffffff",
    "--dsw-alias-border-l1": "#d9e0eb",
    "--dsw-alias-border-l2": "#bdc8d9",
    "--dsw-alias-label-primary": "#172235",
    "--dsw-alias-label-secondary": "#5d6e85",
    "--dsw-alias-brand-primary": "#1268e8",
    "--dsw-alias-state-success-primary": "#0a9b74",
    "--dsw-alias-state-error-primary": "#d14352",
    "--dsw-alias-state-warn-primary": "#b87712",
  };
  for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value);
  document.body.style.background = "#f3f5f9";
}
const dict = params.get("lang") === "en" ? en : zh;
const t = (key, vars) => interpolate(dict[key] ?? en[key] ?? key, vars);
const sessionId = params.get("session") || "cutflow-dev-session";
const workspacePath = params.get("workspace") || undefined;
createRoot(document.getElementById("root")).render(
  <CutflowApp sessionId={sessionId} workspacePath={workspacePath} sessionTitle={undefined} t={t} />,
);
