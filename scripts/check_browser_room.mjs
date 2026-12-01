// Run from the project root after npm ci. Uses two Chrome profiles on loopback only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import ts from 'typescript';

const require = createRequire(import.meta.url);
require('tsx/cjs');
const { startServer } = require('../server/src/index.ts');
const { Food } = require('../shared/protocol.ts');
const server = await startServer(0, '127.0.0.1');
const chrome =
  process.env.CHROME_BIN ||
  {
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    linux: 'google-chrome',
  }[process.platform];
const sandbox = await mkdtemp(path.join(tmpdir(), 'classroom-room-check-'));
const sessions = [];
const reports = new Map();
const modules = new Map();
let failure;
let roomCode = '';

const testPage = `<!doctype html><meta charset="utf-8">
<script type="importmap">{"imports":{"cc":"/cc"}}</script>
<script type="module">
import { NetClient } from '/NetClient';
const role = new URLSearchParams(location.search).get('role');
const frames = [], messages = [];
// Capture incoming frames before application code parses or dispatches them.
const NativeSocket = globalThis.WebSocket;
globalThis.WebSocket = class extends NativeSocket {
  constructor(...args) {
    super(...args);
    this.addEventListener('message', e => frames.push(JSON.parse(e.data)));
  }
};
let started = false, sent = false, playing = 0;
const post = (route, data) => fetch(route, { method:'POST', body:JSON.stringify(data) });
window.addEventListener('error', e => post('/failure', e.message));
window.addEventListener('unhandledrejection', e => post('/failure', String(e.reason)));
const net = new NetClient(message => {
  messages.push(message);
  if (role==='host' && message.type==='welcome') void post('/code', message.code);
  if (role==='host' && message.type==='public' && message.state.phase==='lobby' &&
      message.state.players.length===2 && !started) {
    started=true;
    net.send({type:'start'});
  }
  if (message.type==='public' && message.state.phase==='playing') playing++;
  if (playing>=12 && !sent) {
    sent=true;
    void post('/report', {role,id:net.id,frames,messages});
  }
}, () => {}, () => post('/failure', 'seat lost'));
const address='ws://127.0.0.1:${server.port}';
if (role==='host') net.enter(address,{type:'create',solo:false,nick:'窗口甲',skin:1});
else {
  const {code}=await (await fetch('/code')).json();
  net.enter(address,{type:'join',code,nick:'窗口乙',skin:2});
}
</script>`;

const http = createServer(async (req, res) => {
  try {
    const route = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk.toString();
      const value = JSON.parse(body);
      if (route === '/code') roomCode = value;
      if (route === '/report') reports.set(value.role, value);
      if (route === '/failure') failure = Error(value);
    } else if (route === '/') {
      res.setHeader('Content-Type', 'text/html;charset=utf-8');
      res.end(testPage);
      return;
    } else if (modules.has(route)) {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(modules.get(route));
      return;
    } else if (route === '/code') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ code: roomCode }));
      return;
    } else {
      res.statusCode = 404;
    }
    res.end();
  } catch (error) {
    failure = error;
    res.statusCode = 500;
    res.end();
  }
});

async function until(condition) {
  const deadline = Date.now() + 15000;
  while (!condition()) {
    if (failure) throw failure;
    if (Date.now() > deadline) throw Error('Timed out waiting for browser peers');
    await delay(50);
  }
}
function openWindow(role, port) {
  const profile = path.join(sandbox, role);
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-background-networking',
      '--disable-sync',
      '--no-first-run',
      '--disable-background-timer-throttling',
      '--user-data-dir=' + profile,
      'http://127.0.0.1:' + port + '/?role=' + role,
    ],
    { stdio: 'ignore' },
  );
  child.once('error', (error) => {
    failure = error;
  });
  const exit = once(child, 'exit').catch(() => {});
  sessions.push({ child, exit });
}
function validate(peer) {
  assert.deepEqual(
    peer.frames,
    peer.messages,
    'NetClient callbacks and raw browser frames disagree',
  );
  const owner = peer.frames.find((m) => m.type === 'welcome').id;
  assert.equal(owner, peer.id);
  const snapshot = server.manager.rooms.get(roomCode).students.get(owner);
  const privateFrames = peer.frames.filter((m) => m.type === 'private' && m.state.foods.length);
  assert.ok(privateFrames.length >= 10);
  for (const frame of peer.frames.filter((m) => m.type === 'private')) {
    assert.equal(frame.state.id, owner);
    if (frame.state.foods.length) assert.deepEqual(frame.state.foods, snapshot.foods);
  }
  assert.equal(snapshot.foods.length, 3);
  const publicFrames = peer.frames.filter(
    (m) => m.type === 'public' && m.state.phase === 'playing',
  );
  assert.ok(publicFrames.length >= 12);
  for (const frame of publicFrames) {
    assert.equal(frame.state.players.length, 4);
    assert.equal(frame.state.players.filter((p) => p.bot).length, 2);
    for (const player of frame.state.players) {
      assert.deepEqual(
        Object.keys(player).sort(),
        [
          'id',
          'nick',
          'skin',
          'seat',
          'row',
          'left',
          'right',
          'bot',
          'online',
          'status',
          'action',
          'faceRedness',
          'suspicion',
          'completed',
          'foodExposed',
        ].sort(),
      );
    }
  }
  const privatePath = /(?:^|[.])(foods|emergencyWater|emergencyOpened|quiz|cooldowns|token)$/;
  const walk = (value, field) => {
    assert.ok(!privatePath.test(field), 'private info on public path ' + field);
    if (Array.isArray(value)) {
      assert.ok(
        !(value.length === 3 && value.every((v) => Object.values(Food).includes(v))),
        'food sequence at ' + field,
      );
    }
    if (value && typeof value === 'object')
      for (const [key, v] of Object.entries(value)) walk(v, field + '.' + key);
  };
  for (const frame of peer.frames) {
    assert.notEqual(frame.type, 'error');
    if (!['welcome', 'private'].includes(frame.type)) walk(frame, '');
  }
  console.log(
    `[PASS] ${peer.role} received ${publicFrames.length} playing snapshots, ${privateFrames.length} own food snapshots. Own deal: ${snapshot.foods.join(', ')}`,
  );
}

try {
  for (const key of ['NetClient', 'PlatformAdapter']) {
    const file = new URL('../client/assets/scripts/core/' + key + '.ts', import.meta.url);
    const source = await readFile(file, 'utf8');
    modules.set(
      '/' + key,
      ts.transpileModule(source, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      }).outputText,
    );
  }
  // The browser transport is real. Only the Cocos platform objects are substituted.
  modules.set('/cc', 'export const sys={isNative:false};export const native={};');
  await new Promise((resolve, reject) =>
    http.listen(0, '127.0.0.1', resolve).once('error', reject),
  );
  const port = http.address().port;
  openWindow('host', port);
  await until(() => /^\d{4}$/.test(roomCode));
  openWindow('guest', port);
  await until(() => reports.size === 2);
  const host = reports.get('host'),
    guest = reports.get('guest');
  assert.notEqual(host.id, guest.id);
  validate(host);
  validate(guest);
  console.log(
    '[PASS] Two isolated Chrome profiles joined room ' +
      roomCode +
      ' with 2 humans and 2 AI. No peer food sequence on public channels.',
  );
} finally {
  for (const s of sessions) s.child.kill();
  await Promise.all(sessions.map((s) => s.exit));
  http.closeAllConnections();
  if (http.listening) await new Promise((resolve) => http.close(resolve));
  await server.close();
  await rm(sandbox, { recursive: true, force: true, maxRetries: 4 });
}
