'use strict';

/**
 * Piil 更新检查核心逻辑（不依赖 Electron，可被 Node 直接单元测试）
 * - 语义化版本比较（忽略 v 前缀与 -beta 之类的预发布后缀）
 * - 更新信息校验与平台下载链接选择
 * - 5 秒超时的 JSON 请求，禁用缓存（时间戳 + no-cache 请求头）
 */

const http = require('node:http');
const https = require('node:https');

const APP_NAME = 'Piil';
const APP_VERSION = '1.4.3';
const OFFICIAL_SITE = 'https://www.pinkoc.top';
const DEFAULT_UPDATE_URL = 'https://www.pinkoc.top/Piil/checkupdate.json';
const UPDATE_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;

function parseVersion(version) {
  if (typeof version !== 'string' && typeof version !== 'number') return null;
  const match = String(version).trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);
  if (!match) return null;
  return [Number(match[1] || 0), Number(match[2] || 0), Number(match[3] || 0)];
}

/**
 * 比较两个版本号。
 * @returns {number} 1: a > b；-1: a < b；0: 相等或任一方无法解析
 */
function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

function isNewerVersion(remoteVersion, currentVersion = APP_VERSION) {
  return compareVersions(remoteVersion, currentVersion) > 0;
}

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const protocol = new URL(value.trim()).protocol;
    return protocol === 'https:' || protocol === 'http:';
  } catch (err) {
    return false;
  }
}

/** 按平台读取下载链接：Windows → download_url_windows，Android → download_url_android */
function pickDownloadUrl(payload, platform) {
  const raw = platform === 'android'
    ? payload && payload.download_url_android
    : payload && payload.download_url_windows;
  return isHttpUrl(raw) ? raw.trim() : '';
}

/**
 * 校验远程 JSON 并与当前版本比较。
 * 远程版本不高于当前版本、或字段非法时返回 null（不弹更新窗口）。
 */
function normalizeUpdateInfo(payload, currentVersion = APP_VERSION, platform = process.platform) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (typeof payload.version !== 'string' || !parseVersion(payload.version)) return null;
  if (!isNewerVersion(payload.version, currentVersion)) return null;

  const version = payload.version.trim();
  const picked = pickDownloadUrl(payload, platform === 'android' ? 'android' : 'windows');
  return {
    version,
    versionName: typeof payload.version_name === 'string' && payload.version_name.trim()
      ? payload.version_name.trim()
      : `${APP_NAME} ${version}`,
    changelog: typeof payload.changelog === 'string' ? payload.changelog.trim() : '',
    downloadUrl: picked || OFFICIAL_SITE,
    downloadUrlFromManifest: Boolean(picked),
    forceUpdate: payload.force_update === true,
    currentVersion: String(currentVersion),
  };
}

/** 追加时间戳参数，避免命中任何一层缓存 */
function buildNoCacheUrl(url) {
  const target = new URL(url);
  target.searchParams.set('_t', String(Date.now()));
  return target.toString();
}

/**
 * GET 请求 JSON：总超时 timeoutMs（覆盖重定向）、禁用缓存、跟随最多 MAX_REDIRECTS 次重定向。
 * 任何网络错误 / 超时 / 非 2xx / JSON 解析失败都会 reject，由调用方静默跳过。
 */
function fetchJsonWithTimeout(url, timeoutMs = UPDATE_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let activeRequest = null;
    let timer = null;

    const finish = (isError, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (isError) reject(value);
      else resolve(value);
    };

    timer = setTimeout(() => {
      finish(true, new Error(`请求超时（${timeoutMs}ms）`));
      if (activeRequest) {
        try { activeRequest.destroy(); } catch (err) { /* ignore */ }
      }
    }, timeoutMs);

    const requestOnce = (targetUrl, redirectsLeft) => {
      if (settled) return;
      let target;
      try {
        target = new URL(targetUrl);
      } catch (err) {
        finish(true, new Error('更新地址无效'));
        return;
      }
      if (target.protocol !== 'https:' && target.protocol !== 'http:') {
        finish(true, new Error(`不支持的协议：${target.protocol}`));
        return;
      }

      const client = target.protocol === 'https:' ? https : http;
      let request;
      try {
        request = client.request(target, {
          method: 'GET',
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'Cache-Control': 'no-cache, no-store, max-age=0',
            'Pragma': 'no-cache',
            'User-Agent': `${APP_NAME}/${APP_VERSION} (Windows Desktop)`,
          },
        }, (response) => {
          const status = response.statusCode || 0;

          if ([301, 302, 303, 307, 308].includes(status)) {
            const location = response.headers.location;
            response.resume();
            if (!location) {
              finish(true, new Error(`重定向缺少 Location（HTTP ${status}）`));
              return;
            }
            if (redirectsLeft <= 0) {
              finish(true, new Error('重定向次数过多'));
              return;
            }
            let nextUrl;
            try {
              nextUrl = new URL(location, target).toString();
            } catch (err) {
              finish(true, new Error('重定向地址无效'));
              return;
            }
            requestOnce(nextUrl, redirectsLeft - 1);
            return;
          }

          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('error', (err) => finish(true, err));
          response.on('aborted', () => finish(true, new Error('响应被中断')));
          response.on('end', () => {
            if (settled) return;
            if (status < 200 || status >= 300) {
              finish(true, new Error(`HTTP ${status}`));
              return;
            }
            const body = Buffer.concat(chunks).toString('utf8');
            let data;
            try {
              data = JSON.parse(body);
            } catch (err) {
              finish(true, new Error('JSON 解析失败'));
              return;
            }
            finish(false, data);
          });
        });
      } catch (err) {
        finish(true, err);
        return;
      }

      activeRequest = request;
      request.on('error', (err) => finish(true, err));
      request.end();
    };

    let initialUrl;
    try {
      initialUrl = buildNoCacheUrl(url);
    } catch (err) {
      finish(true, new Error('更新地址无效'));
      return;
    }
    requestOnce(initialUrl, MAX_REDIRECTS);
  });
}

module.exports = {
  APP_NAME,
  APP_VERSION,
  OFFICIAL_SITE,
  DEFAULT_UPDATE_URL,
  UPDATE_TIMEOUT_MS,
  MAX_REDIRECTS,
  parseVersion,
  compareVersions,
  isNewerVersion,
  isHttpUrl,
  pickDownloadUrl,
  normalizeUpdateInfo,
  buildNoCacheUrl,
  fetchJsonWithTimeout,
};
