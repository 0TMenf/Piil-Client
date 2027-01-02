# Piil 完整部署到 Cloudflare 教程（1.4.0）

> 目标：把 **Piil 聊天页（对话模式 + Agent 模式）+ 官网 + 自动更新 + 真实模型同源代理** 完整部署到 Cloudflare。
>
> 本指南按**手动在 Cloudflare 控制台操作**的顺序编写，可用于复现或后续调整。2026-12-27 已在用户设备码授权下由 AI 完成方案 A 的线上部署（Worker `piil-api-proxy`、Secret、Service Binding、Pages Function / `_routes.json`、`checkupdate.json`、GitHub Releases 安装包均已上线，详见根目录 `README.md` §7）；本文件保留作完整操作手册。
>
> 控制台的中文 / 英文名称随版本略有差异，文中用「中文（English）」标出，位置和含义一致，以你界面实际显示为准。

---

> **1.5.1 变更（先看）**：聊天页修复发消息后无响应/状态卡死（发送看门狗、仅用户主动停止时忽略 AbortError、识别安全验证拦截与上游超时并给出具体提示与「重试」按钮、实时连接状态提示）；`worker.js` 上游超时从 12 秒恢复为 45 秒（上游繁忙时实际响应 13~20 秒，12 秒会被误掐断），前端超时 55 秒。`checkupdate.json` 升 1.5.1，Windows 安装包为 GitHub Release `v1.5.1`，Android APK 为 `/Piil/download/Piil-1.5.1-android.apk`。
>
> **1.5.0 变更（历史）**：对话模式新增 `Hy4.1 Flash`（`Hy4.1-flash`）、`GLM-5.3-Flash`、`GLM-4.6V-Flash`（`glm-4.6v-flash`），移除 Pollinations；`worker.js` 增加 `AMD_DIRECT_MODELS` / `BIGMODEL_DIRECT_MODELS` 白名单、全模型图片/附件多模态（单文件 ≤ 5MB，`MAX_BODY_BYTES = 12 MiB`）、429 限流提示与 `self-dploy/` 前缀隐藏。Secret 新增 `BIGMODEL_API_KEY`（智谱 BigModel），`AMD_API_KEY` 已更新，无需改 Pages 绑定。联网搜索拆为独立端点 `POST /api/search`（`functions/api/search.js` + `_routes.json` 增加 `/api/search`），结果随 `search_results` 传入 `/api/chat/completions`。`checkupdate.json` 升 1.5.0，Windows 安装包为 GitHub Release `v1.5.0`，Android APK 为 `/Piil/download/Piil-1.5.0-android.apk`。
>
> **1.4.4 变更（历史）**：Agent 模式收敛为客户端专属（网页端 `/Piil/chat.html` 只有对话模式 + 左上角「下载客户端」，不加载 `agent-mode.js`；桌面/Android 客户端隐藏下载入口并启用 Agent）；Windows 安装包走 GitHub Release `v1.4.4`，Android APK 为 `/Piil/download/Piil-1.4.4-android.apk`；`checkupdate.json` 已升 1.4.4。
>
> **1.4.1 路径变更（先看）**：站点现为 `/Piil/` = 官网（`index.html`）、`/Piil/chat.html` = 聊天页、`/Piil/official(.html)` = 旧官网跳转页；客户端直接打开 `/Piil/chat.html`；聊天页左上角「下载客户端」在客户端内自动隐藏。下文若出现「`index.html` 是聊天页 / `official.html` 是官网」的旧描述（1.4.0 时期），以本说明与 §0.2 表格为准；Worker / Secret / 绑定 / checkupdate / Releases / 域名等步骤均不变。

## 0. 部署全貌

### 0.1 最终架构

**方案 A（标准）：Pages Function + Service Binding** —— 适合 Pages 项目连着 Git 或用 Wrangler 部署的情况

```
浏览器（https://www.pinkoc.top/Piil/index.html）
  │  POST /api/chat/completions     同源，请求体 { model, messages, stream:false }，前端没有任何 Key
  ▼
Cloudflare Pages（承载 /Piil/ 静态文件）
  └─ Pages Function：functions/api/chat/completions.js
       │  Service Binding（变量名 CHAT_WORKER）内部调用，不暴露 Worker 公网地址
       ▼
Worker：piil-api-proxy（worker.js）
  │  校验 Origin 白名单 → 校验请求体 → 按 model 前缀路由 → 注入 Authorization: Bearer <Secret>
  ├─ model 以 piil-* 开头（不区分大小写）        → https://piil.pinkoc.top/v1/chat/completions + PIIL_API_KEY
  └─ model 以 deepseek-* / DeepSeek-* 开头        → https://developer.amd.com.cn/radeon/api/v1/chat/completions + AMD_API_KEY
  ▼
返回 JSON（带 CORS 头）→ 页面按换行渲染回复
```

**方案 B（通用备选）：Worker 路由** —— 适合 Pages 是「控制台拖拽上传」或站点是 Worker 静态资源、不方便部署 `functions/` 的情况

```
浏览器 → https://www.pinkoc.top/api/chat/completions
           │  Worker 路由（www.pinkoc.top/api/chat/*）直接把请求交给 Worker piil-api-proxy
           ▼
        Worker piil-api-proxy（逻辑完全相同：Origin 校验 → 路由 → 注入 Secret → 转发上游）
```

两个方案**前端代码完全一样**（都只请求同源 `/api/chat/completions`），**二选一**即可，第 6 步会帮你选。

### 0.2 文件 ↔ 线上地址对照表

| 本地文件 | 部署到哪里 | 线上地址 / 作用 |
| --- | --- | --- |
| `index.html` | 站点 `Piil/index.html` | `https://www.pinkoc.top/Piil/`（**官网首页**；1.4.1 起为新版 WorkBuddy 风格，读取 `checkupdate.json` 展示下载） |
| `chat.html` | 站点 `Piil/chat.html` | `https://www.pinkoc.top/Piil/chat.html`（308 跳到 `/Piil/chat`）；**聊天页**（客户端也加载它）；左上角「下载客户端」 |
| `agent-mode.css`、`agent-mode.js` | 站点 `Piil/` | `/Piil/agent-mode.css`、`/Piil/agent-mode.js`（Agent 模式） |
| `api-service.html` | 站点 `Piil/api-service.html` | API 服务页；「返回 Piil」→ `chat.html` |
| `official.html` | 站点 `Piil/official.html` | 旧官网地址的跳转页（跳到 `/Piil/`） |
| `checkupdate.json` | 站点 `Piil/checkupdate.json` | 客户端自动更新 + 官网下载区（当前 1.4.1） |
| `Piil-1.4.1-android.apk`（3.10 MiB） | 站点 `Piil/download/` | `https://www.pinkoc.top/Piil/download/Piil-1.4.1-android.apk`（旧 1.4.0 APK 保留） |
| `Piil-1.4.1-win-x64-setup.exe`（78.29 MiB） | **不能放 Pages**（单文件上限 25 MiB）→ 已采用 GitHub Releases `v1.4.1` | `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.1/Piil-1.4.1-win-x64-setup.exe` |
| `worker.js` | Cloudflare Worker `piil-api-proxy` 的在线代码编辑器 | 校验 Origin / 路由 / 注入 Secret / 转发上游 |
| `functions/api/chat/completions.js` | **Pages 项目根目录**的 `functions/api/chat/completions.js`（不是构建输出目录） | 方案 A 的 Pages Function |
| `download-worker.js` | 可选：Worker `piil-download` | 把 R2 里的安装包挂到 `/Piil/download/*` |
| `scripts/build-site.js` | 本地工具，不上线 | 一键组装发布目录 `dist-site/` |

### 0.3 你的线上现状（2026-12-27 实测，供对照）

