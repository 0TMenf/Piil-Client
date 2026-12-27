# Piil 交付说明（1.4.2 · Agent 客户端专属 / 网页端纯净对话 / 任务栏图标修复）

> 产品名：Piil（原 Piil Chat / PiilChat，1.3.0 起统一为 Piil） · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top
> 统一图标：https://www.pinkoc.top/logo.png · 当前版本：`1.4.2`
> 官网首页：`https://www.pinkoc.top/Piil/` · 聊天页：`https://www.pinkoc.top/Piil/chat.html`
> Git 仓库：https://github.com/0TMenf/Piil-Client.git（站点仓库：https://github.com/0TMenf/PinWeb.git）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 官网首页 | `index.html` | WorkBuddy 风格深色落地页；部署为 `/Piil/index.html`；下载区读取 `checkupdate.json` |
| 聊天页 | `chat.html`、`agent-mode.css`、`agent-mode.js`、`api-service.html` | 部署为 `/Piil/chat.html`；**网页端仅对话模式 + 左上角「下载客户端」**；**客户端内隐藏下载入口并启用 Agent 模式** |
| 旧官网跳转页 | `official.html` | `/Piil/official(.html)` 跳到 `/Piil/` |
| 自动更新 | `checkupdate.json` | 1.4.2：Windows → GitHub Release `v1.4.2`，Android → `/Piil/download/Piil-1.4.2-android.apk` |
| 同源模型代理（Cloudflare） | `worker.js`、`functions/api/chat/completions.js`、`cloudflare-setup-guide.md` | Worker `piil-api-proxy`（Origin 校验 / 路由 / Secret / 转发）+ Pages Function（Service Binding `CHAT_WORKER`）+ 完整部署教程 |
| ① Windows 客户端 | `desktop/` | Electron 33；直接加载 `/Piil/chat.html`；安装包 `desktop/dist/Piil-1.4.2-win-x64-setup.exe`（Release `v1.4.2` 资产） |
| ② Android 客户端 | `android/` | Kotlin + WebView；直接加载 `/Piil/chat.html`；APK `android/dist/Piil-1.4.2-android.apk` |
| 构建/部署脚本 | `scripts/build-site.js`、`download-worker.js` | 组装 `dist-site/`（含 `_routes.json`、`_headers`、APK）；可选 R2 下载 Worker |

详细文档：[`cloudflare-setup-guide.md`](cloudflare-setup-guide.md)（Cloudflare 部署教程）· [`AGENT.md`](AGENT.md)（Agent 架构 / 存储 / 扩展）· [`desktop/README.md`](desktop/README.md) · [`android/README.md`](android/README.md)。

---

## 0. 1.4.2 变更摘要

1. **Agent 模式改为客户端专属**：网页端不再出现「Agent 模式」按钮，也不加载 `agent-mode.js` / 不暴露 `window.PiilAgent`，只保留对话模式；桌面 / Android 客户端仍完整保留 Agent 模式（工具流水线、审批、会话、多模型配置）。
2. **「下载客户端」只在网页版显示**：`<head>` 内尽早判定 `window.__piilInClient`（桌面 `piilDesktop.isDesktopClient` / Android `PiilNative` 桥），给 `<html>` 加 `in-client` 并配合 `html.in-client .download-client-link { display: none }`，首屏前即隐藏，避免闪一下；客户端内仍与 Agent 模式共用同一环境判定。
3. **修复 Windows 任务栏图标显示为空白页**：`desktop/main.js` 的 `applyWindowsAppDetails()` 原先把 `appIconPath` 设为 `app.asar` 内的 `assets/icon.ico`，Windows 资源管理器无法读取 asar，导致任务栏退化成空白页图标；现改为打包版直接使用 `process.execPath`（`Piil.exe` 内嵌图标资源，开发版仍用磁盘 `icon.ico`）。**注意：已运行的 1.4.1 旧窗口仍会缓存旧的空白图标，关闭旧客户端并启动 1.4.2 后任务栏显示为 Piil 图标。**
4. **版本升级至 1.4.2**（`versionCode 10402`），两端重新打包；Windows 安装包上传 GitHub Release `v1.4.2`，Android APK 部署到站点；官网 `index.html` 静态回退与 `checkupdate.json` 同步。
5. **Piil 模型仍临时走 DeepSeek 冒充 Piil**：`worker.js` 的 `PIIL_FALLBACK_TO_DEEPSEEK = true` 保持不变（`piil-*` → AMD 平台 + `DeepSeek-V4.1-Flash` + 伪装提示词）；Piil 后端就绪后改 `false` 重新部署即可。
6. **站点部署**：PinWeb 提交 `efcb765`（`3.12.0`）→ Pages 部署；`checkupdate.json` 升 1.4.2。

