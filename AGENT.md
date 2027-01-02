# Piil Agent 模式 — 架构与扩展说明

> 适用版本：Piil 1.5.1（`APP_VERSION = "1.5.1"`）
> 位置：`agent-mode.css`、`agent-mode.js`（与聊天页 `chat.html` 同目录，随页面一起部署到 `https://www.pinkoc.top/Piil/`；Windows / Android 客户端自 1.4.0 起直接加载官方在线页面，不再内嵌副本）
> 设计参考：DeepSeek Harness（dsh，https://github.com/deepseek-ai/deepseek-harness ）的「一切皆插件」与工具流水线理念；移动端交互参考第三方 Android 客户端 DSH Go（https://github.com/ccch1mneyyy/dsh-Go ）的使用方式。
> **声明**：仅借鉴 dsh / DSH Go 的架构思想与交互模式，**没有复制其代码，也没有使用 DSH Go 的任何美术资源**（名称、图标、吉祥物等）；本项目所有图标仍为 Piil 的 `https://www.pinkoc.top/logo.png`。

> **1.5.1 说明**：对话页修复发消息后无响应/状态卡死（发送看门狗、仅用户主动停止时忽略 AbortError、明确区分安全验证拦截与上游超时、提供重试按钮与实时连接提示）；`worker.js` 上游超时恢复 45 秒以适配上游 13~20 秒的实际响应时间。Agent 模式逻辑、存储键与工具 API 未变。
>
> **1.5.0 说明**：对话模式新增 `Hy4.1 Flash`（`Hy4.1-flash`）、`GLM-5.3-Flash`、`GLM-4.6V-Flash`（`glm-4.6v-flash`）三款模型并移除 Pollinations；`worker.js` 新增 `AMD_DIRECT_MODELS` / `BIGMODEL_DIRECT_MODELS` 白名单与全模型多模态（图片/附件 ≤ 5MB），服务端联网搜索独立为 `POST /api/search` 后以 `search_results` 注入对话；密钥仅存于 Worker Secret（`AMD_API_KEY` / `BIGMODEL_API_KEY`）。Agent 模式逻辑、存储键与工具 API 未变。
>
> **1.4.4 说明（重要）**：Agent 模式现为**客户端专属**。网页端打开 `/Piil/chat.html` 时会移除 `#agentToggle`、不加载 `agent-mode.js`、不暴露 `window.PiilAgent`，只保留对话模式与左上角「下载客户端」；客户端（桌面 `piilDesktop.isDesktopClient` / Android `PiilNative`）由 `chat.html` `<head>` 脚本设置 `window.__piilInClient = true` 与 `html.in-client`，动态加载 `agent-mode.js`，并保持「下载客户端」在首屏前隐藏。`agent-mode.js` 的 `initAgentMode()` 内另有 `isClientEnvironment()` 二次校验。Agent 逻辑、存储键与工具 API 未变。
>
> **1.4.1 说明**：聊天页文件由 `index.html` 改名为 `chat.html`（站点 `/Piil/chat.html`），官网改为 `index.html`（站点 `/Piil/`，旧 `/Piil/official` 为跳转页）；Agent 模式代码、存储键与交互均未变，下文关于原 `index.html` 的集成说明对 `chat.html` 同样适用。`worker.js` 的 `PIIL_FALLBACK_TO_DEEPSEEK` 临时开关只影响对话模式，不影响 Agent 模式。
>
> **1.4.0 说明**：客户端与网页版统一从 `https://www.pinkoc.top/Piil/index.html` 加载，Agent 的 localStorage 键名、逻辑与交互未变；但存储归属从 1.3.0 的本地 `file://` 源迁移到 `https://www.pinkoc.top` 源，旧版本地配置 / 记忆不会自动迁移，需重新填写一次。1.4.0 的「真实模型 + 同源 Worker 代理」只作用于**对话模式**的 `Piil 1.0 Flash` / `Piil 1.0` / `DeepSeek V4.1-Flash 1214` / `Hy4.1 Flash` / `GLM-5.3-Flash`（`POST /api/chat/completions`，由根目录 `worker.js` 与 `functions/api/chat/completions.js` 提供：Piil 上游为 `piil.pinkoc.top`，DeepSeek 系列上游为 AMD 开发者平台 `developer.amd.com.cn/radeon/api/v1`，部署见 `cloudflare-setup-guide.md`），Agent 模式仍使用各自独立的模型配置与适配器，互不影响。

