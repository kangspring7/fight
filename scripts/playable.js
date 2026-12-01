const $ = (id) => document.getElementById(id);
const canvas = $('classroom'),
  ctx = canvas.getContext('2d');
const width = canvas.width,
  height = canvas.height,
  TAU = Math.PI * 2;
const anchors = {
  teacher: [0.5, 0.62],
  alert_pos: [0.66, 0.25],
  s1_noodle: [0.16, 0.58],
  s2_spicy: [0.33, 0.58],
  s3_tofu: [0.68, 0.58],
  s4_crispy: [0.86, 0.58],
};
const students = Object.keys(anchors).slice(2);
const paper = '#fff8e6',
  ink = '#253a30',
  cinnabar = '#c44332';
const clock = () => performance.now() / 1000;
const limit = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b));
const point = (x, y) => [x * width, y * height];
const font = (size) => '600 ' + size + 'px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
const images = [],
  patches = [];
let mode = 'auto',
  debug = false,
  picked = null,
  origin = clock(),
  previous = origin;
let frameReady = false,
  recorder = null,
  blobUrl = '',
  recorderTimer = 0;
const sound = new ClassroomAudio(soundtrackSources);
let session;
async function unlockSound() {
  try {
    await sound.unlock();
  } catch {
    $('status').textContent = '请再次点击声音按钮以开启音频。';
  }
}
function patch(image, center, w, h) {
  const [x, y] = point(...center),
    left = Math.round(x - w / 2),
    top = Math.round(y - h / 2);
  const tile = document.createElement('canvas');
  tile.width = w;
  tile.height = h;
  const c = tile.getContext('2d');
  c.drawImage(image, -left, -top, width, height);
  const mask = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) / 2);
  mask.addColorStop(0, 'white');
  mask.addColorStop(0.66, 'white');
  mask.addColorStop(1, 'transparent');
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = mask;
  c.fillRect(0, 0, w, h);
  return { tile, x, y, w, h };
}
function bend(p, dx, stretch) {
  ctx.drawImage(p.tile, p.x - p.w / 2 + dx, p.y - (p.h * stretch) / 2, p.w, p.h * stretch);
}
function box(x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
function label(s, x, y, size, color = ink, align = 'left') {
  ctx.font = font(size);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
function foodEffects(t) {
  ctx.save();
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const [bx, by] = point(0.157, 0.647);
  for (let i = 0; i < 4; i++) {
    const f = (t * 0.92 + i / 4) % 1;
    ctx.strokeStyle = 'rgba(255,253,238,' + (1 - f) * 0.82 + ')';
    ctx.beginPath();
    ctx.ellipse(
      bx - 21 + Math.sin(f * 6 + i) * 8,
      by - f * 64,
      5 + f * 7,
      3 + f * 5,
      -0.25,
      0,
      TAU,
    );
    ctx.stroke();
  }
  for (let i = 0; i < 2; i++) {
    const f = (t + i * 0.5) % 1;
    ctx.strokeStyle = 'rgba(255,244,203,' + 0.7 * (1 - f) + ')';
    ctx.beginPath();
    ctx.arc(bx - 38, by - 31, 9 + f * 23, 2.5, 4.1);
    ctx.stroke();
  }
  const [tx, ty] = point(0.715, 0.565);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(108,147,65,' + (0.4 + 0.13 * Math.sin(t * 5 + i)) + ')';
    for (let k = 0; k <= 22; k++) {
      const x = tx + i * 11 + Math.sin(k * 0.3 + t * 4 + i) * 5,
        y = ty - k * 3.4;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  const [mx, my] = point(0.86, 0.55);
  for (let i = 0; i < 7; i++) {
    const f = (t * 1.3 + i / 7) % 1,
      side = i % 2 ? 1 : -1;
    ctx.save();
    ctx.translate(mx + side * (8 + f * (27 + i)), my - 30 * f + 52 * f * f);
    ctx.rotate(f * 6 + i);
    ctx.globalAlpha = 1 - f;
    ctx.fillStyle = '#ffce45';
    ctx.strokeStyle = '#8a662c';
    ctx.lineWidth = 1;
    ctx.fillRect(-2, -1.5, 5, 3);
    ctx.strokeRect(-2, -1.5, 5, 3);
    ctx.restore();
  }
  ctx.restore();
}
function sweat(t) {
  const positions = [
    [0.207, 0.489],
    [0.385, 0.492],
    [0.914, 0.455],
  ];
  positions.forEach(([x, y], i) => {
    const f = (t * 1.1 + i * 0.27) % 1;
    ctx.save();
    ctx.translate(x * width, y * height + f * 36);
    ctx.globalAlpha = Math.sin(Math.PI * f) * 0.92;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.bezierCurveTo(-3, -2, -8, 5, -4, 8);
    ctx.bezierCurveTo(4, 14, 10, 6, 0, -9);
    ctx.fillStyle = '#7dd6e3';
    ctx.fill();
    ctx.strokeStyle = '#497b89';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.restore();
  });
}
const vignette = ctx.createRadialGradient(640, 350, 180, 640, 350, 730);
vignette.addColorStop(0, 'transparent');
vignette.addColorStop(0.68, 'rgba(157,33,26,.12)');
vignette.addColorStop(1, 'rgba(160,33,26,.85)');
function warning(t) {
  ctx.save();
  ctx.globalAlpha = 0.72 + 0.27 * Math.sin(t * 32);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  const s =
    t < 0.14
      ? limit(t / 0.14) * 1.25
      : 1 + 0.25 * Math.exp(-18 * (t - 0.14)) * Math.cos(25 * (t - 0.14));
  ctx.save();
  ctx.translate(...point(...anchors.alert_pos));
  ctx.scale(s, s);
  ctx.rotate(-0.1);
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, TAU);
  ctx.fillStyle = cinnabar;
  ctx.fill();
  ctx.strokeStyle = paper;
  ctx.lineWidth = 4;
  ctx.stroke();
  label('!', 0, 2, 45, paper, 'center');
  ctx.restore();
}
function hud(value, sec, t, risk) {
  box(362, 12, 556, 57, 15, 'rgba(252,249,233,.94)', '#6b725e');
  label(
    String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'),
    395,
    41,
    26,
  );
  ctx.fillStyle = '#bdbea9';
  ctx.fillRect(483, 25, 1, 30);
  label('老师怀疑度', 507, 41, 20);
  box(625, 34, 192, 14, 7, '#d8d6be');
  ctx.save();
  if (risk) ctx.globalAlpha = 0.72 + 0.25 * Math.sin(t * 38);
  const valueColor =
    'rgb(' +
    Math.round(228 - (33 * value) / 100) +
    ',' +
    Math.round(177 - (117 * value) / 100) +
    ',50)';
  if (value > 1) box(625, 34, (192 * value) / 100, 14, 7, valueColor);
  ctx.restore();
  label(Math.round(value) + '%', 889, 41, 23, ink, 'right');
}
function quiz() {
  box(115, 615, 1050, 89, 13, 'rgba(253,248,228,.97)', '#626651');
  label('英语老师突击抽查', 140, 640, 18, cinnabar);
  label('刚才老师讲了哪个单词？', 140, 674, 25);
  box(647, 634, 204, 50, 9, ink);
  label('A. Apple', 749, 659, 22, paper, 'center');
  box(868, 634, 263, 50, 9, '#e7e2cb');
  label('B. 俺没偷吃', 1000, 659, 22, ink, 'center');
}
function drawScene(t, eating, warningAge, catchAge, value, seconds, showQuiz, fade = 0) {
  ctx.save();
  if (catchAge !== null && catchAge < 0.25) {
    const power = 1 - catchAge / 0.25,
      z = 1 + 0.06 * power;
    ctx.translate(
      width / 2 + Math.sin(catchAge * 202) * 6 * power,
      height / 2 + Math.cos(catchAge * 171) * 4 * power,
    );
    ctx.scale(z, z);
    ctx.translate(-width / 2, -height / 2);
  }
  ctx.drawImage(images[eating ? 0 : 1], 0, 0, width, height);
  if (eating) {
    students.forEach((_, i) => bend(patches[0][i], 0, 1 + 0.025 * Math.sin(t * TAU * 2 + i * 1.5)));
    bend(patches[0][4], 2 * Math.sin(t * 4), 1);
    foodEffects(t);
  } else {
    bend(patches[1], Math.sin(t * 47) * 2, 1);
    sweat(t);
  }
  ctx.restore();
  if (warningAge !== null) warning(warningAge);
  if (catchAge !== null && catchAge < 3 / 24) {
    ctx.fillStyle = 'rgba(255,255,245,' + 0.64 * (1 - catchAge / (3 / 24)) + ')';
    ctx.fillRect(0, 0, width, height);
  }
  hud(value, seconds, t, warningAge !== null);
  if (showQuiz) quiz();
  if (fade > 0) {
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.drawImage(images[0], 0, 0, width, height);
    students.forEach((_, i) => bend(patches[0][i], 0, 1 + 0.025 * Math.sin(i * 1.5)));
    foodEffects(0);
    hud(15, 105, 0, false);
    ctx.restore();
  }
}
function drawDebug() {
  ctx.save();
  Object.entries(anchors).forEach(([name, p]) => {
    const [x, y] = point(...p);
    ctx.strokeStyle = '#cf3e2d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 11, y);
    ctx.lineTo(x + 11, y);
    ctx.moveTo(x, y - 11);
    ctx.lineTo(x, y + 11);
    ctx.stroke();
    box(x + 6, y + 6, 113, 22, 3, 'rgba(32,49,41,.90)');
    label(name, x + 10, y + 16, 14, 'white');
  });
  if (picked) {
    const [x, y] = point(...picked);
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, TAU);
    ctx.stroke();
    box(limit(x - 76, 0, 1120), limit(y - 41, 0, 680), 156, 27, 4, ink);
    label(coordText(), limit(x - 69, 7, 1127), limit(y - 27, 14, 694), 16, paper);
  }
  ctx.restore();
}
function coordText() {
  return '(' + picked.map((n) => n.toFixed(3)).join(', ') + ')';
}
function setPhase(title, value, time) {
  if ($('phase').textContent !== title) $('phase').textContent = title;
  $('fill').style.width = value + '%';
  $('time').textContent = time;
}
function tick(nowMs) {
  const now = nowMs / 1000,
    dt = limit(now - previous, 0, 0.1);
  previous = now;
  if (mode === 'auto') {
    const t = Math.max(0, now - origin) % 5,
      warn = t >= demoWarningAt && t < demoTurnAt,
      angry = t >= demoTurnAt;
    const value = t < demoWarningAt ? 15 + 25 * (t / demoWarningAt) ** 1.6 : 40 + 60 * limit(t - demoWarningAt);
    const classTime = Math.min(t, 3.5);
    drawScene(
      classTime,
      !angry,
      warn ? t - demoWarningAt : null,
      angry ? classTime - demoTurnAt : null,
      value,
      105 - Math.floor(classTime),
      t >= 3.5,
      limit((t - 4.83) / 0.17),
    );
    if (sound.enabled) sound.demo(t);
    setPhase(
      t >= 3.5 ? '课堂抽查' : angry ? '老师回头' : warn ? '回头预警' : '偷偷加餐',
      t * 20,
      t.toFixed(1) + ' / 5.0 s',
    );
  } else {
    if (!session.frame(dt)) ctx.drawImage(images[0], 0, 0, width, height);
  }
  if (debug) drawDebug();
  requestAnimationFrame(tick);
}
function setMode(next) {
  if (recorder || !frameReady || (next === 'auto' && session.busy)) return;
  if (next !== mode) {
    sound.stop();
    sound.demoTime = -1;
    debug = false;
    $('debug').setAttribute('aria-pressed', 'false');
  }
  mode = next;
  origin = clock();
  session.display(mode === 'manual');
  $('auto').setAttribute('aria-pressed', String(mode === 'auto'));
  $('manual').setAttribute('aria-pressed', String(mode === 'manual'));
  $('hint').textContent =
    mode === 'auto'
      ? '五秒循环演示。可录制带声 WebM，或按 D 拾取画面坐标。'
      : '单人练习可离线开课。匹配等到选定人数后开课，其余座位由 AI 补齐。';
  $('debug').hidden = $('record').hidden = mode !== 'auto';
  $('record').disabled = mode !== 'auto' || !webmType;
  $('download').hidden = mode !== 'auto' || !blobUrl;
  $('status').textContent = '';
}
function toggleDebug() {
  if (recorder || mode !== 'auto') return;
  debug = !debug;
  $('debug').setAttribute('aria-pressed', String(debug));
  $('status').textContent = debug ? '点击画面可拾取并复制归一化坐标。' : '';
}
async function copyPoint(x, y) {
  picked = [x, y];
  const value = coordText();
  let copied = false;
  try {
    await navigator.clipboard.writeText(value);
    copied = true;
  } catch {
    const input = document.createElement('textarea');
    input.value = value;
    document.body.append(input);
    input.select();
    try {
      copied = document.execCommand('copy');
    } catch {}
    input.remove();
  }
  $('status').textContent = (copied ? '已复制坐标 ' : '坐标 ') + value;
}
canvas.addEventListener('pointerdown', (e) => {
  if (!frameReady || !e.isPrimary || e.button !== 0) return;
  const r = canvas.getBoundingClientRect(),
    x = limit((e.clientX - r.left) / r.width),
    y = limit((e.clientY - r.top) / r.height);
  if (debug) {
    void copyPoint(x, y);
    return;
  }
  if (mode !== 'manual' || !session.playing) return;
  e.preventDefault();
  canvas.focus();
  canvas.setPointerCapture(e.pointerId);
  session.hold();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
  canvas.addEventListener(name, () => session?.release());
window.addEventListener('blur', () => session?.release());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) session?.release();
});
window.addEventListener('keydown', (e) => {
  if (
    !frameReady ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
  )
    return;
  if (e.code === 'KeyD') toggleDebug();
  if (!session.playing) return;
  if (e.code === 'Space') {
    e.preventDefault();
    session.hold();
  }
  if (e.code === 'KeyB') {
    e.preventDefault();
    session.cover();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') session?.release();
});
$('auto').onclick = () => {
  void unlockSound();
  setMode('auto');
};
$('manual').onclick = () => {
  if (mode !== 'manual') setMode('manual');
};
$('debug').onclick = toggleDebug;
$('sound').onclick = () => {
  void unlockSound();
  sound.mute(!sound.muted);
  $('sound').setAttribute('aria-pressed', String(!sound.muted));
  $('sound').textContent = sound.muted ? '声音 · 关' : '声音 · 开';
};
const webmType =
  typeof MediaRecorder !== 'undefined' &&
  canvas.captureStream &&
  ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
function finishRecording(stream) {
  clearTimeout(recorderTimer);
  stream.getTracks().forEach((track) => track.stop());
  recorder = null;
  [$('auto'), $('manual'), $('record'), $('debug')].forEach((el) => (el.disabled = false));
  $('record').textContent = '录制导出 WebM';
}
$('record').onclick = async () => {
  if (!webmType || recorder || !frameReady) return;
  if (debug) toggleDebug();
  let stream;
  try {
    await sound.unlock();
    if (!sound.capture) throw Error('缺少音轨录制接口');
    await Promise.all(
      ['sunny', 'board', 'slurp', 'crunch', 'spicy', 'tofu', 'warn', 'scan', 'cover', 'quiz'].map(
        (k) => sound.buffer(k),
      ),
    );
    sound.stop();
    sound.demoTime = -1;
    origin = clock();
    drawScene(0, true, null, null, 15, 105, false);
    stream = canvas.captureStream(30);
    stream.addTrack(sound.capture.stream.getAudioTracks()[0].clone());
    recorder = new MediaRecorder(stream, { mimeType: webmType, videoBitsPerSecond: 4200000 });
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      if (chunks.length) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(new Blob(chunks, { type: webmType }));
        const link = $('download');
        link.href = blobUrl;
        link.hidden = false;
        link.click();
        $('status').textContent = '录制完成，可再次点击保存 WebM。';
      } else $('status').textContent = '浏览器未返回视频数据，请保持页面在前台后重试。';
      finishRecording(stream);
    };
    recorder.start();
    sound.demo(0);
    [$('auto'), $('manual'), $('record'), $('debug')].forEach((el) => (el.disabled = true));
    $('record').textContent = '录制中…';
    $('status').textContent = '正在录制一个完整循环，请保持页面在前台。';
    recorderTimer = setTimeout(() => {
      if (recorder?.state === 'recording') recorder.stop();
    }, 5000);
  } catch (err) {
    if (stream) finishRecording(stream);
    $('status').textContent = '当前浏览器无法启动录制：' + err.message;
  }
};
Promise.all(
  imageSources.map(
    (src) =>
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
      }),
  ),
)
  .then(async (loaded) => {
    images.push(...loaded);
    patches.push(
      [
        ...students.map((k) => patch(images[0], anchors[k], 213, 210)),
        patch(images[0], anchors.teacher, 290, 400),
      ],
      patch(images[1], anchors.s4_crispy, 215, 214),
    );
    const art = Object.fromEntries(
      await Promise.all(
        Object.entries(spriteSources).map(async ([key, src]) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          return [key, img];
        }),
      ),
    );
    session = new ClassroomGame.PlaySession(ctx, art, sound);
    frameReady = true;
    setMode('manual');
    previous = clock();
    if (!webmType)
      $('status').textContent = '此浏览器缺少 WebM 录制支持，可使用桌面 Chrome 或 Edge 导出。';
    requestAnimationFrame(tick);
  })
  .catch(() => {
    $('status').textContent = '内嵌课堂图片未能解码，请重新运行构建脚本。';
  });