| 地址 | 现在返回什么 | 说明 |
| --- | --- | --- |
| `https://www.pinkoc.top/` | 200，Pinkoc 主站 HTML（约 59 KB） | 站点根是主站单页应用，**不要覆盖它** |
| `https://www.pinkoc.top/Piil/` | 200，旧版「Piil Chat」页面 | 需要替换成 1.4.0 的 Piil |
| `https://www.pinkoc.top/Piil/index.html` | 308 → `/Piil/` | Pages 自动把 `…/index.html` 跳到目录，属正常行为 |
| `https://www.pinkoc.top/Piil/api-service.html` | 308 → `/Piil/api-service` | 旧文件还在 |
| `https://www.pinkoc.top/Piil/agent-mode.js` | **200 但返回主站 HTML** | 文件不存在，被单页应用兜底了 |
| `https://www.pinkoc.top/Piil/checkupdate.json` | **200 但返回主站 HTML** | 还没上传 |
| `https://www.pinkoc.top/api/chat/completions` | **200 但返回主站 HTML** | API 代理还没配 |
| `https://piil.pinkoc.top/v1/models` | 本机连接被重置（TLS） | Piil 上游，待上线后验证 |

**结论**：`www.pinkoc.top` 已托管在 Cloudflare Pages 上；目前 `/Piil/` 里只有旧页面，1.4.0 新增的文件、`checkupdate.json`、安装包、Worker、Function / 路由都没上线。

> ⚠️ **最大的坑**：你的站点未命中文件时会返回主站 HTML 且状态码是 **200**。所以验证时**不能只看状态码 200**，必须看 `Content-Type` 和内容（第 3.4、10 步会给出命令）。

### 0.4 开始前准备

- [ ] 能登录 <https://dash.cloudflare.com> 且能管理 `pinkoc.top` 所在账号的 Workers / Pages / R2。
- [ ] 两个 API Key（只保存在密码管理器里，不要发聊天、截图或提交到仓库）：
  - `PIIL_API_KEY`：Piil 平台 API Key
  - `AMD_API_KEY`：AMD 开发者平台 Radeon GPU 云 Token Factory（<https://developer.amd.com.cn/radeon/tokenfactory> ）的 API Key，通常以 `rc-` 开头
- [ ] 本机仓库 `D:\Piil`，已安装 Node.js（建议 18+；只用来跑组装脚本和可选的 Wrangler）。
- [ ] 两个安装包（本机已有，Git 仓库里没有，属正常）：
  - `desktop\dist\Piil-1.4.0-win-x64-setup.exe`（82,089,214 字节）
  - `android\dist\Piil-1.4.0-android.apk`（3,248,935 字节）
- [ ] Windows 10/11 自带的 `curl.exe`（在 cmd / PowerShell 里都建议写 `curl.exe`，PowerShell 里的 `curl` 是别名，参数不一样）。

---

## 1. 第一步：确认站点的部署方式（决定后面走方案 A 还是 B）

1. 打开 <https://dash.cloudflare.com> → 左侧 **Workers 和 Pages**（旧版在「计算 (Workers)」里）。
2. 顶部切到 **Pages** 标签页 → 找到「自定义域」列包含 `www.pinkoc.top` 的项目 → 点进去，记下 **项目名**（下文写 `<PAGES_PROJECT>`）。
3. 点项目顶部 **设置 (Settings)**，看它是哪一种：

| 情况 | 怎么判断 | 静态文件更新方式 | API 用哪个方案 |
| --- | --- | --- | --- |
| **A. Pages + Git 自动部署** | 设置里有「Git 仓库 / 生产分支 / 构建命令 / 构建输出目录」；部署记录来自 Git | 改仓库 → `git push` → 等自动构建 | **方案 A** |
| **B. Pages + Wrangler 直接上传** | 设置里没有 Git 信息；部署记录来源显示 Direct Upload / Wrangler | `npx wrangler pages deploy` | **方案 A** |
| **C. Pages + 控制台拖拽上传** | 没连 Git，也不是 Wrangler，部署记录是你手动拖的文件夹 / zip | 控制台重新拖拽 | **方案 B**（拖拽不支持 `functions/`） |
| **D. 站点是 Worker（静态资源）而不是 Pages 项目** | 在 Workers 列表里找到它，带自定义域 / 静态资源 | 按你原来的方式更新静态资源 | **方案 B** |

> 记下这 4 个值，后面会用到：**项目名 `<PAGES_PROJECT>`**、**属于 A/B/C/D 哪种**、**生产分支**（通常 `main`）、**构建输出目录**（如 `dist`、`public`，或「无 / 仓库根」）。

---

## 2. 第二步：在本地组装发布目录 `dist-site/`

在 `D:\Piil` 打开终端执行（无需 `npm install`，脚本零依赖）：

```bat
cd /d D:\Piil
node scripts\build-site.js
```

脚本会做 5 件事：

1. 校验根目录 `index.html`、`agent-mode.css`、`agent-mode.js`、`api-service.html`、`official.html`、`checkupdate.json`；
2. 校验 `checkupdate.json` 是合法 JSON 且字段齐全；
3. 清空并重建 `D:\Piil\dist-site\`；
4. 复制页面文件到 `dist-site\Piil\`，并写入 `dist-site\_routes.json`、`dist-site\_headers`（含义见下表）；
5. 把**不超过 25 MiB** 的安装包复制到 `dist-site\Piil\download\`（Android APK 会复制；Windows 安装包 78.29 MiB 超过上限，会打印一条提示并跳过，原因和处理见第 8 步）。

预期输出（节选）：

```
[build-site] 发布目录已生成：D:\Piil\dist-site
  Piil/index.html  (37.2 KiB)
  Piil/agent-mode.css  (21.7 KiB)
  Piil/agent-mode.js  (149.0 KiB)
  Piil/api-service.html  (7.1 KiB)
  Piil/official.html  (43.5 KiB)
  Piil/checkupdate.json  (774 B)
  _routes.json  (Pages Functions 仅 /api/chat/completions)
  _headers
  Piil/download/Piil-1.4.0-android.apk  (3.10 MiB)
  [提示] Windows：Piil-1.4.0-win-x64-setup.exe（78.29 MiB）超过 Pages 单文件 25 MiB 上限，未复制。请按 cloudflare-setup-guide.md 第 8 步用「R2 存储桶 + download-worker.js」或 GitHub Releases 托管
