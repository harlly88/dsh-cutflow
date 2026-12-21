# Cutflow for DeepSeek Harness

**Chat with your video editor. Every AI edit is a millisecond timeline transaction — not a re-render.**

English | [简体中文](README_cn.md)

Cutflow is an open-source, local-first, non-destructive video editing workbench for **DeepSeek Harness (DSH)**.  It runs as a native DSH conversation view: you describe an edit in chat, the model calls deterministic Cutflow tools, and the same timeline updates in front of you. Only an explicit export starts encoding.

![Cutflow editor: native preview, picture-in-picture overlay, captions and timeline](docs/screenshots/editor.png)

> The screenshot is the real Cutflow React UI driven by the real Host API with synthetic demo media. Inside DSH the plugin appears as the native **Cutflow / 剪辑** conversation view.

## Why Cutflow?

Most AI video tools treat every change as a generation task. Cutflow treats an edit as structured data.

| Action                                                | What actually changes                                                                     | Video encoding?     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------:|
| Import media                                          | Local media metadata is probed; uploaded media is copied, referenced media stays in place | No                  |
| Edit a caption or let the AI rewrite it               | Caption text/style in the project JSON, plus a new revision                               | **No**              |
| Move, trim, split, duplicate or delete clips          | Timing fields in the project JSON, saved as a new revision                                | **No**              |
| Add a picture-in-picture, image, title or audio track | One clip record / overlay layer                                                           | **No**              |
| Play the preview                                      | Browser-native video/audio/DOM layers follow one playhead                                 | **No**              |
| **Export MP4**                                        | Freeze the requested revision and launch an FFmpeg job                                    | **Yes — only here** |

## Features

- **One shared timeline for human and AI.** The editor and the model operate on the same project through revisioned transactions.
- **Non-destructive by design.** Video, image and audio sources are never rewritten. Trimming only changes `sourceInMs`, duration and output placement. A subtitle file is written back to disk only when you explicitly save it in Cutflow's built-in subtitle editor.
- **Read-only media references.** Point Cutflow at large videos already on disk; they remain where they are. Only metadata and a small poster are cached. Upload-copy remains optional.
- **Five semantic tracks.** Video, overlay, title, caption and audio with drag, trim, split, duplicate, delete, undo and redo.
- **Editable subtitle files as live library assets.** Reference an `.srt` or `.vtt` file and its cues load into the caption track immediately (existing styles and clip IDs are reused). Click **Open** on the subtitle card to edit the original text inside Cutflow: **Save & refresh captions** validates the whole draft, writes the original file atomically and reloads the track as a new revision. You can also edit and save the file in Notepad / VS Code: a content-hash watcher reloads the caption track automatically within about half a second, with no chat, re-import, render or refresh. Invalid drafts never overwrite the file or last good captions; stale editor drafts are rejected with a conflict instead of clobbering newer disk content. Uploaded subtitle copies are rejected by design — reference the original path so the file you edit is unambiguous. See [docs/SUBTITLE_ASSETS.md](docs/SUBTITLE_ASSETS.md).
- **Live preview.** Video, audio, overlays and styled captions play together using native browser decoding and DOM layers.
- **Frame- and sample-accurate fast path.** Dense jump cuts from one source are decoded once and assembled by FFmpeg, including static PNG/JPEG overlays and an optional full-screen opening still.
- **Explicit, reproducible export.** A project revision is frozen when export starts; later edits cannot alter a running job. H.264 `yuv420p` + AAC 48 kHz stereo, `+faststart` MP4.
- **AI activity visible in the editor.** The UI mirrors tool calls and export progress, and marks clips the AI touched.
- **Zero runtime npm dependencies for the Host.** Node built-ins + system FFmpeg/ffprobe. React/ReactDOM are supplied by DSH; build tooling is dev-only.

![Cutflow light theme inherited from DSH tokens](docs/screenshots/editor-light.png)

## Requirements

