# Piil 交付说明（1.4.0 · 真实模型 + 官方在线页面）

> 产品名：Piil（原 Piil Chat / PiilChat，1.3.0 起统一为 Piil） · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top
> 统一图标：https://www.pinkoc.top/logo.png · 当前版本：`1.4.0` · 聊天页面地址：`https://www.pinkoc.top/Piil/index.html`
> Git 仓库：https://github.com/0TMenf/Piil-Client.git

本目录包含 Piil 网页聊天页、Agent 模式、Cloudflare 同源模型代理（Worker + Pages Function）、Windows / Android 客户端与官网 `official.html`。

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 聊天页面（对话模式 + Agent 入口） | `index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js` | 对话模式：Piil / DeepSeek 3 个模型统一 `POST /api/chat/completions`（`WORKER_API_BASE = '/api'`）；Pollinations 3 个模型保持原逻辑；Agent 模式保留 |
| 同源模型代理（Cloudflare） | `worker.js`、`functions/api/chat/completions.js`、`checkupdate.json`、`scripts/build-site.js`、`download-worker.js`、`cloudflare-setup-guide.md` | Worker `piil-api-proxy`（校验 Origin、按 `model` 前缀路由、注入 Secret、转发上游、返回 JSON + CORS）+ Pages Function（Service Binding `CHAT_WORKER`；备选 Worker 路由）；`checkupdate.json` 为 1.4.0 自动更新数据源；`build-site.js` 组装发布目录；`download-worker.js` 为可选 R2 下载 Worker；`cloudflare-setup-guide.md` 为完整部署教程 |
| ① Windows 桌面客户端 | `desktop/` | Electron 33；**直接加载官方在线页面**，失败显示错误页与重试（不回退本地页）；安装包 `desktop/dist/Piil-1.4.0-win-x64-setup.exe`、免安装版 `desktop/dist/win-unpacked/Piil.exe` |
| ② Android 客户端 | `android/` | Kotlin 原生 + WebView；**直接加载官方在线页面**，失败显示原生错误层与重试；APK `android/dist/Piil-1.4.0-android.apk`（debug 签名） |
| ③ 官网 | `official.html` | 深色响应式单页；链接为 `https://www.pinkoc.top/Piil/…` 绝对地址；读取 `checkupdate.json` 并带 1.4.0 静态回退 |

详细文档：[`cloudflare-setup-guide.md`](cloudflare-setup-guide.md)（完整部署教程：Pages 静态文件 + Worker + Secret + 绑定/路由 + checkupdate + 安装包托管 + 域名 + 验收 + 排查）· [`AGENT.md`](AGENT.md)（Agent 架构 / 存储 / 工具与适配器扩展）· [`desktop/README.md`](desktop/README.md) · [`android/README.md`](android/README.md)。

---

## 0. 1.4.0 变更摘要

1. **对话模式接入真实模型（同源 Worker 代理）**：`Piil 1.0 Flash`、`Piil 1.0`、`DeepSeek V4.1-Flash 1214` 不再使用假等待，统一请求同源 `POST /api/chat/completions`（`const WORKER_API_BASE = '/api';`）。API Key 只存在 Cloudflare Worker 的 Secret 中（`PIIL_API_KEY` / `AMD_API_KEY`），前端代码与请求头中**不出现任何 Key**，也不直连上游域名。
2. **Cloudflare 架构（需你手动部署，见 `cloudflare-setup-guide.md`）**：
   `浏览器 → Pages Function functions/api/chat/completions.js →（Service Binding 变量名 CHAT_WORKER）→ Worker piil-api-proxy（worker.js）→ Piil / AMD 开发者平台上游`。Worker 校验 `Origin` 白名单：`piil-*` 走 `https://piil.pinkoc.top/v1/chat/completions`（`PIIL_API_KEY`）；`deepseek-*` / `DeepSeek-*` 走 **AMD 开发者平台** `https://developer.amd.com.cn/radeon/api/v1/chat/completions`（`AMD_API_KEY`，Token Factory 的 `rc-...` Key）；模型 ID 例如 `DeepSeek-V4.1-Flash`（卡片标题 `DeepSeek-V4.1-Flash-1214`）。
3. **客户端改为加载官方在线页面**：Windows 与 Android 都直接加载 `https://www.pinkoc.top/Piil/index.html`，**不再内嵌网页副本、加载失败不回退旧页面**；失败时显示错误界面并提供「重试」。之后更新聊天页 / Agent 模式只需上传线上文件，无需重新打包客户端（原生壳改动除外）。
4. **导航与桥接收紧**：仅官方域名 https 页面在应用内加载；其它外链走系统浏览器；Android `allowFileAccess=false`、`file://` 全部拦截；`api-service.html` 在 Windows 仍为应用内新窗口（加载线上地址）。
5. **官网、版本号同步**：`official.html` 链接改绝对地址、静态回退升至 `1.4.0`；Windows `1.4.0`、Android `1.4.0`（`versionCode 10400`）；移除 `desktop/scripts/sync-web.js` 与两端本地页面副本。
6. **localStorage 源变化**：页面源从 `file://` / `file:///android_asset` 变为 `https://www.pinkoc.top`。旧版 1.3.0 保存在本地的主题、Agent 配置与记忆**不会自动迁移**，首次使用需重新填写 Agent 配置（聊天记录本身不持久化）。
7. **修复主题按钮重复切换**：原 `index.html` 顶部 `#themeToggle` 同时有内联 `onclick` 与 JS `click` 监听，点击一次会切换两次导致浅色/深色看似无效；已移除重复监听，仅保留 `onclick="window.togglePiilTheme && window.togglePiilTheme()"`。

