# Piil 交付说明（1.3.0 · Agent 模式）

> 产品名：Piil（原 Piil Chat / PiilChat，1.3.0 起统一为 Piil） · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top
> 统一图标：https://www.pinkoc.top/logo.png · 当前客户端版本：`1.3.0`
> Git 仓库：https://github.com/0TMenf/Piil-Client.git

本目录包含 Piil 网页聊天页、Agent 模式、Windows / Android 客户端与官网 `official.html`，并已同步到上面的 Git 仓库。

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 聊天页面（对话模式） | `index.html`、`api-service.html` | 原有页面；本次仅对 `index.html` 做 4 处最小集成（标题 `Piil`、引入 Agent 样式/脚本、顶部新增「Agent 模式」按钮），**对话模式原有 CSS / JS 逻辑未改** |
| Agent 模式 | `agent-mode.css`、`agent-mode.js` | 独立文件、纯前端实现；详见 [`AGENT.md`](AGENT.md) |
| ① Windows 桌面客户端 | `desktop/` | Electron 33（本机无 Rust 工具链，未使用 Tauri）；安装包 `desktop/dist/Piil-1.3.0-win-x64-setup.exe`、免安装版 `desktop/dist/win-unpacked/Piil.exe` |
| ② Android 客户端 | `android/` | Kotlin 原生 + WebView；APK `android/dist/Piil-1.3.0-android.apk`（debug 签名） |
| ③ 官网 | `official.html` | 深色响应式单页，纯原生 HTML/CSS/JS，读取 `checkupdate.json` 并带静态回退 |

详细文档：[`AGENT.md`](AGENT.md)（Agent 架构 / 存储 / 工具与适配器扩展）· [`desktop/README.md`](desktop/README.md) · [`android/README.md`](android/README.md)。

---

## 0. 1.3.0 命名统一（Piil Chat / PiilChat → Piil）

| 项目 | 1.2.0 | 1.3.0 |
| --- | --- | --- |
| 应用名称 / 窗口标题 / 页面标题 / 官网品牌 | Piil Chat | **Piil** |
| Windows 可执行文件 / 安装包 | `PiilChat.exe` / `PiilChat-1.2.0-win-x64-setup.exe` | `Piil.exe` / `Piil-1.3.0-win-x64-setup.exe` |
| Windows appId / AppUserModelId | `top.pinkoc.piilchat` | `top.pinkoc.piil` |
| Electron 用户数据 / 日志目录 | `%APPDATA%\Piil Chat\` | `%APPDATA%\Piil\`（日志 `%APPDATA%\Piil\logs\update.log`） |
| Android 包名 / 应用名 | `top.pinkoc.piilchat` / Piil Chat | `top.pinkoc.piil` / **Piil** |
| Android APK | `PiilChat-1.2.0-android.apk` | `Piil-1.3.0-android.apk`（`versionCode 10300`） |
| Android 主题 | `Theme.PiilChat` | `Theme.Piil` |
| npm 包名 | `piil-chat-desktop` | `piil-desktop` |

> Android 包名由 `top.pinkoc.piilchat` 迁移为 `top.pinkoc.piil`（源码目录 `java/top/pinkoc/piil/`）：系统会把 1.3.0 当作新应用，可与旧版并存；建议卸载旧版后再安装，旧版 WebView 中的本地数据不会自动迁移。Windows 端同理更换了应用标识，旧版 1.2.0 与新版 1.3.0 为不同应用身份。

---

## 1. Agent 模式（本次新增）

- **入口**：顶部栏「Agent 模式」胶囊按钮（`#agentToggle`）。点击进入 Agent 面板（按钮文字变为「对话模式」并高亮），再次点击返回对话模式；对话模式原有状态保留。
- **能力**：多套模型配置（**Piil 官方** `https://piil.pinkoc.top/v1` 默认 + DeepSeek / OpenAI / Anthropic / OpenRouter / Moonshot / 智谱 / 阿里云百炼 / 硅基流动 / Ollama / 自定义，服务商预设自动填充 Base URL，支持「使用 OpenAI 兼容模式」开关、获取模型列表、测试连接、多配置切换）；Agent 循环（轮次 / 步骤，最多 12 步）；内置工具 `get_time`、`calculator`、`save_memory`、`read_memory`、`search_web`、`read_url`、`open_external`、`read_local_file`（仅桌面）；工具审批（本次允许 / 始终允许 / 拒绝）；停止与步骤回滚；错误脱敏与重试；运行中排队 / 立即发送 / 撤回；会话切换 / 新建 / 导出 / 清空；跨会话记忆。
- **存储**：全部在 `localStorage`（键名见 `AGENT.md` 第 3.5 节）；API 密钥仅保存在本机、不硬编码、不写入导出文件。
- **纯前端限制**：模型与工具请求受 CORS 约束；`read_url` 直连失败时走可配置代理模板（默认 `https://r.jina.ai/{url}`，可在「配置 → 工具设置」清空或替换）；`search_web` 默认 DuckDuckGo 即时回答，可选中文维基 / Pollinations / 自定义搜索 URL 模板。
- **保留的对话模式功能**：Pollinations 排队 / 请求、7～30 秒等待报错、推理程度下拉、浅色 / 深色主题、停止思考、并发锁均未改动。
  > 注：需求中提到的「Fuck You 彩蛋」在当前 `index.html` 中并不存在（全文检索无匹配），因此无可保留项。