- A DSH desktop installation that can load local Cordis/DSH bundles. This release was developed and tested with **DSH desktop `0.3.0-rc.4`**.
- **Node.js ≥ 22.12** for building and tests. The published entry already ships a built `client.js`.
- **FFmpeg and ffprobe** available on `PATH` or configured explicitly. The verified environment used **FFmpeg 9.0.2 full build** with `libx264`, native `aac`, `libass`/ASS support and `alimiter`. An FFmpeg build missing those components cannot export the corresponding features.
- `pnpm` (or npm) only for development/build. Runtime Host code has no third-party npm dependencies.

The editor itself is web-based and the Host uses Node cross-platform APIs. Automated browser tests currently assume Microsoft Edge at its default Windows path; adjust `EDGE` in `tests/browser.e2e.mjs` on other systems.

## Install

Clone or download this repository, then add the checked-out directory as a local DSH plugin:

```sh
git clone https://github.com/harlly88/dsh-cutflow.git
cd dsh-cutflow
dsh plugin --profile <your-profile> add "$(pwd)"
```

PowerShell:

```powershell
git clone https://github.com/harlly88/dsh-cutflow.git
Set-Location dsh-cutflow
dsh plugin --profile desktop add (Get-Location).Path
```

You can also use the DSH Plugin Manager UI and select this folder as a local plugin. The repository contains the built `client.js`, so a release checkout does not need an install or build step before loading. Restart/reload the plugin if DSH shows the previous tool list; open a new turn and look for the **Cutflow / 剪辑** view and the `cutflow_*` tools.

> This public package is named `dsh-cutflow`. If you previously installed a private development build under another package name, remove that old bundle first and add this directory once.

### Optional Host configuration

```yaml
- id: cutflow
  name: 'dsh-cutflow'
  config:
    dataDir: '/path/to/cutflow-data'          # default: $DSH_HOME/cutflow
    ffmpegPath: '/path/to/ffmpeg'
    ffprobePath: '/path/to/ffprobe'
    allowedRoots: ['/path/to/raw-material']
    maxUploadBytes: 4294967296
    preset: veryfast
    crf: 23
```

Environment variables also work: `CUTFLOW_DATA_DIR`, `CUTFLOW_FFMPEG`, `CUTFLOW_FFPROBE`.

## Quick start in DSH

1. Open a DSH conversation and choose the **Cutflow / 剪辑** view.
2. Import a clip or explicitly reference a local file.
3. Ask the model for an edit in natural language, for example:
   - “Inspect the current Cutflow project, remove the dead air between the first two sentences, and shift later captions accordingly.”
   - “Add a two-second title at 00:05 and make it semibold white on a translucent dark background.”
   - “Read the revision first; move the picture-in-picture overlay to the top-right and dry-run the transaction.”
4. Review the timeline and preview yourself. Small refinements can be dragged directly in the editor.
5. When you are satisfied, explicitly ask to export. Poll progress to `completed`, then use the returned download URL.

The model is instructed to inspect first, write with the current `expectedRevision`, prefer `dryRun` where useful, and **not export unless the user asks for a video**. Human and AI writes to the same revision conflict safely instead of silently overwriting each other.

## DSH tools