```

`dist-site/` 最终结构：

```
dist-site/
├── Piil/
│   ├── index.html
│   ├── agent-mode.css
│   ├── agent-mode.js
│   ├── api-service.html
│   ├── official.html
│   ├── checkupdate.json
│   └── download/Piil-1.4.0-android.apk
├── _routes.json       # 只让 /api/chat/completions 进入 Pages Function（方案 A 用）
└── _headers           # checkupdate.json 不缓存 / index.html 每次校验（可选合并）
```

| 文件 | 作用 |
| --- | --- |
| `_routes.json` | 告诉 Pages：**只有** `/api/chat/completions` 走 Functions，其余请求保持静态资源 / 你原有的 `_redirects` 行为，不占 Workers 每天 10 万次配额。可用 `include` / `exclude` 控制，`exclude` 优先 |
| `_headers` | `/Piil/checkupdate.json` 加 `Cache-Control: no-store`；`/Piil/index.html` 加 `no-cache`。已有 `_headers` 的站点请**追加**而不是覆盖 |

> ⚠️ `dist-site/` 里**只有 Piil 相关内容，不是完整站点**。你的 `www.pinkoc.top` 根还有 Pinkoc 主站，合并时千万不要用 `dist-site` 整个替换站点，否则主站会被删掉。

---

## 3. 第三步：把 Piil 静态文件发布到你的站点

**两条铁律**：
1. 只新增 / 替换站点里的 `Piil/` 目录，**主站的 `index.html` 等文件保持不动**；
2. 每次改完都要等 Pages 最新一次部署变「成功 (Success)」再验证。

按第 1 步记录的情况对号入座。

### 3.1 情况 A：Pages 项目连着 Git 仓库

#### A-1 连着的是**另一个仓库**（你的 Pinkoc 主站仓库，最可能是当前情况）

需要确认该仓库的「构建输出目录」（Pages 项目 → 设置 → 构建和部署 → 构建输出目录；若是「无 / 仓库根」则输出根就是仓库根）。

1. 把 `dist-site\Piil\` 整个复制到该仓库里**会进入构建输出目录的位置**：
   - 构建输出目录是 `public` / `dist` / `static` 等：复制到 `<仓库>\public\Piil\`；
   - 没有构建命令、输出目录是仓库根：复制到 `<仓库>\Piil\`。
   - 注意是 `Piil/` 文件夹（大写 P），里面直接是 `index.html`，不要多套一层。
2. `_headers`：如果仓库里已有同名 `_headers`，把下面两段**追加**进去；没有就复制 `dist-site\_headers` 过去（放到构建输出目录的源位置）。
   ```
   /Piil/checkupdate.json
     Cache-Control: no-store

   /Piil/index.html
     Cache-Control: no-cache
   ```
3. `_routes.json`（方案 A 需要）：复制 `dist-site\_routes.json` 到构建输出目录的源位置（如 `public\_routes.json`）。如果那里已有 `_routes.json`，把 `/api/chat/completions` 加进 `include` 数组。**只用方案 B 可跳过**。
4. 方案 A 还需要：把 `D:\Piil\functions\api\chat\completions.js` 复制到该仓库根目录的 `functions\api\chat\completions.js`（不是构建输出目录）。**只用方案 B 可跳过**。
5. 提交并推送：
   ```bat
   cd /d <你的站点仓库>
   git add -A
   git commit -m "deploy Piil 1.4.0 under /Piil"
   git push
   ```
   如果该仓库生产分支不是 `main`，推对应分支。
6. 打开 Pages 项目 → **部署 (Deployments)** → 等最新一次从「构建中 / Building」变成 **成功 (Success)**；点进去可看 Functions 是否上传（部署详情里会列出 Functions）。

#### A-2 连着的是**本仓库** `0TMenf/Piil-Client`（或想新建一个 Pages 项目）

只有当你打算让这个 Pages 项目**专门承载 Piil**（站点根只有 `Piil/`）时才这样做；如果你要把 `www.pinkoc.top` 整站挂过来，需要把 Pinkoc 主站文件也放进输出目录，否则主站会消失。

1. Pages → 创建 → 连接到 Git → 选 `0TMenf/Piil-Client`。
2. 构建配置：
   - 框架预设：无 / None
   - 构建命令：`node scripts/build-site.js`
   - 构建输出目录：`dist-site`
   - 根目录：留空（仓库根）
3. `functions/` 与 `checkupdate.json`、`worker.js` 都在仓库根，推送 `main` 后自动构建；构建日志里应能看到 `[build-site] 发布目录已生成`。
4. 这个项目默认域名是 `https://<项目名>.pages.dev/Piil/`；`/api/chat/completions` 也由它自己的 Function 提供（仍需按第 6 步加绑定）。

### 3.2 情况 B：Pages 项目是 Wrangler 直接上传

1. 在本地找到你平时上传的**站点文件夹** `<站点目录>`：里面应有主站的 `index.html` 和旧的 `Piil/`。
2. 替换 / 合并：
   - 删除 `<站点目录>\Piil`（旧版本）→ 把 `dist-site\Piil` 整个复制进去；
   - `_headers`：已有就追加 `dist-site\_headers` 里的两段，没有就复制过去；
   - 复制 `dist-site\_routes.json` 到 `<站点目录>\_routes.json`（方案 A 需要；已有则合并 include）；
   - **主站其它文件不要动**。
3. 在 `D:\Piil`（有 `functions/` 的目录）执行：
   ```bat
   cd /d D:\Piil
   npx wrangler login
   npx wrangler pages deploy "<站点目录>" --project-name <PAGES_PROJECT> --branch main
   ```
   Wrangler 会同时上传 `<站点目录>` 的静态文件和当前目录下的 `functions/`。如果 `--branch` 不是你的生产分支，请改成生产分支名。
   > ⚠️ 传入的目录必须是**完整站点目录**（含主站文件）。Pages 每次部署都是整站快照，只传 `dist-site` 会把主站覆盖掉。
4. 到 Pages 项目 → **部署 (Deployments)** 确认最新一次部署「成功」。

### 3.3 情况 C / D：控制台拖拽上传，或站点是 Worker 静态资源

- **静态文件**：沿用你原来的更新方式，把 `Piil/` 目录更新为 `dist-site\Piil` 的内容（主站文件保持不动），确保线上存在：
  `/Piil/index.html`、`/Piil/agent-mode.css`、`/Piil/agent-mode.js`、`/Piil/api-service.html`、`/Piil/official.html`、`/Piil/checkupdate.json`、`/Piil/download/Piil-1.4.0-android.apk`。
- **API 走方案 B（Worker 路由）**：控制台拖拽不支持 `functions/`；Worker 静态资源项目也没有 Pages Functions。第 6 步选方案 B，不需要 `functions/`、`CHAT_WORKER` 绑定和 `_routes.json`。
- 如果你的站点是 Worker 静态资源：按该项目的部署方式（Git / Wrangler）更新 `Piil/` 静态资源并重新部署；API 仍然用方案 B（新建 `piil-api-proxy` 并加两条路由：`www.pinkoc.top/api/chat/*` 和 `www.pinkoc.top/Piil/download/*`）。

### 3.4 验证静态文件（部署完成后马上做）

在终端执行（Windows 用 `curl.exe`）：

```bash
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/agent-mode.js
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/agent-mode.css
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/api-service.html
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/official.html
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" https://www.pinkoc.top/Piil/checkupdate.json
curl -sS -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk
curl -sS https://www.pinkoc.top/Piil/ | grep -o "<title>[^<]*</title>"
```

**预期**：

| 地址 | 状态 | Content-Type | 其他 |
| --- | --- | --- | --- |
| `/Piil/` | 200 | `text/html` | 标题为 `<title>Piil</title>` |
| `/Piil/agent-mode.js` | 200 | `text/javascript` 或 `application/javascript` | 大小约 150 KB |
| `/Piil/agent-mode.css` | 200 | `text/css` | |
| `/Piil/api-service.html` | 200 或 308 | `text/html` | 308 会跳到 `/Piil/api-service` |
| `/Piil/official.html` | 200 或 308 | `text/html` | 308 会跳到 `/Piil/official` |
| `/Piil/checkupdate.json` | 200 | `application/json` | 内容是 JSON |
| `/Piil/download/Piil-1.4.0-android.apk` | 200 | `application/vnd.android.package-archive` | 大小 3,248,935 字节 |

**只要 Content-Type 是 `text/html`（返回 200）就说明文件没上线**——被主站单页应用兜底了。常见原因：路径不是 `Piil/`、构建输出目录不对、部署没成功、浏览器 / Cloudflare 缓存了旧页面（`Ctrl+F5` 或无痕再看）。

---

## 4. 第四步：创建 Worker `piil-api-proxy`

1. 控制台左侧 **Workers 和 Pages** → 右上角 **创建 (Create)** → **创建 Worker (Create Worker)**。
2. **名称** 填 `piil-api-proxy`（第 6 步的 Service Binding 会按这个名字选服务；想改名要同步改绑定）。点 **部署 (Deploy)** 等提示成功。
3. 点击 **编辑代码 (Edit code)**（或「继续处理项目」→ 右上角「编辑代码」）。
4. 左侧文件列表点开 `worker.js`（或 `src/index.js`）→ 编辑区 `Ctrl+A` 全选删除 → **粘贴 `D:\Piil\worker.js` 的全部内容**。
5. 点右上角 **部署 (Deploy)** → 等待「部署成功 / Success」。

**检查 `worker.js` 顶部的两处配置**（要改就先改再重新部署）：

```js
const ALLOWED_ORIGINS = [
  'https://www.pinkoc.top',
  'https://pinkoc.top',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
];
```

- 官方域名已在白名单；如果你用 Pages 预览域名（`https://<项目名>.pages.dev`）或其它域名 / 端口调试，把完整来源加进来再部署。**不要用 `file://` 双击 index.html 测试**（Origin 是字符串 `null`，会被拒绝）。
- `UPSTREAM` 已写好：`piil` → `https://piil.pinkoc.top/v1/chat/completions`；`amd` → `https://developer.amd.com.cn/radeon/api/v1/chat/completions`。`deepseek-* / DeepSeek-*` 都会路由到 AMD 平台。