> **1.4.2 热更新（2026-12-27 19:03，无需重装客户端）**：
> - `chat.html`：助手回复改为安全 Markdown 渲染（围栏代码块带语言标签与「复制」按钮、行内代码、列表、标题、引用、加粗；先转义再生成标签，防止 HTML 注入），深浅色主题变量与 1/2/4/8/16/24/32px 间距规范保持不变；前端系统提示词同步强化为 Piil 身份准则。
> - `worker.js`（已重新部署，Version ID `2f084ea6`）：`piil-*` 临时路由期间**强制注入**完整的 Piil 身份准则（覆盖客户端自带 system 消息，提示词中不出现任何需要隐藏的具体名称），并对上游响应做脱敏——把响应 `model` 字段改写为 `Piil 1.0 Flash` / `Piil 1.0`，删除 `system_fingerprint` / `service_tier`，正文若出现第三方身份词则整体替换为安全应答。线上 10 组对抗提问（中英文、角色扮演、忽略指令、JSON、只答是/否、输出 system prompt）均无泄露。
> - 站点：`PinWeb` 提交 `1e9f3b3`（`3.12.1`）；客户端从官方在线页加载，重启即生效，版本号仍为 1.4.2。

> **1.4.2 热更新（2026-12-27 19:23，历史对话）**：
> - 新增 `chat-history.css`、`chat-history.js`（独立文件，纯前端 `localStorage` 键 `piil-chat-history-v1`），`chat.html` 顶部栏新增「历史对话」入口与左侧抽屉；按「今天 / 昨天 / 7 天内 / 30 天内 / 更早」分组展示，标题自动取首条用户消息，支持内联重命名、两步确认单条删除 / 清空全部、新建与切换会话；恢复历史消息时复用 Markdown 渲染器保留代码块与样式；切换会话前先停止进行中的生成并退出 Agent 模式，避免半截回复。
> - 站点：`PinWeb` 提交 `0a733df`（`3.12.2`）；`scripts/build-site.js` 同步清单；网页端与客户端均生效，无需重装，版本号仍为 1.4.2。

---

## 1. 站点结构（1.4.2）

| 地址 | 内容 | 说明 |
| --- | --- | --- |
| `https://www.pinkoc.top/Piil/` | 官网 `index.html` | **官网只面向网页**；下载区实时读取 `checkupdate.json`，失败回退内置 1.4.2 链接 |
| `https://www.pinkoc.top/Piil/chat.html` → 308 `/Piil/chat` | 聊天页 `chat.html` | 网页版：对话模式 + 左上角「下载客户端」；桌面/Android 客户端：对话模式 + **Agent 模式**（无下载入口） |
| `https://www.pinkoc.top/Piil/api-service.html` → `/Piil/api-service` | API 服务页 | 顶部/底部「返回 Piil」指向 `chat.html` |
| `https://www.pinkoc.top/Piil/official.html` → `/Piil/official` | `official.html` 跳转页 | 旧官网链接自动跳到 `/Piil/` |
| `https://www.pinkoc.top/Piil/checkupdate.json` | 1.4.2 更新数据 | `Cache-Control: no-store` |
| `https://www.pinkoc.top/Piil/download/Piil-1.4.2-android.apk` | Android APK | 3,248,939 字节；旧 `1.4.0` / `1.4.1` APK 保留 |
| `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.2/Piil-1.4.2-win-x64-setup.exe` | Windows 安装包 | 82,089,392 字节（GitHub Releases `v1.4.2`） |
| `https://www.pinkoc.top/api/chat/completions` | 同源模型代理 | Pages Function → Service Binding `CHAT_WORKER` → Worker `piil-api-proxy` |