---

## 2. 内嵌方式（原样复制 + 最小集成）

```
D:\Piil\index.html、api-service.html、agent-mode.css、agent-mode.js   ← 源文件
        │  node desktop\scripts\sync-web.js（字节级复制）
        ├─→ desktop\renderer\      ← Windows 客户端内置页面
        └─→ android\app\src\main\assets\  ← Android 客户端内置页面
```

- 客户端加载本地副本；`desktop/package.json` 的 `start` / `dev` / `pack` / `dist` 脚本都会先执行 `sync-web.js`。
- 修改根目录文件后，在 `android` 侧重新执行 `node desktop\scripts\sync-web.js` 即可同步（四个文件：`index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js`）。
- **部署官网时注意**：`index.html` 的「在线体验」依赖同目录的 `agent-mode.css` / `agent-mode.js`，上传线上时请把四个文件一起放到 `index.html` 所在目录。

---

## 3. 官网 `official.html` 如何与 `index.html`、`api-service.html` 配合

`official.html` 是独立文件，**不覆盖** `index.html`。页面内全部使用相对链接：

| 位置 | 链接 | 行为 |
| --- | --- | --- |
| 顶部导航“在线体验” / Hero“在线体验” / 平台卡 / 页脚“在线聊天” | `index.html` | 打开聊天页面（含 Agent 模式） |
| 导航“API 服务” / 能力卡 / API 区按钮 / 页脚“API 服务” | `#api`、`api-service.html` | 页内区块 / API 服务页 |
| 页脚“返回主站” | `https://www.pinkoc.top` | 主站 |

部署方式（任选其一）：

1. 把 `official.html`、`index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js` 放在同一个站点目录，访问 `https://www.pinkoc.top/official.html` 即可全部跳转正常（推荐）。
2. 如需官网作为默认首页，可把 `official.html` 重命名为 `index.html` 部署到单独目录（如 `https://www.pinkoc.top/Piil/`），同时把聊天页改名为 `chat.html` 并同步修改官网内指向 `index.html` 的链接；**当前交付不这么做，避免覆盖聊天页**。
3. 官网请求 `https://www.pinkoc.top/Piil/checkupdate.json`：若官网与接口**同源**可直接读取；跨域部署时需在响应加 `Access-Control-Allow-Origin: *`（页面只用 `cache: 'no-store'` + `_t` 时间戳，未添加自定义请求头，无需处理预检）。

---

## 4. 部署 `checkupdate.json`（让自动更新生效）

客户端与官网统一读取：`https://www.pinkoc.top/Piil/checkupdate.json`

**当前线上状态（已实测）**：该地址返回 Pinkoc 首页 HTML（HTTP 200、`text/html`），并非 JSON。因此 Windows / Android 客户端记录“JSON 解析失败”并**静默跳过、正常进入界面**；官网下载区显示“**检查更新失败**”并保留静态占位 `Piil 1.3.0` 与静态链接（`Piil-1.3.0-…`）。上传下面的 JSON 后即刻生效：

