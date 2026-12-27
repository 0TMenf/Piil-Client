'use strict';

/**
 * update-core.js 的单元测试（不依赖 Electron）：
 *   npm test
 * 覆盖：语义化版本比较、更新信息校验、平台下载链接选择、5 秒超时、
 *      禁用缓存（时间戳 + 请求头）、JSON 解析失败、HTTP 错误、重定向。
 * 当前客户端版本 APP_VERSION = 1.4.3，示例远程版本使用 1.5.0。
 */

const assert = require('node:assert/strict');
const http = require('node:http');
const core = require('../update-core');

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err });
    console.error(`  ✗ ${name}\n    ${err && err.message ? err.message : err}`);
  }
}

const samplePayload = {
  version_name: 'Piil 1.5.0',
  version: '1.5.0',
  changelog: '1. Agent 模式工具调用优化\n2. 修复若干问题',
  download_url_windows: 'https://www.pinkoc.top/Piil/download/Piil-1.5.0-win-x64-setup.exe',
  download_url_android: 'https://www.pinkoc.top/Piil/download/Piil-1.5.0-android.apk',
  force_update: false,
};

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

(async () => {
  console.log('\n[1] 语义化版本比较');
  await test('当前版本常量为 1.4.3', () => {
    assert.equal(core.APP_VERSION, '1.4.3');
    assert.equal(core.APP_NAME, 'Piil');
  });
  await test('远程 1.5.0 > 当前 1.4.0', () => {
    assert.equal(core.compareVersions('1.5.0', '1.4.0'), 1);
    assert.equal(core.isNewerVersion('1.5.0', '1.4.0'), true);
  });
  await test('远程 1.4.0 == 当前 1.4.0（不更新）', () => {
    assert.equal(core.compareVersions('1.4.0', '1.4.0'), 0);
    assert.equal(core.isNewerVersion('1.4.0', '1.4.0'), false);
  });
  await test('远程 1.4.0 < 当前 1.4.3（不更新）', () => {
    assert.equal(core.compareVersions('1.4.0', '1.4.3'), -1);
    assert.equal(core.isNewerVersion('1.4.0', '1.4.3'), false);
  });
  await test('按数值比较而非字符串（1.10.0 > 1.9.0）', () => {
    assert.equal(core.compareVersions('1.10.0', '1.9.0'), 1);
    assert.equal(core.compareVersions('1.0.10', '1.0.9'), 1);
    assert.equal(core.compareVersions('2.0', '1.9.9'), 1);
  });
  await test('兼容 v 前缀与预发布后缀', () => {
    assert.equal(core.compareVersions('v1.5.0', '1.4.0'), 1);
    assert.equal(core.compareVersions('1.5.0-beta.1', '1.4.9'), 1);
  });
  await test('非法版本不视为更新', () => {
    assert.equal(core.compareVersions('abc', '1.4.0'), 0);
    assert.equal(core.isNewerVersion('abc', '1.4.0'), false);
    assert.equal(core.isNewerVersion('', '1.4.0'), false);
    assert.equal(core.isNewerVersion(null, '1.4.0'), false);
  });

  console.log('\n[2] 更新信息校验与平台链接');
  await test('远程版本更高：生成更新信息', () => {
    const info = core.normalizeUpdateInfo(samplePayload, '1.4.0', 'windows');
    assert.ok(info);
    assert.equal(info.version, '1.5.0');
    assert.equal(info.versionName, 'Piil 1.5.0');
    assert.equal(info.forceUpdate, false);
    assert.equal(info.currentVersion, '1.4.0');
    assert.equal(info.downloadUrl, samplePayload.download_url_windows);
    assert.equal(info.downloadUrlFromManifest, true);
  });
  await test('Windows / Android 各取各的下载链接', () => {
    assert.equal(core.normalizeUpdateInfo(samplePayload, '1.4.0', 'windows').downloadUrl, samplePayload.download_url_windows);
    assert.equal(core.normalizeUpdateInfo(samplePayload, '1.4.0', 'android').downloadUrl, samplePayload.download_url_android);
  });
  await test('远程版本不高于当前版本返回 null', () => {
    assert.equal(core.normalizeUpdateInfo({ ...samplePayload, version: '1.4.0' }, '1.4.0', 'windows'), null);
    assert.equal(core.normalizeUpdateInfo({ ...samplePayload, version: '1.3.9' }, '1.4.0', 'windows'), null);
  });
  await test('缺少 version / 非法 JSON 结构返回 null', () => {
    assert.equal(core.normalizeUpdateInfo({}, '1.4.0', 'windows'), null);
    assert.equal(core.normalizeUpdateInfo(null, '1.4.0', 'windows'), null);
    assert.equal(core.normalizeUpdateInfo('text', '1.4.0', 'windows'), null);
    assert.equal(core.normalizeUpdateInfo({ version: 'not-a-version' }, '1.4.0', 'windows'), null);
  });
  await test('force_update 只有严格 true 才强制', () => {
    assert.equal(core.normalizeUpdateInfo({ ...samplePayload, force_update: true }, '1.4.0', 'windows').forceUpdate, true);
    assert.equal(core.normalizeUpdateInfo({ ...samplePayload, force_update: 'true' }, '1.4.0', 'windows').forceUpdate, false);
    assert.equal(core.normalizeUpdateInfo({ ...samplePayload, force_update: false }, '1.4.0', 'windows').forceUpdate, false);
  });
  await test('平台链接缺失或非法时回退官网', () => {
    const info = core.normalizeUpdateInfo({ ...samplePayload, download_url_windows: '', download_url_android: 'javascript:alert(1)' }, '1.4.0', 'android');
    assert.equal(info.downloadUrl, core.OFFICIAL_SITE);
    assert.equal(info.downloadUrlFromManifest, false);
  });
  await test('version_name 缺失时使用默认命名', () => {
    const info = core.normalizeUpdateInfo({ ...samplePayload, version_name: '' }, '1.4.0', 'windows');
    assert.equal(info.versionName, 'Piil 1.5.0');
  });
  await test('buildNoCacheUrl 追加时间戳参数', () => {
    const url = new URL(core.buildNoCacheUrl('https://www.pinkoc.top/Piil/checkupdate.json'));
    assert.ok(url.searchParams.get('_t'));
    assert.equal(url.pathname, '/Piil/checkupdate.json');
  });

  console.log('\n[3] 网络请求');

  let lastRequest = null;
  const { server, port } = await startServer((req, res) => {
    lastRequest = { url: req.url, headers: req.headers };
    if (req.url.startsWith('/redirected')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...samplePayload, version: '1.6.0' }));
      return;
    }
    if (req.url.startsWith('/redirect')) {
      res.writeHead(302, { Location: '/redirected' });
      res.end();
      return;
    }
    if (req.url.startsWith('/ok')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(samplePayload));
      return;
    }
    if (req.url.startsWith('/html')) {
      // 模拟当前线上未部署文件时返回 200 HTML 首页的情况
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><body>Pinkoc</body></html>');
      return;
    }
    if (req.url.startsWith('/slow')) {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(samplePayload));
      }, 1500);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  });
  const base = `http://127.0.0.1:${port}`;

  await test('正常返回 JSON，并带时间戳与禁用缓存请求头', async () => {
    const data = await core.fetchJsonWithTimeout(`${base}/ok`, 5000);
    assert.equal(data.version, '1.5.0');
    assert.match(lastRequest.url, /^\/ok\?_t=\d+$/);
    assert.match(String(lastRequest.headers['cache-control']), /no-cache/);
    assert.match(String(lastRequest.headers['cache-control']), /no-store/);
    assert.equal(lastRequest.headers['pragma'], 'no-cache');
  });
  await test('超时：慢响应在超时后 reject', async () => {
    const started = Date.now();
    await assert.rejects(() => core.fetchJsonWithTimeout(`${base}/slow`, 200), /超时/);
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= 150 && elapsed < 1200, `超时耗时异常：${elapsed}ms`);
  });
  await test('返回 HTML 时按 JSON 解析失败处理', async () => {
    await assert.rejects(() => core.fetchJsonWithTimeout(`${base}/html`, 1000), /JSON 解析失败/);
  });
  await test('HTTP 404 时 reject', async () => {
    await assert.rejects(() => core.fetchJsonWithTimeout(`${base}/missing`, 1000), /HTTP 404/);
  });
  await test('跟随 302 重定向并在总超时内完成', async () => {
    const data = await core.fetchJsonWithTimeout(`${base}/redirect`, 2000);
    assert.equal(data.version, '1.6.0');
  });
  await test('连接失败时 reject（不阻塞启动）', async () => {
    await assert.rejects(() => core.fetchJsonWithTimeout('http://127.0.0.1:1/checkupdate.json', 1000));
  });
  await test('端到端：抓取 + 校验（远程 1.5.0 > 当前 1.4.3，强制更新）', async () => {
    const raw = await core.fetchJsonWithTimeout(`${base}/ok`, 5000);
    const info = core.normalizeUpdateInfo({ ...raw, force_update: true }, core.APP_VERSION, 'windows');
    assert.equal(core.APP_VERSION, '1.4.3');
    assert.equal(info.forceUpdate, true);
    assert.equal(info.downloadUrl, samplePayload.download_url_windows);
  });

  server.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? '全部通过' : '存在失败'}：${results.length - failed.length}/${results.length}`);
  process.exit(failed.length === 0 ? 0 : 1);
})();
