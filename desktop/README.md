# Piil — Windows 桌面客户端（Electron）

> 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top · 图标：https://www.pinkoc.top/logo.png

## 1. 技术选型说明

需求优先使用 Tauri 2.x。本机检查结果：Node.js v22 / npm 可用，但**没有 Rust 工具链（cargo / rustc）**，无法满足 Tauri 的构建前提，因此本客户端采用 **Electron 33** 实现，并满足需求中的全部安全要求：

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webviewTag: false`
- 仅通过 `contextBridge` 暴露只读信息与受控的原生能力：`openExternal`（打开外部链接）、`readLocalFile`（Agent 工具 `read_local_file`，弹出系统文件选择器后读取用户主动选择的文本文件）
- 会话级 Web 权限（相机、麦克风、通知、剪贴板等）全部拒绝
- 外部链接只允许 `http/https`，统一交给系统默认浏览器
- 应用身份：`app.setName('Piil')`、`app.setAppUserModelId('top.pinkoc.piil')`，并为每个窗口调用 `setAppDetails`（应用 ID、Piil 图标、固定到任务栏后的启动命令与显示名）

> **关于任务管理器里显示 “Electron”**：开发模式（`npm start`）运行的是 `node_modules/electron/dist/electron.exe`，Windows 任务管理器会把它显示为 `Electron`（一组 5 个进程：主进程 + GPU + 网络 + 2 个渲染进程，属于 Electron 多进程架构的正常现象），并带默认 Electron 图标。**打包后的 `dist/win-unpacked/Piil.exe` / 安装版使用 Piil 图标与版本资源（`ProductName=Piil`），任务管理器会显示 “Piil”**。验收任务栏 / 任务管理器名称与图标请以打包版为准；不要直接分发 `node_modules` 下的 electron.exe。

## 2. 目录结构

```
desktop/
├── main.js                  # 主进程：窗口、导航策略、快捷键、托盘、启动更新检查
├── update-core.js           # 更新检查核心：版本比较、更新信息校验、5 秒超时/禁缓存请求（可单测）
├── preload.js               # 主窗口 / api-service 窗口预加载
├── update-preload.js        # 更新弹窗预加载
├── package.json             # 依赖、脚本、electron-builder（NSIS x64）配置
├── renderer/
│   ├── index.html           # ← 由 scripts/sync-web.js 从根目录原样复制，请勿手改（含对话模式 + Agent 模式入口）
│   ├── api-service.html     # ← 同上
│   ├── agent-mode.css       # ← 同上（Agent 模式样式）
│   ├── agent-mode.js        # ← 同上（Agent 模式逻辑：配置 / 适配器 / 工具 / 循环 / 会话 / 审批）
│   ├── update.html          # 更新弹窗（深色 #242424，间距 1/2/4/8/16/24/32）
│   ├── update.css
│   └── update.js
├── assets/
│   ├── icon.ico             # 16/24/32/48/64/128/256 多尺寸（由 logo.png 生成）
│   ├── icon.png             # 256×256
│   ├── tray.png / tray@2x.png
├── scripts/
│   ├── sync-web.js          # 把根目录 index.html、api-service.html 原样同步到 renderer/ 与 android assets
│   ├── mock-update-server.js# 本地模拟 checkupdate.json（联调 / 验证弹窗）
│   └── test-update-core.js  # 更新核心单元测试（node scripts/test-update-core.js）
└── dist/                    # 打包产物
    ├── Piil-1.3.0-win-x64-setup.exe
    └── win-unpacked/        # 免安装目录版（Piil.exe）
```

`renderer/index.html`、`renderer/api-service.html`、`renderer/agent-mode.css`、`renderer/agent-mode.js` 是**字节级原样复制**。每次 `npm start` / `npm run dist` 前都会先执行 `npm run sync:web` 重新同步；修改聊天页面或 Agent 模式只需改根目录对应文件。

## 3. 运行与构建

环境：Node.js 18+（本机 v22.23.4）、npm 10+、Windows 10/11 x64。

```bat
cd D:\Piil\desktop

