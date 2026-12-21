# Cutflow for DeepSeek Harness

**在对话里改字幕、挪片段、加画面，改的是毫秒级时间线数据，而不是把整部视频重新生成一遍。**

[English](README.md) | 简体中文

Cutflow 是一个开源、本地优先、非破坏性的人机协作视频剪辑工作台，作为原生视图运行在 **DeepSeek Harness（DSH）** 的会话里。你用自然语言描述修改，模型调用确定的 Cutflow 工具修改同一条时间线，你在旁边实时看到结果、继续手动精修。只有明确点击/要求导出时，才启动编码。

![Cutflow 编辑器：原生预览、画中画叠加、字幕与时间线](docs/screenshots/editor-light.png)

> 截图是 Cutflow 真实 React 界面与真实 Host API，用合成演示素材驱动。安装到 DSH 后，它以原生 **剪辑 / Cutflow** 视图标签出现。

## 为什么是 Cutflow

很多 AI 视频工具把每次改字幕、挪标题都当成一次重新生成。Cutflow 把“编辑”和“渲染”彻底拆开：

| 动作 | 实际改变什么 | 是否编码 |
|---|---|---:|
| 导入素材 | 探测时长/分辨率；上传才拷贝，引用则原地只读 | 否 |
| 人改或让 AI 改字幕 | 工程 JSON 的 `text/style` 与一次新 revision | **否** |
| 拖动、裁剪、分割、复制、删除 | 工程 JSON 的起止/入点/参数与可撤销版本 | **否** |
| 加画中画、图片、标题或音轨 | 增加一条片段或叠加层记录 | **否** |
| 播放预览 | 浏览器原生视频/音频/DOM 层跟随同一个播放头 | **否** |
| **导出 MP4** | 固定指定 revision，交给独立 FFmpeg 任务 | **是，仅此时** |

## 核心特性

- **人和 AI 共用一条时间线。** 界面与模型通过带 revision 的事务读改同一工程。
- **非破坏性。** 视频、图片和音频源文件不会被重写；裁剪只改 `sourceInMs`、片段时长与输出位置。字幕文件也只会在你明确点击 Cutflow 内置字幕编辑器的保存按钮时写回原文件。
- **大素材只读引用。** 硬盘上的长视频留在原处，只登记元数据并缓存小缩略图；需要时仍可选“上传副本”。
- **五条语义轨道。** 主画面、叠加、标题、字幕、音频；支持拖动、裁剪、分割、复制、删除、撤销/重做。
- **字幕文件也是可编辑的素材库成员（0.2.1）。** 引用 `.srt` / `.vtt` 后，字幕 cue 立即载入字幕轨（沿用现有样式和片段 ID）。点素材卡的 **打开** 可在 Cutflow 内置编辑器里直接修改原文；点 **保存并刷新字幕轨** 会先校验整份草稿，再原子写回原文件并作为新 revision 重新加载字幕轨。你也可以继续用记事本 / VS Code 改原文件保存：本地内容哈希监听约 0.5 秒内检测到变化并通过 SSE 自动重载字幕轨，不需要对话、重新导入、渲染或刷新页面。无效草稿不会覆盖原文件或上次正确字幕；别人已改过磁盘文件时，过期的编辑器草稿会收到冲突提示而不会强行覆盖。上传副本不参与同步——请引用原路径，保证要编辑的文件明确。详见 [docs/SUBTITLE_ASSETS.md](docs/SUBTITLE_ASSETS.md)。
- **实时预览。** 视频、声音、贴图与样式字幕按同一播放头显示，只挂载播放头附近的视频解码器。
- **快速密集剪辑路径。** 同一原素材剪成大量 jump cut 时只解码一次，用 FFmpeg 脚本按帧/采样点精确拼接；支持静态透明 PNG/JPEG、码率可控的导出以及可选静帧片头封面。
- **显式、可复现导出。** 开始导出时冻结 revision；之后继续改不会影响已提交任务。输出 H.264 `yuv420p` + AAC 48kHz stereo，MP4 带 `+faststart`。
- **AI 动作看得见。** 剪辑页显示工具调用/导出进度，AI 改过的片段有标记；人再改后标记消失。
- **Host 运行时零 npm 依赖。** 只用 Node 内置模块与系统 FFmpeg/ffprobe；React 由 DSH 提供，esbuild/Playwright 等仅开发时使用。

