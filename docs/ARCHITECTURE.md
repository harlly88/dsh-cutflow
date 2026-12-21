# Cutflow 架构与接口

## 1. 总览

```text
┌──────────────── DeepSeek Harness Desktop 0.3.0-rc.4 ────────────────┐
│                                                                     │
│  DSH Chat / Agent ── cutflow_* 工具 ──────────────┐                 │
│                                                   ▼                 │
│  原生「剪辑」view ── React CutflowApp      CutflowHost             │
│       │                 │                  ├─ ProjectStore           │
│       │ fetch same-origin /cutflow/api     │   ├─ 内存缓存/串行队列  │
│       └──────────────────────────────────▶ │   ├─ 原子 JSON 写入    │
│                         ▲ SSE project/activity  ├─ 撤销/重做         │
│                         └────────────────── │   └─ 事件订阅          │
│                                             ├─ 编辑内核 engine.js    │
│                                             ├─ 本地素材库/探测        │
│                                             └─ ExportManager（显式）  │
│                                                        │            │
└────────────────────────────────────────────────────────┼────────────┘
                                                         ▼
                                        ffmpeg 子进程（仅导出按钮/工具触发）
```

- `index.js` 是唯一 DSH 适配层：`inject = ["webServer","tools"]`，用 `apply()` 创建 Host，把 `host.handler` 挂在 `webServer.register({kind:"prefix",path:"/cutflow",auth:"required"})`，并注册工具。
- `src/host/*` 与 `src/client/*` 不导入任何 DSH 私有包；因此同一套后端可用普通 `node:http` 启动独立开发服务器，同一套前端可在 headless Edge 做真实交互测试。
- 客户端是 `scripts/build.mjs` 用 esbuild 从 `src/client/dsh.jsx` 打包的惰性工厂，调用 `window.__ModuleLoader__.load({id:"dsh-cutflow",factory(require){...}})`；唯一外部 require 是宿主自带的 `react`。样式作为字符串经 `ctx.effect` 挂载/清理，所有选择器在 `.cutflow-root` 下。

## 2. 工程数据模型

```json
{
  "schemaVersion": 1,
  "id": "prj_2b22896ab9",
  "name": "我的剪辑",
  "revision": 7,
  "createdAt": "2026-12-19T14:48:12.000Z",
  "updatedAt": "2026-12-19T14:49:03.000Z",
  "canvas": { "width": 1920, "height": 1080, "fps": 30, "background": "#101418" },
  "sessionId": "session-…",
  "workspacePath": "C:\\video-projects\\workspace",
  "assets": [
    {
      "id": "asset_af220b297354", "name": "sample", "kind": "video",
      "mime": "video/mp4", "ext": ".mp4", "size": 1044753,
      "durationMs": 4000, "width": 640, "height": 360,
      "hasVideo": true, "hasAudio": true, "createdAt": "…"
    }
  ],
  "clips": [
    {
      "id": "clip_86257b3936", "track": "video", "type": "video",
      "name": "访谈素材", "assetId": "asset_af220b297354",
      "startMs": 0, "durationMs": 3500, "sourceInMs": 0,
      "frame": { "x": 0, "y": 0, "w": 1, "h": 1 },
      "opacity": 1, "volume": 1
    },
    {
      "id": "clip_f172ae8d45", "track": "caption", "type": "text",
      "name": "只改这一句…", "startMs": 1900, "durationMs": 1500,
      "text": "只改这一句字幕——无需重新渲染。",
      "style": {
        "fontSize": 68, "color": "#FFE066", "background": "#0B1220",
        "backgroundOpacity": 0.72, "bold": false, "align": "bottom"
      }
    }
  ],
  "appliedRequests": ["dsh-live-verification-001", "…"]
}
```

### 轨道与类型约束

| `track` | 允许 `type` | 关键字段 |
|---|---|---|
| `video` 主画面 | `video`, `image` | `assetId`, `startMs`, `durationMs`, `sourceInMs`(video), `frame`, `fit`(`contain`/`cover`), `opacity`, `volume`(video) |
| `overlay` 叠加 | `video`, `image` | 同上；未指定 `frame` 时内核默认铺满；界面素材卡「画中画」传入右上角 PiP 预设 `{x:.64,y:.08,w:.32,h:.30}` |
| `title` 标题 | `text` | `text`, `style`；默认顶部、大号、粗体、透明底带阴影 |
| `caption` 字幕 | `text` | `text`, `style`；默认底部、白字、72% 深色底 |
| `audio` 音频 | `audio` | `assetId`, `sourceInMs`, `volume` |

