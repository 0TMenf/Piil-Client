# Piil — Windows 桌面客户端（Electron）

> 当前版本：`1.5.1` · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top · 图标：https://www.pinkoc.top/logo.png
>
> **1.5.1 变更（当前）**：修复发消息后长时间无响应或状态卡死（`isGenerating` 看门狗与自动复位、仅用户主动停止时忽略 AbortError）；识别 Cloudflare 验证页与上游超时并给出具体提示和「重试」按钮；发送过程显示实时连接状态；重打 `Piil-1.5.1-win-x64-setup.exe`（GitHub Release `v1.5.1`）。
>
> **1.5.0 变更（历史）**：聊天页新增 `Hy4.1 Flash`、`GLM-5.3-Flash`、`GLM-4.6V-Flash` 三款模型，移除 Pollinations 系列；全模型支持图片与附件上传（单文件 ≤ 5MB）与真正的服务端联网搜索（`POST /api/search` → `search_results`）；Worker 新增 `BIGMODEL_API_KEY`、429 限流提示并隐藏上游服务商前缀；重打 `Piil-1.5.0-win-x64-setup.exe`（GitHub Release `v1.5.0`）。
>
> **1.4.4 变更（历史）**：① 修复 Windows 任务栏图标显示为空白页：`applyWindowsAppDetails()` 的 `appIconPath` 由 `app.asar` 内的 `icon.ico` 改为 `app.isPackaged ? process.execPath : ICON_PATH`（打包版使用 `Piil.exe` 内嵌图标资源，Explorer 可读）；② 网页端不再提供 Agent 模式（不加载 `agent-mode.js`），客户端内保留 Agent 并隐藏「下载客户端」；③ 重打 `Piil-1.4.4-win-x64-setup.exe`（GitHub Release `v1.4.4`）。
>
> **1.4.1 变更（历史）**：主窗口改为加载 `https://www.pinkoc.top/Piil/chat.html`（官网迁至 `/Piil/`，客户端直接打开聊天页）；重打 `Piil-1.4.4-win-x64-setup.exe`（GitHub Release `v1.4.1`）；聊天页「下载客户端」在客户端内自动隐藏。

## 0. 1.4.0 变更

- **聊天页面改为从官方在线页面加载**：主窗口直接加载 `https://www.pinkoc.top/Piil/chat.html`，不再内嵌本地 `renderer/index.html`；线上更新页面后客户端重启即生效，无需重新打包。加载失败（网络错误或 HTTP 4xx/5xx）显示本地错误页 `renderer/load-error.html` 并可点击「重试」，**不回退到旧版聊天页面**。
- **导航策略集中到 `url-policy.js`**：仅 `https://www.pinkoc.top` / `https://pinkoc.top` 允许在应用窗口内加载；`api-service.html` 仍在应用内新窗口打开（现在加载线上的 `https://www.pinkoc.top/Piil/api-service.html`）；其它 http/https 链接交给系统默认浏览器。
- **对话模式真实模型**：`Piil 1.0 Flash`、`Piil 1.0`、`DeepSeek V4.1-Flash 1214`、`Hy4.1 Flash`、`GLM-5.3-Flash`、`GLM-4.6V-Flash` 统一请求同源 `POST /api/chat/completions`（Cloudflare Worker `worker.js` + Pages Function `functions/api/chat/completions.js`，部署见根目录 `cloudflare-setup-guide.md`）；前端不持有任何 Key。
- 版本号升级为 `1.4.0`；移除 `scripts/sync-web.js` 与 `renderer/` 下的网页副本。

> **localStorage 说明**：1.4.0 起页面源为 `https://www.pinkoc.top`（此前为 `file://`）。旧版 1.3.0 保存在本机 `file://` 源下的主题、Agent 配置与记忆不会自动迁移，首次使用需重新填写一次 Agent 配置（对话记录不持久化，不受影响）。

## 1. 技术选型与安全

