# Piil 交付说明（1.4.1 · 新官网 + chat.html 路径）

> 产品名：Piil（原 Piil Chat / PiilChat，1.3.0 起统一为 Piil） · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top
> 统一图标：https://www.pinkoc.top/logo.png · 当前版本：`1.4.1`
> 官网首页：`https://www.pinkoc.top/Piil/` · 聊天页：`https://www.pinkoc.top/Piil/chat.html`
> Git 仓库：https://github.com/0TMenf/Piil-Client.git（站点仓库：https://github.com/0TMenf/PinWeb.git）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 官网首页 | `index.html` | WorkBuddy 风格深色落地页（吸顶导航 / 大字 Hero + 应用窗口 mockup / 模型卡片 + 能力 tabs / 全平台 / API 面板 / 下载瓷砖 + 版本卡 / 描边水印页脚）；部署为 `/Piil/index.html` |
| 聊天页（对话 + Agent 入口） | `chat.html`、`agent-mode.css`、`agent-mode.js`、`api-service.html` | 部署为 `/Piil/chat.html`；左上角新增「下载客户端」（网页版显示，客户端内自动隐藏）；对话模式 3 个真实模型走同源 `/api/chat/completions`，Pollinations 3 个模型保持原逻辑 |
| 旧官网地址跳转页 | `official.html` | `/Piil/official(.html)` 的旧链接跳到 `/Piil/` |
| 自动更新 | `checkupdate.json` | 1.4.1：Windows → GitHub Release `v1.4.1`，Android → `/Piil/download/Piil-1.4.1-android.apk` |
| 同源模型代理（Cloudflare） | `worker.js`、`functions/api/chat/completions.js`、`cloudflare-setup-guide.md` | Worker `piil-api-proxy`（Origin 校验 / 路由 / Secret / 转发）+ Pages Function（Service Binding `CHAT_WORKER`）+ 完整部署教程 |
| ① Windows 客户端 | `desktop/` | Electron 33；**直接加载 `https://www.pinkoc.top/Piil/chat.html`**；安装包 `desktop/dist/Piil-1.4.1-win-x64-setup.exe`（Release `v1.4.1` 资产） |
| ② Android 客户端 | `android/` | Kotlin + WebView；**直接加载 `https://www.pinkoc.top/Piil/chat.html`**；APK `android/dist/Piil-1.4.1-android.apk` |
| 构建/部署脚本 | `scripts/build-site.js`、`download-worker.js` | 组装 `dist-site/`（含 `_routes.json`、`_headers`、APK）；可选 R2 下载 Worker |

详细文档：[`cloudflare-setup-guide.md`](cloudflare-setup-guide.md)（Cloudflare 部署教程）· [`AGENT.md`](AGENT.md)（Agent 架构 / 存储 / 扩展）· [`desktop/README.md`](desktop/README.md) · [`android/README.md`](android/README.md)。

---

## 0. 1.4.1 变更摘要

1. **官网改版**：`index.html`（原 `official.html`）换成 WorkBuddy 风格版式——吸顶毛玻璃导航、巨型居中 Hero + 纯 CSS 应用窗口 mockup、左标题右文案的模型能力区（4 张模型卡 + 4 个胶囊 tabs 大卡片）、居中放射线全平台区、网格底纹 API 面板、下载瓷砖与版本卡、深色页脚 + 描边 `PIIL` 水印；保留 Piil 配色（`#181818` / `#242424` / `#2b2b2b` / `#3d3d3d` / `#f0f0f0` / `#9a9a9a` / `#8ec5ff`）与 1/2/4/8/16/24/32 间距规范，无 Base64。
2. **路径调整**：官网 → `/Piil/`（`index.html`）；聊天页 → `/Piil/chat.html`（Pages 会 308 到 `/Piil/chat`）；旧 `/Piil/official.html` 保留跳转页跳回 `/Piil/`；`api-service.html` 的「返回 Piil」改指 `chat.html`。
3. **聊天页左上角新增「下载客户端」**：链接 `https://www.pinkoc.top/Piil/#download`；桌面客户端（`piilDesktop.isDesktopClient`）与 Android 客户端（`PiilNative` 桥）内自动隐藏（`body.in-client`），网页版显示。
4. **客户端 1.4.1**：桌面与 Android 的 `OFFICIAL_PAGE_URL` 改为 `/Piil/chat.html` 并重新打包（**客户端直接打开聊天页，不经过官网**）；Windows 安装包继续走 GitHub Releases（新增 `v1.4.1` Release）。
5. **Piil 模型仍临时走 DeepSeek 冒充 Piil**：`worker.js` 的 `PIIL_FALLBACK_TO_DEEPSEEK = true` 保持不变（`piil-*` → AMD 平台 + `DeepSeek-V4.1-Flash` + 伪装提示词）；Piil 后端就绪后改 `false` 重新部署即可。
6. **站点部署**：PinWeb 提交 `d8e6981`（`3.11.0`）→ Pages 部署；`checkupdate.json` 升 1.4.1。

