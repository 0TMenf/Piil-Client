'use strict';

/**
 * 将根目录的聊天页面原样同步为客户端内置静态资源：
 *   index.html、api-service.html（页面本体，原样复制）
 *   agent-mode.css、agent-mode.js（Agent 模式，独立文件，同样原样复制）
 *   → desktop/renderer/（Windows Electron 客户端）
 *   → android/app/src/main/assets/（Android 客户端）
 * 仅做字节级复制，不修改任何源文件。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const FILES = ['index.html', 'api-service.html', 'agent-mode.css', 'agent-mode.js'];
const TARGETS = [
  path.resolve(__dirname, '..', 'renderer'),
  path.resolve(ROOT, 'android', 'app', 'src', 'main', 'assets'),
];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
}

let missing = false;
for (const name of FILES) {
  const source = path.join(ROOT, name);
  if (!fs.existsSync(source)) {
    console.error(`[sync-web] 缺少源文件：${source}`);
    missing = true;
    continue;
  }
  const content = fs.readFileSync(source);
  for (const dir of TARGETS) {
    fs.mkdirSync(dir, { recursive: true });
    const destination = path.join(dir, name);
    // 内容一致时跳过写入，避免无意义的文件时间变化
    if (fs.existsSync(destination) && fs.readFileSync(destination).equals(content)) {
      console.log(`[sync-web] 已是最新：${path.relative(ROOT, destination)}（sha256:${sha256(content)}）`);
      continue;
    }
    fs.writeFileSync(destination, content);
    console.log(`[sync-web] 已同步：${path.relative(ROOT, destination)}（${content.length} 字节，sha256:${sha256(content)}）`);
  }
}

if (missing) process.exit(1);