需求优先使用 Tauri 2.x。本机检查结果：Node.js v22 / npm 可用，但**没有 Rust 工具链（cargo / rustc）**，无法满足 Tauri 的构建前提，因此采用 **Electron 33** 实现，并满足全部安全要求：

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webviewTag: false`、`webSecurity: true`、`allowRunningInsecureContent: false`
- 仅通过 `contextBridge` 暴露受控能力（不向页面注入 Node）：
  - `piilDesktop.openExternal(url)`：用系统默认浏览器打开 http/https 链接
  - `piilDesktop.readLocalFile()`：Agent 工具 `read_local_file`，弹出系统文件选择器后读取用户主动选择的文本文件（≤ 200 KB）
  - `piilDesktop.retryLoad()`：加载错误页「重试」，重新加载该窗口对应的官方页面
  - `piilDesktop.getAppInfo()`：应用名、版本、平台、是否为开发模式
- 会话级 Web 权限（相机、麦克风、通知、剪贴板等）全部拒绝
- 主窗口仅允许加载官方域名页面；外部链接只允许 `http/https`，统一交给系统默认浏览器；`file://` 等本地页面无法在窗口中导航
- 应用身份：`app.setName('Piil')`、`app.setAppUserModelId('top.pinkoc.piil')`，并为每个窗口调用 `setAppDetails`

> **关于任务管理器里显示 “Electron”**：开发模式（`npm start`）运行的是 `node_modules/electron/dist/electron.exe`，Windows 任务管理器会显示 `Electron`（主进程 + GPU + 网络 + 渲染进程，属 Electron 多进程架构的正常现象）。**打包后的 `dist/win-unpacked/Piil.exe` / 安装版带 Piil 图标与版本资源（`ProductName=Piil`、`FileDescription=Piil`），任务管理器显示 “Piil”**。

## 2. 目录结构

```
desktop/
├── main.js                  # 主进程：窗口、远程页面加载、导航策略、错误页、快捷键、托盘、更新检查
├── url-policy.js            # URL 策略纯函数：官方域名判定、API 页判定、http/https 判定（可单测）
├── update-core.js           # 更新检查核心：版本比较、更新信息校验、5 秒超时/禁缓存请求（可单测）
├── preload.js               # 主窗口 / API 服务窗口预加载（openExternal / readLocalFile / retryLoad / getAppInfo）
├── update-preload.js        # 更新弹窗预加载
├── package.json             # 依赖、脚本、electron-builder（NSIS x64）配置
├── renderer/
│   ├── load-error.html      # 官方页面加载失败页（深色 #181818/#242424，间距 1/2/4/8/16/24/32，可重试）
│   ├── update.html          # 更新弹窗（深色 #242424，间距 1/2/4/8/16/24/32）
│   ├── update.css
│   └── update.js
├── assets/
│   ├── icon.ico             # 16/24/32/48/64/128/256 多尺寸（由 logo.png 生成）
│   ├── icon.png             # 256×256
│   └── tray.png / tray@2x.png
├── scripts/
│   ├── mock-update-server.js# 本地模拟 checkupdate.json（联调 / 验证弹窗）
│   ├── test-update-core.js  # 更新核心单元测试（22 项）
│   └── test-url-policy.js   # URL 策略单元测试（6 项）
└── dist/                    # 打包产物（Piil-1.5.1-win-x64-setup.exe、win-unpacked/Piil.exe）
```

聊天页面与 Agent 模式的源文件在仓库根目录：`index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js`。
**客户端不再内嵌这些文件**，部署时上传到 `https://www.pinkoc.top/Piil/` 即可（见根目录 `README.md` 与 `cloudflare-setup-guide.md`）。

## 3. 运行与构建

环境：Node.js 18+（本机 v22）、npm 10+、Windows 10/11 x64。

```bat
cd D:\Piil\desktop

:: 安装依赖（国内网络建议使用镜像）
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
npm install --registry=https://registry.npmmirror.com

:: 开发运行（直接加载官方在线页面；--dev 开发模式可启用 F12 开发者工具）
npm start
npm run dev

:: 单元测试：更新核心 22 项 + URL 策略 6 项（共 28 项）
npm test

:: 打包 Windows x64 NSIS 安装包 → dist\Piil-1.5.1-win-x64-setup.exe
npm run dist

:: 只生成免安装目录版 → dist\win-unpacked\Piil.exe
npm run pack
```

说明：