所有时间均为整数毫秒。单工程上限 6 小时；片段最短 100ms；单次最多 200 个操作。画布宽高须为 16–7680 的偶数，帧率整数 1–120。`frame` 归一化到 0..1 且不得越界；`volume/opacity/backgroundOpacity` 限制在 0..1；字号 12–400；颜色为 `#RRGGBB`。

视频/音频裁剪语义是非破坏性的：`sourceInMs` 记录从原素材哪个位置开始取样；`durationMs` 可取范围内任意裁剪；素材本身从不被改写。分割视频时右段 `sourceInMs += atMs - startMs`，因此两段连续播放与原来一致。

## 3. 编辑内核与事务

`src/host/engine.js` 的 `applyOperations(project, operations)`：

1. 深拷贝输入，绝不修改调用方。
2. 顺序应用操作到草稿；每步校验类型、范围、轨道、素材引用与源时长。
3. 对最终所有片段再验证一次。
4. 任何一步抛 `CutflowError` 即丢弃整个草稿；调用方不会持久化，也不会递增修订。
5. 成功返回新工程、人类可读摘要、变更片段 ID；`updatedAt` 由 store 在实际提交时更新。

`ProjectStore` 对每个项目维护 promise 串行队列，保护“读当前 → 比较修订 → 计算 → 写临时文件 → rename → 更新缓存 → 发事件 → 返回响应”整个过程。

- **重复请求**：检查 `requestId` 是否已经在 `appliedRequests`（最多保留 160 条）且早于修订冲突判断。重试返回 `duplicate:true`，不重复写入。
- **冲突**：`expectedRevision !== current.revision` 抛 `REVISION_CONFLICT`，details 带当前修订。
- **导入素材**：复制文件、探测、生成封面与工程修订在同一项目队列内；失败清理复制产物。导入不要求 `expectedRevision`，但返回新修订，AI 应使用返回值。
- **撤销/重做**：内存栈记录提交前快照，栈深 80，新编辑清空 redo；恢复时仍递增 `revision` 而不复用旧号。撤销导入只撤销工程引用，已复制的孤立素材文件不会自动删（避免误删可能被其他版本引用），可在后续维护中做 GC。历史不跨插件重启持久化。

## 4. HTTP API

Host 挂载约定：DSH 中前缀 `/cutflow` 且 `auth:"required"`；未认证直接由 DSH Connection 返回 401，请求不会进入 Cutflow。非 GET/HEAD 请求若带 `Origin`，其 host 必须与请求 `Host` 一致，否则 `403 ORIGIN_FORBIDDEN`。请求体上限 JSON 1 MiB，上传默认 4 GiB 可配置；所有响应 `X-Content-Type-Options: nosniff`，API `no-store`。

| 方法与路径（相对 `/cutflow`） | 功能 |
|---|---|
| `GET /api/health` | 服务信息（仍需 DSH 会话认证） |
| `GET /api/projects?sessionId=` | 工程摘要列表，可按会话过滤 |
| `POST /api/projects` | 新建工程：`name,width,height,fps,background,sessionId,workspacePath` |
| `GET /api/projects/:id` | 读取完整工程 |
| `POST /api/projects/:id/edit` | `{expectedRevision,operations,requestId}` → 原子编辑；调用方为人类 UI |
| `POST /api/projects/:id/undo` / `redo` | `{expectedRevision}` |
| `POST /api/projects/:id/assets?name=文件名` | 原始二进制流式上传，`application/octet-stream`；限制大小、临时文件清理、ffprobe 验证 |
| `GET /api/projects/:id/assets/:aid/file` | 托管素材，支持 `Range` → `206`、`416`、`HEAD` |
| `GET /api/projects/:id/assets/:aid/poster` | 视频缩略图 JPEG |
| `POST /api/projects/:id/render` | `{expectedRevision?}` → `202` 导出任务 |
| `GET /api/projects/:id/jobs` | 该工程导出任务列表 |
| `GET /api/jobs/:jobId` | 任务状态/进度 |
| `POST /api/jobs/:jobId/cancel` | 取消排队或终止运行中的 FFmpeg |
| `GET /api/jobs/:jobId/download` | `attachment` MP4，带 UTF-8 文件名 |
| `GET /api/projects/:id/events` | `text/event-stream`，先发当前工程，之后每次提交发 `event: project` + `event: activity` |