**（可选）关闭 Worker 公网地址**：Worker → **设置 (Settings)** → **域和路由 (Domains & Routes)** → 关闭 / 删除 `workers.dev` 路由。不关闭也不影响安全：非白名单 Origin 一律 403；方案 A 下浏览器根本不会访问 Worker 地址。

---

## 5. 第五步：给 Worker 添加两个 Secret（机密变量）

1. Worker `piil-api-proxy` 详情页 → **设置 (Settings)** → **变量和机密 (Variables and Secrets)** → **添加 (Add)**。
2. 第一条：
   - **类型 (Type)**：必须选 **机密 (Secret)**（⚠️ 不能选「纯文本 / Text」）
   - **变量名称**：`PIIL_API_KEY`
   - **值**：你的 Piil 平台 API Key
   - 点 **保存 (Save)**
3. 再点 **添加 (Add)** 第二条：
   - **类型**：**机密 (Secret)**
   - **变量名称**：`AMD_API_KEY`
   - **值**：AMD 开发者平台 Token Factory 的 API Key（`rc-...` 开头）
   - 点 **保存 (Save)**
4. **必须重新部署 Worker**：回到 Worker → **部署 (Deployments)** /「编辑代码」页面点 **部署 (Deploy)**（有的界面在保存时直接是「保存并部署 / Save and deploy」），确认最新部署状态「成功 (Success)」。
5. 验收：回到「变量和机密」，两条记录都只显示名称、值不可见（只能重新输入替换）。**如果页面上能直接看到明文，说明类型选错了**，删除后重新添加为「机密」。

| Secret 名称 | 用在哪 | 对应上游 |
| --- | --- | --- |
| `PIIL_API_KEY` | `model` 以 `piil-` 开头 | `https://piil.pinkoc.top/v1/chat/completions` |
| `AMD_API_KEY` | `model` 以 `deepseek-` / `DeepSeek-` 开头 | `https://developer.amd.com.cn/radeon/api/v1/chat/completions` |

> 如果之前按旧版指南加过 `DEEPSEEK_API_KEY`：请删除它，改用 `AMD_API_KEY`，然后**重新部署 Worker**。  
> 每次改 Secret 的值，都要保存并**重新部署 Worker**，否则旧部署读不到新值，页面表现为 401 或 500。

---

## 6. 第六步：打通同源 `/api/chat/completions`（方案 A / B 二选一）

### 方案 A：Pages Function + Service Binding（Pages + Git / Wrangler 选这个）

1. **添加 Service Binding**：Pages 项目 → **设置 (Settings)** → **绑定 (Bindings)** → **添加 (Add)** → 类型选 **服务 (Service)**（有的界面叫「Workers 服务 / Service binding」）：
   - **变量名称 (Variable name)**：`CHAT_WORKER`（全大写，一字不差；Function 里写的是 `env.CHAT_WORKER`）
   - **服务 (Service)**：下拉选 `piil-api-proxy`
   - **环境 (Environment)**：**生产 (Production)**；如果有「预览 (Preview)」建议也加一份相同绑定
   - **保存 (Save)**
2. **确认 Function 文件在位**：Pages 项目根目录下 `functions/api/chat/completions.js`（在 Git 仓库根 / 本仓库根，**不是构建输出目录**）。内容：
   ```js
   export async function onRequest(context) {
     const { request, env } = context;
     return env.CHAT_WORKER.fetch(request);
   }
   ```
3. **确认 `_routes.json` 在构建输出目录**（推荐，强烈建议加）：内容 `{"version":1,"include":["/api/chat/completions"],"exclude":[]}`。Pages 在 Git / Wrangler 发布时也会自动生成这个文件，但可能把整站路径都纳入 Functions；显式放一份只含 `/api/chat/completions` 的版本更稳妥：只让这一个接口走 Function，其余请求保持静态资源、不占 Workers 每天 10 万次配额，也不影响主站原有的单页兜底 / 重定向。
4. **让改动生效（必须重新部署 Pages）**：
   - 情况 A（Git）：推送一个包含上述文件的提交；或 Pages → 部署 → 最新一条右侧 **…** → **重试部署 (Retry deployment)**；
   - 情况 B（Wrangler）：在 `D:\Piil` 重新执行 `npx wrangler pages deploy "<站点目录>" --project-name <PAGES_PROJECT> --branch main`；
   - 等最新部署状态变「成功」。
5. 继续第 7 步。

### 方案 B：Worker 路由（拖拽上传 / Worker 静态资源 / 方案 A 不通时选这个）

1. 进入 Worker `piil-api-proxy` → **设置 (Settings)** → **域和路由 (Domains & Routes)** → **添加 (Add)** → **路由 (Route)**：
   - **区域 (Zone)**：`pinkoc.top`
   - **路由 (Route)**：`www.pinkoc.top/api/chat/completions`（想省事也可以填 `www.pinkoc.top/api/chat/*`）
   - 保存。
2. 如果提示 DNS 记录未代理：到 网站 `pinkoc.top` → **DNS** → **记录 (Records)**，确认 `www` 那条记录是**已代理（橙色云）**。
3. 这个方案**不需要** Pages 的 Service Binding，**不需要** `functions/`，**不需要** `_routes.json`，**前端不用改**：页面请求同源 `/api/chat/completions`，请求在到达 Pages 之前就被 Worker 路由接走。
4. 如果之前已经配过方案 A 的绑定：路由会先于 Pages 生效，但为避免混乱，建议把 Pages 绑定删除或把 `functions/` 移走，只保留一种。
5. 继续第 7 步。

### 两个方案怎么选

| | 方案 A：Function + Service Binding | 方案 B：Worker 路由 |
| --- | --- | --- |
| 适用 | Pages 连着 Git 或用 Wrangler 部署 | 拖拽上传、Worker 静态资源、或方案 A 排查不通 |
| 需要改 Pages 部署吗 | 需要（放 `functions/`、`_routes.json`、绑定后重新部署） | 不需要（Pages 只放静态文件） |
| Worker 公网地址 | 不暴露给浏览器 | 同源路由地址 `/api/chat/completions`，仍受 Origin 白名单保护 |
| 额外依赖 | `_routes.json`（防止全站请求进 Function） | 无 |
| 请求路径 | 与前端完全一致 | 与前端完全一致 |

---

## 7. 第七步：`checkupdate.json`（客户端自动更新 + 官网下载区）

**文件已经准备好**：`D:\Piil\checkupdate.json`，并已随 `dist-site\Piil\checkupdate.json` 发布（第 2~3 步）。线上地址 `https://www.pinkoc.top/Piil/checkupdate.json`。

当前内容（1.4.0）：

```json
{
  "version_name": "Piil 1.4.0",
  "version": "1.4.0",
  "changelog": "1. 对话模式接入真实模型：Piil 1.0 Flash、Piil 1.0、DeepSeek V4.1-Flash 1214 通过 Cloudflare 同源代理调用，前端不暴露任何 Key\n2. Windows / Android 客户端改为加载官方在线页面，界面更新即时生效；加载失败显示错误页并支持重试\n3. 新增 Agent 模式：工具调用与审批、联网搜索、网页读取、跨会话记忆、多套模型配置\n4. 应用名称统一为 Piil，保留深色 / 浅色主题与运行中排队消息",
  "download_url_windows": "https://www.pinkoc.top/Piil/download/Piil-1.4.0-win-x64-setup.exe",
  "download_url_android": "https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk",
  "force_update": false
}
```

| 字段 | 说明 |
| --- | --- |
| `version_name` | 更新弹窗标题与官网「最新版本」展示名 |
| `version` | 与客户端 `APP_VERSION` 做语义化版本比较；**只有 `远程 > 当前` 才弹更新**，否则正常进入 |
| `changelog` | 更新日志，用 `\n` 分行；官网按 `1. 2. 3.` 拆成条目 |
| `download_url_windows` | Windows 端「立即更新」与官网 Windows 下载按钮地址（仅 http/https） |
| `download_url_android` | Android 端「立即更新」与官网 Android 下载按钮地址（仅 http/https） |
| `force_update` | 布尔值；`true` 时强制更新（不可关闭、ESC / 返回键 / 遮罩无效，只有「立即更新」「退出应用」） |

**行为说明**：

