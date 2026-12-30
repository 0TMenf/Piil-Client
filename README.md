# Piil

由 Pinkoc 训练与开发的 AI 助手，提供 Windows、Android 与网页版。

- 官网：https://www.pinkoc.top/Piil/
- 在线聊天：https://www.pinkoc.top/Piil/chat.html
- API 服务：https://www.pinkoc.top/Piil/api-service.html

## 功能

- **对话模式**：Piil 1.0 Flash、Piil 1.0、DeepSeek V4.1-Flash 1214、Hy4.1 Flash、GLM-5.3-Flash、GLM-4.6V-Flash；**全模型支持图片与附件上传（单文件 ≤ 5MB）**、真正的服务端联网搜索与来源展示、推理程度 Off–Ultra、停止思考、深浅色主题、Markdown 代码块渲染与一键复制。
- **Agent 模式（仅客户端）**：声明式工具注册与 pre-execute / execute / post-execute 流水线、多步骤循环与停止回滚、联网搜索与网页读取、跨会话记忆、计算器、时间、审批（本次允许 / 始终允许 / 拒绝）、多套模型配置（Piil 官方与自定义服务商）、会话导出与运行中排队。
- **历史对话**：按「今天 / 昨天 / 7 天内 / 30 天内 / 更早」分组，支持新建、切换、重命名与删除，仅保存在本地浏览器存储。
- **自动更新**：启动时检查 `https://www.pinkoc.top/Piil/checkupdate.json`，支持非强制与强制更新、加载失败重试。
- **API 安全**：前端不存放任何 API Key；同源 `POST /api/search` 与 `POST /api/chat/completions` 经 Cloudflare Pages Function + Worker 转发，校验 Origin 白名单后注入服务端密钥（`AMD_API_KEY` / `BIGMODEL_API_KEY` / `PIIL_API_KEY`）。

## 下载（1.5.0）

| 平台 | 地址 | 说明 |
| --- | --- | --- |
| Windows x64 | https://github.com/0TMenf/Piil-Client/releases/download/v1.5.0/Piil-1.5.0-win-x64-setup.exe | Electron 33，未签名 |
| Android | https://www.pinkoc.top/Piil/download/Piil-1.5.0-android.apk | Kotlin + WebView，包名 `top.pinkoc.piil`，debug 签名 |
| 网页版 | https://www.pinkoc.top/Piil/chat.html | 打开即用，随站点更新 |

## 项目结构

```
index.html                        # 官网首页（读取 checkupdate.json）
chat.html                         # 聊天页（网页端对话模式；客户端另启用 Agent 模式）
chat-history.css / chat-history.js # 历史对话侧边栏
agent-mode.css / agent-mode.js    # Agent 模式（仅客户端加载）
api-service.html / official.html  # API 服务页 / 旧官网跳转页
worker.js                         # Cloudflare Worker piil-api-proxy
functions/api/chat/completions.js # Pages Function（Service Binding CHAT_WORKER）
checkupdate.json                  # 自动更新与官网下载数据源
scripts/build-site.js             # 组装 Pages 发布目录 dist-site/
desktop/                          # Windows Electron 客户端工程
android/                          # Android Kotlin 客户端工程
```

## 本地构建

```bash
# Windows 安装包（需要 Node.js）
cd desktop && npm install && npm run dist

# Android APK（需要 JDK 21 与 Android SDK 35）
cd android && ./gradlew assembleDebug
```

## 文档

- [Agent 架构与扩展](AGENT.md)
- [Cloudflare 完整部署教程](cloudflare-setup-guide.md)
- [Windows 客户端](desktop/README.md) · [Android 客户端](android/README.md)

## 协议

见 [LICENSE](LICENSE)。