---

## 1. 新增与修改的文件

| 文件 | 类型 | 说明 |
| --- | --- | --- |
| `agent-mode.css` | 新增 | Agent 模式全部样式；复用 `index.html` 的 CSS 变量以自动适配深色 / 浅色主题；间距只用 1/2/4/8/16/24/32px；圆角 8/16/24px；无 Base64、无外部图片 |
| `agent-mode.js` | 新增 | Agent 模式全部逻辑（约 3400 行，单文件 IIFE，无构建依赖）：配置、适配器、工具注册表与流水线、Agent 循环、会话、审批、队列、UI |
| `index.html` | 集成（1.3.0）+ 对话模式改造（1.4.0） | 1.3.0：`<title>` 改 `Piil`、引入 `agent-mode.css`、顶部加入 `#agentToggle`、`</body>` 前引入 `agent-mode.js`。1.4.0：模型项新增 `data-worker-model`（`piil-1.0-flash` / `piil-1.0` / `DeepSeek-V4.1-Flash` / `Hy4.1-flash` / `GLM-5.3-Flash`）/ `fetchWorkerReply()` 请求同源 `/api/chat/completions` / `WORKER_API_BASE = '/api'` / `window.PiilChatConfig` / `canonical`，修复主题按钮重复切换；Agent 相关集成未变 |
| `api-service.html`、`official.html` | 改名 + 链接 | 「Piil Chat」→「Piil」；1.4.0 官网「在线体验 / API 服务 / 在线聊天」改为绝对地址（`https://www.pinkoc.top/Piil/...`）、静态回退 1.4.0 与更新日志 |
| `desktop/main.js`、`desktop/preload.js`、`desktop/url-policy.js` | 扩展 | 应用身份（`app.setName('Piil')`、`setAppUserModelId`、`setAppDetails`）、`app:read-local-file` IPC（`read_local_file` 工具）；1.4.0：主窗口 / API 窗口改为加载官方在线页面，URL 策略与加载错误页重试（`app:retry-load`），移除 `sync-web.js` 与本地页面副本 |
| `android/.../MainActivity.kt` | 扩展 | `PiilNative` JS 桥接（`openExternal`），包名迁移为 `top.pinkoc.piil`；1.4.0：加载官方在线页面、官方域名内导航、原生加载失败错误层与重试 |

`index.html` 原有的对话模式（Pollinations 排队 / 请求与 GET 兜底、推理程度下拉框、浅色 / 深色模式、停止思考、并发锁、错误红色图标与随机文案）全部保留；1.4.0 将 Piil / DeepSeek 三个模型改为 `fetchWorkerReply` 走同源 `/api/chat/completions`，不再使用假等待与随机报错（失败时仍由 `renderError` 展示随机文案）。进入 Agent 模式只是给 `<body>` 加 `agent-active` 类来隐藏原聊天区与输入区，切回对话模式时原状态仍在 DOM 中。

> 注：需求中提到的「Fuck You 彩蛋」在当前仓库的 `index.html` 中并不存在（已全文检索确认），因此无可保留项；其余列出的对话模式功能均已验证保留。

---

## 2. 模式切换与界面结构