| Tool                      | Purpose                                                                                                                                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cutflow_create_project`  | Create an empty project; defaults to the current DSH workspace                                                                                                                                                 |
| `cutflow_list_projects`   | List local projects with revision, duration and counts                                                                                                                                                         |
| `cutflow_inspect_project` | Read complete assets/clips, current `revision` and stable IDs                                                                                                                                                  |
| `cutflow_import_asset`    | Register an in-workspace/allowed-root video, image, audio or `.srt/.vtt` subtitle as a read-only reference; does not copy it. Subtitle cues are parsed into editable captions and linked for automatic reload. |
| `cutflow_edit`            | One atomic batch: add/update/remove/duplicate/split clips, set canvas or rename. Supports `dryRun` and idempotent `requestId`                                                                                  |
| `cutflow_export_video`    | Freeze the current revision and start an MP4 export                                                                                                                                                            |
| `cutflow_export_status`   | Poll or cancel an export job                                                                                                                                                                                   |

Example transaction:

```json
{
  "projectId": "prj_xxx",
  "expectedRevision": 12,
  "dryRun": true,
  "operations": [
    { "type": "update_clip", "clipId": "clip_xxx", "patch": { "text": "Cleaner caption" } },
    { "type": "add_clip", "track": "caption", "text": "Second line", "startMs": 4200, "durationMs": 1800 }
  ]
}
```

### Concurrency and durability

- **Optimistic concurrency:** every write must carry the current revision; stale writes return `REVISION_CONFLICT`.
- **Idempotent retries:** a repeated `requestId` returns the original committed result instead of adding duplicate clips.
- **Pure editing kernel:** operations run on a copy and are validated as a whole; a failed batch leaves no partial state.
- **Atomic persistence:** project JSON files are written through a temporary file and rename; undo/redo snapshots are revisioned.
- **Source attribution:** AI-driven changes are pushed over SSE and highlighted in the UI until a human edits that clip again.

## How it works

```text
DSH conversation  ──► cutflow_* tools ─┐
                                       ├─► ProjectStore (atomic JSON, revisions, undo, events)
Cutflow React UI  ──► HTTP API ────────┘                 │
                                                           ▼ only on explicit export
                                         ExportManager ─► RenderPlanner ─► FFmpeg → MP4