`activity` 示例：

```json
{
  "actor": "ai",
  "type": "edited",
  "revision": 7,
  "at": "2026-12-19T14:49:03.000Z",
  "summaries": ["修改 clip_f172ae8d45「…」：text、style"],
  "changedClipIds": ["clip_f172ae8d45"]
}
```

HTTP 人类编辑默认 `actor:"human"`。只有 Host 内部工具桥调用 store 时传 `actor:"ai"`，HTTP 请求体不能伪装该字段（`/edit` 不转发 body.actor）。界面只对 AI activity 显示「AI 已更新」并标记受影响片段；人类自己提交后清除这些片段的 AI 徽标。活动流与徽标是当前界面挂载期间的 UI 状态，不写回工程文件；权威历史仍是工程修订、保存的 JSON 与 DSH 会话里的工具调用记录。

### SSE 与保存状态

编辑提交是 HTTP 请求/响应；同一后端同时广播 SSE。客户端将用户操作放入本地 promise 串行链，始终用最新 `projectRef.revision` 提交下一个操作。若 AI 在两者之间先提交，人类这次得到 409，界面自动 `GET` 最新工程并提示同步，而不是覆盖。滑块、文字输入有本地即时显示/约 180ms 防抖，松手或停笔才提交一个修订。

## 5. 实时预览

- `Stage` 按 0..1 `frame` 将每个 visual clip 绝对定位到逻辑画布；外框用 `ResizeObserver` 计算等比缩放，内层保持工程宽高像素逻辑坐标，使字号/位置与导出 PlayRes 一致。
- 每个视频片段是独立 `<video preload="auto" playsInline>`，图片是 `<img>`。同一素材被多个片段引用时复用浏览器缓存/字节范围请求。
- 播放主时钟是 `requestAnimationFrame` 的单调墙钟增量（上限 120ms 防后台跳变），约 30fps 更新 React 时间码，播放到工程末自动暂停。活动视频调用 `.play()`；暂停/拖动时精确设 `currentTime=(sourceInMs+time-startMs)/1000`；播放中只在漂移超过约 0.48s 时纠偏，避免持续 seek 抖动。每个片段挂载时 `volume=clip.volume`。切换片段由 active 状态驱动旧元素暂停、新元素从正确源入点开始。
- 文字层在逻辑画布内用 CSS flex 上/中/下对齐，颜色/粗体/底色 RGBA/字号实时反映；字幕和标题绘制在所有视觉层之上。画中画是独立透明 RGBA 层，不存在“先渲染覆盖原视频”的步骤。
- 播放不加滤镜、不录屏、不创建 MediaRecorder、不生成中间视频文件。浏览器不支持的编码会显示该片段解码失败提示，但不影响保存或尝试 FFmpeg 导出。

## 6. 导出管线

`render.js` 纯函数 `buildRenderPlan(project, assetPaths, {outputPath,preset,crf})` 生成一条 FFmpeg 调用；`exporter.js` 才真正 spawn：

1. 读当前已保存工程；可选 `expectedRevision` 必须匹配。空时间线拒绝。最多同时活动任务 3 个；单 worker FIFO。
2. 建立 `jobs/<jobId>/`，写入 `captions.ass`（若有文字），FFmpeg cwd 在此，最终临时输出 `output.mp4`，成功后 rename 到 `exports/<jobId>.mp4`，最后删除任务目录。
3. 输入：
   - 基础 `color` 与 `anullsrc` 直接作为 filter source；
   - 每个 visual clip 一个独立输入：视频 `-ss sourceIn -t duration -i file`，图片 `-loop 1 -framerate fps -t duration -i file`；
   - 每个独立 audio clip 一个 `-ss -t -i`。