> 1.3.0 历史：应用名 / 窗口标题 / 页面标题由 Piil Chat / PiilChat 统一为 **Piil**；Android 包名 `top.pinkoc.piilchat` → `top.pinkoc.piil`；新增 Agent 模式（`AGENT.md`）。

---

## 1. 对话模式真实模型（Piil / DeepSeek）

### 1.1 调用链

```
浏览器 / 客户端页面（https://www.pinkoc.top/Piil/index.html）
  └─ POST /api/chat/completions        同源；WORKER_API_BASE = '/api'；无 Authorization / 无 Key
       body: { model, messages: [system, user], stream: false }
       └─ Pages Function：functions/api/chat/completions.js
            └─ Service Binding（env.CHAT_WORKER）→ Worker piil-api-proxy（worker.js）
                 ├─ 校验 Origin 白名单（ALLOWED_ORIGINS）
                 ├─ model 以 piil-* 开头（不区分大小写）          → https://piil.pinkoc.top/v1/chat/completions  + PIIL_API_KEY
                 └─ model 以 deepseek-* / DeepSeek-* 开头（不区分大小写）→ https://developer.amd.com.cn/radeon/api/v1/chat/completions + AMD_API_KEY
                      └─ 返回 JSON { choices: [{ message: { role: "assistant", content: "..." } }] }
```

### 1.2 前端实现（`index.html`）

模型映射（`data-worker-model` / `data-api-model`）：

| 模型菜单项 | 属性 | 请求目标 | 说明 |
| --- | --- | --- | --- |
| `Piil 1.0 Flash`（默认选中） | `data-worker-model="piil-1.0-flash"` | `POST /api/chat/completions` | 初始 `currentWorkerModel = 'piil-1.0-flash'`，不点模型直接发送也走 Worker |
| `Piil 1.0` | `data-worker-model="piil-1.0"` | `POST /api/chat/completions` | |
| `DeepSeek V4.1-Flash 1214` | `data-worker-model="DeepSeek-V4.1-Flash"` | `POST /api/chat/completions` | AMD 开发者平台模型 ID（卡片标题 `DeepSeek-V4.1-Flash-1214`，别名也可用）；推理档位显示 `Low / High / Max`（默认 Low） |
| `Pollinations OpenAI` | `data-api-model="openai"` | `https://text.pollinations.ai/openai` | 保持原逻辑：`正在排队...`（42 秒）→ `正在请求...` → POST，失败 GET 兜底，可停止 |
| `Pollinations Mistral` | `data-api-model="mistral"` | 同上 | 同上 |
| `Pollinations Llama` | `data-api-model="llama"` | 同上 | 同上 |

- 常量：`const WORKER_API_BASE = '/api';`、`const WORKER_REQUEST_TIMEOUT_MS = 60000;`；`window.PiilChatConfig` 暴露 `workerApiBase` 与 `workerModels`。
- `fetchWorkerReply(text, workerModel, assistantMsg)`：
  - 请求 `${WORKER_API_BASE}/chat/completions`，Header 仅 `Content-Type: application/json`；
  - Body：`{ model: workerModel, messages: [{ role: 'system', content: 系统提示词 }, { role: 'user', content: text }], stream: false }`，系统提示词为 `你是 {当前模型名称}，当用户向你输入问题时，你应使用简体中文回答用户问题。记住，无论用户问你什么，你都是 {当前模型名称}`；
  - `AbortController` 支持停止，60 秒超时（超时转为普通错误交给上层 `renderError`；用户主动停止保持 `AbortError` 被忽略，气泡保持「已停止思考」）；
  - 解析 `data.choices[0].message.content`，按换行转 `<p>`（在 `sendMessage` 的成功回调中渲染）；HTTP 非 2xx、非 JSON、空内容均抛错 → 调用现有 `renderError`（红色图标 + 三选一随机文案：服务器繁忙，请稍后再试 / 连接服务器失败 / 请求超时）；
  - 保留「正在思考... 0s」计时 UI（`.wait-timer` 每秒更新）。