![Cutflow 深色主题](docs/screenshots/editor.png)

## 环境要求

- 可加载本地 Cordis/DSH bundle 的 DSH 桌面版。本版本主要开发与实测环境：**DSH desktop `0.3.0-rc.4`**。
- **Node.js ≥ 22.12**（构建/测试需要）；已发布入口自带打包好的 `client.js`，普通安装无须先构建。
- **FFmpeg 与 ffprobe** 在 `PATH`，或通过配置指定绝对路径。验证环境为 **FFmpeg 9.0.2 full build**，包含 `libx264`、原生 `aac`、ASS/libass 与 `alimiter`。缺少相应组件的 FFmpeg 无法导出对应功能。
- 只有开发/构建时才需要 `pnpm`（或 npm）。

界面是 Web 技术，Host 用 Node 跨平台 API。自动化浏览器测试当前默认使用 Windows 默认安装路径的 Microsoft Edge；其他系统请调整 `tests/browser.e2e.mjs` 中的 `EDGE`。

## 安装

克隆本仓库，然后把目录作为本地 DSH 插件加入：

```sh
git clone https://github.com/harlly88/dsh-cutflow.git
cd dsh-cutflow
dsh plugin --profile <your-profile> add "$(pwd)"
```

PowerShell：

```powershell
git clone https://github.com/harlly88/dsh-cutflow.git
Set-Location dsh-cutflow
dsh plugin --profile desktop add (Get-Location).Path
```

也可以在 DSH 的 Plugin Manager 界面里选择这个文件夹作为本地目录插件。仓库已包含构建好的 `client.js`，直接加载发布版本不需要再安装依赖。重载/重启后，在新一轮对话的工具声明与原生视图标签里应能看到 `cutflow_*` 和 **剪辑 / Cutflow**。

> 公开包名为 `dsh-cutflow`。如果你以前装过其他包名的私有开发版，请先移除旧 bundle，再加入本目录，避免两份同 ID 客户端/工具注册。

### 可选 Host 配置

```yaml
- id: cutflow
  name: 'dsh-cutflow'
  config:
    dataDir: '/path/to/cutflow-data'          # 默认 $DSH_HOME/cutflow
    ffmpegPath: '/path/to/ffmpeg'
    ffprobePath: '/path/to/ffprobe'
    allowedRoots: ['/path/to/raw-material']
    maxUploadBytes: 4294967296
    preset: veryfast
    crf: 23
```

也识别环境变量 `CUTFLOW_DATA_DIR`、`CUTFLOW_FFMPEG`、`CUTFLOW_FFPROBE`。

## 在 DSH 里开始使用

1. 打开一个 DSH 会话，切到原生 **剪辑 / Cutflow** 视图。
2. 导入视频，或明确把工作区内的本地文件注册为只读引用。
3. 在对话里让 AI 改这条时间线，例如：
   - “先读取当前 Cutflow 工程，把前两句里多余的气口删掉，后面的字幕同步前移。”
   - “在 00:05 加一个两秒标题，白色半粗字、半透明深色底。”
   - “先读最新 revision，把画中画移到右上角，再 dry-run 这次事务。”
4. 在时间线与预览里自己检查，小修小改可以直接拖动/裁剪。
5. 满意后**明确要求导出**。查询任务直到 `completed`，用返回的下载地址拿 MP4。

AI 工具约定先 inspect 取当前 `expectedRevision`，编辑用原子批量事务，必要时 `dryRun`；**用户没有要成片时不调用导出**。人和 AI 同时改一个旧 revision 时会得到冲突并重读，而不是悄悄覆盖。

## 七个 DSH 原生工具

| 工具 | 用途 |
|---|---|
| `cutflow_create_project` | 新建空白工程，默认继承当前 DSH 会话工作区 |
| `cutflow_list_projects` | 列出本地工程、revision、时长、片段/素材数量 |
| `cutflow_inspect_project` | 读取完整素材与片段、当前 revision、稳定 ID |
| `cutflow_import_asset` | 将工作区/allowedRoots 内的视频、图片、音频或 `.srt/.vtt` 字幕登记为只读引用，不复制原件；拒绝越界。引用字幕时解析为可编辑字幕并建立自动重载关联。 |
| `cutflow_edit` | 原子批量修改：加/改/删/复制/分割片段、设画幅、改名；支持 dryRun、幂等 requestId |
| `cutflow_export_video` | 固定当时 revision，提交导出任务 |
| `cutflow_export_status` | 查询进度或取消 |