---

## 1. 站点结构（1.4.1）

| 地址 | 内容 | 说明 |
| --- | --- | --- |
| `https://www.pinkoc.top/Piil/` | 官网 `index.html` | **官网只面向网页**；下载区实时读取 `checkupdate.json`，失败回退内置 1.4.1 链接 |
| `https://www.pinkoc.top/Piil/chat.html` → 308 `/Piil/chat` | 聊天页 `chat.html` | 网页版对话 + Agent 模式；左上角「下载客户端」；**桌面/Android 客户端也直接加载它** |
| `https://www.pinkoc.top/Piil/api-service.html` → `/Piil/api-service` | API 服务页 | 顶部/底部「返回 Piil」指向 `chat.html` |
| `https://www.pinkoc.top/Piil/official.html` → `/Piil/official` | `official.html` 跳转页 | 旧官网链接自动跳到 `/Piil/`（meta refresh + JS，附手动按钮） |
| `https://www.pinkoc.top/Piil/checkupdate.json` | 1.4.1 更新数据 | `Cache-Control: no-store` |
| `https://www.pinkoc.top/Piil/download/Piil-1.4.1-android.apk` | Android APK | 3,248,943 字节；旧 `Piil-1.4.0-android.apk` 保留 |
| `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.1/Piil-1.4.1-win-x64-setup.exe` | Windows 安装包 | 82,089,259 字节（GitHub Releases `v1.4.1`） |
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

## 3. 客户端（1.4.1）

| 项目 | Windows（Electron 33） | Android（Kotlin + WebView） |
| --- | --- | --- |
| 启动页面 | `https://www.pinkoc.top/Piil/chat.html`（跟随 308 → `/Piil/chat`） | 同左 |
| 版本 | `1.4.1`（`desktop/update-core.js` 的 `APP_VERSION`） | `1.4.1` / `versionCode 10401` |
| 包 / 签名 | 安装包 `Piil-1.4.1-win-x64-setup.exe`（82,089,259 字节，**未签名**；sha256 `07ec68a8…`） | `top.pinkoc.piil`，`Piil-1.4.1-android.apk`（3,248,943 字节，**debug 签名**；sha256 `8948bd7b…`） |
| 页面地址策略 | 仅官方域名 https 在应用内；其它外链走系统浏览器；`api-service.html` 应用内新窗口 | 官方域名内加载；外链系统浏览器；`file://` 拦截 |
| 聊天页「下载客户端」 | 客户端内隐藏（`isDesktopClient` → `body.in-client`）；点击时（若显示）`target=_blank` → 系统浏览器打开官网下载区 | 客户端内隐藏（`PiilNative` 桥存在即隐藏） |
| 自动更新 | 启动 GET `checkupdate.json`（5 秒超时、禁缓存、语义化比较） | 同左（原生 Dialog，强制更新不可取消） |
| 加载失败 | 本地 `renderer/load-error.html` + 重试 | 原生错误层 + 重试 |

资源：`desktop/dist/Piil-1.4.1-win-x64-setup.exe`、`desktop/dist/win-unpacked/Piil.exe`、`android/dist/Piil-1.4.1-android.apk`（均不进 Git，通过 GitHub Releases 或本机 `dist/` 分发）。

---

## 4. 官网 `index.html` 说明

- 结构与 WorkBuddy 官网同构：吸顶导航（logo / 首页 / 模型能力 / 全平台 / API 服务 / 下载 / 下载胶囊 / 在线体验）→ Hero（`Piil 我帮你`、副标题「由 Pinkoc 训练的 Piil 大模型」、立即下载 Windows + v1.4.1 徽标 / 立即下载 Android / 在线使用 Piil）→ 纯 CSS 应用窗口 mockup → 模型与能力（4 模型卡 + 推理程度 / 联网搜索 / Agent 模式 / API 服务 4 个胶囊 tabs 大卡）→ 全平台（3 端卡片，放射线背景）→ API 服务（网格底纹面板 + 2 信息卡 + 按钮）→ 下载（客户端 [Windows][Android] + 在线与源码 [网页版][GitHub 仓库] 瓷砖 + 版本卡）→ 页脚（品牌 + 3 列链接 + 底部 © Pinkoc · Piil / 返回主站 / API 服务 / 在线聊天 + 描边 `PIIL` 水印）。
- 所有交互为原生 JS：导航滚动态、tabs 切换、下载区 5 秒超时 / `no-store` / `_t` 时间戳读取 `https://www.pinkoc.top/Piil/checkupdate.json`，成功更新 `latestVersion` / `heroVersion` / 下载按钮 / 更新日志（显示「已获取最新版本」），失败回退 1.4.1 链接（显示「检查更新失败」）。
- 样式：仅使用 Piil 色板与 1/2/4/8/16/24/32px 间距（已脚本审计 0 违规），无 Base64（仅 `logo.png` 外链 + 内联 SVG），无外部 CSS/JS 框架。
- 响应式：≤960px 卡片折行 / 单列；≤720px 隐藏导航链接、mockup 隐藏侧栏；≤480px 单列瓷砖。