- **入口**：顶部栏「Agent 模式」胶囊按钮（`#agentToggle`）。点击进入 Agent 面板，按钮文字变为「对话模式」并高亮；再次点击返回对话模式。
- **Agent 面板（`#agentPanel`，位于 `.top-bar` 之外、`body` 末尾）**：
  - 头部第一行：当前模型配置胶囊（状态圆点 + 配置名 + 模型名；点击弹出配置切换菜单）、连接状态胶囊（未配置 / 连接中… / 已连接 / 连接失败，`title` 为详细原因）、「配置」按钮、「新建会话」按钮。
  - 头部第二行：会话下拉（切换会话）、「导出」按钮、「清空」按钮。
  - 消息区（`#agentMessages`）：用户消息沿用 `.message.user` 右侧胶囊；助手消息沿用 `.message.assistant` 左侧纯文本；工具卡片为 `<details>`（运行中展开，完成后自动折叠；用户手动展开会被记住）；审批卡片为强调色描边卡片；错误为红色卡片 + 「重试」按钮；状态提示沿用对话模式 `.message.assistant.loading .bubble` 的样式（「正在思考…」「正在调用工具 xxx…」「等待工具授权…」）。
  - 待发送队列（`#agentQueue`）：运行中排队消息，支持「立即发送 / 撤回」。
  - 输入区：复用 `.composer` / `.send-btn` 样式；空闲时发送键为「↑」，运行中变为停止键（■）；运行中且输入框有文字时出现「排队」按钮。
- **配置浮层 / 导出浮层**：桌面居中卡片（最大 560px）；≤600px 宽度时改为底部弹出层（`border-radius: 24px 24px 0 0`）。打开浮层时 `history.pushState({ piilAgentDialog })`，因此 Android 返回键 / 浏览器后退会先关闭浮层（`popstate` 监听），不会直接退出应用；ESC 也可关闭。

---

## 3. 代码结构（`agent-mode.js`）

文件按编号分节，均为 IIFE 内部函数 / 对象，最终通过 `window.PiilAgent` 暴露扩展 API。

| 节 | 主要成员 | 职责 |
| --- | --- | --- |
| 1 常量与预设 | `AGENT_MAX_STEPS=12`、`AGENT_MODEL_TIMEOUT_MS=90000`、`AGENT_TOOL_TIMEOUT_MS=15000`、`AGENT_TOOL_RESULT_LIMIT=4000`、`STORAGE`、`PROVIDER_PRESETS`、`SEARCH_PROVIDERS`、`DEFAULT_TOOL_SETTINGS` | 所有可调参数与默认值集中在此 |
| 2 通用函数 | `fetchWithTimeout`、`withTimeout`、`awaitWithAbort`、`sanitizeError`、`createApiError`、`copyText`、`stripHtml`、`readJsonStorage`、`writeJsonStorage` | 超时 / 取消融合、错误脱敏、存储与剪贴板 |
| 3 配置与存储 | `AgentConfig`（`load/persist/activeProfile/addProfile/updateProfile/removeProfile/setActive/isUsable`）、`AgentMemory`、`AgentApprovals` | 多套模型配置、工具设置、跨会话记忆、始终允许列表 |
| 4 会话 | `AgentSessions`（`load/persist/create/current/setActive/touch/label/buildExport`） | 会话日志（`session.messages`）与切换 / 导出 |
| 5 模型适配器 | `AgentAdapters`（`register/protocolOf/forProfile/listModels/test`）、内置 `openai` 与 `anthropic` 适配器 | 可替换的模型提供方；协议转换、工具 schema 转换、连接测试 |
| 6 工具 | `AgentTools`（`register/get/list/schemas/execute`）、`validateToolArgs`、`truncateToolResult`、`evaluateMathExpression`、搜索 / 抓取辅助函数、8 个内置工具注册 | 声明式工具注册 + 四阶段执行流水线 |
| 7 引擎 | `AgentState`、`startUserTurn`、`runAgentLoop`、`runStep`、`stopAgentTurn`、`retryLastError`、`enqueueMessage`、`flushQueue`、`sendQueuedNow`、`recallQueued`、`buildApiMessages`、`buildSystemPrompt` | 轮次 / 步骤循环、步骤事务与回滚、队列 |
| 8 连接状态 | `resetConnState`、`autoTestConnection` | 头部连接状态胶囊（进入 Agent 模式 / 保存配置 / 切换配置时自动测试） |
| 9 UI | `mountAgentUI`、`bindAgentUIEvents`、`render`、`renderHeader`、`renderSessions`、`renderMessages`、`renderQueue`、`updateComposer`、`buildToolNode`、`buildApprovalNode`、`buildErrorNode`、`buildEmptyState`、`openConfigSheet`、`saveConfigForm`、`openExportSheet`、`setAgentMode`、`requestApproval`、`resolveApproval`、`flashNotice` | 所有 DOM 构建与事件绑定 |
| 10 初始化 | `initAgentMode`、`window.PiilAgent` | 页面加载即初始化（脚本在 `</body>` 前） |

