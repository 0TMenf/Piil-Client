'use strict';

/**
 * 本地模拟更新接口，用于联调与自动化验证更新弹窗：
 *   node scripts/mock-update-server.js [port=8765] [force=0|1] [version=1.5.0]
 * 然后在另一个终端：
 *   set PIIL_UPDATE_URL=http://127.0.0.1:8765/checkupdate.json
 *   npm start
 */

const http = require('node:http');

const port = Number(process.argv[2] || 8765);
const force = process.argv[3] === '1';
const version = process.argv[4] || '1.5.0';

const payload = {
  version_name: `Piil ${version}`,
  version,
  changelog: [
    '1. 新增 Windows 与 Android 双端支持',
    '2. 接入 Pollinations 模型与排队状态提示',
    '3. 优化停止思考、并发限制与模型切换体验',
  ].join('\n'),
  download_url_windows: `https://www.pinkoc.top/Piil/download/Piil-${version}-win-x64-setup.exe`,
  download_url_android: `https://www.pinkoc.top/Piil/download/Piil-${version}-android.apk`,
  force_update: force,
};

const server = http.createServer((req, res) => {
  console.log(`[mock-update] ${req.method} ${req.url} | cache-control=${req.headers['cache-control'] || ''}`);
  if (req.url.startsWith('/checkupdate.json')) {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(payload, null, 2));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-update] listening http://127.0.0.1:${port}/checkupdate.json (version=${version}, force_update=${force})`);
});
