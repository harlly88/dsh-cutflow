export const styles = `
.cutflow-root {
  --cf-bg: var(--dsw-alias-bg-base, #0d1117);
  --cf-surface: var(--dsw-alias-bg-layer-1, #151b24);
  --cf-surface2: var(--dsw-alias-bg-layer-2, #1d2633);
  --cf-overlay: var(--dsw-alias-bg-overlay, #222d3d);
  --cf-border: var(--dsw-alias-border-l1, #283548);
  --cf-border2: var(--dsw-alias-border-l2, #3a4b64);
  --cf-text: var(--dsw-alias-label-primary, #edf3fb);
  --cf-muted: var(--dsw-alias-label-secondary, #93a3b8);
  --cf-accent: var(--dsw-alias-brand-primary, #3288ff);
  --cf-primary-bg: #1763d6;
  --cf-success: var(--dsw-alias-state-success-primary, #2bc89c);
  --cf-danger: var(--dsw-alias-state-error-primary, #f16d78);
  --cf-warning: var(--dsw-alias-state-warn-primary, #efb24d);
  --cf-teal: #18b8a8;
  --cf-amber: #e89b32;
  --cf-rose: #e56d96;
  --cf-green: #2db887;
  --cf-mono: "Cascadia Code", "JetBrains Mono", Consolas, monospace;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 720px;
  min-width: 0;
  overflow: hidden;
  isolation: isolate;
  background: var(--cf-bg);
  color: var(--cf-text);
  border-radius: 12px;
  font-family: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  font-size: 13px;
  line-height: 1.4;
  -webkit-font-smoothing: antialiased;
  color-scheme: light dark;
  scrollbar-width: thin;
  scrollbar-color: var(--cf-border2) transparent;
}
.cutflow-root *, .cutflow-root *::before, .cutflow-root *::after { box-sizing: border-box; }
.cutflow-root button, .cutflow-root input, .cutflow-root select, .cutflow-root textarea { font: inherit; }
.cutflow-root button { -webkit-tap-highlight-color: transparent; }
.cutflow-root button:focus-visible, .cutflow-root select:focus-visible, .cutflow-root a:focus-visible, .cutflow-root [tabindex]:focus-visible { outline: 2px solid var(--cf-accent); outline-offset: 2px; }
.cutflow-root ::-webkit-scrollbar { width: 9px; height: 9px; }
.cutflow-root ::-webkit-scrollbar-track { background: transparent; }
.cutflow-root ::-webkit-scrollbar-thumb { background: var(--cf-border2); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box; }
.cutflow-root ::-webkit-scrollbar-thumb:hover { background: var(--cf-muted); border: 2px solid transparent; background-clip: padding-box; }
.cf-icon { display: block; flex: none; }
.cf-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex: none; background: var(--cf-muted); }
.cf-dot-success { background: var(--cf-success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--cf-success) 15%, transparent); }
.cf-dot-live { background: var(--cf-success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--cf-success) 16%, transparent); animation: cf-breathe 2.4s ease-in-out infinite; }
.cf-dot-warn { background: var(--cf-warning); box-shadow: 0 0 0 3px color-mix(in srgb, var(--cf-warning) 16%, transparent); }

/* Header */
.cf-header { height: 52px; flex: none; display: flex; align-items: center; gap: 8px; padding: 0 13px; background: var(--cf-surface); border-bottom: 1px solid var(--cf-border); position: relative; z-index: 20; }
.cf-brand { display: flex; align-items: center; gap: 9px; flex: none; }
.cf-brandmark { display: block; flex: none; filter: drop-shadow(0 3px 7px color-mix(in srgb, var(--cf-accent) 24%, transparent)); }
.cf-brand-text { display: flex; flex-direction: column; line-height: 1.15; }
.cf-brand-text strong { font-size: 15px; font-weight: 720; letter-spacing: -.01em; }
.cf-brand-text span { font-size: 10.4px; color: var(--cf-muted); letter-spacing: .04em; margin-top: 2px; }
.cf-header-divider { width: 1px; height: 22px; background: var(--cf-border); margin: 0 5px; flex: none; }
.cf-header-divider-sm { margin: 0 2px; height: 18px; }
.cf-project-picker { height: 32px; display: flex; align-items: center; gap: 1px; padding: 0 6px 0 9px; border: 1px solid var(--cf-border); border-radius: 8px; background: var(--cf-bg); color: var(--cf-muted); transition: border-color .15s, box-shadow .15s; min-width: 0; }
.cf-project-picker:focus-within { border-color: var(--cf-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 16%, transparent); }
.cf-project-picker select { appearance: none; -webkit-appearance: none; background: transparent; border: 0; outline: 0; color: var(--cf-text); font-size: 12.3px; font-weight: 600; height: 100%; max-width: 174px; min-width: 54px; padding: 0 2px 0 3px; cursor: pointer; text-overflow: ellipsis; }
.cf-project-picker select option { background: var(--cf-surface); color: var(--cf-text); }
.cf-new-project { width: 30px !important; height: 30px !important; flex: none; }
.cf-header-story { display: flex; align-items: center; gap: 8px; margin-left: 12px; flex: none; }
.cf-live-pill { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--cf-success) 23%, var(--cf-border)); background: color-mix(in srgb, var(--cf-success) 7%, transparent); font-size: 11.2px; font-weight: 600; color: var(--cf-text); white-space: nowrap; }
.cf-render-free { display: inline-flex; align-items: center; gap: 5px; color: var(--cf-muted); font-size: 11.3px; white-space: nowrap; }
.cf-render-free .cf-icon { color: var(--cf-amber); }
.cf-ai-status { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--cf-accent) 24%, var(--cf-border)); background: color-mix(in srgb, var(--cf-accent) 7%, transparent); color: var(--cf-text); font-size: 11px; font-weight: 600; white-space: nowrap; }
.cf-ai-status .cf-icon { color: var(--cf-accent); }
.cf-header-actions { margin-left: auto; display: flex; align-items: center; gap: 4px; flex: none; }
.cf-save-state { display: inline-flex; align-items: center; gap: 5px; color: var(--cf-muted); font-size: 11.2px; padding: 0 5px 0 2px; white-space: nowrap; }
.cf-save-state .cf-icon { color: var(--cf-success); }
.cf-save-state.is-offline .cf-icon { color: var(--cf-warning); }
.cf-export-btn { margin-left: 6px; height: 34px; padding: 0 13px; border-radius: 9px; box-shadow: 0 5px 16px color-mix(in srgb, var(--cf-accent) 27%, transparent); }
.cf-export-btn.is-running { background: color-mix(in srgb, var(--cf-accent) 14%, var(--cf-surface2)); color: var(--cf-text); border-color: color-mix(in srgb, var(--cf-accent) 35%, var(--cf-border)); box-shadow: none; }

/* Shared controls */
.cf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid transparent; background: var(--cf-surface2); color: var(--cf-text); font-size: 12.3px; font-weight: 650; white-space: nowrap; cursor: pointer; text-decoration: none; transition: background .14s, border-color .14s, color .14s, filter .14s, transform .1s; user-select: none; }
.cutflow-root .cf-btn:active:not(:disabled) { transform: translateY(1px); }
.cutflow-root .cf-btn:disabled, .cutflow-root .cf-icon-btn:disabled, .cutflow-root .cf-tool-btn:disabled { opacity: .42; cursor: not-allowed; }
.cf-btn-primary { background: linear-gradient(135deg, #1d72e8, var(--cf-primary-bg)); color: #fff; }
.cf-btn-primary:hover:not(:disabled) { filter: brightness(1.09); }
.cf-btn-ghost { background: transparent; border-color: var(--cf-border); }
.cf-btn-ghost:hover:not(:disabled) { background: var(--cf-surface2); border-color: var(--cf-border2); }
.cf-btn-danger-ghost { background: transparent; border-color: color-mix(in srgb, var(--cf-danger) 34%, var(--cf-border)); color: var(--cf-danger); }
.cf-btn-danger-ghost:hover { background: color-mix(in srgb, var(--cf-danger) 10%, transparent); border-color: var(--cf-danger); }
.cf-btn-sm { height: 29px; padding: 0 9px; font-size: 11.3px; border-radius: 7px; }
.cf-btn-lg { height: 40px; padding: 0 17px; font-size: 13px; border-radius: 10px; }
.cf-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex: none; padding: 0; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--cf-muted); cursor: pointer; transition: background .13s, color .13s, border-color .13s; }
.cf-icon-btn:hover:not(:disabled) { background: var(--cf-surface2); color: var(--cf-text); }
.cf-icon-btn-sm { width: 28px; height: 28px; border-radius: 7px; }
.cf-spinner { display: inline-block; width: 18px; height: 18px; flex: none; border: 2px solid color-mix(in srgb, var(--cf-text) 20%, transparent); border-top-color: var(--cf-accent); border-radius: 50%; animation: cf-spin .8s linear infinite; }
.cf-spinner-xs { width: 12px; height: 12px; border-width: 1.5px; }
.cf-spinner-sm { width: 14px; height: 14px; border-width: 1.8px; }
.cf-spinner-lg { width: 26px; height: 26px; border-width: 2.6px; }
.cf-btn-primary .cf-spinner { border-color: rgba(255,255,255,.3); border-top-color: #fff; }

/* Three-column workspace */
.cf-workspace { flex: 1; min-height: 0; min-width: 0; display: grid; grid-template-columns: 232px minmax(0, 1fr) 292px; overflow: hidden; }
.cf-panel-head { height: 47px; flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 11px; }
.cf-panel-title { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; letter-spacing: .01em; min-width: 0; white-space: nowrap; }
.cf-count-pill { min-width: 19px; height: 18px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--cf-surface2); border: 1px solid var(--cf-border); color: var(--cf-muted); font-size: 10.4px; font-weight: 650; }

/* Media library */
.cf-library { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--cf-surface); border-right: 1px solid var(--cf-border); position: relative; }
.cf-library.is-dragover { box-shadow: inset 0 0 0 2px var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 6%, var(--cf-surface)); }
.cf-library-sub { height: 20px; flex: none; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; gap: 4px; color: var(--cf-muted); font-size: 10.4px; letter-spacing: .01em; white-space: nowrap; }
.cf-local-mark { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; }
.cf-local-mark .cf-dot { width: 5px; height: 5px; box-shadow: none; }
.cf-library-list { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 9px 10px; display: flex; flex-direction: column; gap: 7px; }
.cf-asset-card { display: flex; gap: 9px; padding: 7px; border: 1px solid var(--cf-border); border-radius: 10px; background: color-mix(in srgb, var(--cf-surface2) 54%, var(--cf-surface)); transition: border-color .15s, background .15s, box-shadow .15s; min-width: 0; }
.cf-asset-card:hover { border-color: var(--cf-border2); background: var(--cf-surface2); box-shadow: 0 4px 14px rgba(0,0,0,.11); }
.cf-asset-thumb { width: 82px; height: 58px; flex: none; border-radius: 7px; position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #17283d, #203654); color: rgba(255,255,255,.72); border: 1px solid rgba(255,255,255,.07); }
.cf-asset-thumb-image { background: linear-gradient(135deg, #163f3c, #1a5750); }
.cf-asset-thumb-audio { background: linear-gradient(135deg, #173d35, #1a594b); }
.cf-asset-thumb-subtitle { background: linear-gradient(135deg, #2d214d, #47326f); color: #f4eaff; }
.cf-asset-thumb-icon { position: absolute; display: flex; opacity: .8; }
.cf-asset-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; display: block; }
.cf-asset-kind-tag { position: absolute; left: 4px; bottom: 4px; z-index: 3; padding: 1px 4px; border-radius: 4px; background: rgba(4,10,18,.72); color: #e8f2fc; font-size: 8.8px; font-weight: 600; line-height: 1.45; backdrop-filter: blur(3px); }
.cf-asset-play { position: absolute; right: 4px; bottom: 4px; z-index: 3; width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(4,10,18,.72); color: #fff; padding-left: 1px; backdrop-filter: blur(3px); }
.cf-asset-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; justify-content: center; }
.cf-asset-name { font-size: 12.4px; font-weight: 650; color: var(--cf-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.45; }
.cf-asset-meta { display: flex; align-items: center; gap: 5px; font-size: 10.7px; color: var(--cf-muted); white-space: nowrap; line-height: 1.4; }
.cf-asset-used { color: var(--cf-accent); font-weight: 650; }
.cf-asset-linked { display: inline-flex; align-items: center; gap: 2px; color: var(--cf-teal); font-size: 9.4px; font-weight: 650; }
.cf-asset-synced { display: inline-flex; align-items: center; gap: 2px; color: #f5c84b; font-size: 9.4px; font-weight: 650; }
.cf-asset-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
.cf-chip-btn { display: inline-flex; align-items: center; gap: 3px; height: 24px; padding: 0 7px; border-radius: 5px; border: 1px solid var(--cf-border2); background: var(--cf-surface); color: var(--cf-muted); font-size: 10.7px; font-weight: 600; white-space: nowrap; cursor: pointer; transition: color .13s, border-color .13s, background .13s; }
.cf-chip-btn:hover { color: var(--cf-text); border-color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 8%, var(--cf-surface)); }
.cf-chip-primary { color: color-mix(in srgb, var(--cf-accent) 78%, var(--cf-text)); border-color: color-mix(in srgb, var(--cf-accent) 33%, var(--cf-border)); background: color-mix(in srgb, var(--cf-accent) 9%, var(--cf-surface)); }
.cf-library-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; padding: 28px 10px 18px; }
.cf-empty-reel { width: 54px; height: 54px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 10%, var(--cf-surface2)); border: 1px dashed color-mix(in srgb, var(--cf-accent) 42%, var(--cf-border)); margin-bottom: 4px; }
.cf-library-empty strong { font-size: 12.3px; font-weight: 650; }
.cf-library-empty p { margin: 0 0 5px; color: var(--cf-muted); font-size: 11.5px; line-height: 1.65; max-width: 184px; }
.cf-uploading { display: flex; align-items: center; gap: 8px; margin: 2px 9px 7px; padding: 8px 9px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--cf-accent) 28%, var(--cf-border)); background: color-mix(in srgb, var(--cf-accent) 9%, var(--cf-surface2)); flex: none; }
.cf-uploading div { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.cf-uploading strong { font-size: 11px; }
.cf-uploading div span { font-size: 9.8px; color: var(--cf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cf-uploading em { font-style: normal; font-size: 10px; color: var(--cf-muted); }
.cf-ai-tip { flex: none; margin: 5px 9px 10px; padding: 10px 10px 9px; border-radius: 11px; background: linear-gradient(150deg, color-mix(in srgb, var(--cf-accent) 11%, var(--cf-surface2)), color-mix(in srgb, var(--cf-teal) 6%, var(--cf-surface2))); border: 1px solid color-mix(in srgb, var(--cf-accent) 22%, var(--cf-border)); }
.cf-ai-tip-head { display: flex; align-items: center; gap: 6px; font-size: 11.3px; }
.cf-ai-tip-head strong { font-weight: 680; }
.cf-ai-orb { width: 23px; height: 23px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; color: #fff; background: linear-gradient(135deg, #1cb9a9, #337df4); box-shadow: 0 3px 9px rgba(25,126,224,.24); flex: none; }
.cf-ai-badge { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: 9px; letter-spacing: .045em; padding: 1px 5px; border-radius: 4px; color: color-mix(in srgb, var(--cf-accent) 80%, var(--cf-text)); background: color-mix(in srgb, var(--cf-accent) 13%, transparent); font-weight: 700; }
.cf-ai-badge .cf-dot { width: 5px; height: 5px; box-shadow: none; }
.cf-ai-tip p { margin: 7px 0 8px; color: var(--cf-muted); font-size: 11.2px; line-height: 1.67; }
.cf-ai-feed { display: flex; flex-direction: column; gap: 7px; margin: 8px 0 9px; }
.cf-ai-activity-item { display: flex; align-items: flex-start; gap: 7px; padding: 7px 8px; border-radius: 8px; background: color-mix(in srgb, var(--cf-surface) 68%, transparent); border: 1px solid color-mix(in srgb, var(--cf-accent) 16%, var(--cf-border)); }
.cf-ai-activity-icon { width: 21px; height: 21px; flex: none; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 12%, transparent); }
.cf-ai-activity-item div { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cf-ai-activity-item strong { font-size: 11px; font-weight: 600; color: var(--cf-text); line-height: 1.5; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.cf-ai-activity-item div span { font-size: 10px; color: var(--cf-muted); line-height: 1.4; }
.cf-ai-monitor { flex: none; margin: 3px 9px 6px; padding: 9px 9px 8px; border-radius: 11px; background: linear-gradient(150deg, color-mix(in srgb, var(--cf-accent) 10%, var(--cf-surface2)), color-mix(in srgb, var(--cf-teal) 5%, var(--cf-surface2))); border: 1px solid color-mix(in srgb, var(--cf-accent) 22%, var(--cf-border)); max-height: 246px; display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.cf-ai-monitor.is-active { border-color: color-mix(in srgb, var(--cf-accent) 46%, var(--cf-border)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 8%, transparent), inset 0 1px 0 rgba(255,255,255,.035); }
.cf-ai-monitor-heading { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; gap: 1px; }
.cf-ai-monitor-heading strong { font-size: 11.4px; font-weight: 700; white-space: nowrap; }
.cf-ai-monitor-heading span { font-size: 9.2px; color: var(--cf-muted); white-space: nowrap; }
.cf-ai-badge.is-active { color: var(--cf-success); background: color-mix(in srgb, var(--cf-success) 12%, transparent); }
.cf-ai-running-list { flex: none; display: flex; flex-direction: column; gap: 5px; margin-top: 7px; }
.cf-ai-running { display: flex; align-items: flex-start; gap: 6px; padding: 6px 7px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--cf-accent) 32%, var(--cf-border)); background: color-mix(in srgb, var(--cf-accent) 10%, var(--cf-surface)); }
.cf-ai-running > div { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.cf-ai-running strong { font-size: 10.7px; line-height: 1.45; font-weight: 650; color: var(--cf-text); }
.cf-ai-running div > span { font-size: 9.6px; color: var(--cf-muted); line-height: 1.45; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.cf-ai-running em { flex: none; font-style: normal; font-family: var(--cf-mono); color: var(--cf-accent); font-size: 9.4px; margin-top: 1px; }
.cf-ai-mini-progress { height: 3px; border-radius: 999px; background: var(--cf-surface2); overflow: hidden; margin-top: 4px; }
.cf-ai-mini-progress > div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #1cb8a8, var(--cf-accent)); transition: width .25s ease; }
.cf-ai-monitor .cf-ai-feed { flex: 1; min-height: 0; max-height: 108px; overflow-y: auto; margin: 7px 0 4px; padding-right: 2px; gap: 5px; }
.cf-ai-monitor .cf-ai-activity-item { padding: 6px 7px; align-items: flex-start; gap: 6px; }
.cf-ai-activity-item > div { flex: 1; }
.cf-ai-activity-item strong { font-size: 10.6px; line-height: 1.45; }
.cf-ai-activity-item p { margin: 0; color: var(--cf-muted); font-size: 9.6px; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.cf-ai-activity-item.is-failed .cf-ai-activity-icon { color: var(--cf-danger); background: color-mix(in srgb, var(--cf-danger) 11%, transparent); }
.cf-ai-activity-item.is-failed strong { color: var(--cf-danger); }
.cf-ai-activity-item.is-cancelled .cf-ai-activity-icon { color: var(--cf-muted); background: var(--cf-surface2); }
.cf-ai-activity-item.is-completed .cf-ai-activity-icon { color: var(--cf-success); background: color-mix(in srgb, var(--cf-success) 11%, transparent); }
.cf-ai-idle { margin: 7px 0 4px; }
.cf-ai-idle strong { display: block; font-size: 10.7px; font-weight: 650; color: var(--cf-text); }
.cf-ai-idle p { margin: 3px 0 0; font-size: 10px; line-height: 1.6; color: var(--cf-muted); }
.cf-ai-conversation-hint { margin: 5px 0 7px; padding-top: 6px; border-top: 1px solid color-mix(in srgb, var(--cf-border) 70%, transparent); display: flex; align-items: flex-start; gap: 4px; color: var(--cf-muted); font-size: 9.4px; line-height: 1.5; }
.cf-ai-conversation-hint .cf-icon { flex: none; margin-top: 1px; color: var(--cf-accent); opacity: .85; }
.cf-project-id { display: flex; align-items: center; gap: 4px; min-width: 0; color: var(--cf-muted); font-size: 10px; }
.cf-project-id .cf-icon { color: var(--cf-accent); opacity: .8; }
.cf-project-id code { font-family: var(--cf-mono); font-size: 9.8px; color: var(--cf-text); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 4px; padding: 1px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

/* Monitor */
.cf-center { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--cf-bg); overflow: hidden; }
.cf-monitor { flex: 1; min-height: 180px; display: flex; flex-direction: column; min-width: 0; position: relative; }
.cf-monitor-bar { height: 31px; flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 13px; color: var(--cf-muted); font-size: 10.2px; background: color-mix(in srgb, var(--cf-surface) 68%, var(--cf-bg)); border-bottom: 1px solid color-mix(in srgb, var(--cf-border) 65%, transparent); }
.cf-monitor-title { display: inline-flex; align-items: center; gap: 5px; font-weight: 650; letter-spacing: .035em; white-space: nowrap; }
.cf-monitor-title .cf-icon { color: var(--cf-accent); }
.cf-monitor-rec { width: 5px; height: 5px; border-radius: 50%; background: var(--cf-success); margin-right: 2px; }
.cf-monitor-meta { display: inline-flex; align-items: center; gap: 5px; font-family: var(--cf-mono); font-size: 9.5px; white-space: nowrap; letter-spacing: -.01em; }
.cf-monitor-meta i { width: 2px; height: 2px; border-radius: 50%; background: var(--cf-muted); opacity: .65; display: inline-block; }
.cf-monitor-area { flex: 1; min-height: 0; display: flex; position: relative; background: #090d13; overflow: hidden; }
.cf-stage-fit { flex: 1; min-width: 0; min-height: 0; position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: pointer; background: radial-gradient(ellipse at 50% 42%, #182333 0%, #0c121b 68%, #080c12 100%); }
.cf-stage-fit.is-empty { cursor: default; }
.cf-stage-frame { position: relative; flex: none; overflow: hidden; border-radius: 7px; background: #000; box-shadow: 0 18px 48px rgba(0,0,0,.48), 0 0 0 1px rgba(255,255,255,.085); }
.cf-stage { position: absolute; left: 0; top: 0; transform-origin: top left; overflow: hidden; }
.cf-visual-layer { line-height: 0; }
.cf-media { display: block; width: 100%; height: 100%; object-fit: contain; user-select: none; pointer-events: none; background: transparent; }
.cf-media-fallback { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; background: rgba(8,13,21,.86); color: #dbe7f5; font-size: 28px; line-height: 1.4; text-align: center; padding: 24px; }
.cf-missing-layer { display: flex; align-items: center; justify-content: center; gap: 12px; background: rgba(86,22,32,.82); color: #ffe4e7; font-size: 28px; }
.cf-stage-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; pointer-events: none; color: #edf5ff; text-align: center; padding: 20px; background: radial-gradient(ellipse at 50% 45%, rgba(51,125,244,.09), transparent 60%); }
.cf-empty-orbit { width: 62px; height: 62px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: linear-gradient(145deg, rgba(35,192,176,.22), rgba(51,125,244,.22)); border: 1px solid rgba(125,204,255,.24); color: #c7e8ff; margin-bottom: 8px; padding-left: 4px; box-shadow: 0 0 0 9px rgba(72,155,255,.045), 0 12px 34px rgba(0,0,0,.3); }
.cf-stage-empty strong { font-size: 15px; font-weight: 650; letter-spacing: .01em; text-shadow: 0 2px 12px rgba(0,0,0,.4); }
.cf-stage-empty > span { font-size: 12px; color: rgba(215,229,244,.7); line-height: 1.6; max-width: 320px; }
.cf-empty-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 12px; pointer-events: auto; }
.cf-empty-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 9px; font-size: 12px; font-weight: 650; white-space: nowrap; cursor: pointer; transition: filter .14s, background .14s, border-color .14s; }
.cf-empty-import { color: #fff; border: 1px solid rgba(255,255,255,.13); background: linear-gradient(135deg, #1d72e8, var(--cf-primary-bg)); box-shadow: 0 5px 16px rgba(11,72,164,.34); }
.cf-empty-import:hover { filter: brightness(1.1); }
.cf-empty-caption { color: #e6f0fb; border: 1px solid rgba(180,208,240,.24); background: rgba(19,34,54,.72); backdrop-filter: blur(8px); }
.cf-empty-caption:hover { background: rgba(29,51,79,.85); border-color: rgba(180,208,240,.4); }
.cf-stage-gap { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 6px; padding: 6px 11px; color: #c0ccda; background: rgba(12,19,30,.72); border: 1px solid rgba(255,255,255,.09); border-radius: 999px; font-size: 11px; pointer-events: none; backdrop-filter: blur(8px); white-space: nowrap; }
.cf-transport { height: 48px; flex: none; display: flex; align-items: center; gap: 10px; padding: 0 12px; background: var(--cf-surface); border-top: 1px solid var(--cf-border); border-bottom: 1px solid var(--cf-border); min-width: 0; }
.cf-transport-left { display: flex; align-items: center; gap: 2px; }
.cf-play-btn { width: 34px; height: 34px; flex: none; border-radius: 50%; border: 0; display: inline-flex; align-items: center; justify-content: center; background: linear-gradient(140deg, color-mix(in srgb, var(--cf-accent) 90%, #fff 10%), var(--cf-accent)); color: #fff; cursor: pointer; box-shadow: 0 4px 13px color-mix(in srgb, var(--cf-accent) 31%, transparent); transition: filter .14s, transform .12s; }
.cf-play-btn:hover { filter: brightness(1.1); }
.cutflow-root .cf-play-btn:active { transform: scale(.95); }
.cf-transport-center { display: flex; flex-direction: column; gap: 1px; margin-left: 3px; line-height: 1.1; }
.cf-timecode { display: flex; align-items: baseline; gap: 5px; font-family: var(--cf-mono); font-variant-numeric: tabular-nums; }
.cf-time-now { font-size: 12.8px; font-weight: 650; letter-spacing: -.015em; }
.cf-time-slash { color: var(--cf-border2); font-size: 11px; }
.cf-time-total { font-size: 10.8px; color: var(--cf-muted); }
.cf-transport-caption { font-size: 9.5px; color: var(--cf-muted); padding-left: 1px; }
.cf-transport-right { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.cf-zero-render { display: inline-flex; align-items: center; gap: 6px; height: 27px; padding: 0 9px 0 4px; border-radius: 8px; border: 1px solid var(--cf-border); background: var(--cf-bg); color: var(--cf-muted); font-size: 10px; white-space: nowrap; }
.cf-zero-render-num { width: 19px; height: 19px; display: inline-flex; align-items: center; justify-content: center; border-radius: 5px; color: var(--cf-success); background: color-mix(in srgb, var(--cf-success) 12%, transparent); font-family: var(--cf-mono); font-weight: 700; font-size: 10.5px; }

/* Timeline */
.cf-timeline { flex: none; min-width: 0; display: flex; flex-direction: column; background: var(--cf-surface); min-height: 0; }
.cf-tl-toolbar { height: 42px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 11px; border-bottom: 1px solid var(--cf-border); background: color-mix(in srgb, var(--cf-surface) 86%, var(--cf-surface2)); min-width: 0; }
.cf-tl-tool-group { display: flex; align-items: center; gap: 2px; flex: none; }
.cf-tool-btn { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 7px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--cf-text); font-size: 11.5px; font-weight: 550; white-space: nowrap; cursor: pointer; transition: background .13s, color .13s; }
.cf-tool-btn:hover:not(:disabled) { background: var(--cf-surface2); }
.cf-tool-btn:disabled { opacity: .35; cursor: not-allowed; }
.cf-tool-danger:hover:not(:disabled) { color: var(--cf-danger); background: color-mix(in srgb, var(--cf-danger) 9%, transparent); }
.cf-tool-add { color: color-mix(in srgb, var(--cf-accent) 82%, var(--cf-text)); background: color-mix(in srgb, var(--cf-accent) 8%, transparent); border-color: color-mix(in srgb, var(--cf-accent) 17%, transparent); font-weight: 600; }
.cf-tool-add:hover:not(:disabled) { background: color-mix(in srgb, var(--cf-accent) 14%, transparent); }
.cf-tool-sep { width: 1px; height: 17px; background: var(--cf-border); margin: 0 2px; flex: none; }
.cf-tl-toolbar-spacer { flex: 1; min-width: 4px; }
.cf-tl-hint { font-size: 10.5px; color: var(--cf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }
.cf-zoom-controls { display: flex; align-items: center; gap: 2px; flex: none; margin-left: 4px; }
.cf-zoom-track { width: 48px; height: 3px; border-radius: 999px; background: var(--cf-border); overflow: hidden; }
.cf-zoom-fill { height: 100%; background: var(--cf-accent); border-radius: 999px; }
.cf-tl-scroll { overflow-x: auto; overflow-y: hidden; background: var(--cf-bg); position: relative; }
.cf-tl-content { position: relative; min-width: 100%; }
.cf-tl-ruler-row { display: flex; height: 31px; border-bottom: 1px solid var(--cf-border); background: var(--cf-surface); }
.cf-tl-track-label { width: 106px; flex: none; position: sticky; left: 0; z-index: 7; height: 100%; display: flex; align-items: center; gap: 5px; padding: 0 8px 0 10px; background: var(--cf-surface); border-right: 1px solid var(--cf-border); color: var(--cf-muted); font-size: 11.2px; font-weight: 550; white-space: nowrap; box-shadow: 2px 0 5px rgba(0,0,0,.08); }
.cf-tl-corner { height: 31px; gap: 5px; font-size: 10px; color: var(--cf-muted); font-weight: 600; letter-spacing: .02em; }
.cf-tl-ruler { position: relative; flex: none; height: 100%; cursor: ew-resize; touch-action: none; user-select: none; }
.cf-tick { position: absolute; bottom: 0; top: 0; width: 1px; background: color-mix(in srgb, var(--cf-border2) 68%, transparent); pointer-events: none; }
.cf-tick span { position: absolute; top: 6px; left: 5px; color: var(--cf-muted); font-family: var(--cf-mono); font-size: 9.8px; font-variant-numeric: tabular-nums; white-space: nowrap; letter-spacing: -.03em; }
.cf-tl-row { display: flex; height: 37px; border-bottom: 1px solid color-mix(in srgb, var(--cf-border) 64%, transparent); }
.cf-tl-row:last-of-type { border-bottom: 0; }
.cf-tl-track-label { font-size: 11.2px; }
.cf-track-dot { width: 3px; height: 15px; border-radius: 3px; display: inline-block; flex: none; }
.cf-track-dot-video { background: var(--cf-accent); }
.cf-track-dot-overlay { background: var(--cf-teal); }
.cf-track-dot-title { background: var(--cf-amber); }
.cf-track-dot-caption { background: var(--cf-rose); }
.cf-track-dot-audio { background: var(--cf-green); }
.cf-track-name { overflow: hidden; text-overflow: ellipsis; flex: 1; }
.cf-track-count { font-size: 9.3px; color: var(--cf-muted); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 999px; padding: 0 4px; line-height: 14px; height: 15px; min-width: 16px; text-align: center; font-family: var(--cf-mono); }
.cf-tl-lane { position: relative; height: 100%; flex: none; touch-action: none; user-select: none; background-image: linear-gradient(to bottom, transparent 50%, rgba(0,0,0,.045) 50%); }
.cf-tl-lane-video { background-color: color-mix(in srgb, var(--cf-accent) 2.7%, transparent); }
.cf-tl-lane-overlay { background-color: color-mix(in srgb, var(--cf-teal) 2.3%, transparent); }
.cf-tl-lane-audio { background-color: color-mix(in srgb, var(--cf-green) 2.3%, transparent); }
.cf-lane-placeholder { position: absolute; left: 17px; top: 50%; transform: translateY(-50%); color: var(--cf-muted); font-size: 11px; pointer-events: none; white-space: nowrap; }
.cf-clip { position: absolute; top: 5px; height: 27px; display: flex; align-items: center; gap: 4px; padding: 0 7px; border-radius: 6px; border: 1px solid transparent; color: var(--cf-text); font-size: 11.2px; font-weight: 600; line-height: 1; overflow: hidden; cursor: grab; user-select: none; touch-action: none; z-index: 2; transition: box-shadow .12s, filter .12s, border-color .12s; will-change: left, width; }
.cf-clip:hover { filter: brightness(1.06); }
.cf-clip:active { cursor: grabbing; }
.cf-clip.is-dragging { z-index: 6; opacity: .94; box-shadow: 0 4px 12px rgba(0,0,0,.3); cursor: grabbing; }
.cf-clip-video { background: color-mix(in srgb, var(--cf-accent) 27%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-accent) 47%, var(--cf-border)); }
.cf-clip-image { background: color-mix(in srgb, var(--cf-teal) 26%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-teal) 46%, var(--cf-border)); }
.cf-clip-track-title { background: color-mix(in srgb, var(--cf-amber) 27%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-amber) 46%, var(--cf-border)); }
.cf-clip-track-caption { background: color-mix(in srgb, var(--cf-rose) 25%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-rose) 44%, var(--cf-border)); }
.cf-clip-audio { background: color-mix(in srgb, var(--cf-green) 26%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-green) 46%, var(--cf-border)); }
.cf-clip.is-selected { border-color: var(--cf-text); box-shadow: 0 0 0 2px var(--cf-accent), 0 3px 10px rgba(0,0,0,.2); z-index: 5; }
.cf-clip-glyph { display: inline-flex; align-items: center; opacity: .86; flex: none; }
.cf-clip-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cf-clip-duration { flex: none; opacity: .78; font-size: 9.8px; font-weight: 550; font-variant-numeric: tabular-nums; padding-left: 3px; }
.cf-clip.is-ai-touched { border-color: color-mix(in srgb, var(--cf-accent) 68%, var(--cf-border)); }
.cf-ai-clip-mark { display: inline-flex; align-items: center; justify-content: center; flex: none; color: color-mix(in srgb, var(--cf-accent) 72%, var(--cf-text)); }
.cf-clip-handle { position: absolute; top: 0; bottom: 0; width: 12px; z-index: 3; cursor: ew-resize; opacity: 0; transition: opacity .12s; }
.cf-clip-handle::after { content: ""; position: absolute; top: 6px; bottom: 6px; width: 3px; border-radius: 3px; background: currentColor; opacity: .85; }
.cf-clip-handle-left { left: 0; }
.cf-clip-handle-left::after { left: 2px; }
.cf-clip-handle-right { right: 0; }
.cf-clip-handle-right::after { right: 2px; }
.cf-clip:hover .cf-clip-handle, .cf-clip.is-selected .cf-clip-handle { opacity: .58; }
.cf-clip-handle:hover { opacity: .95 !important; }
.cf-playhead { position: absolute; top: 0; bottom: 0; width: 1px; background: #ff5c70; z-index: 6; pointer-events: none; box-shadow: 0 0 5px rgba(255,92,112,.35); }
.cf-playhead-cap { position: absolute; top: 0; left: -5px; width: 11px; height: 12px; background: #ff5c70; clip-path: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%); }

/* Inspector */
.cf-inspector { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--cf-surface); border-left: 1px solid var(--cf-border); }
.cf-inspector-head { border-bottom: 1px solid color-mix(in srgb, var(--cf-border) 62%, transparent); }
.cf-subtle { font-size: 10px; color: var(--cf-muted); }
.cf-type-badge { display: inline-flex; align-items: center; gap: 4px; height: 23px; padding: 0 7px; border-radius: 6px; background: var(--cf-bg); border: 1px solid var(--cf-border); color: var(--cf-muted); font-size: 10.4px; font-weight: 600; white-space: nowrap; }
.cf-inspector-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 1px 12px 16px; }
.cf-clip-identity { display: flex; align-items: center; gap: 9px; padding: 11px 1px 12px; }
.cf-clip-avatar { width: 34px; height: 34px; flex: none; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--cf-border); }
.cf-clip-avatar.cf-type-video { color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 13%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-accent) 24%, var(--cf-border)); }
.cf-clip-avatar.cf-type-image { color: var(--cf-teal); background: color-mix(in srgb, var(--cf-teal) 12%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-teal) 24%, var(--cf-border)); }
.cf-clip-avatar.cf-type-audio { color: var(--cf-green); background: color-mix(in srgb, var(--cf-green) 12%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-green) 24%, var(--cf-border)); }
.cf-clip-avatar.cf-type-text { color: var(--cf-amber); background: color-mix(in srgb, var(--cf-amber) 12%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-amber) 24%, var(--cf-border)); }
.cf-clip-identity > div { min-width: 0; }
.cf-clip-identity strong { display: block; font-size: 12.2px; font-weight: 650; line-height: 1.4; }
.cf-clip-identity code { display: block; margin-top: 2px; font-family: var(--cf-mono); font-size: 9.8px; color: var(--cf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cf-ai-touch-badge { display: inline-flex; align-items: center; gap: 3px; margin-top: 4px; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--cf-accent) 11%, transparent); color: color-mix(in srgb, var(--cf-accent) 76%, var(--cf-text)); font-size: 9.8px; font-weight: 600; line-height: 1.55; }
.cf-subtitle-source-note { display: flex; align-items: flex-start; gap: 6px; margin: 0 0 9px; padding: 7px 8px; border-radius: 8px; border: 1px solid color-mix(in srgb, #f5c84b 34%, var(--cf-border)); background: color-mix(in srgb, #f5c84b 7%, var(--cf-bg)); color: var(--cf-muted); font-size: 10px; line-height: 1.55; }
.cf-subtitle-source-note .cf-icon { flex: none; margin-top: 1px; color: #f5c84b; }
.cf-ai-prompt-btn { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 33px; margin: 0 0 12px; padding: 0 10px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--cf-accent) 27%, var(--cf-border)); background: linear-gradient(135deg, color-mix(in srgb, var(--cf-accent) 10%, var(--cf-surface2)), color-mix(in srgb, var(--cf-teal) 7%, var(--cf-surface2))); color: var(--cf-text); font-size: 11.5px; font-weight: 600; cursor: pointer; transition: border-color .14s, filter .14s; }
.cf-ai-prompt-btn:hover { border-color: var(--cf-accent); filter: brightness(1.06); }
.cf-ai-prompt-btn .cf-icon { color: var(--cf-accent); }
.cf-insp-section { display: flex; flex-direction: column; gap: 9px; padding: 12px 0 13px; border-top: 1px solid var(--cf-border); min-width: 0; }
.cf-insp-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--cf-muted); font-size: 10.8px; font-weight: 700; letter-spacing: .065em; text-transform: uppercase; line-height: 1.4; }
.cf-insp-heading > span { display: inline-flex; align-items: center; gap: 5px; }
.cf-insp-heading .cf-icon { color: var(--cf-muted); opacity: .9; }
.cf-link-btn { border: 0; background: transparent; padding: 0; color: var(--cf-accent); font-size: 10px; font-weight: 600; cursor: pointer; letter-spacing: 0; text-transform: none; white-space: nowrap; }
.cf-link-btn:hover { text-decoration: underline; }
.cf-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cf-field-label { font-size: 11.1px; font-weight: 500; color: var(--cf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.5; }
.cf-field-label-gap { margin-top: 2px; }
.cf-field-hint { font-size: 10.4px; color: var(--cf-muted); line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cf-field-grid-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; min-width: 0; }
.cf-field-grid-four { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; min-width: 0; }
.cf-input { width: 100%; min-width: 0; height: 32px; padding: 0 8px; color: var(--cf-text); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 7px; outline: none; font-size: 12.5px; transition: border-color .14s, box-shadow .14s; }
.cf-input:hover { border-color: var(--cf-border2); }
.cf-input:focus { border-color: var(--cf-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 16%, transparent); }
.cf-number-wrap { position: relative; display: block; min-width: 0; }
.cf-number-input { padding-right: 23px; appearance: textfield; -moz-appearance: textfield; font-variant-numeric: tabular-nums; }
.cf-number-input::-webkit-inner-spin-button, .cf-number-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.cf-number-suffix { position: absolute; right: 7px; top: 50%; transform: translateY(-50%); color: var(--cf-muted); font-size: 10.2px; pointer-events: none; }
.cf-field-grid-four .cf-field-label { font-size: 10.2px; }
.cf-field-grid-four .cf-number-input { padding-left: 6px; padding-right: 17px; font-size: 11.3px; }
.cf-field-grid-four .cf-number-suffix { right: 3px; font-size: 9px; }
.cf-textarea { width: 100%; min-height: 84px; resize: vertical; display: block; padding: 8px 10px; color: var(--cf-text); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 8px; outline: none; font-size: 12.8px; line-height: 1.68; transition: border-color .14s, box-shadow .14s; }
.cf-textarea:hover { border-color: var(--cf-border2); }
.cf-textarea:focus { border-color: var(--cf-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 16%, transparent); }
.cf-color-field { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 6px 0 4px; background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 7px; }
.cf-color-field input[type="color"] { width: 23px; height: 23px; flex: none; padding: 0; border: 0; border-radius: 5px; background: none; cursor: pointer; overflow: hidden; }
.cf-color-field input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
.cf-color-field input[type="color"]::-webkit-color-swatch { border: 1px solid rgba(128,128,128,.35); border-radius: 5px; }
.cf-color-field code { font-family: var(--cf-mono); font-size: 9.6px; color: var(--cf-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cf-switch { display: flex; align-items: center; gap: 7px; width: 100%; height: 32px; padding: 0 8px; color: var(--cf-text); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 7px; cursor: pointer; font-size: 10.8px; }
.cf-switch-track { width: 27px; height: 15px; flex: none; border-radius: 999px; background: var(--cf-border2); position: relative; transition: background .16s; }
.cf-switch-thumb { position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.24); transition: transform .16s; }
.cf-switch.is-on .cf-switch-track { background: var(--cf-accent); }
.cf-switch.is-on .cf-switch-thumb { transform: translateX(12px); }
.cf-range-row { display: flex; align-items: center; gap: 8px; height: 32px; min-width: 0; }
.cf-range { -webkit-appearance: none; appearance: none; flex: 1; min-width: 0; width: 100%; height: 4px; border-radius: 999px; outline: none; cursor: pointer; margin: 0; background: linear-gradient(to right, var(--cf-accent) 0%, var(--cf-accent) var(--cf-range-progress, 0%), var(--cf-border) var(--cf-range-progress, 0%), var(--cf-border) 100%); }
.cf-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; border: 2px solid var(--cf-accent); box-shadow: 0 1px 4px rgba(0,0,0,.25); cursor: grab; }
.cf-range::-moz-range-thumb { width: 11px; height: 11px; border-radius: 50%; background: #fff; border: 2px solid var(--cf-accent); box-shadow: 0 1px 4px rgba(0,0,0,.25); cursor: grab; }
.cf-range:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px color-mix(in srgb, var(--cf-accent) 22%, transparent); }
.cf-range-value { flex: none; min-width: 36px; text-align: right; color: var(--cf-text); font-family: var(--cf-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
.cf-segmented { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; padding: 3px; border: 1px solid var(--cf-border); border-radius: 8px; background: var(--cf-bg); }
.cf-segmented button { height: 28px; border: 0; border-radius: 5px; background: transparent; color: var(--cf-muted); display: inline-flex; align-items: center; justify-content: center; gap: 3px; cursor: pointer; font-size: 10.8px; white-space: nowrap; transition: background .13s, color .13s; }
.cf-segmented button:hover { color: var(--cf-text); }
.cf-segmented button.is-active { background: var(--cf-surface2); color: var(--cf-text); box-shadow: 0 1px 3px rgba(0,0,0,.13); font-weight: 600; }
.cf-segmented-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cf-align-glyph { font-size: 10px; opacity: .75; line-height: 1; }
.cf-readonly { display: flex; align-items: center; height: 32px; padding: 0 8px; border: 1px solid var(--cf-border); border-radius: 7px; background: color-mix(in srgb, var(--cf-bg) 70%, var(--cf-surface2)); color: var(--cf-text); font-size: 10.8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.cf-select { width: 100%; height: 32px; padding: 0 7px; color: var(--cf-text); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 7px; outline: none; font-size: 11.5px; cursor: pointer; }
.cf-select:focus { border-color: var(--cf-accent); }
.cf-aspect-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.cf-aspect-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 72px; padding: 7px 3px 6px; border: 1px solid var(--cf-border); border-radius: 9px; background: var(--cf-bg); color: var(--cf-muted); cursor: pointer; transition: border-color .14s, background .14s, color .14s; }
.cf-aspect-btn:hover { border-color: var(--cf-border2); }
.cf-aspect-btn.is-active { border-color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 8%, var(--cf-bg)); color: var(--cf-accent); box-shadow: 0 0 0 1px var(--cf-accent) inset; }
.cf-aspect-icon { display: block; border: 1.6px solid currentColor; border-radius: 2.5px; opacity: .8; background: color-mix(in srgb, currentColor 9%, transparent); margin-bottom: 1px; }
.cf-aspect-btn strong { color: var(--cf-text); font-size: 11px; font-weight: 650; }
.cf-aspect-btn span:last-child { font-size: 9.1px; white-space: nowrap; }
.cf-end-row { display: flex; align-items: center; gap: 6px; font-size: 10.8px; color: var(--cf-muted); padding: 1px 2px 0; }
.cf-end-row strong { color: var(--cf-text); font-family: var(--cf-mono); font-weight: 550; font-size: 10px; }
.cf-end-ms { margin-left: auto; font-family: var(--cf-mono); font-size: 9.3px; opacity: .72; }
.cf-stat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.cf-stat { display: flex; flex-direction: column; gap: 1px; padding: 7px 9px; border: 1px solid var(--cf-border); border-radius: 8px; background: var(--cf-bg); }
.cf-stat span { font-size: 10.2px; color: var(--cf-muted); }
.cf-stat strong { font-size: 12.6px; font-weight: 650; color: var(--cf-text); font-variant-numeric: tabular-nums; line-height: 1.45; }
.cf-rule-callout { display: flex; gap: 8px; padding: 9px 10px; border: 1px solid color-mix(in srgb, var(--cf-accent) 19%, var(--cf-border)); border-radius: 9px; background: color-mix(in srgb, var(--cf-accent) 5%, var(--cf-bg)); }
.cf-rule-icon { flex: none; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 7px; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 11%, transparent); }
.cf-rule-callout strong { font-size: 10.8px; font-weight: 650; }
.cf-rule-callout p { margin: 3px 0 0; color: var(--cf-muted); font-size: 10.8px; line-height: 1.66; }
.cf-empty-selection { display: flex; gap: 6px; align-items: flex-start; padding: 11px 2px 0; border-top: 1px solid var(--cf-border); color: var(--cf-muted); font-size: 10.8px; line-height: 1.65; }
.cf-empty-selection .cf-icon { margin-top: 1px; flex: none; opacity: .75; }
.cf-section-note { margin: -3px 0 0; color: var(--cf-muted); font-size: 10.8px; line-height: 1.6; }
.cf-frame-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
.cf-frame-presets button { height: 29px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 0 4px; border-radius: 7px; border: 1px solid var(--cf-border); background: var(--cf-bg); color: var(--cf-muted); font-size: 10.1px; font-weight: 550; white-space: nowrap; cursor: pointer; transition: border-color .13s, background .13s, color .13s; }
.cf-frame-presets button:hover { color: var(--cf-text); border-color: var(--cf-border2); }
.cf-frame-presets button.is-active { color: color-mix(in srgb, var(--cf-accent) 80%, var(--cf-text)); border-color: color-mix(in srgb, var(--cf-accent) 58%, var(--cf-border)); background: color-mix(in srgb, var(--cf-accent) 9%, var(--cf-bg)); font-weight: 650; }
.cf-frame-center-glyph { width: 10px; height: 10px; display: inline-block; border: 1.4px solid currentColor; border-radius: 2px; box-shadow: inset 0 0 0 1px var(--cf-bg); background: color-mix(in srgb, currentColor 24%, transparent); }
.cf-readability-warning { display: flex; align-items: flex-start; gap: 7px; padding: 8px 9px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--cf-warning) 36%, var(--cf-border)); background: color-mix(in srgb, var(--cf-warning) 8%, var(--cf-bg)); color: var(--cf-text); font-size: 10.7px; line-height: 1.6; }
.cf-readability-warning > .cf-icon { flex: none; margin-top: 1px; color: var(--cf-warning); }
.cf-readability-warning div { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.cf-readability-warning button { border: 0; padding: 0; background: transparent; color: color-mix(in srgb, var(--cf-accent) 82%, var(--cf-text)); font-size: 10.7px; font-weight: 650; cursor: pointer; }
.cf-readability-warning button:hover { text-decoration: underline; }
.cf-frame-diagram { height: 44px; border-radius: 6px; border: 1px solid var(--cf-border); background-color: var(--cf-bg); background-image: linear-gradient(to right, color-mix(in srgb, var(--cf-border) 40%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--cf-border) 40%, transparent) 1px, transparent 1px); background-size: 16.666% 33.333%; position: relative; overflow: hidden; margin-top: 1px; }
.cf-frame-diagram span { position: absolute; border: 1.5px solid var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 23%, transparent); border-radius: 2px; min-width: 2px; min-height: 2px; }
.cf-volume-big { display: flex; align-items: center; gap: 7px; color: var(--cf-text); }
.cf-volume-big .cf-range-row { flex: 1; }
.cf-source-note { display: flex; align-items: center; gap: 5px; color: var(--cf-muted); font-size: 10px; padding: 7px 8px; background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 7px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cf-inspector-foot { margin-top: 2px; padding-top: 12px; border-top: 1px solid var(--cf-border); color: var(--cf-muted); font-size: 10.3px; line-height: 1.8; text-align: center; word-break: keep-all; overflow-wrap: anywhere; }

/* Export dialog */
.cf-modal-backdrop { position: absolute; inset: 0; z-index: 80; display: flex; align-items: center; justify-content: center; padding: 22px; background: rgba(4,8,15,.64); backdrop-filter: blur(5px); animation: cf-fade .14s ease-out; }
.cf-modal { width: min(570px, 100%); max-height: 100%; overflow-y: auto; border-radius: 16px; border: 1px solid var(--cf-border2); background: var(--cf-surface); box-shadow: 0 28px 90px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.035) inset; animation: cf-modal-in .18s ease-out; }
.cf-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 17px 17px 14px 19px; border-bottom: 1px solid var(--cf-border); }
.cf-modal-title { display: flex; align-items: center; gap: 11px; min-width: 0; }
.cf-modal-icon { width: 38px; height: 38px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 11px; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 12%, var(--cf-surface2)); border: 1px solid color-mix(in srgb, var(--cf-accent) 24%, var(--cf-border)); }
.cf-modal-title h2 { margin: 0; font-size: 15.5px; font-weight: 700; letter-spacing: -.005em; line-height: 1.35; }
.cf-modal-title p { margin: 3px 0 0; color: var(--cf-muted); font-size: 11px; line-height: 1.55; }
.cf-modal-body { padding: 16px 19px 19px; }
.cf-export-summary { display: flex; gap: 16px; align-items: center; }
.cf-export-poster { height: 112px; max-width: 200px; flex: none; border-radius: 10px; border: 1px solid rgba(255,255,255,.09); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; background: radial-gradient(circle at 30% 20%, rgba(50,136,255,.35), transparent 60%), linear-gradient(135deg, #122034, #0a1220); color: rgba(226,239,255,.86); box-shadow: 0 6px 18px rgba(0,0,0,.18); overflow: hidden; }
.cf-export-poster span { font-family: var(--cf-mono); font-size: 10px; color: rgba(226,239,255,.67); }
.cf-export-facts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px; }
.cf-export-facts > div { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 11px; }
.cf-export-facts span { color: var(--cf-muted); flex: none; }
.cf-export-facts strong { color: var(--cf-text); font-size: 11px; font-weight: 600; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.cf-export-rule { display: flex; align-items: flex-start; gap: 7px; margin-top: 15px; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--cf-border); background: var(--cf-bg); color: var(--cf-muted); font-size: 10.4px; line-height: 1.68; }
.cf-export-rule .cf-icon { flex: none; margin-top: 1px; color: var(--cf-accent); }
.cf-alert { display: flex; align-items: flex-start; gap: 7px; margin-top: 11px; padding: 9px 11px; border-radius: 8px; font-size: 11px; line-height: 1.6; }
.cf-alert-error { color: var(--cf-danger); background: color-mix(in srgb, var(--cf-danger) 9%, transparent); border: 1px solid color-mix(in srgb, var(--cf-danger) 28%, transparent); }
.cf-alert .cf-icon { flex: none; margin-top: 1px; }
.cf-modal-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 17px; }
.cf-subtitle-editor-backdrop { position: fixed; inset: 0; z-index: 1000; align-items: center; padding: 22px; }
.cf-subtitle-editor-modal { width: min(920px, 100%); max-height: 100%; display: flex; flex-direction: column; overflow: hidden; }
.cf-subtitle-editor-modal .cf-modal-head { flex: none; }
.cf-subtitle-editor-modal .cf-modal-body { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; overflow-y: auto; }
.cf-subtitle-editor-loading { min-height: 300px; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--cf-muted); font-size: 12px; }
.cf-subtitle-editor-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 1px 9px; color: var(--cf-muted); font-size: 10.4px; line-height: 1.5; }
.cf-subtitle-editor-meta code { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cf-text); font-family: var(--cf-mono); font-size: 10px; }
.cf-subtitle-editor-count { margin-left: auto; color: var(--cf-text); font-weight: 650; white-space: nowrap; }
.cf-subtitle-editor-textarea { width: 100%; height: 280px; max-height: 36vh; flex: 0 1 auto; resize: vertical; display: block; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--cf-border); outline: none; background: var(--cf-bg); color: var(--cf-text); font-family: var(--cf-mono); font-size: 12.7px; line-height: 1.7; tab-size: 2; white-space: pre; overflow: auto; transition: border-color .14s, box-shadow .14s; }
.cf-subtitle-editor-textarea:focus { border-color: var(--cf-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 16%, transparent); }
.cf-subtitle-editor-hint { display: flex; align-items: flex-start; gap: 6px; margin-top: 8px; color: var(--cf-muted); font-size: 10.2px; line-height: 1.6; }
.cf-subtitle-editor-hint .cf-icon { flex: none; margin-top: 1px; color: var(--cf-accent); }
.cf-subtitle-unsaved, .cf-subtitle-saved { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 10.5px; font-weight: 650; }
.cf-subtitle-unsaved { color: #f5c84b; }
.cf-subtitle-saved { color: var(--cf-success); }
.cf-subtitle-editor-modal .cf-alert { margin-top: 9px; }
.cf-subtitle-editor-actions { margin-top: 12px; }
.cf-export-progress { padding-top: 2px; }
.cf-export-animation { height: 108px; border-radius: 12px; border: 1px solid rgba(255,255,255,.075); background: radial-gradient(circle at 50% 50%, #172b45, #0b1320 72%); position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.cf-export-filmstrip { position: absolute; inset: 0; display: flex; align-items: center; gap: 13px; opacity: .36; padding: 0 16px; }
.cf-export-filmstrip span { height: 47px; flex: 1; min-width: 40px; border-radius: 7px; background: linear-gradient(135deg, rgba(49,139,255,.78), rgba(25,188,173,.55)); border: 1px solid rgba(255,255,255,.12); position: relative; }
.cf-export-filmstrip span:nth-child(2n) { transform: translateY(10px); background: linear-gradient(135deg, rgba(232,155,50,.7), rgba(229,109,150,.5)); }
.cf-export-filmstrip span:nth-child(3n) { transform: translateY(-7px); background: linear-gradient(135deg, rgba(229,109,150,.72), rgba(50,136,255,.55)); }
.cf-export-animation.is-encoding .cf-export-filmstrip { animation: cf-film 1.5s linear infinite; }
.cf-export-animation.is-encoding .cf-export-filmstrip span:nth-child(2n) { animation: cf-strip-bob 1.2s ease-in-out infinite alternate; }
.cf-export-animation.is-encoding .cf-export-filmstrip span:nth-child(odd) { animation: cf-strip-bob 1.05s ease-in-out -.5s infinite alternate-reverse; }
.cf-export-status-orb { width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; background: linear-gradient(145deg, #2890ff, #16b7a7); box-shadow: 0 0 0 8px rgba(45,143,255,.1), 0 8px 28px rgba(0,0,0,.32); position: relative; z-index: 1; }
.cf-export-status-orb .cf-spinner { border-color: rgba(255,255,255,.3); border-top-color: #fff; }
.cf-export-status-row { display: flex; justify-content: space-between; align-items: baseline; margin: 14px 1px 7px; }
.cf-export-status-row strong { font-size: 12.6px; font-weight: 650; }
.cf-export-status-row span { color: var(--cf-accent); font-family: var(--cf-mono); font-weight: 650; font-size: 12px; }
.cf-progress-bar { height: 6px; background: var(--cf-surface2); border-radius: 999px; overflow: hidden; position: relative; }
.cf-progress-bar > div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #1cb8a8, var(--cf-accent)); transition: width .3s ease; position: relative; overflow: hidden; }
.cf-progress-bar.is-indeterminate > div { width: 36% !important; animation: cf-slide 1.4s ease-in-out infinite; }
.cf-export-live-note { display: flex; align-items: center; gap: 6px; margin: 11px 0 0; color: var(--cf-muted); font-size: 10.4px; line-height: 1.6; }
.cf-pulse-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--cf-success); animation: cf-breathe 1.8s ease-in-out infinite; flex: none; }
.cf-export-result { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 5px 2px 1px; }
.cf-result-orb { width: 60px; height: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 3px; }
.cf-export-result.is-success .cf-result-orb { color: var(--cf-success); background: color-mix(in srgb, var(--cf-success) 12%, transparent); border: 1px solid color-mix(in srgb, var(--cf-success) 26%, transparent); box-shadow: 0 0 0 8px color-mix(in srgb, var(--cf-success) 4%, transparent); }
.cf-export-result.is-failed .cf-result-orb { color: var(--cf-danger); background: color-mix(in srgb, var(--cf-danger) 11%, transparent); border: 1px solid color-mix(in srgb, var(--cf-danger) 26%, transparent); }
.cf-export-result.is-cancelled .cf-result-orb { color: var(--cf-muted); background: var(--cf-surface2); border: 1px solid var(--cf-border); }
.cf-export-result h3 { margin: 10px 0 3px; font-size: 15.5px; font-weight: 700; }
.cf-export-result p { margin: 0; color: var(--cf-muted); font-size: 11px; line-height: 1.65; max-width: 420px; }
.cf-result-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 17px; }
.cf-download-btn { color: #fff !important; }
.cf-export-result .cf-export-rule { text-align: left; width: 100%; }
.cf-export-result p.cf-export-error-detail { color: var(--cf-danger); max-height: 130px; overflow: auto; word-break: break-word; background: color-mix(in srgb, var(--cf-danger) 6%, transparent); border: 1px solid color-mix(in srgb, var(--cf-danger) 17%, transparent); border-radius: 8px; padding: 8px 11px; margin-top: 7px; text-align: left; width: 100%; }
.cf-toast { position: absolute; top: 61px; left: 50%; transform: translateX(-50%); z-index: 120; display: flex; align-items: center; gap: 7px; max-width: min(540px, calc(100% - 32px)); padding: 8px 13px; border: 1px solid var(--cf-border2); border-radius: 10px; background: var(--cf-overlay); color: var(--cf-text); font-size: 11.7px; font-weight: 500; box-shadow: 0 12px 34px rgba(0,0,0,.32), 0 1px 0 rgba(255,255,255,.04) inset; pointer-events: none; animation: cf-toast-in .22s ease-out; }
.cf-toast .cf-icon { flex: none; }
.cf-toast-success { border-color: color-mix(in srgb, var(--cf-success) 35%, var(--cf-border2)); }
.cf-toast-success .cf-icon { color: var(--cf-success); }
.cf-toast-error { border-color: color-mix(in srgb, var(--cf-danger) 42%, var(--cf-border2)); }
.cf-toast-error .cf-icon { color: var(--cf-danger); }
.cf-toast-info .cf-icon { color: var(--cf-accent); }
.cf-toast-ai { border-color: color-mix(in srgb, var(--cf-accent) 46%, var(--cf-border2)); background: color-mix(in srgb, var(--cf-accent) 10%, var(--cf-overlay)); }
.cf-toast-ai .cf-icon { color: var(--cf-accent); }
.cf-centered { align-items: center; justify-content: center; gap: 11px; text-align: center; padding: 24px; background: radial-gradient(ellipse at 50% 40%, color-mix(in srgb, var(--cf-accent) 9%, var(--cf-bg)), var(--cf-bg) 65%); }
.cf-centered h2 { margin: 7px 0 0; font-size: 15px; font-weight: 650; }
.cf-centered p { margin: 0; color: var(--cf-muted); font-size: 11.5px; max-width: 420px; line-height: 1.7; }
.cf-error-orb { width: 58px; height: 58px; border-radius: 17px; display: flex; align-items: center; justify-content: center; color: var(--cf-danger); background: color-mix(in srgb, var(--cf-danger) 10%, var(--cf-surface)); border: 1px solid color-mix(in srgb, var(--cf-danger) 25%, var(--cf-border)); }

/* Read-only media reference dialog */
.cf-reference-modal { width: min(680px, 100%); }
.cf-reference-note { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 12px; padding: 8px 10px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--cf-teal) 28%, var(--cf-border)); background: color-mix(in srgb, var(--cf-teal) 7%, var(--cf-bg)); color: var(--cf-muted); font-size: 10.4px; line-height: 1.65; }
.cf-reference-note .cf-icon { flex: none; margin-top: 1px; color: var(--cf-teal); }
.cf-reference-path label { display: block; margin-bottom: 4px; color: var(--cf-muted); font-size: 10.4px; font-weight: 600; }
.cf-reference-path-row { display: flex; align-items: center; gap: 6px; }
.cf-reference-path-row input { flex: 1; min-width: 0; height: 32px; border-radius: 7px; border: 1px solid var(--cf-border); background: var(--cf-bg); color: var(--cf-text); padding: 0 9px; font-family: var(--cf-mono); font-size: 10.5px; outline: none; }
.cf-reference-path-row input:focus { border-color: var(--cf-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cf-accent) 15%, transparent); }
.cf-reference-location { display: flex; align-items: center; gap: 7px; margin-top: 10px; min-width: 0; }
.cf-reference-location code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--cf-mono); font-size: 9.8px; color: var(--cf-muted); background: var(--cf-bg); border: 1px solid var(--cf-border); border-radius: 6px; padding: 4px 7px; }
.cf-reference-location > span { color: var(--cf-muted); font-size: 10.4px; }
.cf-reference-location .cf-chip-btn:disabled { opacity: .38; cursor: default; }
.cf-reference-list { height: 248px; margin-top: 8px; padding: 4px; overflow-y: auto; border-radius: 10px; border: 1px solid var(--cf-border); background: var(--cf-bg); display: flex; flex-direction: column; gap: 2px; }
.cf-reference-row { width: 100%; min-height: 42px; flex: none; display: flex; align-items: center; gap: 9px; padding: 5px 7px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--cf-text); text-align: left; cursor: pointer; transition: background .12s, border-color .12s; }
.cf-reference-row:hover { background: var(--cf-surface2); }
.cf-reference-row.is-selected { background: color-mix(in srgb, var(--cf-accent) 12%, var(--cf-surface2)); border-color: color-mix(in srgb, var(--cf-accent) 39%, var(--cf-border)); }
.cf-reference-row > .cf-icon { color: var(--cf-muted); flex: none; }
.cf-reference-row-icon { width: 29px; height: 29px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 7px; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 9%, var(--cf-surface2)); }
.cf-reference-row.is-dir .cf-reference-row-icon { color: var(--cf-amber); background: color-mix(in srgb, var(--cf-amber) 9%, var(--cf-surface2)); }
.cf-reference-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.cf-reference-row-main strong { font-size: 11.4px; font-weight: 600; line-height: 1.45; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cf-reference-row-main small { font-size: 9.4px; color: var(--cf-muted); line-height: 1.4; }
.cf-reference-loading, .cf-reference-empty { min-height: 140px; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 18px; color: var(--cf-muted); font-size: 11px; text-align: center; line-height: 1.7; }
.cf-reference-chosen { width: 22px; height: 22px; flex: none; display: inline-flex; align-items: center; justify-content: center; color: var(--cf-accent); background: color-mix(in srgb, var(--cf-accent) 14%, transparent); border-radius: 50%; }
.cf-reference-truncated { margin: 6px 1px 0; color: var(--cf-muted); font-size: 9.7px; line-height: 1.55; }
.cf-reference-selected { min-height: 36px; display: flex; align-items: center; gap: 6px; margin-top: 10px; padding: 7px 9px; border-radius: 8px; background: var(--cf-bg); border: 1px dashed var(--cf-border2); color: var(--cf-muted); font-size: 10.2px; line-height: 1.55; }
.cf-reference-selected > .cf-icon { flex: none; color: var(--cf-teal); }
.cf-reference-selected > span { min-width: 0; }
.cf-reference-selected code { display: block; margin-top: 1px; font-family: var(--cf-mono); font-size: 9.8px; color: var(--cf-text); overflow-wrap: anywhere; }
.cf-reference-actions { margin-top: 13px; }
.cf-reference-action-spacer { flex: 1; }
.cf-reference-actions .cf-btn-sm { font-size: 10.2px; }

@keyframes cf-spin { to { transform: rotate(360deg); } }
@keyframes cf-breathe { 0%,100% { opacity: 1; } 50% { opacity: .48; } }
@keyframes cf-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes cf-modal-in { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes cf-toast-in { from { opacity: 0; transform: translate(-50%, -6px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes cf-film { from { transform: translateX(0); } to { transform: translateX(-58px); } }
@keyframes cf-strip-bob { from { translate: 0 -3px; } to { translate: 0 4px; } }
@keyframes cf-slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(320%); } }

@media (max-width: 1240px) {
  .cf-render-free { display: none; }
  .cf-header-story { margin-left: 7px; gap: 6px; }
}
@media (max-width: 1130px) {
  .cf-workspace { grid-template-columns: 218px minmax(0, 1fr) 278px; }
  .cf-tl-hint { display: none; }
  .cf-asset-thumb { width: 72px; }
}
@media (max-width: 1020px) {
  .cf-ai-status { display: none; }
  .cf-header-story { margin-left: 4px; }
}
@media (max-width: 940px) {
  .cf-header-story { display: none; }
  .cf-workspace { grid-template-columns: 204px minmax(0, 1fr) 266px; }
  .cf-brand-text span { display: none; }
  .cf-save-state { display: none; }
  .cf-chip-btn { padding: 0 5px; }
}
@media (prefers-reduced-motion: reduce) {
  .cutflow-root *, .cutflow-root *::before, .cutflow-root *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
}
`;