```

- `src/host/engine.js` is a pure editing kernel. `store.js` persists projects, revisions, idempotency records and undo snapshots. `app.js` hosts the authenticated local HTTP/SSE API.
- `render.js` turns a project snapshot into an FFmpeg plan. The general path composites tracks clip-by-clip; the fast path for a single-source dense cut writes one filter script and decodes the source once.
- `src/client` is the React workbench, bundled to `client.js` by `scripts/build.mjs`. Styles are scoped under `.cutflow-root` and driven by DSH theme tokens.
- The authenticated download URL is served by the plugin's local route; export progress is polled through DSH tools and mirrored into the editor.

### Dense-cut fast path

When the main track is a contiguous set of same-source video segments (optionally prefixed by an opaque still title card), with only text and static image overlays besides it, Cutflow uses a single `jump-cut-concat` plan:

1. Decode the source once and `split` / `asplit`.
2. Cut video by frames and audio by samples, then concatenate picture and sound independently.
3. Rebuild monotonic timestamps so AAC does not drift across edit boundaries.
4. Composite transparent PNG/JPEG overlays in RGBA and keep burned captions above them with ASS.
5. For a still opening cover, prepend the still and delay the original soundtrack by the same duration; explicitly convert back to limited-range BT.709 `yuv420p`.

This path keeps a 149-cut project with eight static overlays and a two-second opening cover on a single decode. In the project's Windows validation build, video/audio positions stayed within 0.1 ms of source intent and the AAC output was decoded back for sample-level checks. Complex projects with video overlays or independent audio still use the general filter path.

## Configuration

| Setting                      | Default                                           | Notes                                                  |
| ---------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| `dataDir`                    | `$DSH_HOME/cutflow` (or user home `.dsh/cutflow`) | Projects JSON, managed assets, exports, temporary jobs |
| `ffmpegPath` / `ffprobePath` | Find on `PATH`                                    | Explicit absolute paths override                       |
| `allowedRoots`               | Workspace-based rules                             | Extra roots allowed for read-only reference media      |
| `maxUploadBytes`             | `4294967296` (4 GiB)                              | Copy-based upload limit                                |
| `preset` / `crf`             | `veryfast` / `23`                                 | libx264 output controls                                |

Data layout under `dataDir`: `projects/*.json`, `assets/` (managed copies and cached posters), `exports/*.mp4`, and transient `jobs/<jobId>/`. The original files used through read-only references are never modified. Back up projects and media separately as needed.

## Privacy and local-first behavior

- Cutflow itself makes no external network requests and contains no telemetry or cloud service.
- Project data and generated media are stored locally under `dataDir`. API access uses DSH's authenticated `webServer` with its own same-origin checks.
- **What the AI can see:** when you use DSH tools, tool arguments/results (project metadata, clip names, captions, paths, etc.) are part of your DSH conversation and are handled under your DSH/model configuration. Read-only reference media stays on disk; Cutflow does not upload it to a third party.
- **Subtitle files:** the original `.srt/.vtt` stays in its folder and is never copied into the media library. Cutflow reads it to build captions; it writes the file only on an explicit save in the built-in editor. External-editor saves are detected by a local content-hash poll.
- API request bodies, uploads, project JSON and reference paths are validated. Text burned through libass is escaped so user-supplied ASS override syntax cannot inject styling directives.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data model, endpoints, timeline invariants and export planner in detail.

## Development

```sh
pnpm install --ignore-scripts
pnpm run dev      # standalone React UI + same Host API; no DSH needed for UI iteration
pnpm run build    # regenerate client.js (DSH Client Loader module)
pnpm test         # 24 Node tests: engine, render plans, real export, store, tools/HTTP, subtitle assets/editor
pnpm run test:e2e # 4 Edge browser E2E tests with real FFmpeg export, subtitle hot-reload and built-in editing
pnpm run check    # build + unit/integration suite
```

`pnpm run dev` prints a local URL such as `http://127.0.0.1:4319/?session=dev&workspace=<absolute-workspace>`. E2E runs the project's own standalone page and does not read your personal browser profile. Set `EDGE` in `tests/browser.e2e.mjs` if Edge is installed elsewhere.

### Project layout

```text
dsh-cutflow/
  index.js                    DSH Host entry: authenticated routes + tools
  client.js                   built DSH Client module (generated by scripts/build.mjs)
  cordis.patch.yml            DSH bundle contribution
  icon.svg, locale/           original icon and display metadata
  src/host/
    engine.js                 pure non-destructive editing kernel and validation
    store.js                  atomic JSON, revisions, idempotency, undo/redo
    subtitles.js              .srt/.vtt parser and encoding helpers (UTF-8/UTF-16/GB18030, SRT/WebVTT)
    media.js                  ffprobe metadata, poster cache, uploads/references
    http.js, app.js           HTTP/Range/SSE/auth and request handling
    ass.js                    ASS title/caption generation and escaping
    render.js                 project → deterministic FFmpeg plan
    exporter.js               export queue, progress, cancel, frozen snapshots
    tools.js                  DSH tool contracts
  src/client/                 React workbench: App, Stage, Timeline, Library, Inspector, ExportDialog, SubtitleEditorDialog
  scripts/                    esbuild bundle, standalone dev server
  tests/                      node:test units/integration + Playwright browser E2E
  docs/                       architecture + screenshots
```

## Current scope and limitations

Cutflow is a focused first release, not a replacement for a full professional NLE. It does **not** yet implement transitions, color grading, keyframes, waveform/fade curves, built-in speech recognition, proxy transcoding, multicam, or reusable per-segment render caching. Preview depends on codecs the browser can decode (H.264/AAC MP4 is the safest). Undo history lives in the plugin process and resets on restart. Exports render the full timeline deterministically rather than reusing unchanged segments.

Subtitle-file editing is intentionally plain-text and limited to `.srt` / `.vtt`. Edits made in Cutflow are validated before write-back; external saves keep the last good caption track on parse failure and recover on the next valid save. The subtitle text editor edits subtitle text, not burned-in video pixels: after changing captions, export again to produce a new MP4.

## Acknowledgements

The original design studied the native conversation-view ergonomics of [lovstudio/dsh-video-studio](https://github.com/lovstudio/dsh-video-studio) and deterministic transactional editing ideas in [MartinDelophy/dsh-timeline-studio-plugin](https://github.com/MartinDelophy/dsh-timeline-studio-plugin). Cutflow's editing kernel, UI, preview pipeline and exporter are independently implemented and do not depend on those repositories, Remotion, WebGPU or an external editor.

## License

[MIT](LICENSE) © Cutflow contributors. Third-party names are used only for identification; their projects remain under their own licenses.