- `npm run dist` 使用 `electron-builder --win nsis --x64`，产物名 `Piil-${version}-win-${arch}-setup.exe`，与 `checkupdate.json` 的 `download_url_windows` 命名一致。
- 未配置代码签名证书时 electron-builder 自动跳过签名（首次运行 SmartScreen 可能提示未知发布者）。
- **Windows 已知坑**：若 electron-builder 下载 `winCodeSign-2.6.0.7z` 时报 `Cannot create symbolic link ... libcrypto.dylib`（无管理员/开发者模式权限），是压缩包里的 macOS 符号链接导致。可手动用 7-Zip 解压该包（跳过 `darwin` 目录）到 `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0\`，再执行 `npm run dist` 即可。
- 离线 / 自动化联调：`PIIL_PAGE_URL=http://127.0.0.1:xxxx/Piil/chat.html` 可临时替换启动页面（仅联调用；正式运行固定为 `https://www.pinkoc.top/Piil/chat.html`）。注意页面会请求同源 `/api/chat/completions`，本地联调需自行 mock 或反代；若直连已部署的 Cloudflare API（不同源），需把本地来源加入 Worker 的 `ALLOWED_ORIGINS`。

## 4. 窗口、加载与安全行为

| 项目 | 实现 |
| --- | --- |
| 窗口标题 | `Piil`（由页面 `<title>` 同步） |
| 默认尺寸 | 960 × 720，最小 480 × 600，背景 `#181818` |
| 应用图标 | `assets/icon.ico`（由 https://www.pinkoc.top/logo.png 生成：16/24/32/48/64/128/256） |
| 页面加载 | `loadURL('https://www.pinkoc.top/Piil/chat.html')`；跟随服务器重定向（如 Page 的 308） |
| 加载失败 | `did-fail-load`（主框架，忽略 `ERR_ABORTED`）或 `did-navigate` HTTP 状态码 ≥ 400 → 加载本地 `renderer/load-error.html`（显示目标地址、错误码/描述与「重试」按钮，`piilDesktop.retryLoad()` 重新加载官方页面）；**不回退本地旧页面** |
| 导航策略 | 官方域名（`www.pinkoc.top` / `pinkoc.top`，仅 https）在窗口内加载；主窗口点击 `api-service.html`（或 `window.open`）改为应用内新窗口打开 `https://www.pinkoc.top/Piil/api-service.html`；其它 http/https 交给系统浏览器；其它协议不打开 |
| api-service | 应用内新窗口 640×720，标题「Piil API 服务」，同页面已打开时聚焦已有窗口；同样带加载失败错误页与重试 |
| 快捷键 | `Ctrl+W` 关闭当前窗口；`Ctrl+R` 刷新；`F12`（或 `Ctrl+Shift+I`）切换开发者工具（仅开发模式：未打包或 `npm run dev`） |
| 系统托盘 | 左键切换显示/隐藏；右键菜单：显示窗口 / 隐藏窗口 / 退出应用；图标 `assets/tray.png` |
| 应用标识 | `appId = top.pinkoc.piil`；`app.setName('Piil')`；`setAppUserModelId('top.pinkoc.piil')`；各窗口 `setAppDetails`（图标 / 启动命令 / 显示名） |
| Agent 模式 | 页面及 `agent-mode.js/css` 随线上页面加载。`open_external` 走 `piilDesktop.openExternal`；`read_local_file` 走 IPC `app:read-local-file`（系统文件选择器，上限 200 KB） |
| 单实例 | 第二次启动聚焦已有窗口（自动化测试可用 `PIIL_MULTI_INSTANCE=1` 关闭） |
| CSP / 权限 | 聊天页为线上 HTTPS 页面，不注入限制性 CSP（同源 `/api/chat/completions`、`https://text.pollinations.ai`、Agent 自定义模型端点、图片 CDN 均可请求）；更新弹窗 `update.html` 自带严格 CSP（`default-src 'self'`，禁止网络连接）；Web 权限全部拒绝 |
| 本地数据源 | 页面 localStorage / sessionStorage 归属 `https://www.pinkoc.top`（与网页版同源语义，但 Electron 使用独立用户数据目录 `%APPDATA%\Piil`） |