```json
{
  "version_name": "Piil 1.4.0",
  "version": "1.4.0",
  "changelog": "1. Agent 模式工具调用优化\n2. 修复若干问题",
  "download_url_windows": "https://www.pinkoc.top/Piil/download/Piil-1.4.0-win-x64-setup.exe",
  "download_url_android": "https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk",
  "force_update": false
}
```

| 字段 | 用途 |
| --- | --- |
| `version_name` | 更新弹窗标题与官网“最新版本”展示名 |
| `version` | 与客户端 `APP_VERSION` 做语义化版本比较；仅 `远程 > 当前` 才提示更新 |
| `changelog` | 更新日志，按换行分条 |
| `download_url_windows` | Windows 端「立即更新」与官网 Windows 下载按钮地址（仅 http/https） |
| `download_url_android` | Android 端「立即更新」与官网 Android 下载按钮地址（仅 http/https） |
| `force_update` | 严格布尔；`true` 时强制更新（不可关闭、ESC / 返回键 / 点击遮罩无效，仅「立即更新」与「退出应用」） |

- 下载文件按命名约定放到 `https://www.pinkoc.top/Piil/download/`（**1.3.0 起使用 `Piil-<版本>-…` 命名**）。
- 本次交付**未上传**任何文件到线上服务器，`checkupdate.json` 由服务端维护。

---

## 5. 版本号同步清单（发版时逐项检查）

| 文件 | 字段 | 当前值 |
| --- | --- | --- |
| `desktop/package.json` | `version` | `1.3.0` |
| `desktop/update-core.js` | `APP_VERSION` | `1.3.0` |
| `android/app/build.gradle.kts` | `versionName` / `versionCode` | `1.3.0` / `10300` |
| `android/app/src/main/java/top/pinkoc/piil/AppConfig.kt` | `APP_VERSION` | `1.3.0` |
| `official.html` | `FALLBACK.version`、`FALLBACK.versionName`、静态下载链接 | `1.3.0` |
| `checkupdate.json`（线上） | `version`、`version_name`、两个下载链接文件名 | 由发版时填写 |

---

## 6. 本机验证记录

- **更新核心单元测试**：`cd desktop && npm test` → **22/22 通过**（语义化版本比较、字段校验、平台链接、超时、no-cache 头与时间戳、HTML / 非 JSON、HTTP 404、302 重定向、连接失败；`APP_NAME = 'Piil'`、`APP_VERSION = '1.3.0'`）。
- **Agent 模式端到端自动化**（本地 mock OpenAI 兼容服务 + 真实界面点击驱动，Electron）：**93/93 通过**，覆盖直接回答、`get_time` / `calculator` / 并行工具调用（`tool_call_id` 匹配）/ 记忆、`search_web`（始终允许）、`read_url`（直连 + 代理回退）、工具错误回填、审批拒绝、API 错误脱敏与重试、停止回滚（模型阶段 + 工具阶段）、队列（入队 / 撤回 / 自动发送 / 立即发送）、配置浮层（校验 / 预设 / 获取模型 / 测试连接 / 保存并使用）、会话切换 / 导出 / 清空 / 持久化、浅色主题、390px 移动端、`PiilNative.openExternal` 桥接。详见 `AGENT.md` 第 6 节。
- **Windows 打包版验证**（`desktop/dist/win-unpacked/Piil.exe`）：
  - 版本资源：`ProductName=Piil`、`FileDescription=Piil`、`ProductVersion=1.3.0.0`、`CompanyName=Pinkoc`；
  - 以 mock 1.4.0 更新接口启动 → 弹窗显示“发现新版本 / Piil 1.4.0 / 当前 v1.3.0 → 最新 v1.4.0”；日志写入 `%APPDATA%\Piil\logs\update.log`；
  - 通过远程调试（CDP）实测打包版内 Agent 模式：标题 `Piil`、`window.PiilAgent` 已加载、`piilDesktop.openExternal` / `readLocalFile` 桥接可用、默认配置为 Piil 官方（`https://piil.pinkoc.top/v1`）、配置浮层打开时写入 `history.state = config` 且关闭后清空；截图见验证记录。
  - **关于任务管理器的 “Electron”**：开发模式（`npm start`）运行的是 `node_modules` 里的 `electron.exe`，任务管理器会显示 `Electron`（5 个进程属于 Electron 多进程架构，其中 2 个渲染进程对应主窗口与隐藏的辅助进程）；打包版 `Piil.exe` 带 Piil 图标与 `FileDescription=Piil`，任务管理器显示 **Piil**，且已通过 `app.setName('Piil')` / `setAppUserModelId('top.pinkoc.piil')` / `setAppDetails` 设置任务栏身份。本机验证结束时无残留 Electron / Piil 进程。