4. 每个图像层：`setpts → fps → scale(force_original_aspect_ratio=decrease) → pad(透明) → setsar=1 → format=rgba → colorchannelmixer=aa=opacity → 平移 PTS 到 start`，再以 `overlay=eof_action=pass:repeatlast=0:enable='between(t,start,end)'` 合到当前画布。先主轨后叠加轨，构建顺序确定。视频自带音频若有且 volume>0 同时 `[i:a]` 归一到 48k stereo、音量、`adelay=startMs:all=1`。
5. 所有音频标签连同静音底 `amix=inputs=N:duration=first:normalize=0,alimiter=limit=0.95:level=false`，所以无音轨项目也有合法静音 AAC，主视频原声、画中画里的原声、独立配乐可同时混合。
6. 文字最终写到 `captions.ass`：`PlayResX/Y` 等于工程宽高、`Microsoft YaHei`、颜色/透明度转 ASS 的 `&HAABBGGRR`、粗体、对齐映射 8/5/2、底部/顶部边距 6.5%、左右 5.5%。用户文本里的 `{}`、反斜杠替换为全角，换行转 `\N`，避免注入 ASS override 标签。
7. 视频 `format=yuv420p`（若有文字接 `ass=filename=captions.ass`），编码 libx264/preset/CRF、AAC192k/48k/stereo、`-t duration -movflags +faststart`。
8. stdout 读 `-progress pipe:1` 的 `out_time_us` 换算百分比；stderr 尾部保留用于失败诊断。取消 `child.kill()`；完成/失败/取消均清理不完整输出。

### 密集 jump cut 快速路径

当项目只有一条由不少于2个连续同源主轨 `video` 片段组成的时间线（`fit:"cover"`、全画幅、不透明度/音量1、无独立音频；主轨最前允许0–N个全画幅静帧图片作为片头），其余只有 `title`/`caption` 文字和 `overlay` 轨上的静态图片时，`buildRenderPlan` 返回 `mode:"jump-cut-concat"`：`Exporter` 把 FFmpeg 9 的 `-/filter_complex cutflow-filter.txt` 脚本写入任务目录。脚本一次 `split/asplit`，每段 `trim=start_frame:end_frame` / `atrim=start_sample:end_sample`，分别做 `concat=v=1:a=0` 与 `concat=v=0:a=1`（不要合成 v=1:a=1，否则 concat 会对齐音视频段时长而累积偏移），再分别 `vcat setpts=N/(fps*TB)` 与 `acat asetpts=N/SR/TB` 重建严格单调时间戳。视频帧数按累计输出毫秒取整分配，音频先重采样到 48 kHz 后按累计毫秒的样本边界分配，因此既保持每段源内容精确，又使最终 AAC 采样位置无漂移。静态图片 overlay 作为额外循环输入按 `frame/opacity/fit` 缩放与透明padding，在连续 RGBA 主画面上逐层 `overlay`，最后才应用 ASS 字幕。若有片头静帧，则循环输入做RGBA全画幅帧并经 `concat=n=lead+1:v=1:a=0` 前置在主画面前，原声用`adelay=introMs:all=1`；最终RGBA需显式`scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams`回到TV/BT.709，避免JPEG/RGBA协商成全范围yuvj420p。r14的150段+8图验证全部149镜头相对源误差≤0.062ms且PCM逐样本相同；r17以2秒静音封面前置后正片9,744帧/149镜头延迟均为0ms、片头PCM只有1LSB级量化值，输出yuv420p/tv/bt709。通用路径（视频overlay/独立音轨/其它多轨项目）保持逐片段滤镜实现不变。

**性能特性**：编辑/预览路径的复杂度与视频总时长无关；只有导出/导入缩略图/探测是重 I/O。预览并非录制，导出是单次整片编码，因此极长/高码率视频的显式导出仍可能需要等待；本版没有增量分段缓存。

## 7. 工具与安全边界

- 工具注册通过 `ctx.tools.register(raw Definition)`，`output.schema` 通用 object，`render` 返回 JSON 文本内容块。**工具返回的 canonical value 必须是无损 JSON**：无 `undefined` 属性。`inspectView` 只对存在的可选字段做条件展开，实机验证时曾捕获并修复这个问题。
- 工具描述是模型使用规范：先 list/inspect；编辑必须用读取的 revision；`dryRun` 可预演；普通编辑不调用 export；导出后轮询 status。`changedClipIds` 让模型知道 `add_clip`、`split_clip`、`duplicate_clip` 新生成的稳定 ID。
- `cutflow_import_asset` 用 `realpath` 解析源文件及候选根，检查路径是否位于真实工程工作区、当前会话 cwd 或配置 allowedRoots 内，要求是普通文件并限制扩展名；工程路径来自创建它时的 DSH 会话元数据，不取自模型参数。素材复制到库，源目录不会被修改。
- HTTP 路由在 DSH 中要求认证；未认证探测返回 401。写入检查 Origin=Host；文件名清理控制字符/路径分隔符；所有资源 ID 受白名单正则约束并映射到固定目录。上传是流式有上限，不把大视频整块读入内存；读素材用流式 Range。没有遥测、外部网络请求或模型上传。
- 卸载时 `ctx.effect` 清理 HTTP 路由并 `host.dispose()` 取消导出/等待子进程。卸载应用层 bundle 后 profile 依赖、锁文件与默认数据目录不由插件自行删除——管理由 DSH Plugin Manager 负责。