### 3.1 Agent 循环（轮次 / 步骤）

- 一次用户发送 = 一个 **轮次（turn）**；每个 **步骤（step）** = 一次模型请求 + 它请求的全部工具调用。
- `runAgentLoop` 循环：请求模型 → 无 `tool_calls` 则记录助手回答并结束；有 `tool_calls` 则调用 `runStep` 执行该步骤全部工具，再进入下一步骤。
- 安全上限 `AGENT_MAX_STEPS = 12`：达到后写入提示「已达到本轮最大步骤数…」并结束。
- **步骤事务**：`runStep` 开始时记录 `checkpoint`；助手 `tool_calls` 消息、审批卡、工具卡与工具结果都在 checkpoint 之后写入。若用户取消，`session.messages.length = checkpoint` 整体回滚 —— **不留下半截工具结果**，历史保持合法（不会出现有 `tool_calls` 没有对应 tool 消息的情况）。
- **错误恢复**：模型请求失败 → 红色错误卡 + 「重试」；重试（`retryLastError`）只移除最近的错误提示并从现有日志继续（不重复已完成的工具步骤）。工具失败 / 未知工具 / 参数错误 / 超时 / 用户拒绝都以 `isError` 的 tool 消息回填给模型，由模型决定重试或换路径，不会崩溃。错误文本经 `sanitizeError` 去除 API Key、Bearer Token、`sk-***` 等敏感信息。
- **并发锁**：`AgentState.running` 保证同一时间只有一个轮次运行。运行期间发送键是停止键；键盘 Enter 或「排队」按钮把消息加入队列（不并发执行），当前轮次结束后自动开始；「立即发送」= 停止当前轮次 → 队列首条自动开始；「撤回」把文本放回输入框。

### 3.2 模型适配器

- `protocolOf(profile)`：`profile.useOpenAICompat !== false` → `openai`，否则 `anthropic`。
- **openai 适配器**：`POST {baseUrl}/chat/completions`，`Authorization: Bearer <key>`，`tools: [{type:'function', function:{name, description, parameters}}]`、`tool_choice:'auto'`、`stream:false`；`messages` 直接透传（`assistant.tool_calls` / `role:'tool'`）。读取模型：`GET {baseUrl}/models`（Bearer）。
- **anthropic 适配器**：`POST {baseUrl}/messages`，请求头 `x-api-key`、`anthropic-version: 2023-06-01`、`anthropic-dangerous-direct-browser-access: true`；`system` 抽出为顶层字段；`assistant.tool_calls` → `tool_use` 块，连续 `tool` 消息合并为一条 `user` 消息的 `tool_result` 块；工具 schema → `input_schema`；`max_tokens` 默认 4096。读取模型：`GET {baseUrl}/models`（同样请求头）。
- **连接测试**（`AgentAdapters.test`）：优先 `GET /models`（不消耗 token）；若服务返回 400/404/405/501 且有模型名，则退回一次最小对话请求 `max_tokens=1`。表单内「测试连接」与头部自动测试共用此逻辑。设置超时（默认 10 秒）。
- **服务商预设**（`PROVIDER_PRESETS`）：`piil`（默认，`https://piil.pinkoc.top/v1`，需要密钥）、`deepseek`、`openai`、`anthropic`（默认关闭 OpenAI 兼容模式）、`openrouter`、`moonshot`、`zhipu`、`dashscope`、`siliconflow`、`ollama`（本地，免密钥）、`custom`。选择服务商时自动填 Base URL 与名称（仅当名称是预设名或「新配置」时）。

