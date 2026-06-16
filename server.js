import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  // Normalize path to prevent directory traversal
  let safePath = req.url === '/' ? '/index.html' : req.url;
  // Remove query parameters
  safePath = safePath.split('?')[0];

  const filePath = path.join(__dirname, safePath);

  // Check if file is inside the project directory
  if (!filePath.startsWith(__dirname)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain');
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain');
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Inject cross-origin isolation headers required for SharedArrayBuffer and multi-threaded Web Workers
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Content-Type', contentType);

    // Stream the file
    const stream = fs.createReadStream(filePath);
    stream.on('error', (streamErr) => {
      console.error(streamErr);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain');
        res.end('Internal Server Error');
      }
    });
    stream.pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`\x1b[36m%s\x1b[0m`, `🚀 PDF Compressor Development Server is active at:`);
  console.log(`\x1b[32m%s\x1b[0m`, `   http://localhost:${PORT}`);
  console.log(`\x1b[90m%s\x1b[0m`, `   Headers injected:`);
  console.log(`\x1b[90m%s\x1b[0m`, `     - Cross-Origin-Opener-Policy: same-origin`);
  console.log(`\x1b[90m%s\x1b[0m`, `     - Cross-Origin-Embedder-Policy: require-corp\n`);
});
