# Piil Cloudflare 手动部署指南（Worker 代理 + Pages Function Service Binding）

> 本指南供你**手动在 Cloudflare 控制台逐步操作**。Cloudflare 控制台的中文 / 英文界面名称略有差异，下面用「中文（English）」对照标出；按钮文字以你控制台实际显示为准，位置和含义一致。
>
> 架构：**浏览器只能看到同源 `/api/chat/completions`，API Key 只存放在 Cloudflare Worker 的 Secret 里。**
>
> ```
> 浏览器（https://www.pinkoc.top/Piil/index.html）
>   │  POST /api/chat/completions   （同源，请求体带 model / messages / stream:false，前端没有任何 Key）
>   ▼
> Cloudflare Pages Function：functions/api/chat/completions.js
>   │  通过 Service Binding（变量名 CHAT_WORKER）内部调用 Worker，不暴露 Worker 公网地址
>   ▼
> Cloudflare Worker：piil-api-proxy（worker.js）
>   │  校验 Origin（白名单）→ 按 model 前缀路由 → 注入 Authorization: Bearer <Secret>
>   ├─ model 以 piil-* 开头     → https://piil.pinkoc.top/v1/chat/completions  + PIIL_API_KEY
>   └─ model 以 deepseek-* / DeepSeek-* 开头 → https://developer.amd.com.cn/radeon/api/v1/chat/completions + AMD_API_KEY
>   ▼
> 返回 JSON（带 CORS 头）→ 页面渲染回复
> ```

---

## 0. 需要准备 / 放置的文件

| 文件                                  | 放在哪里                                                                  | 作用                                                                      |
| ----------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `worker.js`                         | 粘贴到 Cloudflare Worker `piil-api-proxy` 的在线代码编辑器                       | 校验 Origin、路由、注入 Secret、转发上游、返回 JSON                                     |
| `functions/api/chat/completions.js` | git 仓库根目录（Pages 项目根目录）下的 `functions/api/chat/completions.js`          | Pages Function：把同源 `/api/chat/completions` 转发给 Worker                   |
| `index.html`                        | 站点静态目录的 `Piil/index.html`（即 `https://www.pinkoc.top/Piil/index.html`） | 新版聊天页：`WORKER_API_BASE = '/api'`、`data-worker-model`、`fetchWorkerReply` |

> 本次交付已在仓库根目录放好 `worker.js`、`functions/api/chat/completions.js`、`cloudflare-setup-guide.md`，并已修改 `index.html`。  
> 如果部署 `www.pinkoc.top` 的 Pages 项目用的不是本仓库，请把 `functions/api/chat/completions.js` 复制到**那个 Pages 项目的根目录**下相同路径（注意是项目根目录的 `functions/`，不是构建输出目录）。

### 开始前请准备好

1. 能登录 Cloudflare（<https://dash.cloudflare.com> ）并能编辑 Workers 和 Pages 的账号。
2. 两个 API Key（自己妥善保存，不要发到聊天/截图/仓库）：
   - `PIIL_API_KEY`：Piil 平台的 API Key
   - `AMD_API_KEY`：AMD 开发者平台 Radeon GPU 云 Token Factory（https://developer.amd.com.cn/radeon/tokenfactory ）的 API Key，以 `rc-` 开头（同一个 Key 可调用 Token Factory 里的所有模型）
3. 确认部署 `www.pinkoc.top` 的 **Pages 项目名称**，以及它的部署方式（Git 自动构建，还是 Wrangler 发布）。

---

## 1. 第一步：创建 Worker `piil-api-proxy`

1. 登录 <https://dash.cloudflare.com> ，选对你的账号。
2. 左侧栏点击 **计算 (Workers)** / **Workers 和 Pages**。
3. 右上角点击 **创建 (Create)** → 选择 **创建 Worker (Create Worker)**。
4. **名称** 填 `piil-api-proxy`（后面 Pages 的 Service Binding 里要选这个服务名；想改也可以，但要同步修改绑定选择的服务）。
5. 点击 **部署 (Deploy)**，等页面提示部署成功。
6. 点击 **编辑代码 (Edit code)**（或先「继续处理项目 / Continue to project」→ 右上角「编辑代码」）。
7. 在左侧文件列表点开 `worker.js`（或 `src/index.js`）→ 在代码区 `Ctrl+A` 全选、删除 → **粘贴本仓库 `worker.js` 的全部内容**。
8. 点击右上角 **部署 (Deploy)** → 等待提示部署成功。