:: 安装依赖（国内网络建议使用镜像）
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
npm install --registry=https://registry.npmmirror.com

:: 开发运行（同步页面后启动 Electron；--dev 开发模式可启用 F12 开发者工具）
npm start
npm run dev

:: 运行更新核心单元测试（22 项）
npm test

:: 打包 Windows x64 NSIS 安装包 → dist\Piil-1.3.0-win-x64-setup.exe
npm run dist

:: 只生成免安装目录版 → dist\win-unpacked\Piil.exe
npm run pack
```

说明：

- `npm run dist` 使用 `electron-builder --win nsis --x64`，产物名 `Piil-${version}-win-${arch}-setup.exe`，与 `checkupdate.json` 的 `download_url_windows` 命名一致。
- 未配置代码签名证书时 electron-builder 自动跳过签名（首次运行 SmartScreen 可能提示未知发布者）。
- **Windows 已知坑**：若 electron-builder 下载 `winCodeSign-2.6.0.7z` 时报 `Cannot create symbolic link ... libcrypto.dylib`（无管理员/开发者模式权限），是压缩包里的 macOS 符号链接导致。可手动用 7-Zip 解压该包（跳过 `darwin` 目录）到 `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0\`，再执行 `npm run dist` 即可。
- 本机已完成上述处理并成功产出安装包（约 82 MB）。

## 4. 窗口与安全行为

| 项目 | 实现 |
| --- | --- |
| 窗口标题 | `Piil`（加载 index.html 后与其 `<title>` 一致） |
| 默认尺寸 | 960 × 720，最小 480 × 600，背景 `#181818` |
| 应用图标 | `assets/icon.ico`（由 https://www.pinkoc.top/logo.png 生成：16/24/32/48/64/128/256） |
| 页面加载 | `loadFile(renderer/index.html)`，本地静态资源，不起本地 HTTP 服务 |
| 外部链接 | `setWindowOpenHandler` / `will-navigate` 拦截所有非本地 URL，`shell.openExternal` 用系统浏览器打开（仅 http/https） |
| api-service.html | 主窗口内点击时在**应用内新窗口**（640×720）打开；子窗口内“返回 Piil”可正常回到 index.html |
| 快捷键 | `Ctrl+W` 关闭当前窗口；`Ctrl+R` 刷新；`F12`（或 `Ctrl+Shift+I`）切换开发者工具（仅开发模式：未打包或 `npm run dev`） |
| 系统托盘 | 左键切换显示/隐藏；右键菜单：显示窗口 / 隐藏窗口 / 退出应用；图标 `assets/tray.png` |
| 应用标识 | `appId = top.pinkoc.piil`；`app.setName('Piil')`；`setAppUserModelId('top.pinkoc.piil')`；各窗口 `setAppDetails`（图标 / 启动命令 / 显示名） |
| Agent 模式 | 见 [`../AGENT.md`](../AGENT.md)。页面为本地静态资源，纯前端实现；`open_external` 工具走 `piilDesktop.openExternal`，`read_local_file` 工具走 IPC `app:read-local-file`（系统文件选择器，仅读取用户选择的文本文件，上限 200 KB） |
| 单实例 | 第二次启动聚焦已有窗口（自动化测试可用 `PIIL_MULTI_INSTANCE=1` 关闭） |
| CSP / 权限 | 聊天页不设限制性 CSP，index.html / api-service.html 的 HTTPS 请求（`https://text.pollinations.ai`、`https://www.pinkoc.top`、`https://get.geojs.io`、`https://ipapi.co`、图片 CDN）均不被拦截；更新弹窗 `update.html` 自带严格 CSP（`default-src 'self'`、图片仅允许 `'self'` 与 `https://www.pinkoc.top`、禁止网络连接） |

## 5. 启动自动检查更新

每次启动时主进程执行 `runUpdateCheck()`：