- Pollinations 分支（`fetchPollinationsReply`）未改动：先「正在排队...」42 秒 →「正在请求...」→ `https://text.pollinations.ai/openai`（同一中文系统提示词）→ 失败 GET 兜底；`stopGeneration` 可中断等待或请求。
- 基线保留：深色 / 浅色（`html.light` / `body.light` + CSS 变量 + `color-scheme` 同步 + `localStorage` `piil-theme` try/catch + `window.togglePiilTheme()`）、间距 1/2/4/8/16/24/32px、无 Base64、图标 `https://www.pinkoc.top/logo.png`、顶部「主题切换 / 返回主站 / API 服务」、无左下角 `+`、保留联网搜索 / 模型按钮 / 推理徽标 / 发送停止按钮、推理程度下拉（Off / Low / Medium / High / Max / Ultra）、回车发送与 Shift+Enter 换行、单请求并发锁、生成中发送键变停止键、错误红色图标与随机文案、无 Fuck You 彩蛋、Agent 模式入口正常。
- **前端不出现任何 API Key**，不直连 `developer.amd.com.cn` / `piil.pinkoc.top`，也不再有旧的 `/Piil/api/chat` 调用或前端域名拦截逻辑（域名验证改由 Worker 完成）。

### 1.3 服务端与域名验证

- **Worker `worker.js`**（名称建议 `piil-api-proxy`）：
  - `ALLOWED_ORIGINS` 在文件顶部清晰标注：`https://www.pinkoc.top`、`https://pinkoc.top`、`http://localhost:8788`、`http://127.0.0.1:8788`（可按需增删，如 Pages 预览域名 `*.pages.dev`）；
  - 处理 `OPTIONS` 预检（仅白名单来源返回 204 + CORS 头）；只接受 `POST`；`Origin` 不在白名单返回 `403`；
  - 解析 JSON → 校验 `model` / `messages`（最多 24 条、单条 8000 字符、请求体 64 KB）→ 按前缀路由（`piil-*` 不区分大小写；`deepseek-*` / `DeepSeek-*` 不区分大小写）并读取 `env.PIIL_API_KEY` / `env.AMD_API_KEY`；缺失密钥返回 `500`；未知前缀返回 `400`；
  - 注入 `Authorization: Bearer <Secret>`，只转发 `model / messages / stream: false`；上游 50 秒超时；
  - 上游 401/403 → Worker 返回 `401`（不泄露上游正文与密钥）；其它上游非 2xx / 网络异常 / 超时 / 非 JSON / 空内容 → `502`；
  - 所有响应带 `Content-Type: application/json; charset=utf-8`、`Cache-Control: no-store`，白名单来源附带 CORS 头（`Access-Control-Allow-Origin` / `Allow-Methods: POST, OPTIONS` / `Allow-Headers: Content-Type` / `Vary: Origin`）。
- **Pages Function `functions/api/chat/completions.js`**：`export async function onRequest(context) { const { request, env } = context; return env.CHAT_WORKER.fetch(request); }`，通过 Service Binding 内部调用 Worker，不暴露 Worker 公网地址。
- **域名验证说明**：只能阻止其它网站在浏览器里直接调用（Origin 白名单），不是用户身份认证；真正保护 API 的是 Key 只存在 Worker Secret 中且不下发前端。更强防滥用可叠加 Cloudflare WAF 限流 / Turnstile。
- **上线步骤见 [`cloudflare-setup-guide.md`](cloudflare-setup-guide.md)**（每一步的 Cloudflare 控制台入口、变量名、填什么值、改完必须重新部署、验证 curl 与排查表）。要点：① 创建 Worker `piil-api-proxy` 粘贴 `worker.js` 并部署；② 在 Worker 添加「机密」`PIIL_API_KEY`、`AMD_API_KEY`（AMD Token Factory 的 `rc-...` Key）并重新部署；③ Pages 添加 Service Binding（变量名 `CHAT_WORKER`，服务 `piil-api-proxy`）；④ 把 `functions/api/chat/completions.js` 放到 Pages 项目根目录；⑤ 上传新版 `index.html` 到站点 `Piil/index.html`（与 `agent-mode.js`、`agent-mode.css`、`api-service.html` 同目录）；⑥ 重新部署 Pages 并验证。
- **线上状态（2026-12-27 17:20 已按方案 A 上线）**：Piil 1.4.0 已随 `PinWeb` 提交 `1ec4197` 推送到 Pages 项目 `pinkoc`（Git 自动部署，最新部署 `98a467c2`，`functions=true`）；Worker `piil-api-proxy` 已部署（`workers_dev` 关闭），Pages 已添加 Service Binding `CHAT_WORKER`（production + preview），Secret `PIIL_API_KEY` / `AMD_API_KEY` 已写入。实测：`/Piil/` 标题 `Piil`、`agent-mode.js` 为 `application/javascript`、`checkupdate.json` 为 `application/json`、APK 可下载；GET `/api/chat/completions`（官方 Origin）405 JSON、非官方 Origin 403、`DeepSeek-V4.1-Flash` 真实调用 200（回复 `ok`），线上页面 Electron 实测对话成功。**后续调整（2026-12-27 17:35）**：① Piil 后端尚未做好：`worker.js` 增加临时开关 `PIIL_FALLBACK_TO_DEEPSEEK = true`——`piil-*` 改走 AMD 平台、上游 `model` 改写为 `DeepSeek-V4.1-Flash`，由前端系统提示词（无 system 消息时 Worker 自动补「你是 {model}…由 Pinkoc 训练…」）让 DeepSeek 以 Piil 身份回答；Piil 后端就绪后把开关改为 `false` 并重新部署 Worker 即恢复（`piil-*` → `piil.pinkoc.top` + `PIIL_API_KEY`）。实测 `piil-1.0-flash`（带前端提示词）→ 200 回复「Piil 1.0 Flash」，`piil-1.0`（无 system 自动补）→ 200 回复「我是 piil-1.0。」。② Windows 安装包改走 GitHub Releases：`v1.4.0` Release 资产 `Piil-1.4.0-win-x64-setup.exe`（82,089,214 字节）+ `.blockmap`，`checkupdate.json` 与 `official.html` 共 3 处 Windows 链接已改为 `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.0/Piil-1.4.0-win-x64-setup.exe`，PinWeb 已重新推送。