此时 Worker 里还是「未配置 Secret」的状态，下一步马上配置。

> **关于 `ALLOWED_ORIGINS`（白名单）**：在 `worker.js` 顶部，当前写的是：
>
> ```js
> const ALLOWED_ORIGINS = [
>   'https://www.pinkoc.top',
>   'https://pinkoc.top',
>   'http://localhost:8788',
>   'http://127.0.0.1:8788',
> ];
> ```
>
> 如果你要用 Pages 预览域名（`https://<项目名>.pages.dev`）或其它域名 / 本地端口访问来测试，把完整来源（例如 `'https://my-project.pages.dev'`）加进数组里，然后回到「编辑代码 → 部署 (Deploy)」重新部署。**不要用 `file://` 双击打开 index.html 测试**，它的 Origin 是字符串 `null`，会被 Worker 拒绝。

### （可选）关闭 Worker 公网地址

Worker → 顶部 **设置 (Settings)** → **域和路由 (Domains & Routes)** → 找到 `*.workers.dev` 路由并关闭/删除。  
不关闭也可以：Worker 会校验 Origin，非白名单来源一律 403；关闭后只能通过 Pages Service Binding 内部访问，更干净。

---

## 2. 第二步：给 Worker 添加两个 Secret（机密变量）

1. 进入 Worker `piil-api-proxy` 详情页 → 顶部 **设置 (Settings)**。
2. 找到 **变量和机密 (Variables and Secrets)** → 点击 **添加 (Add)**。
3. 添加第一条：
   - **类型 (Type)**：务必选择 **机密 (Secret)**（⚠️ 不要选「纯文本 / Text / Plaintext」）
   - **变量名称 (Variable name)**：`PIIL_API_KEY`
   - **值 (Value)**：粘贴你的 Piil 平台 API Key
   - 点击 **保存 (Save)**
4. 再点 **添加 (Add)** 添加第二条：
   - **类型**：**机密 (Secret)**
   - **变量名称**：`AMD_API_KEY`
   - **值**：粘贴 AMD 开发者平台 Token Factory 的 API Key（`rc-...` 开头）
   - 点击 **保存 (Save)**
   > `AMD_API_KEY` 用于 `model` 以 `deepseek-` / `DeepSeek-` 开头的请求，由 Worker 转发到 `https://developer.amd.com.cn/radeon/api/v1/chat/completions`（OpenAI 兼容接口，`Authorization: Bearer rc-...`）。
5. **必须重新部署**：保存后回到 Worker 的 **部署 (Deployments)** / **编辑代码** 页面，点击 **部署 (Deploy)**（部分界面在变量页直接显示「保存并部署 / Save and deploy」，效果相同）。确认最新部署状态为 **成功 (Success)**。
6. 验收：回到「设置 → 变量和机密」，两条记录都只显示名称（值不可见、只能重新输入替换）即为正确；如果能在页面上直接看到明文，说明类型选错了，请删除后重新添加为「机密」。

> 之后每次改 Secret 的值，都要保存并**重新部署 Worker**，否则旧部署读不到新值，页面会表现为 401 或 500。  
> 密钥只存在于 Cloudflare Secret 中，不会出现在 `worker.js`、`index.html`、Pages 构建设置或 git 仓库里。

---

## 3. 第三步：在 Pages 项目添加 Service Binding（变量名 `CHAT_WORKER`）

1. 控制台左侧 **计算 (Workers) / Workers 和 Pages** → 顶部切到 **Pages** 标签页 → 点击部署了 `www.pinkoc.top` 的项目名称。
2. 顶部 **设置 (Settings)** → 找到 **绑定 (Bindings)**。
3. 点击 **添加 (Add)** → 类型选择 **服务 (Service)**（有的界面写作「Workers 服务 / Service binding」）。
4. 填写：
   - **变量名称 (Variable name)**：`CHAT_WORKER`（⚠️ 必须全大写、一字不差；Function 代码里写的是 `env.CHAT_WORKER`）
   - **服务 (Service)**：在下拉框中选择 `piil-api-proxy`
   - **环境 (Environment)**：选择 **生产 (Production)**；如果你的控制台同时有「预览 (Preview)」，建议也配置一份相同的绑定