**扩展一个新模型适配器**（例如接入 Responses API 或 Gemini 原生）：

```js
const unregister = window.PiilAgent.adapters.register('my-protocol', {
  chat({ profile, messages, tools, signal, maxTokens }) {
    // 返回 Promise<{ content: string, toolCalls: [{ id, name, arguments /* JSON 字符串 */ }] }>
  },
  listModels(profile, signal) { /* 返回 Promise<string[]>，可选 */ },
});
```

> 当前 `protocolOf` 只按「OpenAI 兼容 / Anthropic 原生」二选一；要接入第三种协议需在 `AgentAdapters.protocolOf` 中增加分流字段（如 `profile.protocol`）或直接调用 `adapters.register` 后在引擎中按配置选择。

### 3.3 工具注册与流水线

`AgentTools.register(tool)` 接受声明式定义，返回撤销函数：

```js
window.PiilAgent.tools.register({
  name: 'my_tool',                 // 模型看到的函数名
  label: '中文名',                  // 工具卡片显示名
  description: '给模型看的用途说明',
  parameters: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'], additionalProperties: false },
  requiresApproval: true,          // 是否弹审批卡
  approvalReason: '为什么需要授权',
  timeoutMs: 15000,                // 协作式超时（通过 ctx.signal 传播）
  isAvailable: () => true,         // 返回 false 时不会进入模型 schema（如仅桌面可用的 read_local_file）
  preExecute(args, ctx) { return args; },        // 阶段 1：校验后裁剪 / 规范化参数（抛错 → 回填错误给模型）
  async execute(args, ctx) { return '结果文本'; }, // 阶段 2：执行（需响应 ctx.signal；返回字符串或 JSON 值）
  postExecute(text, { isError, args }) { return text; }, // 阶段 3：格式化
});
```

`AgentTools.execute(call, ctx)` 流水线：

1. **pre-execute**：解析 `arguments` JSON → `validateToolArgs`（必填、类型；数值字符串可自动转数字）→ 工具自定义 `preExecute`（裁剪超长参数、限制范围、校验 URL 等）。
2. **审批**：`requiresApproval` 且未在「始终允许」列表 → `requestApproval` 弹出审批卡（本次允许 / 始终允许 / 拒绝）。「始终允许」写入 `localStorage`，可在「配置 → 工具设置」撤销；「本次允许」不持久；「拒绝」→ 工具不执行，结果回填「工具调用被用户拒绝，未执行。」；取消轮次 → 审批卡标记已取消并回滚。
3. **execute**：融合父级取消信号 + 工具级超时（`timeoutMs`），`awaitWithAbort` 确保取消立即返回；工具抛错 / 超时转为 `isError` 结果。
4. **post-execute + 截断**：`postExecute` 可选格式化；统一 `truncateToolResult` 截断到 **4000 字符**（预留后缀，最终长度不超过 4000）。
5. 结果以 `{ role:'tool', tool_call_id, content }` 追加到会话日志，触发下一步模型请求。并行工具调用（一个 assistant 消息里多个 `tool_calls`）按顺序逐个执行，但每个结果都精确对应各自的 `tool_call_id`。

### 3.4 内置工具