事务示例：

```json
{
  "projectId": "prj_xxx",
  "expectedRevision": 12,
  "dryRun": true,
  "operations": [
    { "type": "update_clip", "clipId": "clip_xxx", "patch": { "text": "更干净的字幕" } },
    { "type": "add_clip", "track": "caption", "text": "第二句", "startMs": 4200, "durationMs": 1800 }
  ]
}
```

### 并发与持久化

- **乐观并发**：每次写入必须带当前 revision；过期写入返回 `REVISION_CONFLICT`。
- **幂等重试**：相同 `requestId` 命中已提交结果，不会重复添加片段。
- **纯函数编辑内核**：操作在副本上做整批校验，失败全部回滚，不留半截字幕或孤立片段。
- **原子落盘**：工程 JSON 经临时文件+重命名写入；撤销/重做按 revision 保存快照。
- **来源可见**：AI 工具修改通过 SSE 推送，界面在受影响片段上显示标记；人再次编辑该片段后自动清除。

## 工作原理

```text
DSH 对话  ──► cutflow_* 工具 ──┐
                               ├─► ProjectStore（原子 JSON、revision、撤销、事件）
Cutflow React 界面 ──► HTTP API ┘                 │
                                                   ▼ 仅用户明确要求导出
                                   ExportManager ─► RenderPlanner ─► FFmpeg → MP4
```

- `src/host/engine.js`：非破坏性编辑内核；`store.js`：持久化、版本、幂等、撤销；`app.js/http.js`：带鉴权的本地 HTTP/SSE API。
- `render.js`：把工程快照规划成 FFmpeg 命令。通用路径逐片合成；单源密集剪辑走单次解码快速路径。
- `src/client`：React 工作台，由 `scripts/build.mjs` 打包到 `client.js`；样式限定在 `.cutflow-root`，使用 DSH 主题 token。
- 导出下载通过插件本地鉴权路由提供；进度由 DSH 工具查询并同步显示在剪辑页。

### 单源密集 jump cut 快速路径

当主轨是连续的同一源视频片段（最前可有纯色静帧片头封面），其余只有文字和静态图片 overlay 时，`render.js` 生成一个 `jump-cut-concat` 计划：

1. 源素材只解码一次，`split` / `asplit`。
2. 视频按帧、音频按采样点裁剪，再分别对画面与声音 `concat`（避免配对 concat 自动拉齐时长导致漂移）。
3. 重建严格单调的时间戳，AAC 编码后逐段对位仍无累积偏移。
4. RGBA 合成静态透明 PNG/JPEG；ASS 标题/字幕最后渲染，保持在图形上层。
5. 有静帧片头时，把它的帧序列前置到主画面并 `adelay` 同步延迟原声；最终显式转回 TV-range BT.709 `yuv420p`。

项目在 Windows 实机验证过：149 个密集切段＋8 个静态叠加＋2 秒静帧片头仍走一次源解码，正片切点相对源素材误差 <0.1ms，导出音频回解码逐段核对无偏移。含视频画中画/独立音轨等复杂项目仍走通用逐片段滤镜路径。

## 配置

| 配置 | 默认 | 说明 |
|---|---|---|
| `dataDir` | `$DSH_HOME/cutflow`（或用户目录下 `.dsh/cutflow`） | 工程 JSON、托管素材、导出、临时任务 |
| `ffmpegPath` / `ffprobePath` | `PATH` 查找 | 显式绝对路径优先 |
| `allowedRoots` | 工作区规则 | 额外允许只读引用的根目录 |
| `maxUploadBytes` | `4294967296`（4 GiB） | “上传副本”的单文件上限 |
| `preset` / `crf` | `veryfast` / `23` | libx264 输出控制 |

`dataDir` 内：`projects/*.json`、`assets/`（上传副本与小缩略图）、`exports/*.mp4`、临时 `jobs/<jobId>/`。只读引用的原文件不会被改写。请按需单独备份工程与素材。

## 隐私与本地优先