5. 点击 **保存 (Save)**。
6. **重新部署 Pages 才会让这个绑定生效**：
   - Pages 项目 → 顶部 **部署 (Deployments)** → 找到最新一次生产部署 → 右侧 **…** → **重试部署 (Retry deployment)**；
   - 或者直接完成下一步（推送新的 git 提交 / 运行 wrangler 发布）触发一次全新部署。
   - 等待最新部署状态变为 **成功 (Success)**。

> 绑定名写成 `CHATWORKER`、`chat_worker` 等，或绑定后没有重新部署，都会导致接口 500，典型报错：`Cannot read properties of undefined (reading 'fetch')`。

---

## 4. 第四步：放置 Function 与新版 `index.html`，并重新部署 Pages

### 4.1 放 Pages Function

文件位置：**Pages 项目根目录**下的 `functions/api/chat/completions.js`（不是构建输出目录，例如不是 `dist/` 或 `public/`）。

- **方式 A：Git 自动部署（推荐，如果你的 Pages 项目连着 GitHub 仓库）**
  1. 在连到 Cloudflare Pages 的那个仓库根目录创建 `functions/api/chat/completions.js`，内容为交付的 `functions/api/chat/completions.js`（完整内容只有几行，见下）。
     - 如果连接 Pages 的仓库就是这个 `Piil` 仓库：它已经放在 `functions/api/chat/completions.js`，直接提交并 `git push` 到生产分支（通常是 `main`）。
  2. 推送后 Cloudflare Pages 会自动开始构建；到 **部署 (Deployments)** 等待最新部署从「构建中 / Building」变成「成功 / Success」，点进去可以看到 Functions 已上传的日志。
- **方式 B：Wrangler 命令行发布（控制台拖拽上传不支持 Functions，必须用这种方式或方式 A）**  
  在包含 `functions/` 的 Pages 项目根目录执行（首次会打开浏览器登录授权 Cloudflare）：
  ```bash
  npx wrangler pages deploy <静态文件输出目录> --project-name <你的Pages项目名>
  # 例：静态文件在 public 目录、项目名 pinkoc
  # npx wrangler pages deploy public --project-name pinkoc
  ```
  Wrangler 会自动打包当前项目根目录下的 `functions/`。
- ⚠️ 仅通过 Cloudflare 控制台「上传资产 / Upload assets」拖拽文件**不会部署 Functions**；如果用控制台拖拽，请改用方式 A 或 B 来让 Function 生效。

`functions/api/chat/completions.js` 完整内容：

```js
export async function onRequest(context) {
  const { request, env } = context;
  return env.CHAT_WORKER.fetch(request);
}
```

### 4.2 上传新版 `index.html`

把本次修改后的 `index.html` 放到静态目录的 `Piil/index.html`（对应 `https://www.pinkoc.top/Piil/index.html`）。同时确认 `Piil/` 目录下仍有：

- `agent-mode.css`
- `agent-mode.js`
- `api-service.html`

（缺少 `agent-mode.css` / `agent-mode.js` 时聊天页能用，但 Agent 模式不可用。）

改完静态文件同样需要等 Pages 部署成功。

### 4.3 等待部署完成

Pages 项目 → **部署 (Deployments)** → 最新部署显示 **成功 (Success)** 再继续验证。如果看到构建失败，点进此次部署查看构建日志。

---

## 5. 第五步：验证（按顺序做，先不花 token，再真实调用）

### 5.1 验证 Function + 绑定 + Worker 已打通（不消耗模型额度）

在本地终端（cmd / PowerShell / Git Bash 均可）执行：

```bash
curl -i -H "Origin: https://www.pinkoc.top" https://www.pinkoc.top/api/chat/completions
```

**预期**：`HTTP/1.1 405`，JSON 为 `{"error":{"message":"仅支持 POST 请求"}}`。

| 结果               | 说明                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| 405 + JSON       | Function、Service Binding、Worker 全部打通 ✅                                                              |
| 200 + HTML（站点首页） | Function 没部署成功 / 文件路径不对 / Pages 还没部署好（静态站点把 404 fallback 成首页）                                       |
| 500              | Pages 的 Service Binding 变量名不是 `CHAT_WORKER`、服务选错，或绑定后没重新部署 Pages                                    |
| 403              | 请求没到 Worker，或 Worker 的 `ALLOWED_ORIGINS` 不含 `https://www.pinkoc.top`（检查 `worker.js` 顶部并重新部署 Worker） |