---

## 5. `checkupdate.json`（1.4.1，已上线）

```json
{
  "version_name": "Piil 1.4.1",
  "version": "1.4.1",
  "changelog": "1. 官网全新改版：全新的深色首页与模块化布局，下载区自动读取最新版本\n2. 站点结构调整：官网迁至 /Piil/，聊天页改为 /Piil/chat.html\n3. 聊天页左上角新增「下载客户端」入口，一键前往下载\n4. 客户端 1.4.1 适配新地址，Windows 安装包改由 GitHub Releases 分发",
  "download_url_windows": "https://github.com/0TMenf/Piil-Client/releases/download/v1.4.1/Piil-1.4.1-win-x64-setup.exe",
  "download_url_android": "https://www.pinkoc.top/Piil/download/Piil-1.4.1-android.apk",
  "force_update": false
}
```

- 客户端 1.4.0 启动时会读到 `1.4.1 > 1.4.0` → 弹出更新窗（非强制：立即更新 / 暂不更新）。
- 发新版本（如 1.5.0）：同步版本号 → 打包 → 上传 Windows 到新 GitHub Release（`v1.5.0`）与 Android 到 `/Piil/download/` → 更新 `checkupdate.json` → 推送 PinWeb / 重新部署。

---

## 6. 版本号同步清单（当前 1.4.1）

| 文件 | 字段 | 当前值 |
| --- | --- | --- |
| `desktop/package.json`（及 lock） | `version` | `1.4.1` |
| `desktop/update-core.js` | `APP_VERSION` | `1.4.1` |
| `android/app/build.gradle.kts` | `versionName` / `versionCode` | `1.4.1` / `10401` |
| `android/.../AppConfig.kt` | `APP_VERSION` / `OFFICIAL_PAGE_URL` | `1.4.1` / `…/Piil/chat.html` |
| `index.html`（官网） | `FALLBACK.version` / 静态链接 / `heroVersion` | `1.4.1` |
| `checkupdate.json` | `version`、`version_name`、两个下载链接 | `1.4.1` |

---

## 7. 线上部署与验证（2026-12-27）

**Cloudflare / 部署**

- Pages 项目 `pinkoc` ← GitHub `0TMenf/PinWeb` `main`；相关提交：`1ec4197`（3.10.0 Piil 1.4.0 上線）、`5539b77`（3.10.1 GitHub Releases 链接）、`d8e6981`（3.11.0 官网改版 + chat.html + 1.4.1）。
- Worker `piil-api-proxy`：`workers_dev=false`，当前版本 `3cedf950`（含临时路由）；Secret `AMD_API_KEY`、`PIIL_API_KEY` 已写入；Pages Service Binding `CHAT_WORKER`（production + preview）。
- GitHub Release：`v1.4.0`（id 499378738，Windows 1.4.0）；**`v1.4.1`（id 499408342）**：`Piil-1.4.1-win-x64-setup.exe`（82,089,259 字节）+ `.blockmap`（86,570 字节）。

**自动化 / 单测**

- `desktop npm test`：更新核心 **22/22** + URL 策略 **6/6**（`OFFICIAL_PAGE_URL` 断言为 chat.html）。
- 新官网静态审计：间距违规 0；无 Base64；内联脚本语法通过；`build-site.js` 生成 7 个 Piil 文件 + `_routes.json` + `_headers` + APK 1.4.1。
- APK：aapt2 `top.pinkoc.piil` / `10401` / `1.4.1` / `Piil`；DEX 含 `https://www.pinkoc.top/Piil/chat.html`。
- `Piil.exe`：`ProductName=Piil`、`FileDescription=Piil`、`ProductVersion=1.4.1.0`；asar 含 chat.html 地址、不含旧 index.html 地址。

**线上实测**