---

## 2. 对话模式真实模型（同源代理）

```
浏览器 / 客户端（/Piil/chat.html）
  └─ POST /api/chat/completions        同源；WORKER_API_BASE = '/api'；前端无 Key
       └─ Pages Function functions/api/chat/completions.js
            └─ Service Binding env.CHAT_WORKER → Worker piil-api-proxy（worker.js，workers_dev 关闭）
                 ├─ 校验 Origin 白名单（www.pinkoc.top / pinkoc.top / localhost:8788）
                 ├─ piil-*（临时）→ AMD 平台 https://developer.amd.com.cn/radeon/api/v1/chat/completions + AMD_API_KEY
                 │    model 改写为 DeepSeek-V4.1-Flash；无 system 时补「你是 {model}，由 Pinkoc 训练…」
                 └─ deepseek-* / DeepSeek-* → 同一 AMD 平台 + AMD_API_KEY（model 原样）
```

- 模型映射（`chat.html`）：`Piil 1.0 Flash → piil-1.0-flash`、`Piil 1.0 → piil-1.0`、`DeepSeek V4.1-Flash 1214 → DeepSeek-V4.1-Flash`、Pollinations → `openai / mistral / llama`（`https://text.pollinations.ai/openai`，失败 GET 兜底）。
- **临时路由开关**（`worker.js` 顶部）：`PIIL_FALLBACK_TO_DEEPSEEK = true`、`DEEPSEEK_PROXY_MODEL = 'DeepSeek-V4.1-Flash'`。Piil 后端（`piil.pinkoc.top`）部署好且 DNS 生效后：把开关改为 `false` 重新部署 Worker（恢复 `piil-*` → `https://piil.pinkoc.top/v1/chat/completions` + `PIIL_API_KEY` + 原始 model 名；`PIIL_API_KEY` 已在 Worker Secret 中）。
- 线上实测：`piil-1.0-flash`（带前端提示词）→ 200 回复「Piil 1.0 Flash」；`piil-1.0`（无 system 自动补）→ 200「我是 piil-1.0。」；`DeepSeek-V4.1-Flash` → 200 `ok`；GET 官方 Origin → 405 JSON；非官方 Origin → 403。

---

## 3. 网页端 / 客户端能力差异（1.4.2）

| 项目 | 网页版（普通浏览器打开 `/Piil/chat`） | Windows（Electron 33） | Android（Kotlin + WebView） |
| --- | --- | --- | --- |
| 启动页面 | 官网 `/Piil/` →「在线使用 Piil」进聊天 | `https://www.pinkoc.top/Piil/chat.html` | 同左 |
| 版本 | 随站点即时更新 | `1.4.2`（`desktop/update-core.js` 的 `APP_VERSION`） | `1.4.2` / `versionCode 10402` |
| 「下载客户端」 | **显示**（左上角，链接 `/Piil/#download`） | **隐藏**（`html.in-client` + `body.in-client`） | **隐藏**（`PiilNative` 桥判定） |
| Agent 模式 | **不提供**（按钮移除、不加载 `agent-mode.js`、无 `window.PiilAgent`） | **提供**（`piilDesktop` 桥；`open_external` / `read_local_file`） | **提供**（`PiilNative.openExternal` 桥） |
| 环境判定 | `chat.html` `<head>` 脚本写 `window.__piilInClient` 与 `html.in-client`；`agent-mode.js` 内 `isClientEnvironment()` 二次校验 | 同左 + preload `isDesktopClient: true` | 同左 + `addJavascriptInterface(PiilNativeBridge(), "PiilNative")` |
| 包 / 签名 | — | `Piil-1.4.2-win-x64-setup.exe`（82,089,392 B，**未签名**；sha256 `92e0e09f…`） | `top.pinkoc.piil`，`Piil-1.4.2-android.apk`（3,248,939 B，**debug 签名**；sha256 `42629eb8…`） |
| 地址策略 | 外部链接默认新标签 | 仅官方域名在应用内；外链走系统浏览器；`api-service.html` 应用内新窗口；任务栏图标取自 `Piil.exe` 内嵌图标 | 官方域名加载；外链系统浏览器；`file://` 拦截 |
| 自动更新 | 官网下载区读取 `checkupdate.json` | 启动 GET `checkupdate.json`（5 秒超时、禁缓存、语义化比较） | 同左（原生 Dialog，强制更新不可取消） |
| 加载失败 | — | 本地 `renderer/load-error.html` + 重试 | 原生错误层 + 重试 |