### 5.2 验证非官方来源被拒绝

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://evil.example" -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4.1-Flash","messages":[{"role":"user","content":"hi"}],"stream":false}'
```

**预期**：`HTTP/1.1 403`，`{"error":{"message":"403 Forbidden：来源域名不在允许列表中"}}`。

### 5.3 验证真实调用（消耗少量 token）

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://www.pinkoc.top" -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4.1-Flash","messages":[{"role":"user","content":"只回复：ok"}],"stream":false}'
```

**预期**：`HTTP/1.1 200`，返回 JSON 内包含 `choices[0].message.content`（例如 `ok`）。
> `model` 必须填 AMD 开发者平台 Token Factory 的模型 ID（`GET https://developer.amd.com.cn/radeon/api/v1/models`，带 `Authorization: Bearer rc-...` 可查实时列表）。当前前端「DeepSeek V4.1-Flash 1214」发送的是模型 ID `DeepSeek-V4.1-Flash`（卡片标题 `DeepSeek-V4.1-Flash-1214`，该别名也可用；`DeepSeek-V4-Flash` 同理）。

再测 Piil 模型：

```bash
curl -i -X POST https://www.pinkoc.top/api/chat/completions \
  -H "Origin: https://www.pinkoc.top" -H "Content-Type: application/json" \
  -d '{"model":"piil-1.0-flash","messages":[{"role":"user","content":"只回复：ok"}],"stream":false}'
```

**预期**：`HTTP/1.1 200` + `choices[0].message.content`。若失败，按第 6 节排查。

### 5.4 浏览器实测（最终验收）

1. 打开 `https://www.pinkoc.top/Piil/index.html`（会被 308 跳到 `/Piil/` 也可以）；按 `Ctrl+F5` 强制刷新（或用无痕窗口），避免旧页面缓存。
2. 按 `F12` 打开开发者工具 → 切到 **网络 (Network)** 面板（勾选「保留日志 / Preserve log」）。
3. 模型菜单选择 **DeepSeek V4.1-Flash 1214**，输入“你好”并回车发送。
4. 应看到：
   - 助手气泡先显示「正在思考... 0s / 1s…」，随后显示真实回复（不再是假等待后随机报错）；
   - Network 里出现 `POST https://www.pinkoc.top/api/chat/completions`，状态码 **200**；
   - 请求负载：`model: "DeepSeek-V4.1-Flash"`、`stream: false`、`messages` 包含一条 system（中文系统提示词）和一条 user；
   - 响应：`choices[0].message.content` 是真实回复文本。
5. 切到 **Piil 1.0 Flash** 发送：同样请求 `/api/chat/completions`，请求负载 `model: "piil-1.0-flash"`，状态 200。
6. 切到 **Piil 1.0** 发送：请求负载 `model: "piil-1.0"`，状态 200。
7. 生成中点击发送键（变为停止键）：气泡变「已停止思考」，Network 中该请求显示已取消（canceled），可以继续发下一条。
8. 切到任意 `Pollinations *` 模型：保持原来的「正在排队...」逻辑，不经 Worker。
9. （可选）在 Cloudflare 控制台 → Workers → `piil-api-proxy` → **日志 (Logs)** / 实时日志（Real-time logs）可以看到每次调用；排错时也可以在这里看异常。

---


## 6. 常见错误排查表