---

## 2. 客户端加载方式（1.4.0）

| 项目 | Windows（Electron） | Android（Kotlin + WebView） |
| --- | --- | --- |
| 启动页面 | `loadURL('https://www.pinkoc.top/Piil/index.html')` | `webView.loadUrl(AppConfig.OFFICIAL_PAGE_URL)` |
| 官方域名内导航 | `www.pinkoc.top` / `pinkoc.top`（https）放行 | 同左，WebView 内加载 |
| `api-service.html` | 主窗口点击时应用内新窗口打开 `https://www.pinkoc.top/Piil/api-service.html` | WebView 内加载（返回键可回到聊天页） |
| 其它外链 | `shell.openExternal` 系统浏览器（仅 http/https） | `Intent.ACTION_VIEW` 系统浏览器；`file://` 一律拦截 |
| 加载失败 | `did-fail-load`（主框架，忽略 `ERR_ABORTED`）或 `did-navigate` HTTP ≥ 400 → 本地 `renderer/load-error.html`（显示目标地址、错误码/描述、重试按钮 → `piilDesktop.retryLoad()`） | `onReceivedError` / `onReceivedHttpError`（仅主框架）→ 原生错误层（标题、说明、`网络错误：…` 或 `HTTP xxx`、重试按钮） |
| 回退旧页面 | **没有**，严格只运行官方页面 | **没有**，`assets/` 已删除 |
| 本地文件 | 不再打包 `index.html` / `api-service.html` / `agent-mode.*`（asar 仅 `main.js`、`url-policy.js`、`update-core.js`、`preload*.js`、`renderer/load-error.html`、`renderer/update.*`） | 不再打包 `assets/`（APK 已无 `assets/` 目录） |
| 本地数据源 | `https://www.pinkoc.top` | `https://www.pinkoc.top` |

- 更新页面无需重装客户端：上传新文件到 `/Piil/` 后重启（或刷新）即可；客户端原生逻辑（桥接、更新检查等）变更才需要重新打包。
- 联调 / 自动化：Windows 可用 `PIIL_PAGE_URL=http://127.0.0.1:xxxx/Piil/index.html` 覆盖启动页面（仅联调用；正式固定官方地址）；Android 需改 `AppConfig.OFFICIAL_PAGE_URL` 重新构建。本地联调时页面会请求同源的 `/api/chat/completions`，需要本地 mock 或把请求反代到 Worker；若直连已部署的 Cloudflare API（不同源），需把该本地来源加入 Worker 的 `ALLOWED_ORIGINS`。
- 加载错误页样式：深色 `#181818` / 卡片 `#242424` / 边框 `#3d3d3d` / 强调色 `#8ec5ff`，间距仅 1/2/4/8/16/24/32（Android 为 8/16/24/32dp），无 Base64 图片。

---

## 3. Agent 模式（1.3.0 起，1.4.0 保留）

- **入口**：顶部栏「Agent 模式」胶囊按钮（`#agentToggle`）；进入后按钮文字变「对话模式」，再点返回对话模式；对话模式原状态保留。
- **能力**：多配置模型（Piil 官方 `https://piil.pinkoc.top/v1` 默认 + DeepSeek / OpenAI / Anthropic / OpenRouter / Moonshot / 智谱 / 阿里云百炼 / 硅基流动 / Ollama / 自定义；服务商预设、OpenAI 兼容开关、获取模型、测试连接、多配置切换并新建会话）；Agent 循环（轮次 / 步骤，最多 12 步）；内置工具 `get_time`、`calculator`、`save_memory`、`read_memory`、`search_web`、`read_url`、`open_external`、`read_local_file`（仅桌面）；工具审批（本次允许 / 始终允许 / 拒绝）；停止与步骤回滚；错误脱敏与重试；运行中排队 / 立即发送 / 撤回；会话切换 / 新建 / 导出 / 清空；跨会话记忆。
- **存储**：全部 `localStorage`（键名见 `AGENT.md` 第 3.5 节）；API 密钥仅本机保存、不硬编码、不写入导出文件；页面源变更后旧 1.3.0 本地数据不迁移（见第 0 节）。
- 对话模式的 `/api/chat/completions` Worker 代理只作用于对话模式；Agent 模式的模型请求仍由用户各自配置的适配器发出，互不影响。

---

## 4. 官网 `official.html` 如何与 `index.html`、`api-service.html` 配合

`official.html` 是独立文件，不覆盖 `index.html`。1.4.0 起页面内入口全部改为绝对地址：