1. `GET https://www.pinkoc.top/Piil/checkupdate.json`（`update-core.js`）
   - 5 秒**总超时**（`UPDATE_TIMEOUT_MS = 5000`，覆盖重定向链）
   - 禁用缓存：URL 追加 `_t=<时间戳>` + 请求头 `Cache-Control: no-cache, no-store, max-age=0`、`Pragma: no-cache`、`Accept: application/json`
   - 跟随最多 3 次重定向；非 2xx、非 JSON、字段非法一律视为失败
2. 解析 JSON 并与 `APP_VERSION = "1.3.0"` 做**语义化版本比较**（数值比较，忽略 `v` 前缀与 `-beta` 等后缀）
   - 仅当 `远程 version > 当前版本` 时弹更新窗口；否则正常进入聊天界面
3. 按平台选择下载链接：Windows 读取 `download_url_windows`（Android 版读取 `download_url_android`）
4. 异常处理：网络失败 / 超时 / JSON 解析失败 → **不阻塞启动，静默跳过**，写入日志 `%APPDATA%\Piil\logs\update.log`
5. 更新弹窗（独立无边框窗口，`renderer/update.html`）

| 场景 | 标题与内容 | 按钮 | 关闭规则 |
| --- | --- | --- | --- |
| `force_update === false` | “发现新版本” + `version_name`；当前版本 → 最新版本；changelog | **立即更新**（系统浏览器打开 `download_url_windows`）/ **暂不更新**（关闭弹窗，进入聊天界面） | 可关闭；ESC 等价“暂不更新”；`Ctrl+W` 关闭弹窗 |
| `force_update === true` | 同上 + “此版本为强制更新…”提示条 | **立即更新** / **退出应用** | 禁止关闭：无关闭按钮、拦截 `close` 事件（Alt+F4 / 系统关闭无效）、拦截 ESC / Ctrl+W / Ctrl+R / F12 / Ctrl+Shift+I；主窗口关闭事件同时被拦截；点击“立即更新”打开下载页后弹窗保持阻断，由用户点击“退出应用”结束 |

其他细节：

- 日志示例（本机实测）：
  ```
  [2026-12-27T06:01:xx.xxxZ] 开始检查更新：https://www.pinkoc.top/Piil/checkupdate.json（当前版本 1.3.0，超时 5000ms）
  [2026-12-27T06:02:33.775Z] 检查更新失败，静默跳过：JSON 解析失败
  ```
- **当前线上状态**：`https://www.pinkoc.top/Piil/checkupdate.json` 目前返回站点首页 HTML（HTTP 200、`text/html`），因此客户端会记录“JSON 解析失败”并静默跳过。按根目录 README 部署该 JSON 文件后，更新弹窗即生效。
- 联调 / 验证方式：

  ```bat
  :: 终端 1：启动本地模拟接口（端口 8765；第三个参数 1 表示强制更新）
  npm run mock:update
  :: 或：node scripts/mock-update-server.js 8766 1 1.4.0

  :: 终端 2：指定更新地址启动客户端
  set PIIL_UPDATE_URL=http://127.0.0.1:8765/checkupdate.json
  npm start
  ```

  可选环境变量：`PIIL_UPDATE_URL`（覆盖更新接口，仅联调用）、`PIIL_MULTI_INSTANCE=1`、`PIIL_CAPTURE_DIR` + `PIIL_CAPTURE_EXIT=1` + `PIIL_CAPTURE_DELAY_MS`（自动截图验证）、`PIIL_TEST_FORCE_CLOSE=1`（模拟 ESC/Ctrl+W/关闭窗口验证强制拦截）。

## 6. 版本号同步清单

需要同时修改的位置（当前均为 `1.3.0`）：

1. `desktop/package.json` → `"version"`
2. `desktop/update-core.js` → `APP_VERSION`（主进程实际比较用的常量；`getAppInfo` 返回的版本、日志、User-Agent 也引用它）
3. `android/app/build.gradle.kts` → `versionName`（`versionCode` 同步递增）
4. `android/app/src/main/java/top/pinkoc/piil/AppConfig.kt` → `APP_VERSION`
5. `official.html` → `FALLBACK.version` / `FALLBACK.versionName` / 静态下载链接
6. `checkupdate.json` 中的 `version` / `version_name` / 下载文件名
