'use strict';

/**
 * Piil 客户端 URL 策略（纯函数，可被 Node 直接单元测试）
 * - 聊天页面（/Piil/chat.html）、API 服务页面统一从官方域名加载（https://www.pinkoc.top/Piil/...）；
 *   官网首页为 /Piil/（index.html），不在客户端主窗口加载
 * - 仅官方域名（www.pinkoc.top / pinkoc.top，https）允许在应用窗口内加载
 * - 其它 http/https 链接交给系统默认浏览器
 */

const OFFICIAL_SITE = 'https://www.pinkoc.top';
const OFFICIAL_ORIGINS = ['https://www.pinkoc.top', 'https://pinkoc.top'];
const OFFICIAL_PAGE_URL = 'https://www.pinkoc.top/Piil/chat.html';
const API_PAGE_URL = 'https://www.pinkoc.top/Piil/api-service.html';

/** 解析为 http/https URL；其它协议或非法字符串返回 null */
function parseHttpUrl(urlString) {
  try {
    const parsed = new URL(String(urlString || ''));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

function isHttpUrl(urlString) {
  return parseHttpUrl(urlString) !== null;
}

/** 是否官方域名（仅 https，含 www 与裸域） */
function isOfficialUrl(urlString) {
  const parsed = parseHttpUrl(urlString);
  if (!parsed) return false;
  return OFFICIAL_ORIGINS.indexOf(parsed.origin) !== -1;
}

/** 是否官方 API 服务页面（/Piil/api-service.html，主窗口中点击时改为应用内新窗口打开） */
function isApiPageUrl(urlString) {
  const parsed = parseHttpUrl(urlString);
  if (!parsed || OFFICIAL_ORIGINS.indexOf(parsed.origin) === -1) return false;
  const pathname = parsed.pathname.replace(/\/+$/, '');
  return pathname === '/Piil/api-service.html' || pathname === '/Piil/api-service';
}

module.exports = {
  OFFICIAL_SITE,
  OFFICIAL_ORIGINS,
  OFFICIAL_PAGE_URL,
  API_PAGE_URL,
  parseHttpUrl,
  isHttpUrl,
  isOfficialUrl,
  isApiPageUrl,
};