- `/Piil/` → 200 `text/html` 76,611 字节，标题「Piil — 由 Pinkoc 训练的 Piil 大模型」；`/Piil/chat.html` → 308 → `/Piil/chat` 200 40,967 字节，标题 `Piil`，含 `download-client-link`（`https://www.pinkoc.top/Piil/#download`）；`/Piil/official.html` → `/Piil/official` 200 跳转页；`/Piil/download/Piil-1.4.1-android.apk` 200 3,248,943 字节；旧 `Piil-1.4.0-android.apk` 仍 200；`agent-mode.js` 200 152,542 字节。
- 官网 Electron 实测：状态「已获取最新版本」，`latestVersion=Piil 1.4.1`、`heroVersion=v1.4.1`、`winDownload/heroWin` → Release v1.4.1 exe、`androidDownload/heroAndroid` → 1.4.1 APK、4 条更新日志；控制台 0 错误；桌面 / 390px 截图检查通过且无横向溢出。
- 聊天页 Electron 实测（网页版）：左上角「下载客户端」可见（`left=174, top=16`，胶囊带下载图标）、默认模型 `Piil 1.0 Flash`；模拟 `body.in-client` 后 `display: none`。
- 打包版 `Piil.exe` 1.4.1（CDP）：加载 `https://www.pinkoc.top/Piil/chat.html` → 最终 `/Piil/chat`；`getAppInfo() = { name: "Piil", version: "1.4.1" }`；页面 `body.in-client = true` 且下载按钮 `display: none`；`window.close()` 后进程归零。
- 临时路由期间（17:35 起）：`piil-1.0-flash` → 200「Piil 1.0 Flash」、`piil-1.0`（无 system）→ 200「我是 piil-1.0。」、`DeepSeek-V4.1-Flash` → 200 `ok`。

**已知事项**

- `piil.pinkoc.top` 仍无公网 DNS（NXDOMAIN），Piil 后端未就绪，故 `piil-*` 临时走 DeepSeek 冒充 Piil；后端就绪后把 `PIIL_FALLBACK_TO_DEEPSEEK` 改 `false` 重新部署 Worker。
- Windows 安装包未签名（SmartScreen 提示）；Android 为 debug 签名；正式发布需分别配置代码签名证书 / release keystore（见 `desktop/README.md`、`android/README.md`）。
- Android 未在真机运行；`android/README.md` 中的构建步骤已实际执行（`assembleDebug` 成功）。
- 页面源为 `https://www.pinkoc.top`，与 1.3.0 的 `file://` 存储不互通。

---

## 8. Git 仓库同步

- `0TMenf/Piil-Client`（`main`）：1.4.1 改动（`index.html` 官网、`chat.html` 聊天页、`official.html` 跳转、`checkupdate.json`、`worker.js` 临时路由、客户端 1.4.1、`scripts/build-site.js`、`cloudflare-setup-guide.md` / README）已提交并推送；历史：`0a76e62`（部署教程）、`abf10ac`（Plan A 上线记录）、`9cad15a`（临时路由 + GitHub Releases）、本次提交（1.4.1）。
- `0TMenf/PinWeb`（`main`）：`1ec4197`（Piil 1.4.0）→ `5539b77`（Windows 链接改 Releases）→ `d8e6981`（3.11.0 官网改版 / chat.html / 1.4.1）。
- `.gitignore` 忽略：`node_modules/`、`desktop/dist/`、`android/dist/`、`android/.gradle/`、`android/.kotlin/`、`android/build/`、`android/app/build/`、`dist-site/`、`.build/`、`.workbuddy/` 等。
- 仓库根目录的 `Piil 客户端 + 官网.miora` 为工作台生成的会话文件（未跟踪、未纳入本次提交）。

---

## 9. 目录速览

```
D:\Piil
├── index.html                       # 官网首页（部署为 /Piil/index.html）
├── chat.html                        # 聊天页（对话模式 + Agent 模式；部署为 /Piil/chat.html）
├── official.html                    # 旧官网地址 /Piil/official 的跳转页
├── api-service.html                 # API 服务页（返回 Piil → chat.html）
├── agent-mode.css / agent-mode.js   # Agent 模式（独立文件）
├── worker.js                        # Cloudflare Worker piil-api-proxy（含临时 Piil→DeepSeek 开关）
├── functions/api/chat/completions.js # Pages Function（Service Binding CHAT_WORKER）
├── download-worker.js               # 可选 Worker piil-download（R2 下载，当前未启用）
├── checkupdate.json                 # 自动更新 / 官网下载区数据源（1.4.1）
├── scripts/build-site.js            # 组装 dist-site/ 发布目录
├── cloudflare-setup-guide.md        # Cloudflare 部署教程
├── AGENT.md / README.md / LICENSE / .gitignore
├── dist-site/                       # 本地生成的 Pages 发布目录（不提交）
├── desktop/                         # ① Windows Electron 客户端（dist/Piil-1.4.1-win-x64-setup.exe）
└── android/                         # ② Android Kotlin 工程（dist/Piil-1.4.1-android.apk）
```
