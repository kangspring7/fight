import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { RoomManager } from '../server/src/index';

async function main() {
  const html = await readFile(resolve(__dirname, '../output/playable_demo.html'));
  const http = createServer((req, res) => {
    const path = req.url?.split('?')[0];
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      (path !== '/' && path !== '/playable_demo.html')
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': html.length,
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : html);
  });
  const ws = new WebSocketServer({ server: http, maxPayload: 8192, perMessageDeflate: false });
  const manager = new RoomManager(ws);
  const close = () => {
    manager.dispose();
    ws.close();
    http.close();
  };
  http.once('error', (error) => {
    close();
    console.error(error.message);
    process.exitCode = 1;
  });
  http.listen(Number(process.env.PORT ?? 8787), process.env.HOST ?? '0.0.0.0', () => {
    const address = http.address();
    if (address && typeof address !== 'string')
      console.log('浏览器打开 http://localhost:' + address.port + ' 进入游戏大厅。');
  });
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
