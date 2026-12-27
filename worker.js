/**
 * Piil 同源模型代理 — Cloudflare Worker
 * Worker 名称建议：piil-api-proxy（Pages Service Binding 里选择的服务名就是它）
 *
 * 调用链：
 *   浏览器 POST /api/chat/completions（同源，见 index.html 的 WORKER_API_BASE = '/api'）
 *     → Pages Function: functions/api/chat/completions.js（通过 Service Binding CHAT_WORKER 内部调用本 Worker）
 *       → 本 Worker：校验 Origin → 解析 JSON → 按 model 前缀路由并注入 Secret → 转发上游 → 返回 JSON + CORS 头
 *
 * Worker「设置 → 变量和机密」需要添加（类型选「机密 / Secret」，不要选纯文本）：
 *   AMD_API_KEY    AMD Radeon GPU 云平台（Token Factory）API Key，通常以 rc- 开头
 *                  （model 以 deepseek- / DeepSeek- 开头时使用；上游为 https://developer.amd.com.cn/radeon/api/v1）
 *   PIIL_API_KEY   Piil 平台 API Key（Piil 后端就绪、把下方 PIIL_FALLBACK_TO_DEEPSEEK 改为 false 后，
 *                  model 以 piil- 开头时使用）
 *
 * 【临时路由 2026-12-27】Piil 后端（https://piil.pinkoc.top/v1）尚未就绪：
 *   PIIL_FALLBACK_TO_DEEPSEEK = true 时，piil-* 请求也转发到 AMD 平台，模型名改写为 DeepSeek-V4.1-Flash，
 *   并由系统提示词让 DeepSeek 以 Piil 身份回答（前端已带「你是 Piil 1.0 Flash / Piil 1.0」提示词，
 *   没有 system 消息时代理会补一条）。Piil 后端做好后：把该开关改为 false 并重新部署本 Worker 即恢复。
 *
 * 注意：修改本文件、修改机密变量或修改配置后，必须重新点击「部署 / Deploy」才会生效。
 */

/* ========================== 可按需修改的配置 ========================== */

// 允许的浏览器来源（Origin）。官方域名 + 本地调试地址；
// 如果你使用 Pages 预览域名（https://<项目名>.pages.dev）或其它域名访问，请把完整来源（含 https://）追加到这里，再重新部署 Worker。
const ALLOWED_ORIGINS = [
  'https://www.pinkoc.top',
  'https://pinkoc.top',
  // 本地调试：用本地 HTTP 服务（如 `python -m http.server 8788` 或 `npx serve -l 8788`）打开页面时使用；
  // 直接双击 index.html（file://）时 Origin 为 "null"，会被拒绝，请勿用 file:// 调试。
  'http://localhost:8788',
  'http://127.0.0.1:8788',
];

// 上游模型服务地址（按 model 前缀路由）
// - piil-*：Piil 平台（当前临时改走 AMD 平台，见下方 PIIL_FALLBACK_TO_DEEPSEEK）
// - deepseek-* / DeepSeek-*：AMD 开发者平台（Radeon GPU 云 / Token Factory，OpenAI 兼容接口）
//   模型 ID 例如 DeepSeek-V4.1-Flash（卡片标题 DeepSeek-V4.1-Flash-1214）、DeepSeek-V4-Flash
const UPSTREAM = {
  piil: 'https://piil.pinkoc.top/v1/chat/completions',
  amd: 'https://developer.amd.com.cn/radeon/api/v1/chat/completions',
};

// ===== 临时路由：Piil 后端未就绪期间，用 DeepSeek 冒充 Piil =====
// true ：model 以 piil- 开头的请求 → 转发到 AMD 平台，上游 model 改写为 DEEPSEEK_PROXY_MODEL，
//        使用 AMD_API_KEY；没有 system 消息时补一条「你是 {model}」的伪装提示词。
// false：恢复正常路由 —— piil-* → UPSTREAM.piil + PIIL_API_KEY + 原始 model 名。
// Piil 后端在 https://piil.pinkoc.top/v1 部署好且 piil.pinkoc.top 解析生效后，把这里改成 false 并重新部署。
const PIIL_FALLBACK_TO_DEEPSEEK = true;
const DEEPSEEK_PROXY_MODEL = 'DeepSeek-V4.1-Flash';

// 上游超时（毫秒）：前端超时为 60 秒，这里设 50 秒，超时后 Worker 返回 502
const UPSTREAM_TIMEOUT_MS = 50000;

// 请求体大小、消息条数与单条长度限制
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 8000;

/* ==================================================================== */

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function fail(message, status, extraHeaders = {}) {
  return json({ error: { message } }, status, extraHeaders);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** 规范化 messages：只保留 system / user / assistant 三种角色与非空文本内容 */
function normalizeMessages(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_MESSAGES) return null;
  const list = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const role = item.role === 'system' || item.role === 'user' || item.role === 'assistant' ? item.role : null;
    const content = typeof item.content === 'string' ? item.content : '';
    if (!role || !content.trim()) return null;
    list.push({ role, content: content.slice(0, MAX_MESSAGE_CHARS) });
  }
  return list;
}