- 当前客户端版本就是 `1.4.0`，线上也是 `1.4.0` → 不会弹更新窗（符合预期）；官网 `https://www.pinkoc.top/Piil/official.html` 下载区会显示「已获取最新版本」、4 条更新日志和两个下载按钮（地址取自 JSON）。
- 客户端每次启动自动请求该地址：**5 秒超时**、禁用缓存（`_t` 时间戳 + `no-cache/no-store`）；网络失败 / 超时 / 不是 JSON 时**静默跳过并写日志**（Windows 在 `%APPDATA%\Piil\logs\update.log`），不阻塞进入聊天界面。

**验证**：

```bash
curl -sS -D - https://www.pinkoc.top/Piil/checkupdate.json -o checkupdate.out | grep -i -E "^HTTP/|^content-type:|^cache-control:"
head -c 200 checkupdate.out
```

预期：`HTTP/1.1 200`、`content-type: application/json`、正文是上面的 JSON。

**以后发新版本（例如 1.5.0）的 5 步**：

1. 同步版本号：`desktop/package.json`、`desktop/update-core.js`（`APP_VERSION`）、`android/app/build.gradle.kts`（`versionName` / 递增 `versionCode`）、`AppConfig.kt`（`APP_VERSION`）、`official.html`（`FALLBACK`）、`checkupdate.json`。
2. 重新打包 Windows / Android 安装包。
3. 上传新安装包（第 8 步；文件名带新版本号）。
4. 改仓库根 `checkupdate.json` 的 `version`、`version_name`、`changelog` 和两个下载链接 → 重新生成并部署（Git：提交推送；Wrangler：重新 `pages deploy`；若站点是拖拽方式，需要整站重新上传，不能只传单个文件）。
5. 用 curl 确认新 JSON 已生效，再用 1.4.0 客户端启动验证弹窗（非强制 / 强制各测一次）。

---

## 8. 第八步：安装包下载（Windows 安装包 78.29 MiB 放不进 Pages）

Cloudflare Pages 限制（Free 及以上都一样）：**单个文件最大 25 MiB**、单站点最多 20,000 个文件。所以：

| 文件 | 大小 | 放哪里 |
| --- | --- | --- |
| `Piil-1.4.0-android.apk` | 3.10 MiB | ✅ 直接放 Pages：`/Piil/download/Piil-1.4.0-android.apk`（`build-site.js` 已自动复制） |
| `Piil-1.4.0-win-x64-setup.exe` | 78.29 MiB | ❌ 不能放 Pages（部署会报文件过大）→ 方案 W1（R2 + Worker，**链接不变**）或方案 W2（GitHub Releases，要改链接） |

### 8.1 Android APK（Pages）

1. 确认 `dist-site\Piil\download\Piil-1.4.0-android.apk` 已随第 3 步部署上线。
2. 验证：
   ```bash
   curl -sS -I https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk
   ```
   预期：`200`、`content-type: application/vnd.android.package-archive`、`content-length: 3248935`。

### 8.2 方案 W1：R2 存储桶 + `download-worker.js`（推荐，下载地址保持 `www.pinkoc.top/Piil/download/…` 不变）

适合：想让前端、官网、`checkupdate.json` 里的下载链接**都不改**、全部留在 Cloudflare。

1. **开通 R2 并创建存储桶**
   - 控制台左侧 **R2 对象存储 (R2 Object Storage)** → 首次使用按提示开通（R2 需要绑定支付方式；免费额度内不产生费用，以控制台当前计费页为准：免费 10 GB 存储/月、每月 100 万次 A 类 + 1000 万次 B 类操作，公网流出流量免费）。
   - **创建存储桶 (Create bucket)**：名称 `piil-download`，位置默认（自动 / 选离你近的），创建。
2. **上传 Windows 安装包**
   - 进入 `piil-download` → **对象 (Objects)** → **上传 (Upload)** → 选择 `D:\Piil\desktop\dist\Piil-1.4.0-win-x64-setup.exe`（可同时上传 `.blockmap`，可选）。
   - **对象名必须是 `Piil-1.4.0-win-x64-setup.exe`**（直接在桶根下，不要建子目录 / 不要加前缀），否则路由找不到。
   - 命令行方式（可选，需先 `npx wrangler login`）：
     ```bat
     cd /d D:\Piil
     npx wrangler r2 object put piil-download/Piil-1.4.0-win-x64-setup.exe --file desktop\dist\Piil-1.4.0-win-x64-setup.exe --remote
     ```
3. **创建下载 Worker `piil-download`**
   - **Workers 和 Pages** → 创建 → 创建 Worker → 名称 `piil-download` → 部署 → **编辑代码** → 全选替换为 `D:\Piil\download-worker.js` 的全部内容 → **部署 (Deploy)**。
4. **给 `piil-download` 绑定 R2 存储桶**
   - Worker `piil-download` → **设置 (Settings)** → **绑定 (Bindings)** → **添加 (Add)** → 选 **R2 存储桶 (R2 bucket)**：
     - **变量名称 (Variable name)**：`DOWNLOAD_BUCKET`（全大写，一字不差）
     - **R2 存储桶 (R2 bucket)**：`piil-download`
     - 保存 → **重新部署 Worker**（改绑定后必须重新部署才生效）。
5. **给 `piil-download` 添加路由**
   - Worker `piil-download` → **设置 (Settings)** → **域和路由 (Domains & Routes)** → **添加 (Add)** → **路由 (Route)**：
     - **区域 (Zone)**：`pinkoc.top`
     - **路由 (Route)**：`www.pinkoc.top/Piil/download/*`
     - 保存。
   - 如果提示 DNS 记录未代理：到 `pinkoc.top` → DNS → 确认 `www` 是**已代理（橙色云）**。
6. **验证**：
   ```bash
   curl -sS -I https://www.pinkoc.top/Piil/download/Piil-1.4.0-win-x64-setup.exe
   curl -sS -I -r 0-99 https://www.pinkoc.top/Piil/download/Piil-1.4.0-win-x64-setup.exe
   curl -sS -o /dev/null -w "%{http_code}\n" https://www.pinkoc.top/Piil/download/nope.exe
   ```
   预期：第一条 `200 OK`、`content-length: 82089214`、`content-type: application/octet-stream`、`accept-ranges: bytes`、`content-disposition: attachment; filename="Piil-1.4.0-win-x64-setup.exe"...`；第二条 `206 Partial Content`、`content-range: bytes 0-99/82089214`；第三条 `404`。
   最后用浏览器打开该地址下载一次，确认文件大小是 **82,089,214 字节**（右键属性或 `certutil -hashfile` 对比 sha256 `30683f3a…`）。
7. **以后换新安装包**：直接把新文件名（如 `Piil-1.5.0-win-x64-setup.exe`）上传到 R2 桶根即可；路由是通配 `/Piil/download/*`，**不用重新部署 Worker**；但 Pages 的 `_headers`/部署不需要动，`checkupdate.json` 里把下载链接改成新文件名并重新部署即可。
8. **注意**：Android APK 已放在 Pages 的 `Piil/download/`；Worker 路由的优先级高于 Pages 静态文件，如果你把同名 APK 也放进 R2，实际会由 Worker 返回 R2 的那份——**同一个文件名只在一个地方放**，避免两处版本不一致。

### 8.3 方案 W2：GitHub Releases（不绑卡、最省事，但要改链接）—— ✅ 本项目 2026-12-27 已采用此方案

适合：不想开通 R2 / 不想绑支付方式。

1. 打开 <https://github.com/0TMenf/Piil-Client/releases> → **Draft a new release**。
2. **Choose a tag** 输入 `v1.4.0` → 选「Create new tag: v1.4.0 on publish」；**Release title** 填 `Piil 1.4.0`。
3. 把 `D:\Piil\desktop\dist\Piil-1.4.0-win-x64-setup.exe` 拖到附件区（可同时上传 `Piil-1.4.0-android.apk`）。
4. **Publish release**。
5. 发布后在 Release 页面找到 Windows 资产，右键「复制链接地址」，应为：
   `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.0/Piil-1.4.0-win-x64-setup.exe`