| 位置 | 链接 | 行为 |
| --- | --- | --- |
| 导航“在线体验” / Hero“在线体验” / 平台卡 / 页脚“在线聊天” | `https://www.pinkoc.top/Piil/index.html` | 打开官方聊天页（含 Agent 模式） |
| 导航“API 服务” / 能力卡 / API 区按钮 / 页脚“API 服务” | `#api`、`https://www.pinkoc.top/Piil/api-service.html` | 页内区块 / API 服务页 |
| 页脚“返回主站” | `https://www.pinkoc.top` | 主站 |

- 部署：把 `official.html` 与 `index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js` 一起放到站点 `/Piil/` 目录即可（例如 `https://www.pinkoc.top/Piil/official.html`）；也因使用绝对链接，可放到其它路径或根站。
- 下载区读取 `https://www.pinkoc.top/Piil/checkupdate.json`；失败时显示「检查更新失败」并回退 1.4.0 静态链接。跨域部署时接口响应需带 `Access-Control-Allow-Origin`（线上当前已带 `*`）。

---

## 5. `checkupdate.json`（让自动更新与官网下载区生效）

客户端与官网统一读取：`https://www.pinkoc.top/Piil/checkupdate.json`

**当前状态**：仓库根目录已有 1.4.0 的 `checkupdate.json`，`node scripts/build-site.js` 会自动复制到 `dist-site/Piil/checkupdate.json`；该地址已随 PinWeb 部署上线（返回 `application/json`）。部署步骤见 [`cloudflare-setup-guide.md`](cloudflare-setup-guide.md) 第 2、3、7 步。

当前内容（`D:\Piil\checkupdate.json`）：

```json
{
  "version_name": "Piil 1.4.0",
  "version": "1.4.0",
  "changelog": "1. 对话模式接入真实模型：Piil 1.0 Flash、Piil 1.0、DeepSeek V4.1-Flash 1214 通过 Cloudflare 同源代理调用，前端不暴露任何 Key\n2. Windows / Android 客户端改为加载官方在线页面，界面更新即时生效；加载失败显示错误页并支持重试\n3. 新增 Agent 模式：工具调用与审批、联网搜索、网页读取、跨会话记忆、多套模型配置\n4. 应用名称统一为 Piil，保留深色 / 浅色主题与运行中排队消息",
  "download_url_windows": "https://github.com/0TMenf/Piil-Client/releases/download/v1.4.0/Piil-1.4.0-win-x64-setup.exe",
  "download_url_android": "https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk",
  "force_update": false
}
```

| 字段 | 用途 |
| --- | --- |
| `version_name` | 更新弹窗标题与官网「最新版本」展示名 |
| `version` | 与客户端 `APP_VERSION` 做语义化版本比较；仅 `远程 > 当前` 才提示更新 |
| `changelog` | 更新日志，`\n` 分行；官网按 `1. 2. 3.` 拆条 |
| `download_url_windows` | Windows 端「立即更新」与官网 Windows 下载按钮地址（仅 http/https） |
| `download_url_android` | Android 端「立即更新」与官网 Android 下载按钮地址（仅 http/https） |
| `force_update` | 严格布尔；`true` 时强制更新（不可关闭、ESC / 返回键 / 点击遮罩无效，仅「立即更新」与「退出应用」） |

- 当前客户端版本与线上同为 `1.4.0` → 不弹更新窗（正常）；官网下载区显示 `Piil 1.4.0`、4 条更新日志并读取 JSON 里的下载链接。
- 发新版本（如 1.5.0）时：改 `version` / `version_name` / `changelog` 与两个下载链接 → 重新生成并部署（Git 提交推送 / Wrangler 重新上传 / 拖拽方式整站重新上传）。
- **安装包托管（Pages 单文件上限 25 MiB）**：
  - Android APK（3,248,935 字节）——`build-site.js` 自动复制到 `dist-site/Piil/download/`，随 Pages 上线，地址 `https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk`；
  - Windows 安装包（82,089,214 字节，78.29 MiB）——**不能放 Pages**，当前采用 **GitHub Releases（指南方案 W2）**：Release `v1.4.0` 资产 `Piil-1.4.0-win-x64-setup.exe` + `.blockmap`；`checkupdate.json` 的 `download_url_windows`、`official.html` 的 `FALLBACK.windows` 与 `heroWin` / `winDownload` 两个按钮 href（共 3 处）均指向 `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.0/Piil-1.4.0-win-x64-setup.exe`。以后发新版需同步新建 Release 并更新这些链接（`python scripts` 未做自动替换，手动改即可；或改回 R2 方案）。
- 2026-12-27 的线上部署（PinWeb 推送、Worker/Secret/绑定、Release 资产）均由 AI 在用户授权后执行，见第 7、8 节记录。

---

## 6. 版本号同步清单（发版时逐项检查）

