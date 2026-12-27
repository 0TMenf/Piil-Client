/**
 * Piil 安装包下载 Worker（可选，按需部署）
 *
 * 为什么需要它：
 *   Cloudflare Pages 单个文件上限 25 MiB，Windows 安装包约 78 MiB 放不进 Pages；
 *   Android APK 只有约 3.1 MiB，可以直接放 Pages 的 /Piil/download/。
 *   本 Worker 把 R2 存储桶里的文件挂到原下载地址：
 *     https://www.pinkoc.top/Piil/download/<文件名>
 *   这样前端、官网与 checkupdate.json 里的下载链接都不用改。
 *
 * 手动部署步骤（详见 cloudflare-setup-guide.md 第 8 步）：
 *   1. 控制台 →「R2 对象存储」→ 创建存储桶（例如 piil-download）→ 上传安装包，
 *      对象名直接用文件名（例如 Piil-1.4.0-win-x64-setup.exe，不要放子目录）
 *   2. 控制台 →「Workers 和 Pages」→ 创建 Worker（例如 piil-download）→ 粘贴本文件 → 部署
 *   3. Worker → 设置 → 绑定 → 添加 →「R2 存储桶」：变量名称填 DOWNLOAD_BUCKET，存储桶选 piil-download
 *   4. Worker → 设置 → 域和路由 → 添加路由：区域选 pinkoc.top，路由填 www.pinkoc.top/Piil/download/*
 *   5. 改过代码 / 绑定 / 存储桶内容后：代码或绑定改动要点「部署 (Deploy)」重新部署；只换安装包不需要重新部署
 *
 * 说明：支持 HEAD、单段 Range（断点续传 / 下载器分片）与 404 / 405 / 416；只接受单层文件名，禁止路径穿越。
 */

const PREFIX = '/Piil/download/';
const CACHE_SECONDS = 3600;

const MIME_BY_EXT = {
  '.exe': 'application/octet-stream',
  '.msi': 'application/octet-stream',
  '.zip': 'application/zip',
  '.7z': 'application/x-7z-compressed',
  '.apk': 'application/vnd.android.package-archive',
  '.blockmap': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function plain(status, message, extraHeaders) {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    },
  });
}

function guessType(name) {
  const lower = String(name).toLowerCase();
  for (const [ext, type] of Object.entries(MIME_BY_EXT)) {
    if (lower.endsWith(ext)) return type;
  }
  return 'application/octet-stream';
}

function asciiFileName(name) {
  return String(name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return plain(405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    }

    const bucket = env && env.DOWNLOAD_BUCKET;
    if (!bucket) {
      return plain(500, '下载 Worker 未绑定 R2 存储桶：请在 Worker 的「绑定」里添加 R2 存储桶，变量名称填 DOWNLOAD_BUCKET');
    }

    let pathname = '';
    try {
      pathname = new URL(request.url).pathname;
    } catch (err) {
      return plain(400, 'Bad Request');
    }
    if (!pathname.startsWith(PREFIX)) return plain(404, 'Not Found');

    let name = '';
    try {
      name = decodeURIComponent(pathname.slice(PREFIX.length));
    } catch (err) {
      return plain(400, 'Bad Request');
    }
    // 只允许下载目录下的单个文件名：不含路径分隔符、不以点开头、不含 ..
    if (!name || name.includes('/') || name.includes('\\') || name.includes('..') || name.startsWith('.')) {
      return plain(404, 'Not Found');
    }

    const rangeHeader = request.headers.get('Range');
    let object = null;
    try {
      object = rangeHeader ? await bucket.get(name, { range: request.headers }) : await bucket.get(name);
    } catch (err) {
      // R2 对越界或非法 Range 会抛错；按 HTTP 语义返回 416
      if (rangeHeader) return plain(416, 'Range Not Satisfiable', { 'Content-Range': 'bytes */*' });
      return plain(502, '读取存储桶失败');
    }
    if (!object) return plain(404, 'Not Found');

    const headers = new Headers();
    if (typeof object.writeHttpMetadata === 'function') object.writeHttpMetadata(headers);
    headers.set('ETag', object.httpEtag || '');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', `public, max-age=${CACHE_SECONDS}`);
    const currentType = headers.get('Content-Type');
    if (!currentType || currentType === 'application/octet-stream') headers.set('Content-Type', guessType(name));
    headers.set(
      'Content-Disposition',
      `attachment; filename="${asciiFileName(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`
    );

    const offset = object.range && typeof object.range.offset === 'number' ? object.range.offset : null;
    if (offset !== null) {
      const total = typeof object.size === 'number' ? object.size : offset + (object.range.length || 0);
      const length = typeof object.range.length === 'number' ? object.range.length : total - offset;
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${total}`);
      headers.set('Content-Length', String(length));
      return new Response(request.method === 'HEAD' ? null : object.body, { status: 206, headers });
    }

    headers.set('Content-Length', String(object.size));
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers });
  },
};