6. 修改 3 处并重新部署：
   - `checkupdate.json` 的 `download_url_windows` → 这个 Releases 地址（官网下载区与客户端更新弹窗会自动使用它）；
   - `official.html` 里的 `FALLBACK.windows` 以及页面中 `id="winDownload"`、`id="heroWin"` 两处 `href` → 同一个地址（读取 JSON 失败时的兜底）。
   - 重新执行第 2~3 步的构建与部署。
7. 验证：`curl -sS -I -L <Releases 地址>` 最终 `200`，下载下来的大小为 82,089,214 字节。
8. 提醒：用 W2 时，`https://www.pinkoc.top/Piil/download/Piil-1.4.0-win-x64-setup.exe` 在 Pages 上不存在，访问会返回主站 HTML（200）；所以 JSON 与 `official.html` 的兜底链接必须同时改掉，别让用户点到旧地址。
9. **本项目实际结果（2026-12-27）**：Release `v1.4.0` 已创建，资产 `Piil-1.4.0-win-x64-setup.exe`（82,089,214 字节）与 `.blockmap`；`checkupdate.json`、`official.html`（`FALLBACK.windows` 与 `heroWin` / `winDownload` 两处 href）以及 PinWeb 副本均已改为 `https://github.com/0TMenf/Piil-Client/releases/download/v1.4.0/Piil-1.4.0-win-x64-setup.exe`。以后发 1.5.0 时按同样方式新建 Release 并更新链接。

---

## 9. 第九步：域名与 HTTPS（现状核对 / 新项目配置）

### 9.1 你现在已经上线，逐项核对即可

- Pages 项目 → **自定义域 (Custom domains)**：`www.pinkoc.top` 状态为 **活动 (Active)**。
- 网站 `pinkoc.top` → **SSL/TLS** → **概述 (Overview)**：加密模式选 **完全（严格） / Full (strict)**。
- **SSL/TLS** → **边缘证书 (Edge Certificates)**：**始终使用 HTTPS (Always Use HTTPS)** 开启。
- 裸域 `pinkoc.top` → `www.pinkoc.top`（可选）：**规则 (Rules)** → **重定向规则 (Redirect Rules)** 添加静态重定向：`pinkoc.top/*` → `https://www.pinkoc.top/$1`，301；或在 规则 → **页面规则 / Bulk Redirects** 里做。

### 9.2 如果是全新项目

1. Pages 项目 → **自定义域** → **添加** `www.pinkoc.top` → 按提示创建 CNAME（`www` → `<项目名>.pages.dev`，已代理）；证书会自动签发（几分钟内生效）。
2. 同样按 9.1 设置 SSL/TLS。

---

## 10. 第十步：验收（按顺序做）

> 下面的 curl 在 **Git Bash** 里可直接用；Windows cmd 里把命令写在一行（`^` 换行），或者直接把命令保存成 `.sh` 用 Git Bash 跑。PowerShell 里务必写 `curl.exe`。反例：PowerShell 的 `curl` 是 `Invoke-WebRequest` 别名，没有 `-X` / `-H` 这些参数。

### 10.1 静态文件

回到 **3.4**，全部符合预期才算静态部署成功。

### 10.2 链路打通（不消耗模型额度）

```bash
curl -i -H "Origin: https://www.pinkoc.top" https://www.pinkoc.top/api/chat/completions
```

**预期**：`HTTP/1.1 405`，JSON `{"error":{"message":"仅支持 POST 请求"}}`。

| 结果 | 含义 |
| --- | --- |
| 405 + JSON | ✅ Function / Worker 路由、绑定、Worker 全部打通 |
| 200 + HTML（主站首页） | 请求没进 Function / Worker：方案 A 检查 `functions/` 路径、`_routes.json`、是否重新部署；拖拽上传请改用方案 B |
| 500 | 方案 A 的 Service Binding 变量名不是 `CHAT_WORKER` / 服务选错 / 绑定后没重新部署 Pages；或 Worker 里 `env.CHAT_WORKER` 不存在（`Cannot read properties of undefined (reading 'fetch')`） |
| 403 | 没带 `Origin: https://www.pinkoc.top`，或 Worker 的 `ALLOWED_ORIGINS` 不含该来源 |

### 10.3 非官方来源必须被拒绝

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://evil.example" -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4.1-Flash","messages":[{"role":"user","content":"hi"}],"stream":false}'
```

**预期**：`HTTP/1.1 403`，`{"error":{"message":"403 Forbidden：来源域名不在允许列表中"}}`。

### 10.4 真实调用 DeepSeek（AMD 开发者平台，消耗少量额度）

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://www.pinkoc.top" -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4.1-Flash","messages":[{"role":"user","content":"只回复：ok"}],"stream":false}'
```

**预期**：`HTTP/1.1 200`，JSON 内 `choices[0].message.content` 是模型回复（例如 `ok`）。

> `model` 必须是 AMD 平台 Token Factory 里的模型 ID。前端「DeepSeek V4.1-Flash 1214」发送的是 `DeepSeek-V4.1-Flash`（`DeepSeek-V4.1-Flash-1214` 别名也可用）。可用下面命令查实时列表：
> ```bash
> curl -sS https://developer.amd.com.cn/radeon/api/v1/models -H "Authorization: Bearer rc-你的Key"
> ```

### 10.5 真实调用 Piil

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://www.pinkoc.top" -H "Content-Type: application/json" \
  -d '{"model":"piil-1.0-flash","messages":[{"role":"user","content":"只回复：ok"}],"stream":false}'
```

**预期**：`HTTP/1.1 200` + `choices[0].message.content`。

> 若这里失败而 10.4 成功：检查 `PIIL_API_KEY` 与 `https://piil.pinkoc.top/v1/chat/completions` 是否可达、模型 ID `piil-1.0-flash` / `piil-1.0` 是否与 Piil 平台一致（不一致就改 `index.html` 的 `data-worker-model`，或在 `worker.js` 增加模型名映射后重新部署 Worker）。

### 10.6 浏览器实测

1. 打开 `https://www.pinkoc.top/Piil/index.html`（自动 308 到 `/Piil/`），**`Ctrl+F5` 强制刷新**或无痕窗口。
2. `F12` → **网络 (Network)** → 勾选「保留日志 (Preserve log)」。
3. 选 **DeepSeek V4.1-Flash 1214** → 输入「你好」→ 回车：
   - 助手气泡先「正在思考... 0s / 1s…」，随后显示真实回复（不再是假等待后随机报错）；
   - Network 出现 `POST https://www.pinkoc.top/api/chat/completions`，状态 **200**；
   - 请求负载：`model: "DeepSeek-V4.1-Flash"`、`stream: false`、`messages` 一条 system + 一条 user；请求头**没有** `Authorization`；
   - 响应：`choices[0].message.content` 是真实回复。
4. 切 **Piil 1.0 Flash**、**Piil 1.0** 各发一条：`model` 分别是 `piil-1.0-flash`、`piil-1.0`，状态 200。
5. 生成中点发送键（变为停止键）：气泡显示「已停止思考」，Network 里该请求显示已取消（canceled），可以继续发下一条。
6. 切任意 **Pollinations \*** 模型：仍是「正在排队...」→ 请求 `text.pollinations.ai`，不经过 `/api`（保持原逻辑）。
7. 顶部切「Agent 模式」面板正常显示（需要 `agent-mode.js` / `agent-mode.css` 已上线）；浅色 / 深色切换正常，刷新后保持。

### 10.7 官网与自动更新

- 打开 `https://www.pinkoc.top/Piil/official.html`：下载区显示「已获取最新版本」、最新版本 `Piil 1.4.0`、4 条更新日志；点 Windows / Android 下载按钮检查链接是否可达（Windows 需完成第 8.2 或 8.3）。
- 打开 `https://www.pinkoc.top/Piil/api-service.html`、`https://www.pinkoc.top/Piil/download/Piil-1.4.0-android.apk` 均正常。

### 10.8 客户端（可选，但建议）