## 5. 启动自动检查更新

每次启动时主进程执行 `runUpdateCheck()`（与页面加载并行，不阻塞）：

1. `GET https://www.pinkoc.top/Piil/checkupdate.json`（`update-core.js`）
   - 5 秒**总超时**（`UPDATE_TIMEOUT_MS = 5000`，覆盖重定向链）
   - 禁用缓存：URL 追加 `_t=<时间戳>` + 请求头 `Cache-Control: no-cache, no-store, max-age=0`、`Pragma: no-cache`、`Accept: application/json`
   - 跟随最多 3 次重定向；非 2xx、非 JSON、字段非法一律视为失败
2. 解析 JSON 并与 `APP_VERSION = "1.5.1"` 做**语义化版本比较**（数值比较，忽略 `v` 前缀与 `-beta` 等后缀）
   - 仅当 `远程 version > 当前版本` 时弹更新窗口；否则正常进入
3. 按平台选择下载链接：Windows 读取 `download_url_windows`
4. 异常处理：网络失败 / 超时 / JSON 解析失败 → **不阻塞启动，静默跳过**，写入日志 `%APPDATA%\Piil\logs\update.log`
5. 更新弹窗（独立无边框窗口，`renderer/update.html`）

| 场景 | 标题与内容 | 按钮 | 关闭规则 |
| --- | --- | --- | --- |
| `force_update === false` | “发现新版本” + `version_name`；当前版本 → 最新版本；changelog | **立即更新**（系统浏览器打开 `download_url_windows`）/ **暂不更新**（关闭弹窗，进入界面） | 可关闭；ESC 等价“暂不更新”；`Ctrl+W` 关闭弹窗 |
| `force_update === true` | 同上 + “此版本为强制更新…”提示条 | **立即更新** / **退出应用** | 禁止关闭：无关闭按钮、拦截 `close` 事件（Alt+F4 / 系统关闭无效）、拦截 ESC / Ctrl+W / Ctrl+R / F12 / Ctrl+Shift+I；主窗口关闭事件同时被拦截；点击“立即更新”打开下载页后弹窗保持阻断，由用户点击“退出应用”结束 |

- **当前线上状态**：`https://www.pinkoc.top/Piil/checkupdate.json` 仍返回站点首页 HTML（HTTP 200、`text/html`），因此客户端会记录“JSON 解析失败”并静默跳过。按根目录 README 部署该 JSON 文件后即生效。
- 联调 / 验证方式：

  ```bat
  :: 终端 1：启动本地模拟接口（端口 8765，默认版本 1.5.0；第三个参数 1 表示强制更新）
  npm run mock:update
  :: 或：node scripts/mock-update-server.js 8766 1 1.5.0

  :: 终端 2：指定更新地址启动客户端
  set PIIL_UPDATE_URL=http://127.0.0.1:8765/checkupdate.json
  npm start
  ```

- 可选环境变量：`PIIL_PAGE_URL`（覆盖启动页面，联调/自动化用）、`PIIL_UPDATE_URL`（覆盖更新接口，联调/自动化用）、`PIIL_MULTI_INSTANCE=1`、`PIIL_CAPTURE_DIR` + `PIIL_CAPTURE_EXIT=1` + `PIIL_CAPTURE_DELAY_MS`（自动截图验证）、`PIIL_TEST_FORCE_CLOSE=1`（模拟 ESC/Ctrl+W/关闭窗口验证强制拦截）。

## 6. 版本号同步清单

需要同时修改的位置（当前均为 `1.5.1`）：

1. `desktop/package.json` → `"version"`
2. `desktop/update-core.js` → `APP_VERSION`（主进程实际比较用的常量；`getAppInfo` 返回的版本、日志、User-Agent 也引用它）
3. `android/app/build.gradle.kts` → `versionName`（`versionCode` 同步递增，当前 `10400`）
4. `android/app/src/main/java/top/pinkoc/piil/AppConfig.kt` → `APP_VERSION`
5. `index.html`（官网）→ `FALLBACK.version` / `FALLBACK.versionName` / 静态下载链接
6. `checkupdate.json` 中的 `version` / `version_name` / 下载文件名