## 8. 客户端结构与可访问性

- `App.jsx`：加载/自动建工程、工程切换、SSE、串行提交、AI 标记/动态、播放时钟、快捷键、上传、导出轮询、错误 toast。`inert` 背景在导出模态打开时生效；禁用或无效操作有 `disabled`/原因。
- `Timeline.jsx`：106px sticky 轨道标签 + 可滚动刻度/泳道；点击/拖动刻度 scrub；片段指针捕获拖动、实时 ghost 计算（约束源入点、最短长度、素材可用范围、最大时间线）；左右 12px hit area；键盘可聚焦片段并 Enter/Space 选中。刻度间隔随缩放自适应。
- `Inspector.jsx`：本地草稿控件在 AI/撤销导致属性值变化时同步；文本 180ms 防抖；数值失焦/Enter 提交；滑块拖动只预览松手提交；空白工程时显示画幅预设、fps、概览；文字片段显示上下文按钮、排版与字幕可读性保护；overlay 显示 PiP/居中/满屏预设和百分比几何；所有画面片段可切换 `contain`/`cover`。导出 ASS 对长中文句不会自动按词折行，因此长字幕应在工程文本中显式换行（预览 CSS 与导出 libass 都尊重换行）。
- `ExportDialog.jsx`：打开记录触发焦点、聚焦主 CTA、Tab/Shift+Tab 循环限制在对话框内、阶段变化移焦到新主操作、Esc/完成关闭恢复触发元素；`role=dialog aria-modal=true`。
- 支持 `prefers-reduced-motion`；图标为内联 SVG `aria-hidden`；原生按钮/表单有可见标签或 aria-label；装饰与内容层次分开。
- 响应式：1440 标准三栏；≤1240 隐藏次要「编辑不渲染」保留实时与 AI 状态；≤1130 收窄侧栏素材缩略图并隐藏时间线提示；≤1020 隐藏 AI 状态仅保留实时；≤940 隐藏 header story、品牌副标题、保存文字以让编辑区可用。已在 1100×760 实拍检查。更窄的移动布局不属于本版目标。

### 0.1.1 反馈修订：引用素材、任务镜像与预览资源边界

- **素材二进制与元数据分离**：托管上传的 asset 没有 `sourceType`（按 `managed` 兼容），文件在 `assets/<id><ext>`。新引用的 asset 写 `sourceType:"reference"`, `sourcePath`（realpath 后的绝对路径）, `linkedAt`；`getAssetFiles` 对引用返回原始文件和小海报 `cache/posters/<id>.poster.jpg`。API 上传（`assets` multipart/octet-stream）仍走旧 `importAssetFromTemp`；`POST assets/reference` 与 AI `cutflow_import_asset` 走 `referenceAssetFromPath`，同路径幂等、不复制视频。`GET /api/fs/list?path=` 只读列目录和受支持媒体，供本地 UI 对话框浏览。历史 managed asset 无需迁移即可用。
- **任务事件不是工程变更**：`ProjectStore.recordActivity` 只更新内存 Map，不发 project revision；`#emit(null, event)` 仅把 meta 推给订阅者。工具 execute 包装与 `ExportManager.onEvent` 为事件源；SSE 连接先发 `activity-history` 再实时 `activity`，App 按 id 合并 run→complete/fail/cancel，不将 store commit 的 `edited/asset_imported` 当任务重复插入。已用导出 jobId 自动进入轮询/展示；镜像 best-effort，失败不影响业务。
- **预览只保留活动窗口**：Stage 的 `visibleVisuals = activeVisuals + playing时每轨最多下一个1500ms内video`。非活动/离开的 VideoSurface 不渲染或 unmount cleanup 释放 decoder。不能把150路 video 全部 preload；这是浏览器原生的最大内存来源。播放时钟仍按 rAF 驱动，但 Library/Inspector/ExportDialog 的 props 在帧间稳定，React.memo 避免整树重算。时间线仍需随播放头重绘，若后续更大项目可再拆分 playhead 到独立层。