- Windows：安装 `Piil-1.4.0-win-x64-setup.exe` 后启动，确认窗口直接加载出聊天页（说明线上页面已更新）；`%APPDATA%\Piil\logs\update.log` 里记录 `checkupdate.json` 读取成功 / 无需更新。
- Android：安装 `Piil-1.4.0-android.apk`，打开后应直接进入线上聊天页。
- 想看更新弹窗：临时把线上 `checkupdate.json` 的 `version` 改成 `1.5.0`（其余不变）→ 重新部署 → 启动 1.4.0 客户端，应弹出「发现新版本」；测完改回 `1.4.0`。**测完务必改回**，否则所有 1.4.0 用户每次启动都会看到 1.5.0 的更新提示。

### 10.9 Cloudflare 侧观察

- Worker `piil-api-proxy` → **日志 (Logs)** / 实时日志（Real-time logs）：能看到每次调用；错误时可在这里看异常（日志不打印 Secret）。
- Pages 项目 → **函数 (Functions)** / 部署详情：方案 A 下可看到 `completions` 的调用与错误。

---

## 11. 常见错误排查表

| 状态 / 现象 | 常见原因 | 怎么修 |
| --- | --- | --- |
| **200 但返回主站 HTML** | 请求的文件 / Function 不存在，被主站单页应用兜底成首页 | 核对路径（`Piil/` 大小写、是否多套一层）；方案 A 确认 `functions/` 在 Pages 项目根、`_routes.json` 在输出根、已重新部署；拖拽上传改用方案 B |
| **403** | `Origin` 不在 `ALLOWED_ORIGINS`：用了 Pages 预览域名、本地端口不是 8788、`file://` 打开（Origin 是 `null`）；或页面直接请求了 Worker 的 `workers.dev` 地址 | 把完整来源加入 `worker.js` 顶部 `ALLOWED_ORIGINS` → 重新部署 Worker；用 `https://www.pinkoc.top/Piil/index.html` 或 `http://localhost:8788` 测试；不要用 `file://` |
| **401**（`上游鉴权失败，请检查 Worker 中的 … 是否正确`） | `PIIL_API_KEY` / `AMD_API_KEY` 填错、过期、填反、被平台撤销，或 Secret 保存后没重新部署 | Worker → 设置 → 变量和机密，重新填写对应的 **机密 (Secret)** → 保存 → **重新部署 Worker**；分别用 `DeepSeek-V4.1-Flash` 与 `piil-1.0-flash` 的 curl 定位是哪一个 Key；核对平台额度与 Key 状态 |
| **404**（JSON 或文本） | 方案 B 路由没匹配上（路由写错、Zone 选错、DNS 未代理）；方案 W1 的 R2 里没有对应对象名（带目录 / 名字不一致）；访问了 W2 情况下的 `/Piil/download/…exe` | 核对路由 `www.pinkoc.top/api/chat/*` 或 `www.pinkoc.top/Piil/download/*`；核对 R2 对象名；W2 请改用 Releases 链接 |
| **405**（`仅支持 POST 请求`） | 这是正常响应：GET 访问 `/api/chat/completions` 时 Worker 返回 405 | 用作链路验证；真正调用请用 POST |
| **500** — `Worker 未配置 PIIL_API_KEY 机密变量` / `…AMD_API_KEY…` | Secret 没加、名称拼错、类型选成「纯文本」、或保存后未重新部署 | Worker → 设置 → 变量和机密：修正为 **机密 (Secret)** → 保存 → **重新部署 Worker** |
| **500** — `Cannot read properties of undefined (reading 'fetch')` / Error 1101 | 方案 A 的 `env.CHAT_WORKER` 不存在：绑定名不是 `CHAT_WORKER`、服务选错、只配了 Preview 没配 Production、绑定后没重新部署 Pages | Pages → 设置 → 绑定：变量名 `CHAT_WORKER`、服务 `piil-api-proxy`、含生产环境 → 保存 → **重新部署 Pages** |
| **500** / **Error 1102**（Worker 异常 / 超出资源限制） | 代码被改坏、`ALLOWED_ORIGINS` 语法错误、Worker 抛未捕获异常 | 重新粘贴 `worker.js` 全文并部署；Worker → 日志看异常堆栈 |
| **502** — `模型服务响应超时` / `无法连接模型服务` / `模型服务异常（上游 HTTP xxx）` / `无法解析` / `内容为空` | Worker 已收到请求但上游失败：上游故障或超 50 秒；模型 ID 在平台不存在（AMD 返回 400/404，Worker 统一按 502 返回）；账户额度不足；上游返回 5xx 或非 JSON | 看 Worker 日志确认上游状态；用 10.4 / 10.5 分别定位；用 AMD `/models` 核对模型 ID；确认上游服务与额度后重试 |
| **413** | 请求体超过 64 KB | 正常聊天不会触发；不要把大文件塞进 `messages` |
| **400** | 请求体不是 JSON、`messages` 为空 / 角色非法 / 超过 24 条 / 单条超过 8000 字符、模型前缀不支持 | 按返回的 `error.message` 修正；前端正常使用不会触发 |
| **524 / 1101 / 超时页** | Worker 或 Pages 侧整体超时（上游卡住、Function 异常） | Worker 上游超时已是 50 秒，前端 60 秒；看 Worker 日志与上游状态 |
| **CORS 错误**（控制台红字） | 页面不是从白名单来源访问，或直接跨站请求 Worker | 使用 `https://www.pinkoc.top/Piil/index.html` 同源访问；同源 `/api/chat/completions` 正常不会触发 CORS 预检 |
| **部署失败：文件过大 / 25 MiB** | 把 Windows 安装包（78.29 MiB）放进了 Pages | 安装包不进 Pages，按第 8.2 或 8.3 托管 |
| **部署后还是旧页面** | 浏览器 / 边缘缓存；或部署的不是同一个项目；或文件没进构建输出目录 | `Ctrl+F5` / 无痕；核对 Pages 项目与自定义域；核对构建输出目录；网站 → 缓存 → 配置 → 清除所有内容 |
| **客户端启动不弹更新** | 线上 `version` ≤ 客户端 `APP_VERSION`（当前都是 1.4.0）、或 JSON 读取失败 | 需要弹窗时把 `version` 调到更高（如 `1.5.0`）并重新部署；失败看 `%APPDATA%\Piil\logs\update.log` |
| **官网显示「检查更新失败」** | `checkupdate.json` 没上线或不是合法 JSON | 3.4 / 7 的验证；确认 `Content-Type: application/json` 且内容完整 |

---

## 12. 安全、额度与运维

### 12.1 安全（逐条遵守）

- **Secret 必须是「机密 (Secret)」类型**，不能是纯文本；不要把 Key 写进 `worker.js`、`index.html`、`_headers`、`wrangler.toml`、README、截图或聊天记录。
- **Key 只放 Worker Secret**；前端只请求同源 `/api/chat/completions`，代码里没有任何 Key，也不直连上游域名。
- **每次改动都要重新部署**（对照表）：

  | 改了什么 | 需要重新部署什么 |
  | --- | --- |
  | `worker.js`、`ALLOWED_ORIGINS`、`download-worker.js` | 对应 Worker 点「部署 (Deploy)」 |
  | Worker Secret 值 | Worker 重新部署 |
  | Worker 绑定（`CHAT_WORKER` 在 Pages；`DOWNLOAD_BUCKET` 在 `piil-download`） | 对应项目（Pages / Worker）重新部署 |
  | `functions/api/chat/completions.js`、`_routes.json`、`_headers` | Pages 重新部署 |
  | `index.html`、`agent-mode.*`、`official.html`、`checkupdate.json` | Pages 重新部署 |
  | R2 里只换安装包文件 | 不需要重新部署 |

- **减少暴露面**：调试完成后，把 `http://localhost:8788`、`http://127.0.0.1:8788` 从 `ALLOWED_ORIGINS` 删掉并重新部署 Worker；方案 A 下可关闭 Worker 的 `workers.dev` 路由。
- **Origin 白名单不是用户认证**：它只能阻止其它网站在浏览器里直接调用；真正的保护是 Key 不出服务端。若被刷，给 `www.pinkoc.top/api/chat/*` 加 **WAF 速率限制（Rate limiting）** 或 Turnstile。
- **Key 疑似泄漏立即轮换**：到 Piil / AMD Radeon Cloud 控制台作废旧 Key → 建新 Key → 更新 Worker Secret → 保存并**重新部署 Worker**。

