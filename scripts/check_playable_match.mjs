import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
require('tsx/cjs');
const { startServer } = require('../server/src/index.ts');
const { Food, FOOD_CONFIGS, Action, TeacherPhase } = require('../shared/protocol.ts');
const chrome =
  process.env.CHROME_BIN ||
  {
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    linux: 'google-chrome',
  }[process.platform];
const html = new URL('../output/playable_demo.html', import.meta.url).href;
const profiles = await mkdtemp(path.join(tmpdir(), 'classroom-match-'));
const tabs = [];
let browser, stopped, server;

async function until(label, check, timeout = 8000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (browser?.exitCode != null) throw Error('Chrome exited while waiting for ' + label);
    if (Date.now() >= end) throw Error('Timed out: ' + label);
    await sleep(40);
  }
}

async function openTab(port) {
  const response = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', {
    method: 'PUT',
  });
  assert.ok(response.ok);
  const endpoint = (await response.json()).webSocketDebuggerUrl;
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const pending = new Map(),
    messages = [],
    errors = [];
  let lastId = 0;
  let gameSocket;
  socket.onmessage = ({ data }) => {
    const packet = JSON.parse(data);
    if (packet.id) {
      const request = pending.get(packet.id);
      if (!request) return;
      pending.delete(packet.id);
      if (packet.error) request.reject(Error(packet.error.message));
      else request.resolve(packet.result);
    } else if (packet.method === 'Network.webSocketCreated') {
      gameSocket = packet.params.requestId;
      messages.length = 0;
    } else if (
      packet.method === 'Network.webSocketFrameReceived' &&
      packet.params.requestId === gameSocket
    ) {
      messages.push(JSON.parse(packet.params.response.payloadData));
    } else if (packet.method === 'Runtime.exceptionThrown') {
      errors.push(
        packet.params.exceptionDetails.exception?.description ||
          packet.params.exceptionDetails.text,
      );
    }
  };
  const command = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evalPage = async (expression) => {
    const result = await command('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails)
      throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const click = (id) => evalPage('document.getElementById(' + JSON.stringify(id) + ').click()');
  const key = (type, code, key) => command('Input.dispatchKeyEvent', { type, code, key });
  const touch = (type, touchPoints) => command('Input.dispatchTouchEvent', { type, touchPoints });
  const bringToFront = () => command('Page.bringToFront');
  const tab = { socket, messages, errors, evalPage, click, key, touch, bringToFront };
  tabs.push(tab);
  await command('Runtime.enable');
  await command('Network.enable');
  await command('Emulation.setTouchEmulationEnabled', { enabled: true });
  await command('Page.navigate', { url: html });
  await until(
    'game settings ready',
    () => evalPage("document.querySelectorAll('#pool input').length === 8"),
    20000,
  );
  // Record sources only after WebAudio accepts start() so the test covers actual playback.
  await evalPage(`(() => {
    window.__classroomLoops = [];
    window.__classroomOneShots = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = Reflect.apply(start, this, args);
      if (this.loop) window.__classroomLoops.push(this);
      else window.__classroomOneShots.push(this);
      return result;
    };
  })()`);
  return tab;
}

async function checkClassQuestion(room, players) {
  const [eater, responder] = players;
  const [eaterPage, answerPage] = tabs;
  await eaterPage.key('keyDown', 'Space', ' ');
  await until('first student eating before a class question', () => eater.progress > 0.01);
  await answerPage.click('hand');
  await Promise.all(tabs.map((page, index) => until('question on page ' + index, () =>
    page.evalPage(index === 1
      ? "!quizSheet.hidden && quizWait.hidden && quizChoices.children.length === 3 && eat.disabled"
      : `!quizWait.hidden && quizSheet.hidden && waitingFor.textContent.includes(${JSON.stringify(responder.pub.nick)}) && !quizChoices.children.length && eat.disabled && hand.disabled && cover.disabled`),
  )));
  const initialProgress = eater.progress;
  const classSeconds = room.state.remaining;
  const suspicion = room.state.suspicion;
  const timeLeft = room.state.quizPause.remaining;
  await until('question time advances independently', () => room.state.quizPause.remaining < timeLeft - 1);
  assert.equal(room.state.remaining, classSeconds);
  assert.equal(room.state.suspicion, suspicion);
  assert.equal(eater.progress, initialProgress);
  for (const page of tabs) {
    assert.equal(await page.evalPage("phase.textContent.includes('全班暂停')"), true);
    assert.ok(!page.messages.some((m) => m.type === 'public' && /"(prompt|choices|answer)"/.test(JSON.stringify(m.state))));
  }
  const expected = responder.quiz.answer;
  await answerPage.evalPage(`document.querySelectorAll('#quizChoices button')[${expected}].click()`);
  await Promise.all(tabs.map((page) => until('everyone resumes', () =>
    page.evalPage('quizSheet.hidden && quizWait.hidden && !eat.disabled'),
  )));
  await until('class clock resumes', () => room.state.remaining < classSeconds - 0.15);
  assert.equal(eater.progress, initialProgress, 'held input must not restart eating after a question');
  await eaterPage.key('keyUp', 'Space', ' ');
  console.log('[PASS] One private question, three waiting pages, frozen class and food clocks, shared resume after answering');
}

async function realActions(room, players) {
  // Use the production keyboard handlers to hold and release two independent seats.
  const [a, b, c] = players,
    [ta, tb] = tabs;
  const progress = (tab) => tab.evalPage("document.getElementById('ownFood').value");
  await Promise.all([ta.key('keyDown', 'Space', ' '), tb.key('keyDown', 'Space', ' ')]);
  await until(
    'two independent progress bars',
    async () => (await progress(ta)) > 0.03 && (await progress(tb)) > 0.03,
  );
  await ta.key('keyUp', 'Space', ' ');
  await until('release leaves the food exposed', () =>
    ta.evalPage("desk.dataset.action==='idle_back' && desk.dataset.exposed==='true'"),
  );
  const stoppedAt = a.progress,
    stillEatingAt = b.progress;
  await until('second student keeps eating', () => b.progress > stillEatingAt + 0.03);
  assert.equal(a.progress, stoppedAt);
  assert.equal(c.progress, 0);
  await tb.click('cover');
  await tb.key('keyUp', 'Space', ' ');
  await until('second player covers only their food', () =>
    tb.evalPage("desk.dataset.action==='pretend_read' && desk.dataset.exposed==='false'"),
  );
  // Keep quizzes out of this scenario. Only A makes noise until the class first crosses 40%.
  room.random = () => 0.99;
  await ta.bringToFront();
  const eatPoint = await ta.evalPage(`(() => {
    const button = document.getElementById('eat');
    button.scrollIntoView({block: 'center'});
    const r = button.getBoundingClientRect();
    return {x: r.x + r.width / 2, y: r.y + r.height / 2};
  })()`);
  const soundStart = await ta.evalPage('window.__classroomOneShots.length');
  await ta.touch('touchStart', [eatPoint]);
  await until('warning displayed while the eat button is still held', () =>
    ta.evalPage("phase.textContent.includes('回头预警') && !gaze.disabled"),
    14000,
  );
  const snapshots = ta.messages.filter((m) => m.type === 'public').map((m) => m.state);
  const crossing = snapshots.findIndex((s) => s.phase === 'playing' && s.suspicion >= 40);
  assert.ok(crossing > 0);
  assert.ok(snapshots[crossing - 1].suspicion < 40);
  assert.equal(snapshots[crossing].teacherPhase, TeacherPhase.Warn);
  assert.equal(snapshots[crossing].players.find((p) => p.id === a.pub.id).action, Action.Slurp);
  const warnCount = () => ta.messages.filter((m) =>
    m.type === 'effect' && m.name === 'evt_teacher_warn',
  ).length;
  assert.equal(warnCount(), 1);
  assert.equal(room.state.focusId, a.pub.id);
  const warningSounds = () => ta.evalPage(`(async () => {
    const buffer = await sound.buffers.get('warn');
    return window.__classroomOneShots.slice(${soundStart}).filter(src => src.buffer === buffer &&
      src.context.state === 'running').length;
  })()`);
  await until('one decoded warning sound before release', async () => (await warningSounds()) === 1);
  await ta.touch('touchEnd', []);
  await ta.click('cover');
  await until(
    'focused player actively covers',
    () => a.pub.action === Action.Read && !a.pub.foodExposed,
  );
  await tb.key('keyDown', 'Space', ' ');
  await ta.click('gaze');
  const label = JSON.stringify('盯向 ' + b.pub.nick);
  await ta.evalPage(
    "Array.from(document.querySelectorAll('#targets button')).find(b=>b.textContent===" +
      label +
      ').click()',
  );
  await until(
    'web UI redirects the teacher',
    () => room.state.focusId === b.pub.id && b.pub.suspicion >= 12,
  );
  const suspicionAfterRedirect = a.pub.suspicion;
  await until('target page reflects incoming attention', () =>
    tb.evalPage("document.getElementById('focusHint').textContent.includes('老师正盯你')"),
  );
  assert.ok(
    ta.messages.some(
      (m) =>
        m.type === 'effect' && m.name === 'evt_stare' && m.id === a.pub.id && m.target === b.pub.id,
    ),
  );
  await until(
    'teacher inspects the redirected student',
    () => b.pub.suspicion > 12 && b.pub.foodExposed,
  );
  await until('scan snapshot on the focused page', () =>
    ta.messages.some((msg) => msg.type === 'public' && msg.state.teacherPhase === TeacherPhase.Scan));
  const afterWarning = ta.messages.filter((msg) => msg.type === 'public').map((msg) => msg.state).slice(crossing);
  const firstTurn = afterWarning.find((state) => state.teacherPhase === TeacherPhase.Turn);
  const firstScan = afterWarning.find((state) => state.teacherPhase === TeacherPhase.Scan);
  assert.ok(firstTurn && firstScan);
  const bufferSeconds = afterWarning[0].remaining - firstTurn.remaining;
  assert.ok(bufferSeconds >= 1 - 1e-8, 'everyone must have a full second before the turn');
  assert.ok(firstScan.remaining < firstTurn.remaining, 'scan follows the reaction window and turn');
  console.log('[PASS] Four-player warning allowed ' + bufferSeconds.toFixed(1) + 's before the teacher began turning');
  assert.equal(a.pub.suspicion, suspicionAfterRedirect);
  await until('teacher returns to writing while B is still eating', () =>
    room.state.teacherPhase === TeacherPhase.Write,
  );
  const peak = room.state.suspicion;
  assert.ok(peak > 48);
  await tb.key('keyUp', 'Space', ' ');
  await tb.click('cover');
  await until('desk covered', () => !b.pub.foodExposed);
  await until('silence takes the meter below 40', () => room.state.suspicion < 40, 18000);
  assert.equal(warnCount(), 1, 'the falling meter must not start a second warning');
  assert.equal(await warningSounds(), 1, 'release must not play a second warning sound');
  console.log('[PASS] Held input crossed 40% into warning at ' + snapshots[crossing].suspicion.toFixed(2) +
    '%; after release suspicion fell from ' + peak.toFixed(2) + '% below 40% without another warning');
  // Both possible opening weathers have fog as the last alternative at their first change.
  assert.ok(['sunny', 'rain'].includes(room.state.weather));
  const loopCounts = await Promise.all(tabs.map((t) => t.evalPage('window.__classroomLoops.length')));
  room.random = () => 0.99;
  const now = performance.now();
  for (let seconds = 1; seconds <= 41 && room.state.weather !== 'fog'; seconds++)
    room.advanceTo(now + seconds * 1000);
  assert.equal(room.state.weather, 'fog');
  await Promise.all(
    tabs.map((tab, i) =>
      until('fog title and newly started fog ambience on page ' + (i + 1), async () =>
        (await tab.evalPage(`desk.dataset.weather === 'fog' && phase.getClientRects().length > 0 &&
          phase.textContent.endsWith('雾天')`)) && (await playingLoop(tab, 'foggy', loopCounts[i])),
      ),
    ),
  );
  console.log(
    '[PASS] Real page controls: simultaneous meals, independent release/cover, targeted gaze and redirected scan',
  );
  console.log('[PASS] Four pages showed the fog title and started the actual decoded, looping foggy track at the weather change');
}

function playingLoop(tab, track, firstIndex = 0) {
  return tab.evalPage(`(async () => {
    const buffer = await sound.buffers.get(${JSON.stringify(track)});
    return !!buffer && window.__classroomLoops.slice(${firstIndex}).some(
      src => src.loop && src.buffer === buffer && src.context.state === 'running'
    );
  })()`);
}

async function checkParty(count) {
  const party = tabs.slice(0, count);
  const pool = count === 4 ? [Food.Beef, Food.Turkey] : [Food.Water, Food.Gum];
  for (let i = 0; i < count; i++) {
    const tab = party[i];
    await tab.evalPage(`document.getElementById('server').value='ws://127.0.0.1:${server.port}';
      document.getElementById('party').value='${count}';
      document.getElementById('length').value='${count + 1}';
      document.getElementById('nickname').value='class-${count}-${i}';
      for(const box of document.querySelectorAll('#pool input'))box.checked=${JSON.stringify(pool)}.includes(box.value);
      document.getElementById('match').click();`);
    if (i + 1 < count) {
      await until('queue ' + (i + 1) + '/' + count, () =>
        tab.evalPage(
          `!queue.hidden && queueText.textContent.includes('${i + 1} / ${count}') && desk.hidden && startRoom.hidden`,
        ),
      );
      assert.equal(server.manager.rooms.size, 1);
      const waitingRoom = [...server.manager.rooms.values()][0];
      assert.equal(waitingRoom.state.phase, 'lobby');
      if (count === 2) {
        // The room uses its ordinary random weather selection with a deterministic sunny draw.
        waitingRoom.random = () => 0.15;
        assert.equal(await tab.evalPage('window.__classroomLoops.length'), 0);
      }
    }
  }
  await Promise.all(
    party.map((t) =>
      until('desk and own sequence', () =>
        t.evalPage(
          `!desk.hidden && document.querySelectorAll('#sequence span').length===${count + 1}`,
        ),
      ),
    ),
  );
  const room = [...server.manager.rooms.values()][0];
  const humans = party.map((_, i) =>
    [...room.students.values()].find((s) => s.pub.nick === 'class-' + count + '-' + i),
  );
  assert.equal(room.state.phase, 'playing');
  assert.equal(room.state.humanTarget, count);
  assert.equal(room.state.players.filter((s) => s.bot).length, 4 - count);
  if (count === 2) {
    assert.equal(room.state.weather, 'sunny');
    for (const tab of party) {
      await until('sunny ambience starts on entering a network game', () =>
        playingLoop(tab, 'sunny'),
      );
    }
    console.log('[PASS] First sunny network round started the actual decoded, looping sunny track on both pages');
  }
  for (const [i, tab] of party.entries()) {
    const owner = humans[i];
    assert.equal(owner.foods.length, count + 1);
    assert.ok(owner.foods.every((f) => pool.includes(f)));
    const names = await tab.evalPage(
      "Array.from(document.querySelectorAll('#sequence span'),n=>n.textContent.split(' · ').pop())",
    );
    assert.deepEqual(
      names,
      owner.foods.map((f) => FOOD_CONFIGS[f].name),
    );
    assert.ok(tab.messages.some((m) => m.type === 'private' && m.state.foods.length === count + 1));
    for (const m of tab.messages) {
      if (m.type === 'private') assert.equal(m.state.id, owner.pub.id);
      if (m.type === 'public') assert.ok(!JSON.stringify(m.state).includes('"foods"'));
    }
  }
  console.log(
    '[PASS] ' +
      count +
      ' browser pages waited for ' +
      count +
      ' humans, started with ' +
      (4 - count) +
      ' AI, private drawers matched all ' +
      (count + 1) +
      ' foods',
  );
  if (count === 4) {
    await checkClassQuestion(room, humans);
    await realActions(room, humans);
  }
  await Promise.all(party.map((tab) => tab.click('leave')));
  await until('all classrooms released', () => server.manager.rooms.size === 0);
}

try {
  server = await startServer(0, '127.0.0.1');
  browser = spawn(
    chrome,
    [
      '--headless=new',
      '--no-first-run',
      '--disable-sync',
      '--mute-audio',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profiles,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  stopped = once(browser, 'exit').catch(() => {});
  let port;
  await until(
    'Chrome debugging endpoint',
    async () => {
      try {
        port = Number(
          (await readFile(path.join(profiles, 'DevToolsActivePort'), 'utf8')).split('\n')[0],
        );
        return port > 0;
      } catch {
        return false;
      }
    },
    18000,
  );
  for (let i = 0; i < 4; i++) await openTab(port);
  for (const count of [2, 3, 4]) await checkParty(count);
  assert.deepEqual(
    tabs.flatMap((t) => t.errors),
    [],
  );
} finally {
  for (const tab of tabs) tab.socket.close();
  if (browser) {
    browser.kill();
    await stopped;
  }
  if (server) await server.close();
  await rm(profiles, { recursive: true, force: true, maxRetries: 3 });
}