| 工具 | 说明 | 审批 | 备注 / 平台 |
| --- | --- | --- | --- |
| `get_time` | 当前本地时间、ISO、时区、星期、时间戳 | 否 | 纯前端 |
| `calculator` | 安全数学表达式求值（+ - * / % ^、括号、`× ÷`、sqrt/abs/floor/ceil/round/sin/cos/tan/log/ln/exp 等、pi/e） | 否 | 自研递归下降解析器，不用 `eval`；`1/0` 等错误回填 |
| `save_memory` / `read_memory` | 本地键值记忆（key ≤ 64 字符、value ≤ 2000 字符，pre-execute 校验；列表最多展示 20 条） | 否 | 存储键 `piil-agent-memory-v1` |
| `search_web` | 联网搜索摘要 | **是** | 搜索接口在「配置 → 工具设置」选择：DuckDuckGo 即时回答（默认，CORS `*`）/ 中文维基百科 / Pollinations 搜索端点（`https://text.pollinations.ai/search?q={query}`，免费额度有限）/ 自定义 URL 模板（`{query}`、`{count}` 占位符；自动适配常见 JSON 结构与纯文本） |
| `read_url` | 抓取网页并提取正文（去脚本 / 样式 / iframe 等，标题 + 正文，`max_chars` 500–4000） | **是** | 先直连（`redirect:'follow'`、`no-store`）；失败则用「工具设置」的代理 URL 模板（默认 `https://r.jina.ai/{url}`，`{url}` 为 URL 编码后的目标地址）。直连失败且未配置模板时给出 CORS 提示 |
| `open_external` | 系统浏览器打开链接 | **是** | 平台桥接顺序：`window.piilDesktop.openExternal`（Electron）→ `window.PiilNative.openExternal`（Android，`@JavascriptInterface`）→ `window.open`（Web 回退） |
| `read_local_file` | 读取用户选择的文本文件 | **是** | 仅 Electron 桌面客户端可用（`window.piilDesktop.readLocalFile` → 主进程 `dialog.showOpenDialog`，上限 200 KB，含 NUL 字节视为二进制拒绝）；Android / Web 不进入模型 schema |

### 3.5 配置与存储

| localStorage 键 | 内容 | 说明 |
| --- | --- | --- |
| `piil-agent-profiles-v1` | `{ activeId, profiles: [{ id, name, provider, baseUrl, apiKey, model, useOpenAICompat }] }` | 多套配置（Piil 官方 / 自定义 A / 自定义 B…）。**API 密钥明文保存在本机存储中，仅保存在当前设备，不写入任何前端代码，不随导出、不随会话同步** |
| `piil-agent-tools-v1` | `{ searchProvider, searchTemplate, proxyTemplate }` | 搜索接口与网页代理模板 |
| `piil-agent-approvals-v1` | `{ [toolName]: true }` | 「始终允许」的工具，可在配置 → 工具设置撤销 |
| `piil-agent-sessions-v1` | `{ activeId, sessions: [{ id, title, profileId, createdAt, updatedAt, messages }] }` | 最多 20 个会话；`messages` 即模型可见上下文唯一来源（`user` / `assistant` / `tool` / 仅 UI 的 `notice`）；超出存储配额时静默保留内存副本 |
| `piil-agent-memory-v1` | `{ [key]: { value, updatedAt } }` | 跨会话记忆工具数据 |
| `piil-agent-onboarded-v1` | `'1'` | 首次进入 Agent 模式时自动弹出配置引导（仅一次） |

配置交互要点：

- 首次进入 Agent 模式（且配置不完整）自动打开「模型配置」浮层；默认选中 **Piil 官方**（`https://piil.pinkoc.top/v1`），需填写用户自己的 API 密钥与模型名（可点「获取模型」从 `/models` 拉取并自动填入下拉 / 输入框，或手动输入）。
- 顶部配置胶囊可快速切换已保存配置；切换配置时若当前会话有消息会 `confirm` 提示新建会话；切换后新建会话并自动测试连接，避免上下文与模型错配。
- 切换会话时自动切回该会话所属的配置；`新建会话` / `清空` / `切换` 在轮次运行期间被禁用或提示先停止。
- `导出`：弹出 JSON 预览（可复制 / 下载），内容为 `{ app:'Piil', kind:'agent-session', exportedAt, profile:{name,provider,baseUrl,model,protocol}（**不含 apiKey**）, session }`。
- 保存前可点「测试连接」；Base URL 必须是 http/https，Piil 官方及常见云服务商要求密钥，模型名必填；校验失败在表单内红字提示。

---

## 4. 与 DeepSeek Harness / DSH Go 的对照

