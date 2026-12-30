#!/usr/bin/env node
'use strict';

/**
 * 组装 Cloudflare Pages 发布目录（默认 dist-site/），用于把 Piil 1.5.0 上传到
 * https://www.pinkoc.top/Piil/ 对应的 Pages 项目。
 *
 * 用法（在仓库根目录执行，无需安装任何依赖）：
 *   node scripts/build-site.js
 *   node scripts/build-site.js --out D:\some\dir
 *
 * 输出结构：
 *   dist-site/
 *   ├── Piil/
 *   │   ├── index.html            # 官网首页（WorkBuddy 风格，读取 checkupdate.json）
 *   │   ├── chat.html             # 聊天页（对话模式 + 历史对话；客户端另有 Agent 模式）
 *   │   ├── chat-history.css
 *   │   ├── chat-history.js
 *   │   ├── agent-mode.css
 *   │   ├── agent-mode.js
 *   │   ├── api-service.html
 *   │   ├── official.html         # 旧官网地址 /Piil/official 的跳转页（跳到 /Piil/）
 *   │   ├── checkupdate.json      # 客户端自动更新 / 官网下载区读取
 *   │   └── download/             # 能放进 Pages（≤ 25 MiB）的安装包自动复制到这里
 *   │       └── Piil-1.5.0-android.apk
 *   ├── _routes.json              # 只让 /api/chat/completions 进入 Pages Function
 *   └── _headers                 # checkupdate.json 不缓存、index.html / chat.html 每次校验
 *
 * 注意：dist-site/ 只有 Piil 子目录，不是完整站点。合并进已有站点时，
 *       把 dist-site/Piil 复制到站点根目录（与原有 index.html 同级），
 *       再把 _routes.json 放到站点输出根目录；不要覆盖主站原有文件。
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIR_NAME = 'Piil';
// Cloudflare Pages 单文件上限 25 MiB（https://developers.cloudflare.com/pages/platform/limits/）
const PAGES_FILE_LIMIT = 25 * 1024 * 1024;
// 源文件 → 站点 Piil/ 下的文件名
const SITE_FILES = [
  { src: 'index.html', dest: 'index.html' },
  { src: 'chat.html', dest: 'chat.html' },
  { src: 'chat-history.css', dest: 'chat-history.css' },
  { src: 'chat-history.js', dest: 'chat-history.js' },
  { src: 'agent-mode.css', dest: 'agent-mode.css' },
  { src: 'agent-mode.js', dest: 'agent-mode.js' },
  { src: 'api-service.html', dest: 'api-service.html' },
  { src: 'official.html', dest: 'official.html' },
  { src: 'checkupdate.json', dest: 'checkupdate.json' },
];

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node scripts/build-site.js [--out <输出目录>]');
  process.exit(0);
}
const outArgIndex = args.indexOf('--out');
const OUT_DIR = path.resolve(ROOT, outArgIndex !== -1 && args[outArgIndex + 1] ? args[outArgIndex + 1] : 'dist-site');

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MiB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KiB';
  return bytes + ' B';
}

function fail(message) {
  console.error('[build-site] 错误：' + message);
  process.exitCode = 1;
}

function fileBaseName(url, label) {
  try {
    const name = path.posix.basename(new URL(url).pathname);
    if (!name || name === '/' || name === '.') throw new Error('empty');
    return decodeURIComponent(name);
  } catch (err) {
    console.warn(`[build-site] 跳过 ${label}：下载链接不是合法 URL（${url}）`);
    return null;
  }
}

function main() {
  const missing = SITE_FILES.filter((file) => !fs.existsSync(path.join(ROOT, file.src)));
  if (missing.length > 0) {
    fail('缺少源文件：' + missing.map((file) => file.src).join('、'));
    return;
  }

  let update = null;
  try {
    update = JSON.parse(fs.readFileSync(path.join(ROOT, 'checkupdate.json'), 'utf8'));
  } catch (err) {
    fail('checkupdate.json 不是合法 JSON：' + err.message);
    return;
  }
  const required = ['version_name', 'version', 'changelog', 'download_url_windows', 'download_url_android'];
  const lack = required.filter((key) => typeof update[key] !== 'string' || !update[key].trim());
  if (lack.length > 0) {
    fail('checkupdate.json 缺少字段：' + lack.join('、'));
    return;
  }
  if (typeof update.force_update !== 'boolean') {
    fail('checkupdate.json 的 force_update 必须是布尔值 true / false');
    return;
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  const siteDir = path.join(OUT_DIR, SITE_DIR_NAME);
  const downloadDir = path.join(siteDir, 'download');
  fs.mkdirSync(downloadDir, { recursive: true });

  const entries = [];
  for (const file of SITE_FILES) {
    const src = path.join(ROOT, file.src);
    fs.copyFileSync(src, path.join(siteDir, file.dest));
    entries.push({ path: `${SITE_DIR_NAME}/${file.dest}`, size: fs.statSync(src).size });
  }

  // Pages Functions 只处理 /api/chat/completions 与 /api/search，其余请求保持静态资源 / 原有 _redirects 行为，不占 Workers 配额
  const routes = { version: 1, include: ['/api/chat/completions', '/api/search'], exclude: [] };
  fs.writeFileSync(path.join(OUT_DIR, '_routes.json'), JSON.stringify(routes, null, 2) + '\n');
  fs.writeFileSync(
    path.join(OUT_DIR, '_headers'),
    ['/Piil/checkupdate.json', '  Cache-Control: no-store', '', '/Piil/index.html', '  Cache-Control: no-cache', '', '/Piil/chat.html', '  Cache-Control: no-cache', ''].join('\n')
  );

  const downloads = [];
  const skipped = [];
  function copyInstaller(url, label, sourceDirs) {
    const name = fileBaseName(url, label);
    if (!name) return;
    const source = sourceDirs.map((dir) => path.join(ROOT, dir, name)).find((candidate) => fs.existsSync(candidate));
    if (!source) {
      skipped.push(`${label}：未找到 ${sourceDirs[0]}/${name}，未复制`);
      return;
    }
    const size = fs.statSync(source).size;
    if (size > PAGES_FILE_LIMIT) {
      skipped.push(
        `${label}：${name}（${formatSize(size)}）超过 Pages 单文件 25 MiB 上限，未复制。` +
          '请按 cloudflare-setup-guide.md 第 8 步用「R2 存储桶 + download-worker.js」或 GitHub Releases 托管'
      );
      return;
    }
    fs.copyFileSync(source, path.join(downloadDir, name));
    downloads.push({ name, size });
  }
  copyInstaller(update.download_url_android, 'Android', ['android/dist', 'android/app/build/outputs/apk/debug']);
  copyInstaller(update.download_url_windows, 'Windows', ['desktop/dist']);

  console.log('[build-site] 发布目录已生成：' + OUT_DIR);
  for (const entry of entries) console.log(`  ${entry.path}  (${formatSize(entry.size)})`);
  console.log('  _routes.json  (Pages Functions 仅 /api/chat/completions)');
  console.log('  _headers');
  for (const item of downloads) console.log(`  ${SITE_DIR_NAME}/download/${item.name}  (${formatSize(item.size)})`);
  for (const note of skipped) console.log('  [提示] ' + note);
  console.log('');
  console.log('下一步：把 dist-site/Piil 合并到站点发布目录，详见 cloudflare-setup-guide.md 第 2~3 步。');
}

main();