| 状态 / 现象                                                                        | 常见原因                                                                                                                                                                                        | 怎么修复                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **403**                                                                        | 请求的 `Origin` 不在 `worker.js` 顶部 `ALLOWED_ORIGINS` 白名单里：常见于用 Pages 预览域名 `*.pages.dev`、本地端口不是 8788、或者用 `file://` 直接打开页面（Origin 是 `null`）；也可能是页面直接请求了 Worker 的公网地址而不是同源 `/api/chat/completions` | 把完整来源（如 `https://xxx.pages.dev`）加入 `worker.js` 的 `ALLOWED_ORIGINS` → 编辑代码 → **重新部署 Worker**；用 `https://www.pinkoc.top/Piil/index.html` 或本地 `http://localhost:8788` 测试；不要用 `file://`                     |
| **401**                                                                        | Worker 转发到上游后鉴权失败：`PIIL_API_KEY` / `AMD_API_KEY` 填错、过期、填反（Piil 模型用了 AMD Key，或反之）、平台撤销了 Key                                                                                        | Worker → 设置 → 变量和机密，重新填写对应的 **机密 (Secret)** → 保存 → **重新部署 Worker**。先分别用 `model: "DeepSeek-V4.1-Flash"` 与 `model: "piil-1.0-flash"` 的 curl（带 `Origin: https://www.pinkoc.top`）确认是哪一个 Key 的问题；到 Piil / AMD Radeon Cloud 平台核对 Key 状态与额度 |
| **404**（返回站点首页 HTML 或 404）                                                     | Function 路径或访问 URL 不对，或 Pages 尚未部署完成：文件必须是 `<Pages 项目根>/functions/api/chat/completions.js`，URL 必须是 `https://www.pinkoc.top/api/chat/completions`                                            | 核对文件路径（不要放到构建输出目录里、不要叫错文件名/大小写）；提交并等 **部署 (Deployments)** 最新一次变为「成功」后再试。另外 Pages 绑定的变量名必须是 `CHAT_WORKER`（绑定名写错通常表现为 **500**，见下行）                                                                        |
| **500** — 页面/JSON 提示「Worker 未配置 PIIL_API_KEY 机密变量」或「…AMD_API_KEY…」        | Worker 的 Secret 没添加、变量名拼错（区分大小写）、或类型选成了「纯文本 (Plaintext)」                                                                                                                                    | 回到 Worker → 设置 → 变量和机密，重新添加/修正为 **机密 (Secret)** → 保存 → **重新部署 Worker**                                                                                                                                  |
| **500** — `Cannot read properties of undefined (reading 'fetch')` / Error 1101 | Pages Function 里 `env.CHAT_WORKER` 不存在：Service Binding 变量名称不是 `CHAT_WORKER`、选错服务、只配了 Preview 没配 Production，或绑定后没有重新部署 Pages                                                                 | Pages 项目 → 设置 → 绑定：确认变量名为 `CHAT_WORKER`、服务为 `piil-api-proxy`、环境包含生产 → 保存后重新部署 Pages                                                                                                                     |
| **502** — 模型服务响应超时 / 无法连接模型服务 / 模型服务异常（上游 HTTP xxx）/ 数据无法解析 / 内容为空             | Worker 已收到请求，但上游调用失败：上游服务故障或超时（Worker 上游超时 50 秒）、模型 ID 在平台上不存在或未发布（AMD 平台返回 400/404 时 Worker 统一按 502 返回）、账户额度不足、上游返回 5xx 或非 JSON                                                                                                           | 打开 Worker 的 **日志 (Logs)** 看上游状态；用 curl（带官方 Origin）分别测试 `DeepSeek-V4.1-Flash` / `piil-1.0-flash` 定位；用 `GET https://developer.amd.com.cn/radeon/api/v1/models`（`Authorization: Bearer rc-...`）核对模型 ID 是否已发布；确认上游服务状态与额度后稍后重试                                                                                       |
| **CORS 错误**（控制台红字 / 请求被浏览器拦）                                                   | 页面不是从白名单 Origin 访问，或直接跨站请求 Worker                                                                                                                                                           | 使用 `https://www.pinkoc.top/Piil/index.html` 同源访问；若必须用其它域名，把它加进 `ALLOWED_ORIGINS` 并重新部署 Worker。同源 `/api/chat/completions` 正常不会触发 CORS 预检                                                                 |
| 页面一直「正在思考…」到 60 秒后随机报错                                                         | 请求长时间无响应/被中断：Worker 未部署、Pages Function 未生效、绑定错误、上游慢                                                                                                                                         | 看 F12 → Network 里 `/api/chat/completions` 的状态码（404/500/502/无响应）并按上表处理；前端 60 秒超时会中止请求                                                                                                                    |
| 页面还是旧界面 / Network 里没有 `/api/chat/completions`                                  | 新版 `index.html` 没部署到 `/Piil/index.html`，或浏览器/Cloudflare 缓存了旧页面                                                                                                                              | 确认上传到 `Piil/index.html`；`Ctrl+F5` 强刷或无痕打开；必要时 Cloudflare → 站点 → 缓存 (Caching) → 配置 (Configuration) → 清除所有内容 (Purge Everything) 再试                                                                        |
| 选 Pollinations 正常、选 Piil/DeepSeek 失败                                           | Worker / Function / Secret 未就绪（Pollinations 不经过 Worker）                                                                                                                                     | 按 5.1 → 5.3 的顺序先用 curl 排查 Worker 链路                                                                                                                                                                     |