### 0.2.1 Subtitle files as editable library assets

- **Asset kind `subtitle`**: `SUBTITLE_EXTENSIONS = {".srt", ".vtt"}`; `mediaKindForExtension` returns `subtitle`. `probeMedia` skips ffprobe for subtitles and returns `mime`, `durationMs` (last cue end), `cueCount`, `subtitleFormat`. Upload-copy import is rejected with `SUBTITLE_REFERENCE_ONLY`; subtitles must be referenced from their original path. `GET /api/fs/list` lists `.srt/.vtt` entries with `kind:"subtitle"`.
- **Parser** (`src/host/subtitles.js`): pure SRT/WebVTT parser; UTF-8 (+BOM), UTF-16 LE/BE, GB18030 fallback; multiline cues, common inline tags, VTT settings/`NOTE`/`STYLE`/`REGION`; validates timecodes, ordering, text length and timeline limits. Invalid input raises `INVALID_SUBTITLE` (HTTP 422).
- **Project state**: `subtitleSource = {assetId, format, cueCount, durationMs, sourceHash, sourceSize, sourceMtimeMs, syncedAt}` names the one active subtitle source. Generated caption clips carry `subtitleAssetId`; `engine.validateClip` checks that the asset exists and is a subtitle; duplicated captions drop the provenance. A referenced `.srt/.vtt` asset stays on its original path, is never copied into `assets/`, and only an explicit in-app save writes it.
- **Auto attach**: `referenceAssetFromPath` commits the reference then calls `attachSubtitleAsset(reason:"attach")`. First attach/switch replaces current caption clips while reusing existing IDs/styles by position; later reloads of the same source replace only clips carrying its `subtitleAssetId`, so manually added captions survive. Each sync clones the project, bumps revision once, pushes an undo snapshot and emits project + activity (`subtitle-attached`, `subtitle-reloaded`, `subtitle-linked`, `subtitle-edited`), never an AI task log entry.
- **Watch / reload**: `ProjectStore.checkSubtitleFiles()` is a content-hash poll (default 500 ms; unref timer; `dispose()` clears it). Changed original → serialized parse + caption replacement + project SSE event. A malformed intermediate save emits `subtitle-sync-error` with no revision change and keeps the last good captions; a later valid save recovers. The queued watch task re-checks `sourceHash` to avoid a duplicate bump after an in-app save. `POST /api/projects/:id/assets/:aid/subtitle/load` forces a manual reload.
- **Built-in editor API**: `GET /api/projects/:id/assets/:aid/subtitle` returns decoded LF-normalized original text, `baseHash`, encoding/EOL, cue count and duration without changing revision. `PUT` with `{text, baseHash}` validates the whole draft before touching disk, rejects a stale `baseHash` with `SUBTITLE_STALE` (409), writes a temp sibling then atomic `rename` using original UTF-8 BOM/UTF-16/EOL when available, reparses via the normal sync path and returns the new project revision. Temp write failure raises `SUBTITLE_WRITE_FAILED`; unexpected post-write sync errors restore prior bytes.
- **Client**: `Library.jsx` adds subtitle card label/count/auto-sync badge plus **Open / Reload** actions; `SubtitleEditorDialog.jsx` is a fixed-position accessible textarea editor with dirty/saved/error states, Ctrl+S, reload-from-disk, stale-base-hash conflict errors and unsaved-close confirmation. `App.jsx` handles `subtitle-open`, `subtitle-saved` and SSE auto-reload/error toasts; `Inspector.jsx` shows the source note on linked captions.
- **Tests**: `tests/subtitles.test.mjs` covers parser/encoding, store sync/reload/error recovery, manual captions, API read/save/stale/invalid and upload rejection. `tests/subtitle.e2e.mjs` covers library reference, live preview update, external-save toast, editor open/edit/save, invalid draft retention and recovery in real Edge. Version 0.2.1 test totals: 24 unit/integration, 4 browser E2E.
