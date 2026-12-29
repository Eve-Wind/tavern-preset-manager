#!/usr/bin/env node
/**
 * 开发态静态服务（5500）：把本工作区 dist/ 暴露给酒馆助手 script iframe 的 ES module import。
 *
 * 与 VSCode Live Server (Go Live) 等价，但固定绑定 127.0.0.1、带 CORS 与 no-store，
 * 不依赖 IDE 是否打开，也不再需要临时 node -e 进程。
 *
 * 用法：node tools/dev-static-server.mjs
 * 健康检查：http://127.0.0.1:5500/__health
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.DEV_PORT || 5500);

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json; charset=utf-8',
};

const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/__health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: true, root: ROOT, port: PORT }));
  }

  const safe = normalize(urlPath).replace(/^([/\\])+/, '');
  const target = resolve(ROOT, safe);
  if (target !== ROOT && !target.startsWith(ROOT + sep)) {
    res.writeHead(403);
    return res.end('403');
  }
  if (!existsSync(target) || !statSync(target).isFile()) {
    res.writeHead(404);
    return res.end('404');
  }

  res.writeHead(200, {
    'Content-Type': MIME[extname(target).toLowerCase()] || 'application/octet-stream',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(target).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-static] http://127.0.0.1:${PORT}/ -> ${ROOT}`);
});
server.on('error', err => {
  console.error(`[dev-static] 启动失败: ${err.message}`);
  process.exit(1);
});