---

## 7. 安全提醒（务必逐条遵守）

- **Secret 必须用「机密 (Secret)」类型**，不要用纯文本（Plaintext），更不要把 Key 写进 `worker.js`、`index.html`、`wrangler.toml`、README 或截图里。
- **不要在前端代码或 Pages 构建变量里放 Key**；前端只请求同源 `/api/chat/completions`，Key 只在 Worker Secret 中被读取并注入到上游请求头。
- **任何修改都要重新部署才会生效**：
  - 改 `worker.js`、`ALLOWED_ORIGINS`、Secret → 必须到 Worker 点击 **部署 (Deploy)**；
  - 改 `functions/api/chat/completions.js`、`index.html`、Service Binding → 必须让 Pages 产生一次新的成功部署。
- **怀疑 Key 泄漏时立即轮换**：到 Piil / AMD Radeon Cloud 控制台作废旧 Key → 创建新 Key → 更新 Worker 的 Secret（`PIIL_API_KEY` / `AMD_API_KEY`）→ 保存并**重新部署 Worker**。
- 不要把 Worker 的 `workers.dev` 地址发到公开页面或前端代码里（本方案通过 Service Binding 内部调用，浏览器永远不会看到 Worker 地址）；建议在 Worker 设置里关闭 `workers.dev` 路由，或加 Cloudflare Access / WAF 速率限制。
- Origin 白名单只能防止其它网站直接在浏览器里调用该接口，不能替代用户认证；如接口被刷，建议在 Cloudflare 控制台为 `/api/chat/completions` 增加 Rate Limiting / WAF 规则，并定期检查用量与账单。
- 如非必要，不要在本地/调试环境长期保留 `http://localhost:8788` 白名单；调试结束后从 `ALLOWED_ORIGINS` 删掉并重新部署 Worker。

---

## 8. 逐项打勾操作清单

- [ ] 创建 Worker `piil-api-proxy`，粘贴 `worker.js` 全部内容并点击 **部署 (Deploy)** 成功
- [ ] Worker 变量和机密：添加 **机密 (Secret)** `PIIL_API_KEY`（值 = Piil 平台 Key）
- [ ] Worker 变量和机密：添加 **机密 (Secret)** `AMD_API_KEY`（值 = AMD Radeon Cloud Token Factory 的 `rc-...` API Key）
- [ ] 保存 Secret 后 **重新部署 Worker**，确认最新部署「成功」
- [ ] 确认 `worker.js` 顶部 `ALLOWED_ORIGINS` 包含 `https://www.pinkoc.top`、`https://pinkoc.top`（以及你的预览域名/调试地址，如有）
- [ ] （可选）关闭 Worker 的 `workers.dev` 公网路由
- [ ] Pages 项目 → 设置 → 绑定：添加 **服务 (Service)** 绑定，变量名 `CHAT_WORKER`，服务 `piil-api-proxy`，保存
- [ ] `functions/api/chat/completions.js` 已放到 Pages 项目根目录（git push 或 wrangler 发布）
- [ ] 新版 `index.html` 已上传到站点 `Piil/index.html`（与 `agent-mode.js`、`agent-mode.css`、`api-service.html` 同目录）
- [ ] 重新部署 Pages，等待最新部署状态为「成功 (Success)」
- [ ] `curl -H "Origin: https://www.pinkoc.top" https://www.pinkoc.top/api/chat/completions` 返回 405 JSON
- [ ] 非官方 Origin 的 POST 返回 403
- [ ] 官方 Origin 的 POST `DeepSeek-V4.1-Flash` 返回 200 且有 `choices[0].message.content`
- [ ] 官方 Origin 的 POST `piil-1.0-flash` 返回 200 且有 `choices[0].message.content`
- [ ] 浏览器实测：选 DeepSeek V4.1-Flash 1214 发送，Network 中 `POST /api/chat/completions` 为 200 且页面显示真实回复
- [ ] 实测 Piil 1.0 Flash / Piil 1.0 也走 `/api/chat/completions` 且返回 200
- [ ] 实测停止按钮可中断生成并显示「已停止思考」
- [ ] 已了解：任何 Secret / 代码 / 绑定 / 页面改动后都必须重新部署；Key 泄漏立即轮换