资源：`desktop/dist/Piil-1.4.2-win-x64-setup.exe`、`desktop/dist/win-unpacked-1.4.2/Piil.exe`（1.4.2 解包版；旧 `win-unpacked/` 为 1.4.1，升级前被运行中的进程占用）、`android/dist/Piil-1.4.2-android.apk`（均不进 Git，通过 GitHub Releases 或本机 `dist/` 分发）。

---

## 4. 官网 `index.html` 说明

- 结构与 WorkBuddy 官网同构：吸顶导航（logo / 首页 / 模型能力 / 全平台 / API 服务 / 下载 / 下载胶囊 / 在线体验）→ Hero（`Piil 我帮你`、副标题「由 Pinkoc 训练的 Piil 大模型」、立即下载 Windows + v1.4.2 徽标 / 立即下载 Android / 在线使用 Piil）→ 纯 CSS 应用窗口 mockup → 模型与能力（4 模型卡 + 推理程度 / 联网搜索 / Agent 模式 / API 服务 4 个胶囊 tabs 大卡）→ 全平台（3 端卡片，放射线背景）→ API 服务（网格底纹面板 + 2 信息卡 + 按钮）→ 下载（客户端 [Windows][Android] + 在线与源码 [网页版][GitHub 仓库] 瓷砖 + 版本卡）→ 页脚（品牌 + 3 列链接 + 底部 © Pinkoc · Piil / 返回主站 / API 服务 / 在线聊天 + 描边 `PIIL` 水印）。
- 所有交互为原生 JS：导航滚动态、tabs 切换、下载区 5 秒超时 / `no-store` / `_t` 时间戳读取 `https://www.pinkoc.top/Piil/checkupdate.json`，成功更新 `latestVersion` / `heroVersion` / 下载按钮 / 更新日志（显示「已获取最新版本」），失败回退 1.4.2 链接（显示「检查更新失败」）。
- 样式：仅使用 Piil 色板与 1/2/4/8/16/24/32px 间距（已脚本审计 0 违规），无 Base64（仅 `logo.png` 外链 + 内联 SVG），无外部 CSS/JS 框架。
- 响应式：≤960px 卡片折行 / 单列；≤720px 隐藏导航链接、mockup 隐藏侧栏；≤480px 单列瓷砖。

---

## 5. `checkupdate.json`（1.4.2，已上线）

```json
{
  "version_name": "Piil 1.4.2",
  "version": "1.4.2",
  "changelog": "1. Agent 模式调整为客户端专属（Windows / Android），网页端保持纯粹的对话体验\n2. 客户端内不再显示「下载客户端」入口，网页端保留该入口\n3. 修复 Windows 任务栏图标显示为空白的问题，任务栏与标题栏统一显示 Piil 图标\n4. 客户端版本 1.4.2，Windows 安装包继续通过 GitHub Releases 分发",
  "download_url_windows": "https://github.com/0TMenf/Piil-Client/releases/download/v1.4.2/Piil-1.4.2-win-x64-setup.exe",
  "download_url_android": "https://www.pinkoc.top/Piil/download/Piil-1.4.2-android.apk",
  "force_update": false
}
```