- **Windows 安装包**：`desktop/dist/Piil-1.3.0-win-x64-setup.exe`（82,128,308 字节，NSIS x64，未签名；sha256 `8d2e8642239c7a1f76db9f704ef3cb1697c075afc362b104922ded85c201a327`）。
- **Android 实际编译通过**：`gradlew.bat --no-daemon assembleDebug` → `BUILD SUCCESSFUL in 3m 39s`（35 个任务，仅 3 条 WebView 已废弃 API 的 warning；`PiilNative` 桥接与包名迁移编译通过）。产物 `android/dist/Piil-1.3.0-android.apk`（3,308,396 字节，debug 签名，sha256 `5772b7130aa21c92d1c294e45464898274ed1da0c5b334898ab9f5bc12ac4ed7`）。
  - `aapt2 dump badging`：package `top.pinkoc.piil`、versionCode `10300`、versionName `1.3.0`、label `Piil`、compileSdk 35 / targetSdk 34 / minSdk 24、launchable-activity `top.pinkoc.piil.MainActivity`、权限仅 `INTERNET` + `ACCESS_NETWORK_STATE`；
  - APK 内 `assets/` 含 `index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js`（与根目录字节一致）；各密度 mipmap 与自适应图标已打包；`apksigner verify` 通过。
  - **未在模拟器 / 真机运行**（本机无 Android 设备与 ADB）：WebView 交互、底部弹层与返回键关闭、`PiilNative` 桥接经编译通过与代码审查；APK 为 debug 签名，正式发布请按 `android/README.md` 配置 release 签名。
- **未验证 / 已知事项**：
  - `https://piil.pinkoc.top` 在本机不可连通（DNS 解析到 198.18.1.16 后 TLS 重置），Piil 官方接口与 CORS 行为以上线后为准；Piil 官方 API 的默认模型名未内置，需在配置中「获取模型」或手动填写。
  - 运行环境限制：Android 客户端 `usesCleartextTraffic=false`，`http://` 端点会被拦截；Electron 开发模式在任务管理器显示 Electron（见上）。

---

## 7. Git 仓库同步

- 仓库：`https://github.com/0TMenf/Piil-Client.git`（`main` 分支，保留远端 `LICENSE`，`README.md` 更新为本文件，新增 `.gitignore`、`AGENT.md` 及全部源码）。
- `.gitignore` 忽略：`node_modules/`、`desktop/dist/`、`android/dist/`、`android/.gradle/`、`android/.kotlin/`、`android/build/`、`android/app/build/`、`.build/`、`.workbuddy/`、日志与本地 IDE 文件（安装包不进入 Git 历史，按需通过 Release 或本机构建产物分发）。

---

## 8. 目录速览

```
D:\Piil
├── index.html / api-service.html    # 原有页面（index.html 仅 4 处最小集成）
├── agent-mode.css / agent-mode.js   # Agent 模式（独立文件）
├── official.html                    # ③ Piil 官网
├── AGENT.md                         # Agent 架构、存储、工具 / 适配器扩展、DSH / DSH Go 对照
├── README.md / .gitignore / LICENSE
├── desktop/                         # ① Windows Electron 客户端（dist/Piil-1.3.0-win-x64-setup.exe）
└── android/                         # ② Android Kotlin 工程（dist/Piil-1.3.0-android.apk）
```
