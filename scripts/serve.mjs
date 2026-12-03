/* ============================================================
   serve.mjs —— 零依赖本地预览服务器
   用法：node scripts/serve.mjs
   浏览器打开 http://localhost:4322/
   ============================================================ */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = 4322;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf'
};

function isWithinRoot(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const relativePath = urlPath.replace(/^[/\\]+/, '');
    let target = path.resolve(ROOT, relativePath);

    const isDir = fs.existsSync(target) && fs.statSync(target).isDirectory();
    /* 与 GitHub Pages 一致：目录缺少末尾斜杠时 301 补上 */
    if (isDir && !urlPath.endsWith('/')) {
      res.writeHead(301, { Location: urlPath + '/' });
      res.end();
      return;
    }
    if (isDir) {
      target = path.join(target, 'index.html');
    } else if (!fs.existsSync(target) && !path.extname(target)) {
      /* clean URL：选定根目录后再补 .html（与 GitHub Pages 行为一致） */
      if (fs.existsSync(target + '.html')) target += '.html';
    }

    /* 对最终规范化路径检查根目录，阻止目录穿越。 */
    target = path.normalize(target);
    if (!isWithinRoot(ROOT, target)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(target)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    res.writeHead(500);
    res.end('500 ' + err.message);
  }
});

server.listen(PORT, () => {
  console.log('本地预览已启动：');
  console.log('  根目录  ' + ROOT);
  console.log('  前台  http://localhost:' + PORT + '/');
  console.log('  后台  http://localhost:' + PORT + '/admin/');
});