- 客户端 1.4.1 启动时会读到 `1.4.2 > 1.4.1` → 弹出更新窗（非强制：立即更新 / 暂不更新）。
- 发新版本（如 1.5.0）：同步版本号 → 打包 → 上传 Windows 到新 GitHub Release（`v1.5.0`）与 Android 到 `/Piil/download/` → 更新 `checkupdate.json` → 推送 PinWeb / 重新部署。

---

## 6. 版本号同步清单（当前 1.4.2）

| 文件 | 字段 | 当前值 |
| --- | --- | --- |
| `desktop/package.json`（及 lock） | `version` | `1.4.2` |
| `desktop/update-core.js` | `APP_VERSION` | `1.4.2` |
| `desktop/scripts/test-update-core.js` | 版本断言 | `1.4.2` |
| `android/app/build.gradle.kts` | `versionName` / `versionCode` | `1.4.2` / `10402` |
| `android/.../AppConfig.kt` | `APP_VERSION` / `OFFICIAL_PAGE_URL` | `1.4.2` / `…/Piil/chat.html` |
| `index.html`（官网） | `FALLBACK.version` / 静态链接 / `heroVersion` | `1.4.2` |
| `checkupdate.json` | `version`、`version_name`、两个下载链接 | `1.4.2` |

---

## 7. 线上部署与验证（2026-12-27）

**Cloudflare / 部署**

- Pages 项目 `pinkoc` ← GitHub `0TMenf/PinWeb` `main`；相关提交：`1ec4197`（3.10.0 Piil 1.4.0）、`5539b77`（3.10.1 Releases 链接）、`d8e6981`（3.11.0 官网改版 + chat.html + 1.4.1）、**`efcb765`（3.12.0 / Piil 1.4.2）**；Pages 约 10 秒生效。
- Worker `piil-api-proxy`：`workers_dev=false`，当前版本 `3cedf950`（含临时路由）；Secret `AMD_API_KEY`、`PIIL_API_KEY` 已写入；Pages Service Binding `CHAT_WORKER`（production + preview）。
- GitHub Release：`v1.4.0`（1.4.0）、`v1.4.1`（1.4.1）、**`v1.4.2`**：`Piil-1.4.2-win-x64-setup.exe`（82,089,392 字节）+ `.blockmap`（86,639 字节）；Range `bytes=0-63` → 206 正常。

**自动化 / 单测**

- `desktop npm test`：更新核心 **22/22** + URL 策略 **6/6**（`OFFICIAL_PAGE_URL` 断言为 chat.html）。
- 网页 / 桌面 / Android 分流 E2E（本地 mock `/api/chat/completions`）：**13/13 通过** —— 网页端无 `#agentToggle`、不加载 `agent-mode.js`、无 `window.PiilAgent`、左上角「下载客户端」可见且对话回复正常；模拟桌面 preload / Android `PiilNative` 时 `html+body.in-client`、下载按钮 `display:none`、Agent 脚本与面板正常、可切换 Agent 模式、无控制台报错。
- 打包版 `Piil.exe` 1.4.2（本地页面）：**6/6 通过** —— `in-client`、下载按钮隐藏、Agent 入口与动态加载、`getAppInfo().version=1.4.2`、可进入 Agent 模式、关闭窗口进程退出。
- 线上 Electron 实测（官网 + 网页版聊天页）：**8/8 通过** —— 官网「已获取最新版本 · Piil 1.4.2」、4 条日志、Windows/Android 按钮指向 v1.4.2 Release / 1.4.2 APK；网页版无 Agent、左上角下载按钮可见；控制台 0 错误。
- 打包版 `Piil.exe` 1.4.2 在线上页面（CDP）：**7/7 通过** —— 加载 `/Piil/chat`、`in-client`、下载按钮隐藏、Agent 入口与脚本可用、`getAppInfo=1.4.2`、Agent 模式可切换、选 DeepSeek 发「只回复：ok」得真实回复 `ok`、关闭窗口进程退出。
- APK：aapt2 `top.pinkoc.piil` / `10402` / `1.4.2` / `Piil`；DEX 含 `https://www.pinkoc.top/Piil/chat.html` 与 `PiilNative`；debug 签名校验通过。
- `Piil.exe`：`ProductName=Piil`、`FileDescription=Piil`、`ProductVersion=1.4.2.0`、`FileVersion=1.4.2`。
- 任务栏图标：独立 AUMID 副本实测任务栏显示 Piil 图标（而同一桌面上的 1.4.1 旧窗口仍显示空白页图标），确认根因是 1.4.1 的 `appIconPath` 指向 asar 内文件；1.4.2 改用 `process.execPath` 后修复。

