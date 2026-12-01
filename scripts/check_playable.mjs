import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const chrome =
  process.env.CHROME_BIN ||
  {
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    linux: 'google-chrome',
  }[process.platform];
const profile = await mkdtemp(path.join(tmpdir(), 'classroom-browser-'));
const browser = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-background-networking',
    '--disable-sync',
    '--no-first-run',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    '--window-size=1280,980',
    '--user-data-dir=' + profile,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
const exited = new Promise((resolve) => {
  browser.once('exit', resolve);
  browser.once('error', resolve);
});
const outstanding = new Map(),
  exceptions = [],
  external = [];
let sequence = 0,
  socket;
const endpoint = new Promise((resolve) => {
  createInterface({ input: browser.stderr }).on('line', (line) => {
    const match = line.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) resolve(match[1]);
    else if (process.env.CHROME_DEBUG) console.error(line.slice(0, 350));
  });
});
function openSocket(url) {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url);
    client.onopen = () => resolve(client);
    client.onerror = () => reject(Error('Local browser debug socket failed'));
    client.onmessage = (event) => {
      const message = JSON.parse(event.data);
      const request = outstanding.get(message.id);
      if (request) {
        outstanding.delete(message.id);
        if (message.error) request.reject(Error(message.error.message));
        else request.resolve(message.result);
      }
      if (message.method === 'Runtime.exceptionThrown')
        exceptions.push(message.params.exceptionDetails.text);
      if (
        message.method === 'Network.requestWillBeSent' &&
        /^https?:/.test(message.params.request.url)
      )
        external.push(message.params.request.url);
    };
  });
}
function send(method, params = {}, sessionId) {
  const id = ++sequence;
  const reply = new Promise((resolve, reject) => outstanding.set(id, { resolve, reject }));
  socket.send(JSON.stringify({ id, method, params, sessionId }));
  return Promise.race([
    reply,
    exited.then(() => {
      throw Error('Chrome closed before ' + method);
    }),
  ]);
}
const deadline = setTimeout(() => browser.kill('SIGKILL'), 55000);
try {
  const url = await Promise.race([
    endpoint,
    exited.then(() => {
      throw Error('Chrome startup failed');
    }),
  ]);
  socket = await openSocket(url);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params = {}) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const result = await cdp('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails)
      throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression, timeout = 3500) => {
    const end = Date.now() + timeout;
    while (!(await evaluate(expression))) {
      assert.ok(Date.now() < end, expression);
      await sleep(65);
    }
  };
  await cdp('Runtime.enable');
  await cdp('Network.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
  await cdp('Page.navigate', {
    url: new URL('../output/playable_demo.html', import.meta.url).href,
  });
  await until("document.getElementById('phase')?.textContent==='候课室'", 9000);
  await evaluate(`document.getElementById('length').value='2';
    document.querySelectorAll('#pool input').forEach(x=>x.checked=x.value==='water');
    document.getElementById('practice').click()`);
  await until(
    "!document.getElementById('desk').hidden && document.querySelectorAll('#sequence span').length===2",
  );
  assert.ok(
    await evaluate(
      "Array.from(document.querySelectorAll('#sequence span')).every(s=>s.textContent.includes('矿泉水'))",
    ),
  );
  const key = (type, key, code) => cdp('Input.dispatchKeyEvent', { type, key, code });
  await key('keyDown', ' ', 'Space');
  await until("document.getElementById('ownFood').value>.03");
  await key('keyUp', ' ', 'Space');
  await until(
    "document.getElementById('desk').dataset.action==='idle_back' && document.getElementById('desk').dataset.exposed==='true'",
  );
  const paused = await evaluate("document.getElementById('ownFood').value");
  await key('keyDown', 'b', 'KeyB');
  await key('keyUp', 'b', 'KeyB');
  await until(
    "document.getElementById('desk').dataset.action==='pretend_read' && document.getElementById('desk').dataset.exposed==='false'",
  );
  assert.equal(await evaluate("document.getElementById('ownFood').value"), paused);
  if (process.env.PLAYABLE_SCREENSHOT) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.PLAYABLE_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 844, height: 390, deviceScaleFactor: 1, mobile: true,
  });
  await until(`(() => {
    const scene = document.querySelector('.gamefig').getBoundingClientRect();
    const cover = document.getElementById('cover').getBoundingClientRect();
    return cover.left >= scene.right && cover.bottom <= innerHeight && cover.right <= innerWidth;
  })()`);
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  await until(`document.documentElement.scrollWidth <= innerWidth &&
    document.getElementById('cover').getBoundingClientRect().width > 40`);
  await cdp('Emulation.clearDeviceMetricsOverride');
  console.log('[PASS] Portrait layout fits the viewport; landscape keeps the cover button beside the classroom');
  await evaluate("document.getElementById('hand').click()");
  await until("!document.getElementById('quizSheet').hidden");
  await evaluate("document.querySelector('#quizChoices button').click()");
  await until("document.getElementById('quizSheet').hidden");
  console.log(
    '[PASS] offline room with independent bots, custom private order, hold/release, deliberate cover and live quiz',
  );
  await evaluate(
    "document.getElementById('leave').click();document.getElementById('auto').click()",
  );
  await until("document.getElementById('phase').textContent==='回头预警'", 5000);
  await until("document.getElementById('phase').textContent==='课堂抽查'");
  console.log('[PASS] five-second demonstration with warning and quiz');
  await key('keyDown', 'd', 'KeyD');
  await key('keyUp', 'd', 'KeyD');
  const [x, y] = await evaluate(
    "(()=>{let r=document.querySelector('canvas').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()",
  );
  await cdp('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await cdp('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await until("document.getElementById('status').textContent.includes('(0.500, 0.500)')");
  console.log('[PASS] normalized coordinate picker');
  await evaluate("document.getElementById('auto').click()");
  await evaluate("document.getElementById('record').click()");
  await until("!document.getElementById('download').hidden", 8500);
  const video = await evaluate(
    "(async()=>{const link=document.getElementById('download');const blob=await (await fetch(link.href)).blob();return {size:blob.size,audio:(await blob.slice(0,16000).text()).includes('A_OPUS'),magic:Array.from(new Uint8Array(await blob.slice(0,4).arrayBuffer()))}})()",
  );
  assert.ok(video.size > 1000);
  assert.ok(video.audio, 'the exported WebM must have an Opus audio track');
  assert.deepEqual(video.magic, [26, 69, 223, 163]);
  assert.deepEqual(external, []);
  assert.deepEqual(exceptions, []);
  console.log(
    '[PASS] 5s WebM export (' + video.size + ' bytes), no external network or uncaught errors',
  );
} finally {
  clearTimeout(deadline);
  socket?.close();
  browser.kill();
  await exited;
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