- Cutflow 插件本身不发外部网络请求，没有遥测，也不依赖云端服务。
- 工程数据、上传副本和导出文件保存在本地 `dataDir`；本地 API 复用 DSH 的鉴权 `webServer` 并做同源校验。
- **AI 能看到什么**：使用 DSH 工具时，工具参数/结果（工程元数据、片段名、字幕、路径等）属于你的 DSH 会话，按你的 DSH/模型配置处理。只读引用素材留在硬盘上，Cutflow 不会把它上传给第三方。
- **字幕文件**：原 `.srt/.vtt` 留在原文件夹，不复制到素材库。Cutflow 读取它以生成字幕轨；只有你在内置编辑器明确保存时才写回原文件。外部编辑器的保存由本地内容哈希轮询检测。
- 请求体、上传流、路径和工程字段都校验；用户文本写进 libass 前转义 ASS override 花括号/反斜杠/换行，避免字幕内容注入样式指令。

更完整的数据模型、HTTP 接口、不变式与导出规划见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 开发与测试

```sh
pnpm install --ignore-scripts
pnpm run dev       # 独立 React 界面 + 同一 Host API，不必打开 DSH 即可调 UI
pnpm run build     # 重新生成 client.js（DSH Client Loader 模块）
pnpm test          # 24项 Node 测试：内核、渲染计划、真实导出、存储、工具/HTTP、字幕素材/编辑器
pnpm run test:e2e  # 4项 Edge 浏览器端到端测试，含真实 FFmpeg 导出、字幕热重载和内置编辑
pnpm run check     # build + 单元/集成测试
```

`pnpm run dev` 会打印类似 `http://127.0.0.1:4319/?session=dev&workspace=<绝对路径>` 的本地地址。E2E 用自己的独立测试页，不读取个人浏览器配置；Edge 不在默认路径时调整测试中的 `EDGE`。

### 目录结构

```text
dsh-cutflow/
  index.js                    DSH Host 入口：鉴权路由与工具注册
  client.js                   已构建的 DSH Client 模块（scripts/build.mjs 生成）
  cordis.patch.yml            DSH bundle 贡献行
  icon.svg, locale/           原创图标与中英显示文案
  src/host/
    engine.js                 纯函数非破坏性编辑内核与校验
    store.js                  原子 JSON、revision、幂等、撤销/重做
    subtitles.js              .srt/.vtt 解析与编码（UTF-8/UTF-16/GB18030、SRT/WebVTT）
    media.js                  ffprobe 元数据、缩略图缓存、上传/引用
    http.js, app.js           HTTP/Range/SSE/鉴权与请求处理
    ass.js                    ASS 标题/字幕与转义
    render.js                 工程 → 确定性 FFmpeg 计划
    exporter.js               导出队列、进度、取消、冻结快照
    tools.js                  七个 DSH 工具契约
  src/client/                 App / Stage / Timeline / Library / Inspector / ExportDialog / SubtitleEditorDialog
  scripts/                    esbuild 构建、独立开发服务器
  tests/                      node:test 单测/集成 + Playwright 浏览器 E2E
  docs/                       架构文档与截图
```

## 当前边界

Cutflow 是能实际使用的第一版，不是完整的专业非线性剪辑器。目前**没有**转场、滤镜/调色、关键帧动画、音频波形与淡入淡出曲线、内置语音转写、代理转码、多机位、按未改动分段复用成片缓存。预览依赖浏览器原生解码，推荐 H.264/AAC MP4。撤销历史在插件进程内，重启清零。导出是全片确定性编码，不复用旧成片未改动片段——但任何编辑动作本身都不会触发编码。后续方向包括可复用的分段渲染缓存、可寻址的增量渲染、语音转写驱动字幕等。

字幕文件编辑有意限定为纯文本 `.srt` / `.vtt`。内置编辑器的修改会先校验再写回；外部保存若解析失败则保持上次正确字幕，下一次有效保存自动恢复。字幕编辑器只改字幕文本，不改已烧录的视频像素——修改后需要重新导出才能生成新的 MP4。

## 致谢

设计最初考察了 [lovstudio/dsh-video-studio](https://github.com/lovstudio/dsh-video-studio) 的原生会话视图体验，以及 [MartinDelophy/dsh-timeline-studio-plugin](https://github.com/MartinDelophy/dsh-timeline-studio-plugin) 的确定性事务编辑思想。Cutflow 的编辑内核、界面、预览与导出器均为独立实现，不依赖、不捆绑这两个项目，也不依赖 Remotion、WebGPU 或外部编辑器。

## 许可证

[MIT](LICENSE) © Cutflow contributors。第三方名称仅用于说明与致谢，各自项目遵循各自许可证。