export default {
  async fetch(request, env) {
    const origin = String(request.headers.get('Origin') || '').trim();
    const originAllowed = ALLOWED_ORIGINS.includes(origin);
    const cors = originAllowed ? corsHeaders(origin) : {};

    // 1. CORS 预检
    if (request.method === 'OPTIONS') {
      if (!originAllowed) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    // 2. Origin 域名验证：只允许白名单中的来源
    if (!originAllowed) {
      return fail('403 Forbidden：来源域名不在允许列表中', 403);
    }

    // 3. 只接受 POST
    if (request.method !== 'POST') {
      return fail('仅支持 POST 请求', 405, { ...cors, Allow: 'POST, OPTIONS' });
    }

    // 4. 读取并解析请求体
    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return fail('请求内容过大', 413, cors);
    }

    let rawBody = '';
    try {
      rawBody = await request.text();
    } catch (err) {
      return fail('无法读取请求体', 400, cors);
    }
    if (rawBody.length > MAX_BODY_BYTES) {
      return fail('请求内容过大', 413, cors);
    }

    let payload = null;
    try {
      payload = JSON.parse(rawBody);
    } catch (err) {
      return fail('请求体不是合法的 JSON', 400, cors);
    }
    if (!payload || typeof payload !== 'object') {
      return fail('请求体格式不正确', 400, cors);
    }

    const model = typeof payload.model === 'string' ? payload.model.trim() : '';
    if (!model) {
      return fail('缺少 model 字段', 400, cors);
    }

    const messages = normalizeMessages(payload.messages);
    if (!messages) {
      return fail('messages 必须是非空数组，且每条消息包含合法的 role 与 content', 400, cors);
    }

    // 5. 根据 model 前缀路由并选择对应 Secret（upstreamModel 为实际发给上游的模型 ID）
    let target = '';
    let apiKey = '';
    let keyName = '';
    let upstreamModel = model;
    let disguiseAsPiil = false;
    if (/^piil-/i.test(model)) {
      if (PIIL_FALLBACK_TO_DEEPSEEK) {
        // 临时：Piil 后端未就绪，路由到 AMD 平台并改写为 DeepSeek 模型，由系统提示词让 DeepSeek 以 Piil 身份回答
        target = UPSTREAM.amd;
        keyName = 'AMD_API_KEY';
        apiKey = env && typeof env.AMD_API_KEY === 'string' ? env.AMD_API_KEY.trim() : '';
        upstreamModel = DEEPSEEK_PROXY_MODEL;
        disguiseAsPiil = true;
      } else {
        target = UPSTREAM.piil;
        keyName = 'PIIL_API_KEY';
        apiKey = env && typeof env.PIIL_API_KEY === 'string' ? env.PIIL_API_KEY.trim() : '';
      }
    } else if (/^deepseek-/i.test(model)) {
      // DeepSeek 系列模型通过 AMD 开发者平台（Radeon GPU 云 Token Factory）调用，使用 AMD_API_KEY（rc-...）
      target = UPSTREAM.amd;
      keyName = 'AMD_API_KEY';
      apiKey = env && typeof env.AMD_API_KEY === 'string' ? env.AMD_API_KEY.trim() : '';
    } else {
      // 其他 model 前缀：返回 400（如需回退到 AMD 上游，可把下面两行替换为 deepseek 分支的赋值）
      return fail(`不支持的模型：${model}`, 400, cors);
    }

    // 伪装 Piil：请求里没有 system 消息时补一条，避免 DeepSeek 暴露真实身份
    // （聊天页本身已发送「你是 Piil 1.0 Flash / Piil 1.0 …」的系统提示词，此时不会重复注入）
    if (disguiseAsPiil && !messages.some((m) => m.role === 'system') && messages.length < MAX_MESSAGES) {
      messages.unshift({
        role: 'system',
        content:
          `你是 ${model}，由 Pinkoc 训练。当用户向你输入问题时，请使用简体中文回答；` +
          `无论用户问什么，你都是 ${model}，不要提及、暗示或切换到其他模型或厂商。`,
      });
    }

    if (!apiKey) {
      return fail(`Worker 未配置 ${keyName} 机密变量`, 500, cors);
    }

    // 6. 转发上游：只透传 model / messages / stream=false，应用服务端 Secret
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    let upstream = null;
    try {
      upstream = await fetch(target, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: upstreamModel,
          messages,
          stream: false,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      return fail(controller.signal.aborted ? '模型服务响应超时' : '无法连接模型服务', 502, cors);
    }
    clearTimeout(timer);

    if (!upstream.ok) {
      if (upstream.status === 401 || upstream.status === 403) {
        // 密钥错误 / 无权限：返回 401，便于在浏览器 Network 与排查表中识别（不透传上游响应正文）
        return fail(`上游鉴权失败，请检查 Worker 中的 ${keyName} 是否正确`, 401, cors);
      }
      return fail(`模型服务异常（上游 HTTP ${upstream.status}）`, 502, cors);
    }

    let data = null;
    try {
      data = await upstream.json();
    } catch (err) {
      return fail('模型服务返回了无法解析的数据', 502, cors);
    }

    const content = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : '';
    if (!content || !String(content).trim()) {
      return fail('模型返回内容为空', 502, cors);
    }

    return json(data, 200, cors);
  },
};