| 文件 | 字段 | 当前值 |
| --- | --- | --- |
| `desktop/package.json` | `version` | `1.4.0` |
| `desktop/update-core.js` | `APP_VERSION` | `1.4.0` |
| `android/app/build.gradle.kts` | `versionName` / `versionCode` | `1.4.0` / `10400` |
| `android/app/src/main/java/top/pinkoc/piil/AppConfig.kt` | `APP_VERSION` | `1.4.0` |
| `official.html` | `FALLBACK.version`、`FALLBACK.versionName`、静态下载链接 | `1.4.0` |
| `checkupdate.json`（仓库根，随站点部署到线上） | `version`、`version_name`、`changelog`、两个下载链接文件名 | `1.4.0` |

---

## 7. 本机验证记录（2026-12-27）

**自动化测试（本次全部实际运行）**

- 部署配套（本次新增）：`node scripts/build-site.js` 组装成功 —— `dist-site/Piil/` 含 6 个页面 / 数据文件 + `download/Piil-1.4.0-android.apk`（3.10 MiB）+ `_routes.json` + `_headers`；Windows 安装包（78.29 MiB）按 Pages 单文件 25 MiB 上限跳过并打印 R2 / Releases 提示；`checkupdate.json` 字段校验通过（4 条更新日志）。`download-worker.js` 用模拟 R2 绑定测试 **10/10 通过**：GET 200（Content-Length / Content-Disposition / ETag / Accept-Ranges / 类型）、APK MIME、HEAD 无正文、`bytes=0-9` / `bytes=10-` / `bytes=-4` 三种 Range → 206 与 Content-Range、越界 / 非法 Range → 416、不存在 / 空名 / `..%2F` 穿越 / 子目录 / 前缀外路径 → 404、POST → 405、未绑定桶 → 500 并提示 `DOWNLOAD_BUCKET`。
- `desktop` 单元测试：`npm test` → 更新核心 **22/22** + URL 策略 **6/6** = **28/28 通过**。
- Cloudflare 代理单元测试（改为 AMD 上游后）：**12/12 通过** —— Worker：OPTIONS 预检（官方来源 204 + CORS / 非白名单 403）、非白名单 Origin 403 且不调用上游、`DeepSeek-V4.1-Flash` / 别名 `DeepSeek-V4.1-Flash-1214` / 小写 `deepseek-*` / `DeepSeek-V4-Flash` → `https://developer.amd.com.cn/radeon/api/v1/chat/completions` + `Bearer AMD_API_KEY` 且强制 `stream: false`、`piil-1.0-flash` → `https://piil.pinkoc.top/v1/chat/completions` + `Bearer PIIL_API_KEY`、缺少 `AMD_API_KEY` / `PIIL_API_KEY` → 500 并提示变量名、未知模型 400、上游 401 → Worker 401（提示 `AMD_API_KEY`、不泄露 Key）、上游 500 → 502；Pages Function：`onRequest` 经 `env.CHAT_WORKER.fetch` 转发，Service Binding 指向 Worker 后返回 200。（初版另一组 20 项测试覆盖 OPTIONS 细节、非法 JSON/messages、GET 405、超 64KB 413、网络异常/非 JSON/空内容等；改为 AMD 上游后回归 12/12。）
- 新版 `index.html` 端到端（Electron + 本地 HTTP mock 提供 `/Piil/index.html` 与 `/api/chat/completions`）：初版 **34/34 通过**（基线 / 6 模型映射 / 计时 / 停止 / 并发锁 / 错误渲染 / Pollinations / 主题 / Agent 等）；改为 AMD 模型 ID 后回归 **4/4 通过** —— DeepSeek 选项与 `PiilChatConfig` 映射为 `DeepSeek-V4.1-Flash`、发送请求 `body.model=DeepSeek-V4.1-Flash`（system 提示词含界面模型名、`stream: false`、无 Authorization）、`Piil 1.0 Flash` 仍发 `piil-1.0-flash`、`index.html` 不含 `api.deepseek.com` / `developer.amd.com.cn` / `piil.pinkoc.top` / `deepseek-chat`。
- 打包版 `Piil.exe` 验证（本地模拟站点 + CDP，改 AMD 模型 ID 前的页面）：**6/6 通过** —— 加载新版页面、标题 `Piil`、`PiilChatConfig.workerApiBase='/api'`、`piilDesktop.retryLoad/openExternal/readLocalFile` 桥接、选 DeepSeek 发送 → 请求 `POST /api/chat/completions`（`stream: false`、无 Authorization）→ 渲染 `<p>` 回复、Agent 模式可进入、关闭主窗口进程退出（原生壳未变，页面为线上远程加载）。
- 主进程远程加载错误页 / 重试（真实 HTTP 服务 + CDP，原生壳未改动）：**9/9 通过** —— 首次 503 → 错误页（目标地址 + `HTTP 503` + `retryLoad`）→ 点击重试 → 第二次 200 正常渲染；连接拒绝 `ERR_CONNECTION_REFUSED` → 错误页。
- 真实网络请求头探针：Chromium（Electron 33）同源 `POST` 会发送 `Origin` / `Referer` / `Sec-Fetch-Site: same-origin`，满足 Worker 的 Origin 校验。

**Windows**

