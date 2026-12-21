# Subtitle files as editable library assets (Cutflow 0.2.1)

Cutflow can reference a plain-text subtitle file (`.srt` or `.vtt`) from the left library. Its cues become normal editable caption clips, and the original file stays the live source of truth. Click **打开** on the asset card to edit the file inside Cutflow and save, or edit it in Notepad / VS Code / any external subtitle editor and save: either way the caption track reloads automatically. No chat message, re-import, render or browser refresh is needed.

## Use it

1. Open the **剪辑** tab → left **素材库** → **引用素材**.
2. Pick (or paste the absolute path of) a `.srt` / `.vtt` file. The dialog lists subtitle files with the `字幕文件` kind.
3. On first reference the file is registered as `kind: "subtitle"`, `sourceType: "reference"` and its cues are loaded to the `caption` track immediately. The asset card shows `字幕文件 · N 条`, `自动同步中`, and a **重新载入** button.
4. Click **打开** on the subtitle asset card to open Cutflow's built-in text editor. It loads the original SRT/VTT text; edit it and press **保存并刷新字幕轨** (or Ctrl+S). The Host validates the whole draft first, writes the original file atomically in its original encoding/EOL where supported, reparses it and bumps the project revision. Invalid drafts stay in the editor with a clear error and never touch the file or last good captions. `baseHash` rejects a stale draft if another program changed the file in the meantime.
5. Alternatively edit the original file in any external editor and save. Within about 0.5 s a content-hash poll detects the save, parses the file again, updates the caption track and bumps the project revision. The open editor view updates through the existing project SSE stream and shows a confirmation toast.
6. **重新载入** explicitly re-reads the same file now. If another subtitle asset is loaded via the card button, it replaces the current caption track (undoable).

### What happens to captions and styles

- First reference or switching to a different subtitle source replaces the existing `caption` clips (other tracks such as video/title/overlay/audio are untouched). Existing caption clip IDs and styles are reused by position, so a previously styled track keeps its look.
- Later saves of the same active file replace only clips carrying its `subtitleAssetId`. A manual caption added later (or a duplicated caption) is not owned by the file and survives.
- Editing a linked caption inside Cutflow still works, but the next successful save of the original subtitle file overwrites it. The Inspector shows a yellow note explaining this when a linked caption is selected.
- Invalid intermediate saves (a truncated file, bad timecode, empty text) never change the project revision or the last good captions. An error toast appears; the next valid save recovers automatically.
- `subtitleSource` on the project records the active asset id, cue count, duration, hash, size, mtime and last sync time. Each generated clip has `subtitleAssetId` for provenance.

### Supported input

- SubRip `.srt` and WebVTT `.vtt`, including optional cue identifiers, VTT settings/`NOTE`/`STYLE`/`REGION` blocks, multiline cues, common `<b>/<i>/<font>` markup, `{\an8}`-style override tags.
- UTF-8 (with or without BOM), UTF-16 LE/BE, and GB18030 fallback for legacy Chinese files.
- Cutflow's limits still apply: each cue must be at least 100 ms (caption clip minimum) and within the 6-hour timeline limit; bad cues are reported as `INVALID_SUBTITLE` with a Chinese message and never written to the source file.

### Important boundary

Subtitle files are **referenced by original path** so the path you edit is unambiguous. Dragging/dropping or picking a subtitle in the upload-copy fallback returns `SUBTITLE_REFERENCE_ONLY` and asks you to use **引用素材** instead. Cutflow does not copy the subtitle into `assets/`, and never modifies it merely by referencing/reading/polling. It writes the original file **only** on an explicit save from the built-in editor (or on the external editor's own save, performed by that editor). `.srt/.vtt` are accepted by the directory listing and reference dialog; ordinary video/image/audio behavior is unchanged.

## Implementation map

| File | Role |
|---|---|
| `src/host/subtitles.js` | pure parser + decoding + validation + encoding/EOL helpers for explicit in-app save |
| `src/host/media.js` / `constants.js` | subtitle kind/extensions/MIME; `probeMedia` returns cueCount/duration |
| `src/host/store.js` | subtitle reference auto-attach, transactional replace/sync with id/style reuse, `readSubtitleAsset`, validated atomic `saveSubtitleAsset` with stale-draft conflict protection, content-hash watcher (`checkSubtitleFiles`), undo snapshots, error events without revision change |
| `src/host/app.js` | `GET/PUT /cutflow/api/projects/:id/assets/:assetId/subtitle` read/save for editor; `POST .../subtitle/load` manual reload; API version 0.2.1 |
| `src/host/tools.js` | `cutflow_import_asset` accepts `.srt/.vtt`, reports subtitleAttached/cueCount; inspect shows subtitleSource |
| `src/client/Library.jsx` / `SubtitleEditorDialog.jsx` / `ReferenceDialog.jsx` / `Inspector.jsx` | subtitle card icon/label/actions (打开 / 重新载入), built-in textarea editor with Ctrl+S/save/dirty/reload/error states, automatic-sync badge, source note, `.srt/.vtt` file listing |
| `src/client/App.jsx` / `api.js` / `i18n.js` | reference confirmation toast, SSE auto-reload toast/error toast, manual reload callback, editor open/save state and project/history adoption |

## Verification

- `tests/subtitles.test.mjs`: parser formats/encodings/errors; store auto-load, id/style reuse, hot reload on external save, added cues, later manual captions kept, invalid save no-op + recovery, upload-copy rejection; HTTP flow including directory listing, reference auto-attach, editor GET/PUT validation + atomic writeback + stale hash conflict + caption refresh without watcher double-bump, manual reload endpoint.
- `tests/subtitle.e2e.mjs`: real Edge + dev server + real browser UI: library reference dialog selects `.srt`, auto-loads captions, stage preview updates after external save with toast, Inspector source note, manual reload button, bad save keeps last good captions, recovery after fix; built-in editor opens raw SRT, edits and saves to original, refreshes preview, retains invalid draft with error, rejects invalid write, then saves fix.
- Full final run at 2026-12-21: `node --test tests/*.test.mjs` **24/24 pass**; `node --test tests/*.e2e.mjs` **4/4 pass**.
- Manual desktop smoke test after plugin reload: importing a small `.srt` into an empty project created two subtitle-linked captions; editing the original file externally refreshed the caption text through the watcher with no client action. The temporary test project and fixture were removed afterwards.