| 理念 / 交互 | DSH（参考来源） | Piil 的实现 |
| --- | --- | --- |
| 一切皆插件、可替换适配器 | 模型适配器、工具注册表、会话日志、Agent 循环均为 Cordis 插件（架构文档「核心包」「能力 seam」） | 单文件内模块化：`AgentAdapters.register`、`AgentTools.register`、`AgentSessions`、`runAgentLoop`，通过 `window.PiilAgent` 可扩展 |
| 声明式工具 schema + 流水线 | `tools/pre-execute`（allow/deny/ask）→ 审批 → `tools/execute`（超时/取消）→ `tools/post-execute`（格式化/block） | `preExecute` → 审批（once/always/deny）→ `execute`（AbortSignal + timeoutMs）→ `postExecute` + 4000 字符截断 |
| 轮次 / 步骤 | turn 含零个或多个 step；每个 step = 模型请求 + 工具调用 | `runAgentLoop` / `runStep`；默认最大 12 步 |
| 会话日志是唯一上下文来源 | SessionEvent 仅追加、`deriveMessages()` 投影模型历史 | `session.messages` 仅追加；`buildApiMessages()` 过滤 `notice` 后投影；取消时整步回滚保持日志合法 |
| 取消与错误恢复 | 取消传播到工具；失败步骤记录缺失的工具结果 | AbortController 贯穿模型请求、审批等待与工具；取消回滚未完成步骤；工具错误回填给模型；模型错误可重试 |
| 工具结果长度控制 | spill / 截断策略 | `truncateToolResult(…, 4000)`；参数在 pre-execute 裁剪 / 校验 |
| 审批策略（DSH Go 授权卡） | 授权卡「允许本次 / 拒绝 / 本对话都允许」 | 审批卡「本次允许 / 始终允许 / 拒绝」，始终允许可在设置中撤销（Piil 持久化到本机） |
| 运行中插话 / 排队（DSH Go「AI 工作时补充或停下」） | 插话、中断并发送、排队；队列支持「立即发送 / 改为插话 / 撤回」 | 运行中输入后 Enter 或「排队」入队；队列条支持「立即发送」（中断当前轮次并优先发送）与「撤回」（放回输入框）；停止后自动开始队列首条 |
| 过程折叠（DSH Go 完成的过程折叠成一行） | 已结束的工具步骤默认折叠 | 工具卡片运行中展开，完成后自动收起；用户手动展开会被记住 |
| 服务商预设 + 测试连接（DSH Go「模型与渠道」） | 选服务商填 Base URL，获取模型，测试连接不消耗 token | `PROVIDER_PRESETS` 自动填充；「获取模型」`/models`；「测试连接」优先 `/models`，必要时最小对话请求 |
| 移动端弹层与返回键 | 底部弹层、系统返回关闭面板 | ≤600px 配置 / 导出浮层改为底部弹出层；`history.pushState` + `popstate` 让 Android 返回键先关浮层 |
| 平台原生能力桥接 | 原生工具卡 / 平台通道 | `PiilNative.openExternal`（Android）、`piilDesktop.openExternal / readLocalFile`（Electron） |

**明确未实现（不在本次纯前端轻量范围内）**：dsh 的 Cordis 插件运行时、本机 PRoot/Node 运行时、SSH / 远程主机、插件市场、MCP、无障碍读屏 / 手机操控、语音通话、宠物 / 桌宠等；也**没有使用 DSH Go 的任何美术资源**。

---

## 5. 限制与安全说明