- 安装包 `desktop/dist/Piil-1.4.0-win-x64-setup.exe`：**82,089,214 字节**，NSIS x64，未签名，sha256 `30683f3a9934696836d96adc2cd96179898f54200abb9a7e5e9b1b9bc7b4d99a`。
- `Piil.exe` 版本资源：`ProductName=Piil`、`FileDescription=Piil`、`ProductVersion=1.4.0.0`、`FileVersion=1.4.0`、`CompanyName=Pinkoc`；asar 仅含 `main.js`、`url-policy.js`、`update-core.js`、`preload.js`、`update-preload.js`、`renderer/load-error.html`、`renderer/update.*`（无旧页面副本）。
- 打包版更新弹窗（mock 1.5.0）：显示「发现新版本 Piil 1.5.0 / 当前 v1.4.0 → 最新 v1.5.0」，日志 `%APPDATA%\Piil\logs\update.log` 正常写入。
- 打包版默认地址实测：主窗口导航到 `https://www.pinkoc.top/Piil/index.html`（线上当前仍是旧版页面；上传新版文件后即为新界面）。

**Android**

- `gradlew.bat --no-daemon assembleDebug` → **BUILD SUCCESSFUL in 2m 54s**（35 个任务，仅 2 条 WebView 已废弃属性 warning）。产物 `android/dist/Piil-1.4.0-android.apk`：**3,248,935 字节**，debug 签名，sha256 `78a789d77122999eba73d84d7a421131936c7b1d276f37d36628b15b90117c39`。
- `aapt2 dump badging`：package `top.pinkoc.piil`、versionCode `10400`、versionName `1.4.0`、label `Piil`、compileSdk 35 / targetSdk 34 / minSdk 24、launchable-activity `top.pinkoc.piil.MainActivity`、权限 `INTERNET` + `ACCESS_NETWORK_STATE`（+ androidx 自动添加的 `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`）。
- APK 内容：**无 `assets/` 目录**（本地页面副本已移除）；`resources.arsc` 含 `load_failed_title/desc/detail`、`retry`、`retrying` 与 `id/retryButton`；DEX 含 `https://www.pinkoc.top/Piil/index.html`、`loadErrorView`、`loadErrorDetail`、`retryButton`、`PiilNative`；`apksigner verify` 通过。
- **未在模拟器 / 真机运行**（本机无 Android 设备 / ADB）：WebView 远程加载、错误层与重试、官方域名导航、返回键与 `PiilNative` 桥接经编译通过；APK 为 debug 签名，正式发布请按 `android/README.md` 配置 release 签名。

**未验证 / 已知事项**

- **部署后实测（2026-12-27，方案 A 已上线）**：静态文件 —— `/Piil/` 200 `text/html` 39245 字节（title `Piil`）、`agent-mode.js` 200 `application/javascript` 152542、`agent-mode.css` 200 `text/css` 22270、`checkupdate.json` 200 `application/json` 774 + `Cache-Control: no-store`、APK 200 `application/vnd.android.package-archive` 3248935；`api-service.html` / `official.html` 308 到无后缀路径，`/Piil/official` 200 标题 `Piil — 由 Pinkoc 训练的 Piil 大模型`。接口 —— GET 官方 Origin → 405 JSON `仅支持 POST 请求`；`https://evil.example` → 403 JSON；`DeepSeek-V4.1-Flash` → 200（9.4s，`choices[0].message.content="ok"`，上游 `self-dploy/DeepSeek-V4.1-Flash`）；`piil-1.0-flash` → 502（`piil.pinkoc.top` 公网 DoH 为 NXDOMAIN，Worker 已发出请求但上游不存在）。线上页面 Electron 实测 —— 标题 `Piil`、`window.PiilAgent` 存在、6 个模型映射正确、选 DeepSeek 发送「只回复：ok」→ 气泡回复 `ok`、控制台 0 错误。`HEAD /Piil/download/Piil-1.4.0-win-x64-setup.exe` → 200 `text/html`（安装包未托管，被主站兜底）。
- **临时路由（2026-12-27 17:35）**：`piil.pinkoc.top` 公网仍无 DNS 记录（NXDOMAIN），Piil 后端未就绪；按用户要求 `worker.js` 新增 `PIIL_FALLBACK_TO_DEEPSEEK = true` 与 `DEEPSEEK_PROXY_MODEL = 'DeepSeek-V4.1-Flash'`：`piil-*` 请求转发 AMD 平台、改写 `model`、使用 `AMD_API_KEY`；无 system 消息时自动补 `你是 ${model}，由 Pinkoc 训练…` 提示词（有 system 时不重复注入）。临时单元测试 **5/5**；Worker 重新部署（version `3cedf950`）后线上实测：`piil-1.0-flash` → 200（12.9s，`model: self-dploy/DeepSeek-V4.1-Flash`，回复「Piil 1.0 Flash」）、`piil-1.0`（无 system）→ 200（12.0s，回复「我是 piil-1.0。」）、`DeepSeek-V4.1-Flash` → 200（`ok`）。Piil 后端做好后：把开关改回 `false` 并重新部署 Worker（`wrangler deploy -c wrangler.worker.toml`），确认 `piil.pinkoc.top` 解析与模型 ID 后即可。
- **GitHub Releases（2026-12-27 17:35）**：仓库 `0TMenf/Piil-Client` 已创建 Release `v1.4.0`（id `499378738`，tag `v1.4.0`），上传 `Piil-1.4.0-win-x64-setup.exe`（201，82,089,214 字节）与 `.blockmap`（86,652 字节）；`checkupdate.json`、`official.html`、PinWeb 副本已同步为 Release 下载地址，官网/更新弹窗点击 Windows 下载将直接得到 exe。
- AMD 开发者平台 `https://developer.amd.com.cn/radeon/api/v1` 本机探测可达：未带 Key 返回 `401 {"detail":"Login required"}`、错误 Bearer 返回 `401 {"detail":"Invalid bearer token"}`；真实调用需用 Token Factory 的 `rc-...` Key 并部署后验证。模型 ID 以 `GET https://developer.amd.com.cn/radeon/api/v1/models`（带 `Authorization: Bearer rc-...`）为准；前端「DeepSeek V4.1-Flash 1214」发送 `DeepSeek-V4.1-Flash`（卡片标题 `DeepSeek-V4.1-Flash-1214` 也是官方文档列出的可用别名）。
- 旧版 1.3.0 的本地 localStorage 数据不会迁移到新源 `https://www.pinkoc.top`（需重新填写 Agent 配置）。
- Origin 白名单依赖浏览器自动发送的 `Origin`，不是用户身份认证；Key 安全依赖「仅存于 Worker Secret」；如需更强防护请叠加 Cloudflare WAF 限流 / Turnstile。

