'use strict';

/**
 * url-policy.js 的单元测试（不依赖 Electron）：
 * 覆盖官方域名判定、API 服务页面判定、http/https 协议判定与常见伪造场景。
 */

const assert = require('node:assert/strict');
const policy = require('../url-policy');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err && err.message ? err.message : err}`);
  }
}

console.log('\n[1] 官方页面常量');
test('聊天页与 API 页统一使用官方域名地址', () => {
  assert.equal(policy.OFFICIAL_PAGE_URL, 'https://www.pinkoc.top/Piil/index.html');
  assert.equal(policy.API_PAGE_URL, 'https://www.pinkoc.top/Piil/api-service.html');
  assert.equal(policy.OFFICIAL_SITE, 'https://www.pinkoc.top');
});

console.log('\n[2] isOfficialUrl');
test('www 与裸域 https 均视为官方', () => {
  assert.equal(policy.isOfficialUrl('https://www.pinkoc.top/Piil/index.html'), true);
  assert.equal(policy.isOfficialUrl('https://pinkoc.top/Piil/index.html#chat'), true);
  assert.equal(policy.isOfficialUrl('https://www.pinkoc.top'), true);
});
test('http、其它域名、子域名、端口、欺骗形式均拒绝', () => {
  assert.equal(policy.isOfficialUrl('http://www.pinkoc.top/Piil/index.html'), false);
  assert.equal(policy.isOfficialUrl('https://example.com/Piil/index.html'), false);
  assert.equal(policy.isOfficialUrl('https://piil.pinkoc.top/v1'), false);
  assert.equal(policy.isOfficialUrl('https://www.pinkoc.top.evil.com/'), false);
  assert.equal(policy.isOfficialUrl('https://evil.com/www.pinkoc.top'), false);
  assert.equal(policy.isOfficialUrl('https://www.pinkoc.top@evil.com/'), false);
  assert.equal(policy.isOfficialUrl('https://www.pinkoc.top:8443/'), false);
  assert.equal(policy.isOfficialUrl('file:///C:/Piil/index.html'), false);
  assert.equal(policy.isOfficialUrl('javascript:alert(1)'), false);
  assert.equal(policy.isOfficialUrl(''), false);
  assert.equal(policy.isOfficialUrl(null), false);
});

console.log('\n[3] isApiPageUrl');
test('官方 API 服务页面识别', () => {
  assert.equal(policy.isApiPageUrl('https://www.pinkoc.top/Piil/api-service.html'), true);
  assert.equal(policy.isApiPageUrl('https://www.pinkoc.top/Piil/api-service.html?from=chat#top'), true);
  assert.equal(policy.isApiPageUrl('https://pinkoc.top/Piil/api-service'), true);
  assert.equal(policy.isApiPageUrl('https://www.pinkoc.top/Piil/api-service.html/'), true);
});
test('其它页面与外部地址不算 API 页面', () => {
  assert.equal(policy.isApiPageUrl('https://www.pinkoc.top/Piil/index.html'), false);
  assert.equal(policy.isApiPageUrl('https://www.pinkoc.top/Piil/api/chat'), false);
  assert.equal(policy.isApiPageUrl('https://example.com/Piil/api-service.html'), false);
  assert.equal(policy.isApiPageUrl('http://www.pinkoc.top/Piil/api-service.html'), false);
});

console.log('\n[4] isHttpUrl / parseHttpUrl');
test('仅 http/https 视为可交给系统浏览器', () => {
  assert.equal(policy.isHttpUrl('https://www.pinkoc.top'), true);
  assert.equal(policy.isHttpUrl('http://example.com/path'), true);
  assert.equal(policy.isHttpUrl('mailto:a@b.com'), false);
  assert.equal(policy.isHttpUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(policy.isHttpUrl('javascript:alert(1)'), false);
  assert.equal(policy.isHttpUrl('not a url'), false);
  assert.equal(policy.parseHttpUrl('https://example.com/x').hostname, 'example.com');
});

console.log(`\n${failed === 0 ? '全部通过' : '存在失败'}：${passed}/${passed + failed}`);
process.exit(failed === 0 ? 0 : 1);