### 12.2 免费额度参考（以 Cloudflare 官方页面为准）

| 项目 | 额度 |
| --- | --- |
| Pages 静态托管 | 静态请求与带宽不限；单文件 ≤ 25 MiB；单站点 20,000 文件；Free 500 次构建 / 月 |
| Workers / Pages Functions | Free：每天 100,000 次请求；Pages Functions 与 Worker 共用该配额（`_routes.json` 已让静态请求不计入） |
| Worker CPU / 耗时 | Worker 等待上游响应不占 CPU；上游超时 50 秒 |
| R2 | 免费 10 GB 存储/月、每月 100 万次 A 类 + 1000 万次 B 类操作、公网流出免费 |

### 12.3 回滚

- **Pages**：项目 → 部署 → 找到上一个正常的部署 → 右侧 **…** → **回滚到此部署 (Rollback to this deployment)**。
- **Worker**：Worker → 部署 → 选择历史版本回滚；或把 `worker.js` 改回上一版重新部署。
- **`checkupdate.json` 改错了**：把仓库里的文件改回正确内容重新部署；它只是 JSON，不会影响页面加载。

---

## 13. 总检查清单（逐项打勾）

**准备**
- [ ] 已记录 Pages 项目名 `<PAGES_PROJECT>`、部署方式（A Git / B Wrangler / C 拖拽 / D Worker 静态资源）、生产分支、构建输出目录
- [ ] 已准备好 `PIIL_API_KEY`、`AMD_API_KEY`（`rc-...`）

**静态站点**
- [ ] 本地执行 `node scripts\build-site.js`，生成了 `dist-site\Piil\…`
- [ ] `Piil/` 已合并到站点并重新部署（没有覆盖主站文件），最新部署「成功」
- [ ] 3.4 全部 curl 通过（`/Piil/` 标题为 `Piil`、`agent-mode.js` 为 JS、`checkupdate.json` 为 JSON、APK 已上线）

**Worker**
- [ ] Worker `piil-api-proxy` 已创建并粘贴 `worker.js` 全文、部署成功
- [ ] 机密 `PIIL_API_KEY`（类型 Secret）、`AMD_API_KEY`（类型 Secret）均已添加
- [ ] 保存 Secret 后已重新部署 Worker，变量页只显示名称不显示值
- [ ] （可选）已关闭 `workers.dev`；`ALLOWED_ORIGINS` 已按需维护

**同源 API（二选一）**
- [ ] 方案 A：Pages Service Binding `CHAT_WORKER` → `piil-api-proxy`（含生产环境）已保存；`functions/api/chat/completions.js` 在项目根；`_routes.json` 在输出根；已重新部署 Pages
- [ ] 或 方案 B：Worker 路由 `www.pinkoc.top/api/chat/completions`（或 `/api/chat/*`）已添加；`www` DNS 已代理
- [ ] `curl -H "Origin: https://www.pinkoc.top" https://www.pinkoc.top/api/chat/completions` 返回 405 JSON
- [ ] 非官方 Origin 的 POST 返回 403
- [ ] 官方 Origin POST `DeepSeek-V4.1-Flash` 返回 200 且有 `choices[0].message.content`
- [ ] 官方 Origin POST `piil-1.0-flash` 返回 200 且有 `choices[0].message.content`

**官网 / 更新 / 下载**
- [ ] `https://www.pinkoc.top/Piil/checkupdate.json` 返回 JSON（`application/json`）
- [ ] `official.html` 下载区显示「已获取最新版本」与 `Piil 1.4.0`
- [ ] Android APK 可从 `/Piil/download/Piil-1.4.0-android.apk` 下载（3,248,935 字节）
- [ ] Windows 安装包已按 8.2（R2 + `download-worker.js`）或 8.3（GitHub Releases + 改链接）可用，下载大小 82,089,214 字节

**浏览器 & 客户端**
- [ ] 聊天页实测：DeepSeek / Piil 模型走 `POST /api/chat/completions` 200 并显示真实回复
- [ ] 停止按钮可中断并显示「已停止思考」；Pollinations 模型仍走原排队逻辑
- [ ] 浅色 / 深色切换正常且刷新后保持；Agent 模式可进入
- [ ] （可选）Windows / Android 客户端能打开线上页面并正常检查更新
- [ ] 已了解：改代码 / Secret / 绑定 / 页面后必须重新部署；Key 泄漏立即轮换

---

## 附录 A：Wrangler 命令行部署（可选，熟练后更快）

前提：本机已 `npx wrangler login`。

```bat
cd /d D:\Piil

:: 1) 部署 Worker（用临时配置指定名称与入口，避免和 Pages 配置混淆）
::    先创建 wrangler.worker.toml：
::    name = "piil-api-proxy"
::    main = "worker.js"
::    compatibility_date = "2026-12-01"
npx wrangler deploy -c wrangler.worker.toml

:: 2) 写入两个 Secret（按提示粘贴值，不会回显）
npx wrangler secret put PIIL_API_KEY -c wrangler.worker.toml
npx wrangler secret put AMD_API_KEY -c wrangler.worker.toml

:: 3) 发布 Pages（静态目录 + 当前目录的 functions/；<站点目录> 必须是完整站点目录）
npx wrangler pages deploy "<站点目录>" --project-name <PAGES_PROJECT> --branch main

:: 4) 可选：上传 Windows 安装包到 R2
npx wrangler r2 object put piil-download/Piil-1.4.0-win-x64-setup.exe --file desktop\dist\Piil-1.4.0-win-x64-setup.exe --remote
```

> Service Binding（方案 A）、Worker 路由（方案 B）、Worker 的 R2 绑定（方案 W1）仍建议按第 6、8 步在控制台配置；配置完成后用第 10 步验收。
>
> 本仓库没有提交 `wrangler.worker.toml`，需要的请本地自建（不要提交密钥；Secret 用 `wrangler secret put` 写入）。

## 附录 B：相关文件职责

| 文件 | 职责 |
| --- | --- |
| `chat.html` | 聊天页；3 个真实模型请求同源 `/api/chat/completions`（`WORKER_API_BASE = '/api'`）；Pollinations 逻辑不变；Agent 模式入口；左上角「下载客户端」（客户端内隐藏） |
| `agent-mode.css` / `agent-mode.js` | Agent 模式（独立文件，详见 `AGENT.md`） |
| `index.html` | Piil 官网（`/Piil/`）；下载区读取 `checkupdate.json`，失败回退静态 1.4.1 链接 |
| `official.html` | 旧官网地址 `/Piil/official` 的跳转页（跳到 `/Piil/`） |
| `checkupdate.json` | 客户端自动更新与官网下载区的数据源 |
| `worker.js` | Worker `piil-api-proxy`：Origin 白名单、请求校验、按 `model` 前缀路由、注入 Secret、转发上游、CORS |
| `functions/api/chat/completions.js` | Pages Function：`env.CHAT_WORKER.fetch(request)`（方案 A） |
| `download-worker.js` | 可选 Worker `piil-download`：R2 安装包挂到 `/Piil/download/*`（方案 W1） |
| `scripts/build-site.js` | 组装 `dist-site/` 发布目录 |
| `desktop/`、`android/` | 客户端工程与安装包（`desktop/dist`、`android/dist`，不进 Git） |

## 最后：需要你确认 / 可能替换的值

1. **Pages 项目名与部署方式**：`<PAGES_PROJECT>` 是哪个、属于 A/B/C/D 哪种 —— 决定第 3 步走 3.1 / 3.2 / 3.3、第 6 步走方案 A 还是方案 B。这是我唯一无法从线上探测出来的信息。
2. **Piil 平台的实际模型 ID**：前端发 `piil-1.0-flash` / `piil-1.0`；如果 `https://piil.pinkoc.top/v1` 要求别的名字，改 `index.html` 的 `data-worker-model` 或在 `worker.js` 加映射（改后重新部署）。
3. **Windows 安装包放哪里**：方案 W1（R2，链接不变，需绑支付方式）还是 W2（GitHub Releases，不绑卡，要改 `checkupdate.json` 与 `official.html` 两处链接）；下载链接是否坚持用 `https://www.pinkoc.top/Piil/download/...`。