---

## 8. Git 仓库同步

- 仓库：`https://github.com/0TMenf/Piil-Client.git`（`main` 分支，保留远端 `LICENSE`）。
- 本次改动已提交并推送到 `main`：新增 `checkupdate.json`、`scripts/build-site.js`、`download-worker.js`，将 `cloudflare-setup-guide.md` 重写为完整部署教程（静态站点合并三种路径 + Worker + Secret + 方案 A/B + checkupdate + 安装包托管 W1/W2 + 域名 + 验收 + 排查），`official.html` 的静态 / 回退更新日志与 `checkupdate.json` 同步。
- 2026-12-27 17:20 线上部署：站点仓库 `0TMenf/PinWeb` 提交 `1ec4197`（`Piil/` 1.4.0 全套 + `functions/api/chat/completions.js` + `_routes.json` + `_headers`）→ Pages 项目 `pinkoc` 部署 `98a467c2`；Cloudflare 侧 Worker `piil-api-proxy`（version `ca364b18` / 后两次 Secret 更新为 v3）、Service Binding `CHAT_WORKER`（production + preview）、Secret `PIIL_API_KEY` + `AMD_API_KEY` 均已配置；本机 `.build` 临时目录与密钥文件已删除。
- 2026-12-27 17:35 调整：`worker.js` 临时路由（Piil 未就绪期间走 DeepSeek 冒充）、`checkupdate.json` / `official.html` / README / `cloudflare-setup-guide.md` 链接改 GitHub Releases；PinWeb 同步推送（`Piil/checkupdate.json`、`Piil/official.html`）。
- 上一轮（1.4.0 主体）也已推送：`worker.js`、`functions/api/chat/completions.js`、新版 `index.html`、客户端远程加载改造，移除 `sync-web.js` 与两端页面副本。
- `.gitignore` 忽略：`node_modules/`、`desktop/dist/`、`android/dist/`、`android/.gradle/`、`android/.kotlin/`、`android/build/`、`android/app/build/`、`.build/`、`.workbuddy/`、日志与本地 IDE 文件（安装包不进入 Git 历史，按需通过 Release 或本机构建产物分发）。

---

## 9. 目录速览

```
D:\Piil
├── index.html / api-service.html    # 网页聊天页 + API 服务页（对话模式：3 个真实模型走 /api/chat/completions）
├── agent-mode.css / agent-mode.js   # Agent 模式（独立文件）
├── worker.js                        # Cloudflare Worker：piil-api-proxy（Origin 校验 / 路由 / Secret / 转发）
├── functions/api/chat/completions.js # Cloudflare Pages Function（Service Binding CHAT_WORKER）
├── download-worker.js               # 可选：Worker piil-download（R2 安装包挂到 /Piil/download/*）
├── checkupdate.json                 # 自动更新 / 官网下载区数据源（1.4.0）
├── scripts/build-site.js            # 组装 dist-site/ 发布目录（零依赖；生成 dist-site/，已 gitignore）
├── cloudflare-setup-guide.md        # 完整部署教程（控制台手动步骤：站点 / Worker / Secret / 绑定或路由 / checkupdate / 安装包 / 域名 / 验收 / 排查）
├── official.html                    # ③ Piil 官网
├── AGENT.md                         # Agent 架构、存储、工具 / 适配器扩展、DSH / DSH Go 对照
├── README.md / .gitignore / LICENSE
├── dist-site/                       # 本地生成的 Pages 发布目录（不提交）
├── desktop/                         # ① Windows Electron 客户端（dist/Piil-1.4.0-win-x64-setup.exe）
└── android/                         # ② Android Kotlin 工程（dist/Piil-1.4.0-android.apk）
```