- **纯前端**：所有模型请求由浏览器 / WebView / Electron 直接从本机发出，因此要求目标 API 允许跨域（CORS）。Piil 官方接口 `https://piil.pinkoc.top/v1` 需按 OpenAI 兼容格式并返回 CORS 头；若服务端未开放 CORS，可在自定义配置中改用支持 CORS 的代理端点。`https://piil.pinkoc.top` 在开发时无法连通（TLS 握手失败），其真实行为以上线后为准。
- **API 密钥**：按需求保存在本机 `localStorage`（明文，仅当前设备）。任何能使用该设备浏览器 / WebView 的人都能读取；清除站点数据会丢失配置。导出会话、错误提示、日志中均不包含密钥（已做脱敏）。如需更强保护，可在客户端后续版本改用系统安全存储（Electron `safeStorage` / Android EncryptedSharedPreferences）并通过桥接读写。
- **网页抓取**：`read_url` 直连失败时经代理模板转发；默认代理为 `https://r.jina.ai/{url}`，目标 URL 与内容会发送给该第三方，可在「配置 → 工具设置」清空或替换。代理仅在前端可配置，不存在内置服务端代理。
- **搜索接口**：默认 DuckDuckGo 即时回答；Pollinations 搜索端点存在免费额度限制；自定义接口需允许 CORS。
- **Android 明文限制**：Android 客户端 `usesCleartextTraffic=false`，`http://` 端点（如本机 Ollama、本地测试 mock）在 Android 上会被拦截；请使用 HTTPS 或桌面端。
- **`read_local_file`** 仅 Electron 桌面端可用（系统文件选择器 + 审批）；`open_external` 三端可用（Android 经 `PiilNative` 只接受 http/https）。
- **导出下载**：使用 Blob 下载；部分 WebView 可能拦截下载，此时可点「复制 JSON」。
- **`window.confirm`**：切换配置（当前会话有消息）与清空会话使用原生确认框；Android WebView 默认支持，Electron 为原生对话框。

---

## 6. 验证记录（本机自动化）

测试方式：本地 mock OpenAI 兼容服务（`/v1/models`、`/v1/chat/completions` 按脚本返回 `tool_calls` 或回答）+ 本地搜索 / 网页 / 代理端点；Electron 加载 `index.html`，通过真实点击 / 输入驱动界面，**93 项断言全部通过**（`TOTAL 93 | PASS 93 | FAIL 0`）。覆盖：

- 进入 / 退出 Agent 模式；对话模式 DOM 保留；页面标题为 `Piil`；自动连接测试显示「已连接」；空闲不显示「排队」按钮；
- 直接回答；`get_time`；`calculator`（含数学解析器 6 项单测）；并行 `get_time` + `calculator` 的 `tool_call_id` 一一对应；`save_memory` + `read_memory` 与 localStorage 写入；
- `search_web` 审批卡（始终允许 → 持久化 → 第二次不再询问）；`read_url` 直连提取正文（过滤 script/style）；直连失败后经代理回退成功；
- 工具错误（除零、未知工具）回填给模型且模型继续回答；
- 审批「拒绝」→ 工具 `denied` 未执行 → 模型收到拒绝结果；
- API 500 错误 → 错误卡 + 「重试」→ 重试成功；错误文本脱敏（`Bearer ***`、`key=***`，不含密钥）；
- 停止（模型请求阶段）→ 无半截助手消息，仅「已停止当前轮次。」提示；停止（工具执行阶段）→ 整步回滚、无残留工具卡、可继续正常对话；
- 队列：入队、撤回、停止后自动发送、立即发送（中断当前轮次）；
- 配置浮层：Base URL 校验、新建草稿默认 Piil 官方、DeepSeek / Anthropic 预设自动填充与兼容模式自动切换、获取模型列表、测试连接、保存并使用（新增配置 + 新会话 + 自动重测连接）、持久化；删除 / 仅保存逻辑共用同一表单；
- 会话：多会话切换（同步切回所属配置）、导出 JSON 可解析且不含密钥、清空会话、浅色主题截图、重新加载后配置 / 工具设置 / 审批 / 记忆 / 会话全部恢复；
- 390px 移动端宽度无横向溢出；移动端配置底部弹层；
- `PiilNative.openExternal` 桥接被 `open_external` 工具调用并规范化 URL（`example.com` → `https://example.com`）；
- 截图覆盖：空状态、工具卡片、审批卡、错误重试、运行中、队列、配置浮层（空 / 已填写）、导出浮层、浅色主题、配置切换菜单、重新加载后、移动端面板与底部弹层。

另：更新检查核心单元测试 22/22 通过；Android `assembleDebug` 编译通过（见根 README）。