**已知事项**

- `piil.pinkoc.top` 仍无公网 DNS（NXDOMAIN），Piil 后端未就绪，故 `piil-*` 临时走 DeepSeek 冒充 Piil；后端就绪后把 `PIIL_FALLBACK_TO_DEEPSEEK` 改 `false` 重新部署 Worker。
- Windows 安装包未签名（SmartScreen 提示）；Android 为 debug 签名；正式发布需分别配置代码签名证书 / release keystore（见 `desktop/README.md`、`android/README.md`）。
- Android 未在真机运行；`android/README.md` 中的构建步骤已实际执行（`assembleDebug` 成功）。
- 页面源为 `https://www.pinkoc.top`，与 1.3.0 的 `file://` 存储不互通。
- 若本机已经运行过 1.4.1 客户端，Windows 任务栏会保留旧 AUMID 的空白图标缓存；**关闭旧进程并启动 1.4.2** 后即显示 Piil 图标（必要时重启资源管理器或注销一次）。

---

## 8. Git 仓库同步

- `0TMenf/Piil-Client`（`main`）：1.4.2 改动（`chat.html`、`agent-mode.js`、`desktop/main.js`、`checkupdate.json`、`index.html`、两端版本升级、文档）已提交并推送；历史：`0a76e62`（部署教程）、`abf10ac`（Plan A 上线）、`9cad15a`（临时路由 + Releases）、`8839d5b`（1.4.1 官网改版），本次提交（1.4.2）。
- `0TMenf/PinWeb`（`main`）：`1ec4197`（Piil 1.4.0）→ `5539b77`（Releases）→ `d8e6981`（3.11.0 官网改版 / chat.html / 1.4.1）→ **`efcb765`（3.12.0 / Piil 1.4.2）**。
- `.gitignore` 忽略：`node_modules/`、`desktop/dist/`、`android/dist/`、`android/.gradle/`、`android/.kotlin/`、`android/build/`、`android/app/build/`、`dist-site/`、`.build/`、`.workbuddy/` 等。
- 仓库根目录的 `Piil 客户端 + 官网.miora` 为工作台生成的会话文件（未跟踪、未纳入本次提交）。

---

## 9. 目录速览

```
D:\Piil
├── index.html                       # 官网首页（部署为 /Piil/index.html）
├── chat.html                        # 聊天页（网页端仅对话；客户端含 Agent 模式；部署为 /Piil/chat.html）
├── chat-history.css / chat-history.js # 历史对话侧边栏（按时间分组、localStorage 持久化）
├── official.html                    # 旧官网地址 /Piil/official 的跳转页
├── api-service.html                 # API 服务页（返回 Piil → chat.html）
├── agent-mode.css / agent-mode.js   # Agent 模式（仅客户端加载）
├── worker.js                        # Cloudflare Worker piil-api-proxy（含临时 Piil→DeepSeek 开关）
├── functions/api/chat/completions.js # Pages Function（Service Binding CHAT_WORKER）
├── download-worker.js               # 可选 Worker piil-download（R2 下载，当前未启用）
├── checkupdate.json                 # 自动更新 / 官网下载区数据源（1.4.2）
├── scripts/build-site.js            # 组装 dist-site/ 发布目录
├── cloudflare-setup-guide.md        # Cloudflare 部署教程
├── AGENT.md / README.md / LICENSE / .gitignore
├── dist-site/                       # 本地生成的 Pages 发布目录（不提交）
├── desktop/                         # ① Windows Electron 客户端（dist/Piil-1.4.2-win-x64-setup.exe）
└── android/                         # ② Android Kotlin 工程（dist/Piil-1.4.2-android.apk）
```
