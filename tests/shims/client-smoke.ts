import assert from 'node:assert/strict';
import { StudentActor } from '../../client/assets/scripts/actors/StudentActor';
import { TeacherActor } from '../../client/assets/scripts/actors/TeacherActor';
import { AudioManager } from '../../client/assets/scripts/core/AudioManager';
import { GameRoot } from '../../client/assets/scripts/GameRoot';
import {
  host,
  MiniSocket,
  PlatformAdapter,
} from '../../client/assets/scripts/core/PlatformAdapter';
import {
  Action,
  C2SMessage,
  Food,
  PrivatePlayerState,
  PublicRoomState,
  S2CMessage,
  Teacher,
  TeacherPhase,
  Title,
  Weather,
} from '../../shared/protocol';
import {
  AudioSource,
  Canvas,
  EditBox,
  fakeAssets,
  Graphics,
  installMiniPlatform,
  Label,
  native,
  Node,
  screen,
  Sprite,
  sys,
  TestSkeleton,
  UITransform,
} from './cc-env-mock';

// Exercise public UI events and the actual client transport. Socket callbacks stand in for a mini-game host.
class Socket implements MiniSocket {
  opened = () => {};
  incoming = (_message: { data: string | ArrayBuffer }) => {};
  closed = () => {};
  errors = () => {};
  sent: C2SMessage[] = [];
  onOpen(f: () => void) {
    this.opened = f;
  }
  onMessage(f: (m: { data: string | ArrayBuffer }) => void) {
    this.incoming = f;
  }
  onClose(f: () => void) {
    this.closed = f;
  }
  onError(f: () => void) {
    this.errors = f;
  }
  send(o: { data: string }) {
    this.sent.push(JSON.parse(o.data));
  }
  close() {
    this.closed();
  }
  receive(m: S2CMessage) {
    this.incoming({ data: JSON.stringify(m) });
  }
}
const sockets: Socket[] = [];
host.wx = {
  connectSocket() {
    const s = new Socket();
    sockets.push(s);
    return s;
  },
};
const scene = new Node('Canvas');
scene.addComponent(UITransform);
scene.addComponent(Canvas);
const root = new GameRoot();
Object.assign(root, { node: scene });
function nodes(n = scene): Node[] {
  return n.active ? [n, ...n.children.flatMap((c) => nodes(c))] : [];
}
function control(name: string) {
  const n = nodes().find((n) => n.name === name);
  assert.ok(n, 'missing control ' + name);
  return n;
}
function click(name: string, action = Node.EventType.TOUCH_END) {
  control(name).emit(action);
}
function labels() {
  return nodes()
    .map((n) => n.getComponent(Label)?.string ?? '')
    .join(' ');
}
function checkAudio() {
  const old = host.wx;
  const files = new Map<string, ArrayBuffer>(),
    players: { play: () => void; destroy: () => void }[] = [];
  let played = 0,
    destroyed = 0;
  host.wx = {
    env: { USER_DATA_PATH: 'memory' },
    getFileSystemManager: () => ({
      writeFileSync(path, data) {
        files.set(path, data);
      },
    }),
    createInnerAudioContext() {
      const player = {
        src: '',
        volume: 1,
        play: () => {
          played++;
        },
        destroy: () => {
          destroyed++;
        },
        onEnded: () => {},
        onError: () => {},
      };
      players.push(player);
      return player;
    },
  };
  const gameNode = scene as unknown as import('cc').Node;
  const audio = new AudioManager(gameNode);
  audio.unlock();
  for (let i = 0; i < 4; i++) audio.playOneShot('slurp');
  assert.equal(played, 4);
  assert.equal(players.length, 4);
  assert.equal(files.size, 1);
  const wav = files.get('memory/classroom-v1-slurp.wav')!;
  assert.equal(Buffer.from(wav).toString('ascii', 0, 4), 'RIFF');
  assert.ok(new Int16Array(wav, 44).some((sample) => Math.abs(sample) > 100));
  audio.destroy();
  assert.equal(destroyed, 4);
  let resumed = 0,
    started = 0;
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const ctx = {
    currentTime: 0,
    destination: {},
    resume: async () => {
      resumed++;
    },
    close: async () => {},
    createGain: () => ({ gain: param, connect() {} }),
    createOscillator: () => ({
      frequency: param,
      connect() {},
      start() {
        started++;
      },
      stop() {},
    }),
  };
  host.wx = { createWebAudioContext: () => ctx as unknown as AudioContext };
  const web = new AudioManager(gameNode);
  web.unlock();
  for (let i = 0; i < 4; i++) web.playOneShot('slurp');
  assert.equal(resumed, 1);
  assert.equal(started, 4);
  web.destroy();
  // Older iOS WebKit exposes only the prefixed audio constructor.
  delete host.wx;
  const standard = Object.getOwnPropertyDescriptor(host, 'AudioContext');
  const prefixed = Object.getOwnPropertyDescriptor(host, 'webkitAudioContext');
  Object.defineProperty(host, 'AudioContext', { configurable: true, value: undefined });
  Object.defineProperty(host, 'webkitAudioContext', {
    configurable: true,
    value: function () {
      return ctx;
    },
  });
  try {
    const safari = new AudioManager(gameNode);
    safari.unlock();
    safari.playOneShot('slurp');
    assert.equal(resumed, 2);
    assert.equal(started, 5);
    safari.destroy();
  } finally {
    if (standard) Object.defineProperty(host, 'AudioContext', standard);
    else Reflect.deleteProperty(host, 'AudioContext');
    if (prefixed) Object.defineProperty(host, 'webkitAudioContext', prefixed);
    else Reflect.deleteProperty(host, 'webkitAudioContext');
  }
  host.wx = old;
  console.log(
    '[PASS] WebAudio resume and four one-shots; iOS WebKit prefixed context; mini WAV synthesis, cache, four players and disposal',
  );
}
async function checkStageTracks() {
  const keys = ['board', 'sunny', 'rainy', 'foggy', 'scan', 'quiz', 'bell', 'cover', 'gaze'];
  keys.forEach((key) => fakeAssets.add('audio/' + key));
  const parent = new Node('声轨测试');
  const audio = new AudioManager(parent as unknown as import('cc').Node);
  try {
    audio.setWeather('sunny');
    audio.setPhase(TeacherPhase.Write);
    await new Promise((r) => setTimeout(r, 0));
    const channel = (name: string) =>
      parent.children.find((n) => n.name === name)!.getComponent(AudioSource)!;
    const board = channel('板书声轨'),
      weather = channel('天气环境'),
      effects = channel('动作音效');
    assert.deepEqual(board.history, ['audio/board']);
    assert.equal(board.playing, true);
    assert.deepEqual(weather.history, ['audio/sunny']);
    audio.setPhase(TeacherPhase.Warn);
    assert.equal(board.playing, false);
    assert.equal(weather.playing, true);
    audio.setWeather('rainy');
    audio.setWeather('foggy');
    audio.setWeather('foggy');
    audio.setPhase(TeacherPhase.Turn);
    audio.setPhase(TeacherPhase.Scan);
    audio.setPhase(TeacherPhase.Scan);
    audio.setQuiz('q1');
    audio.setQuiz('q1');
    audio.playOneShot('cover');
    audio.playOneShot('gaze');
    audio.setPhase(TeacherPhase.Write);
    audio.setPhase(TeacherPhase.End);
    audio.setPhase(TeacherPhase.End);
    assert.deepEqual(weather.history, ['audio/sunny', 'audio/rainy', 'audio/foggy']);
    assert.deepEqual(board.history, ['audio/board', 'audio/board']);
    assert.deepEqual(effects.history, [
      'audio/scan',
      'audio/quiz',
      'audio/cover',
      'audio/gaze',
      'audio/bell',
    ]);
    assert.equal(board.playing, false);
    audio.setWeather();
    assert.equal(weather.playing, false);
  } finally {
    audio.destroy();
    parent.destroy();
    fakeAssets.clear();
  }
  console.log(
    '[PASS] Imported AudioClip routing: independent chalk/weather channels, sunny/rainy/foggy, scan/quiz/cover/gaze/bell and per-stage deduplication',
  );
}
async function checkNativePlatforms() {
  const originalCall = native.reflection.callStaticMethod;
  const originalCopy = native.copyTextToClipboard;
  const originalOs = sys.os;
  const originalNative = sys.isNative;
  const originalTap = host.tap;
  // Some host wrappers expose mini-game globals while running native JSB.
  host.tap = { vibrateShort: () => assert.fail('native vibration used mini-game API') };
  const calls: unknown[][] = [];
  const copied: string[] = [];
  native.reflection.callStaticMethod = (...args) => {
    calls.push(args);
  };
  native.copyTextToClipboard = (text) => {
    copied.push(text);
  };
  sys.isNative = true;
  const audio = new AudioManager(scene as unknown as import('cc').Node);
  try {
    sys.os = sys.OS.IOS;
    assert.equal(PlatformAdapter.mini(), undefined);
    PlatformAdapter.vibrateWarning();
    await new Promise((resolve) => setTimeout(resolve, 140));
    PlatformAdapter.vibrateDanger();
    audio.playOneShot('timi');
    await PlatformAdapter.shareRoomInvite('2468');
    const invite = '上课偷吃大作战 · 加入教室 2468';
    assert.deepEqual(calls.splice(0), [
      ['ClassroomIOSBridge', 'vibrate:', 40],
      ['ClassroomIOSBridge', 'vibrate:', 40],
      ['ClassroomIOSBridge', 'vibrate:', 400],
      ['ClassroomIOSBridge', 'tone:', 'timi'],
      ['ClassroomIOSBridge', 'shareText:', invite],
    ]);
    assert.deepEqual(copied, []);

    sys.os = sys.OS.ANDROID;
    PlatformAdapter.vibrateDanger();
    audio.playOneShot('crunch');
    await PlatformAdapter.shareRoomInvite('2468');
    assert.deepEqual(calls.splice(0), [
      ['com/cocos/game/ClassroomHaptics', 'vibrate', '(I)V', 400],
      ['com/cocos/game/ClassroomHaptics', 'tone', '(Ljava/lang/String;)V', 'crunch'],
    ]);
    assert.deepEqual(copied.splice(0), [invite]);

    sys.os = sys.OS.IOS;
    native.reflection.callStaticMethod = () => {
      throw new Error('bridge unavailable');
    };
    PlatformAdapter.vibrateDanger();
    await PlatformAdapter.share('下课成绩单');
    assert.deepEqual(copied, ['下课成绩单']);
  } finally {
    audio.destroy();
    native.reflection.callStaticMethod = originalCall;
    native.copyTextToClipboard = originalCopy;
    sys.isNative = originalNative;
    sys.os = originalOs;
    host.tap = originalTap;
  }
  console.log(
    '[PASS] iOS JSB selectors, warning/danger vibration, tone, sharing and unavailable bridge; Android JNI and clipboard',
  );
}
async function checkSpine() {
  const stage = new Node('Spine contract fixture');
  const n = stage as unknown as import('cc').Node;
  const audio = new AudioManager(n);
  const sounds: string[] = [];
  audio.playOneShot = (s) => {
    sounds.push(s);
  };
  fakeAssets.add('spine/student/student');
  const student = new StudentActor(n, audio, () => {});
  student.set(
    {
      id: 'p',
      nick: '同学',
      skin: 3,
      seat: 2,
      row: 1,
      left: 'l',
      right: 'r',
      bot: false,
      online: true,
      status: 'ACTIVE',
      action: Action.Drink,
      suspicion: 0,
      faceRedness: 40,
      completed: 0,
    },
    true,
    false,
    Food.Water,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  const skeleton = student.rig.skeleton as unknown as TestSkeleton;
  assert.equal(skeleton.skin, 'skin_student_3');
  assert.deepEqual(skeleton.tracks.get(0), { name: Action.Drink, loop: false });
  const frame = () => skeleton.event(null, { data: { name: 'evt_bottle_open' } });
  frame();
  assert.deepEqual(sounds, []);
  student.effect('evt_bottle_open');
  frame();
  frame();
  student.effect('evt_drink');
  student.update(0.2);
  frame();
  assert.deepEqual(sounds, ['water_open']);
  fakeAssets.clear();
  audio.destroy();
  stage.destroy();
  console.log(
    '[PASS] Spine contract stub · skin and nonlooping drink track, one authoritative bottle sound, silent drinking',
  );
}
async function checkTeacher() {
  const stage = new Node('老师动作测试');
  const n = stage as unknown as import('cc').Node;
  const audio = new AudioManager(n);
  const sounds: string[] = [];
  audio.playOneShot = (sound) => { sounds.push(sound); };
  let shakes = 0;
  const teacher = new TeacherActor(n, audio, () => { shakes++; });
  let eyeWidth = 0;
  const g = teacher.rig.mock.g as unknown as Graphics;
  g.ellipse = (_x, _y, rx, ry) => {
    if (rx <= 2 && ry <= 3) eyeWidth = rx;
  };
  const frame = () => { teacher.update(1 / 60); return eyeWidth; };
  teacher.set(Teacher.English, TeacherPhase.Write, 0, 1);
  const calm = frame();
  teacher.set(Teacher.English, TeacherPhase.Write, 39.9, 1);
  const first = frame(), second = frame();
  assert.ok(calm < first && first < second && second < 1.2, 'eyes turn across frames before warning');
  assert.deepEqual(sounds, []);
  teacher.set(Teacher.English, TeacherPhase.Warn, 40, 1);
  const warned = frame();
  assert.ok(second < warned && warned < 2, 'warning keeps the ongoing pose');
  teacher.set(Teacher.English, TeacherPhase.Turn, 42, 1);
  const turning = frame();
  assert.ok(warned < turning && turning < 2);
  teacher.set(Teacher.English, TeacherPhase.Scan, 45, 1);
  for (let i = 0; i < 30; i++) frame();
  const frontal = eyeWidth;
  teacher.set(Teacher.English, TeacherPhase.Back, 38, 0);
  for (let i = 0; i < 8; i++) frame();
  const returning = eyeWidth;
  assert.ok(calm < returning && returning < frontal);
  assert.deepEqual(sounds, ['warn']);
  const mini = installMiniPlatform('wx');
  try {
    for (const turn of ['normal', 'angry']) {
      teacher.set(Teacher.English, TeacherPhase.Write, 45, -1);
      teacher.set(Teacher.English, TeacherPhase.Turn, 61, -1);
      teacher.effect('evt_teacher_turn_done', turn);
      teacher.set(Teacher.English, TeacherPhase.Scan, 59, -1);
      teacher.effect('evt_teacher_turn_done');
      teacher.effect('evt_teacher_turn_done', turn);
      const count = turn === 'angry' ? 1 : 0;
      assert.equal(shakes, count);
      assert.equal(mini.pulses.filter((pulse) => pulse === 'long').length, count);
    }
  } finally {
    mini.restore();
  }

  fakeAssets.add('spine/teacher/teacher');
  const spineTeacher = new TeacherActor(n, audio, () => {});
  spineTeacher.set(Teacher.Math, TeacherPhase.Write, 39, -1);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const spine = spineTeacher.rig.skeleton as unknown as TestSkeleton;
  spineTeacher.update(0.1);
  assert.ok(spine.timeScale < 1 && spine.timeScale > 0.3 && spine.node.angle > 0);
  spineTeacher.set(Teacher.Math, TeacherPhase.Warn, 40, -1);
  const warningFrame = () => spine.event(null, { data: { name: 'evt_teacher_warn' } });
  warningFrame();
  spineTeacher.set(Teacher.Math, TeacherPhase.Warn, 42, -1);
  spineTeacher.set(Teacher.Math, TeacherPhase.Turn, 41, -1);
  warningFrame();
  spineTeacher.set(Teacher.Math, TeacherPhase.Write, 39, -1);
  warningFrame();
  assert.deepEqual(sounds, ['warn', 'warn'], 'one warning per entry, no delayed outgoing frames');
  assert.deepEqual(spine.mixes.map((mix) => mix.from), [TeacherPhase.Write, TeacherPhase.Warn, TeacherPhase.Turn]);
  assert.ok(spine.mixes.every((mix) => mix.duration > 0 && mix.duration < 0.25));
  fakeAssets.delete('spine/teacher/teacher');
  audio.destroy();
  stage.destroy();
  console.log('[PASS] Teacher eases eyes and pose before warning, blends the turn and recovery, slows Spine chalk strokes, ignores late warning frames and reserves long vibration for angry turns');
}
async function run() {
  await checkSpine();
  await checkStageTracks();
  checkAudio();
  await checkNativePlatforms();
  await checkTeacher();
  root.onLoad();
  assert.equal(nodes().filter((n) => n.getComponent(EditBox)).length, 3);
  // Exercise the real lobby controls before continuing through the solo flow.
  click('3 人');
  click('食物序列设置');
  click('5 份');
  click('汽水');
  click('确定');
  click('快速匹配');
  const matching = sockets.at(-1)!;
  matching.opened();
  const join = matching.sent[0];
  assert.ok(join.type === 'match');
  assert.equal(join.humanTarget, 3);
  assert.equal(join.sequenceLength, 5);
  assert.equal(join.foodPool?.includes(Food.Soda), false);
  matching.receive({ type: 'welcome', id: 'p0', code: '3456', token: 'match-token' });
  matching.receive({
    type: 'public',
    state: {
      code: '3456',
      phase: 'lobby',
      solo: false,
      hostId: 'p0',
      remaining: 120,
      weather: Weather.Sunny,
      teacher: Teacher.English,
      teacherPhase: TeacherPhase.Write,
      suspicion: 0,
      line: '',
      lineNo: 0,
      phoneId: null,
      humanTarget: 3,
      sequenceLength: 5,
      matchmaking: true,
      players: [],
    },
  });
  assert.match(labels(), /3 位真人.*每人 5 份食物/);
  assert.equal(
    nodes().some((n) => n.name === '开始上课'),
    false,
  );
  click('离开教室');
  click('单人开课 · 3 位 AI');
  const socket = sockets.at(-1)!;
  socket.opened();
  assert.equal(socket.sent[0].type, 'create');
  socket.receive({ type: 'welcome', code: '1234', id: 'p0', token: 'private-token' });
  const players = Array.from({ length: 4 }, (_, i) => ({
    id: 'p' + i,
    nick: '同桌' + i,
    seat: i,
    row: i % 3,
    skin: i + 1,
    left: 'p' + ((i + 3) % 4),
    right: 'p' + ((i + 1) % 4),
    bot: i > 0,
    online: true,
    status: 'ACTIVE' as const,
    action: Action.Idle,
    suspicion: 0,
    faceRedness: 0,
    completed: 0,
  }));
  const state: PublicRoomState = {
    code: '1234',
    phase: 'playing',
    solo: true,
    hostId: 'p0',
    remaining: 120,
    weather: Weather.Sunny,
    teacher: Teacher.English,
    teacherPhase: TeacherPhase.Write,
    suspicion: 15,
    line: '打开课本',
    lineNo: 1,
    phoneId: 'p0',
    players,
  };
  const personal: PrivatePlayerState = {
    id: 'p0',
    foods: [Food.Turkey, Food.Soda, Food.Gum],
    index: 0,
    progress: 0.25,
    emergencyWater: true,
    emergencyOpened: false,
    quiz: null,
    cooldowns: { peek: 0, phone: 0, hand: 0, shout: 0 },
  };
  const classroomImages = ['room', 'empty-desk', 'lectern', 'stand-2', 'actors'].map(
    (image) => 'classroom/' + image + '/spriteFrame',
  );
  for (const key of classroomImages) fakeAssets.add(key);
  socket.receive({ type: 'public', state });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(control('原画视角的教室').getComponent(Sprite)?.spriteFrame);
  assert.ok(control('中央前景讲台').getComponent(Sprite)?.spriteFrame);
  socket.receive({ type: 'private', state: personal });
  root.update(0.1);
  assert.match(labels(), /火鸡面/);
  assert.doesNotMatch(labels(), /汽水/);
  assert.equal(nodes().filter((n) => n.name === '同学').length, 4);
  assert.ok(control('教师原画').getComponent(Sprite)?.spriteFrame);
  const seatedArt = nodes().filter((n) => n.name === '学生原画');
  assert.deepEqual(seatedArt.map((n) => n.getComponent(Sprite)?.spriteFrame?.rect?.x), [0, 1536, 1152, 768]);
  assert.ok(control('课椅').children.every((desk) => !desk.active));
  click('按住偷吃', Node.EventType.TOUCH_START);
  click('按住偷吃', Node.EventType.TOUCH_CANCEL);
  assert.deepEqual(socket.sent.slice(-2), [
    { type: 'input', input: { kind: 'eat' } },
    { type: 'input', input: { kind: 'stop' } },
  ]);
  const exposed = players.map((p, i) => ({
    ...p,
    action: i === 0 ? Action.Idle : i === 1 ? Action.Crunch : Action.Slurp,
    foodExposed: true,
  }));
  socket.receive({ type: 'public', state: { ...state, suspicion: 39.9, players: exposed } });
  assert.match(labels(), /老师怀疑度\s+39%/);
  assert.doesNotMatch(labels(), /回头预警/);
  socket.receive({
    type: 'public',
    state: { ...state, suspicion: 40.1, teacherPhase: TeacherPhase.Warn, warningRemaining: 1, focusId: 'p0', players: exposed },
  });
  assert.match(labels(), /回头预警 · 1.0 秒 · 老师在看你\s+40%/);
  assert.match(labels(), /食物露在桌上/);
  assert.match(labels(), /个人目标 0\/3/);
  assert.equal(nodes().filter((n) => n.name === '桌上未遮挡的食物').length, 1);
  const before = socket.sent.length;
  click('按住偷吃', Node.EventType.TOUCH_START);
  click('举书遮挡');
  click('按住偷吃', Node.EventType.TOUCH_END);
  assert.deepEqual(socket.sent.slice(before), [
    { type: 'input', input: { kind: 'eat' } },
    { type: 'input', input: { kind: 'read' } },
  ]);
  exposed[0].action = Action.Read;
  exposed[0].foodExposed = false;
  socket.receive({
    type: 'public',
    state: {
      ...state,
      teacherPhase: TeacherPhase.Scan,
      focusId: 'p0',
      weather: Weather.Rain,
      players: exposed,
    },
  });
  assert.equal(nodes().filter((n) => n.name === '桌上未遮挡的食物').length, 0);
  assert.match(labels(), /课本已挡好/);
  // Covering the local desk does not replace the three other players' poses.
  const desks = nodes().filter((n) => n.name === '同学');
  const deskLabels = desks.map((n) => nodes(n).map((c) => c.getComponent(Label)?.string));
  assert.deepEqual(
    deskLabels.map((labels) =>
      labels.filter((s) => s && ['举书遮挡', '咀嚼中', '吸面中'].includes(s)),
    ),
    [['举书遮挡'], ['咀嚼中'], ['吸面中'], ['吸面中']],
  );
  assert.match(labels(), /雨天/);
  click('盯住同学');
  click('同桌2');
  assert.deepEqual(socket.sent.at(-1), { type: 'input', input: { kind: 'stare', target: 'p2' } });
  socket.receive({
    type: 'public',
    state: {
      ...state,
      weather: Weather.Fog,
      teacherPhase: TeacherPhase.Scan,
      focusId: 'p2',
      players: exposed,
    },
  });
  assert.match(labels(), /雾天/);
  const fog = control('天气粒子').getComponent(Graphics)!;
  const fogCenters: number[] = [];
  fog.ellipse = (x) => { fogCenters.push(x); };
  root.update(0.1);
  const firstCenters = fogCenters.splice(0);
  root.update(0.1);
  assert.equal(firstCenters.length, 9);
  assert.equal(fogCenters.length, firstCenters.length);
  assert.notDeepEqual(fogCenters, firstCenters);
  assert.match(labels(), /老师在看同桌2/);
  assert.equal(
    nodes().some((n) => n.name === '盯住同学'),
    false,
  );
  click('甩出手机');
  click('同桌1');
  assert.deepEqual(socket.sent.at(-1), { type: 'input', input: { kind: 'throw', target: 'p1' } });
  const eatKey = control('按住偷吃');
  eatKey.emit(Node.EventType.TOUCH_START);
  const lastAction = socket.sent.length;
  socket.receive({ type: 'public', state: { ...state, quizPause: { studentId: 'p2', remaining: 4.7 }, players: exposed } });
  assert.match(labels(), /课堂暂停.*等待同桌2回答.*4\.7 秒/);
  assert.doesNotMatch(labels(), /刚刚讲了什么/);
  assert.ok(!nodes().includes(eatKey));
  const frozen = fogCenters.length;
  root.update(0.5);
  assert.equal(fogCenters.length, frozen);
  assert.match(labels(), /4\.2 秒/);
  eatKey.emit(Node.EventType.TOUCH_START);
  eatKey.emit(Node.EventType.TOUCH_END);
  assert.equal(socket.sent.length, lastAction);
  socket.receive({ type: 'public', state: { ...state, quizPause: null } });
  eatKey.emit(Node.EventType.TOUCH_END);
  assert.equal(socket.sent.length, lastAction);
  assert.ok(nodes().includes(eatKey));
  socket.receive({ type: 'public', state: { ...state, quizPause: { studentId: 'p0', remaining: 5 } } });
  socket.receive({
    type: 'private',
    state: {
      ...personal,
      quiz: { id: 'q1', prompt: '刚刚讲了什么？', choices: ['A', 'B', 'C'], remaining: 5 },
    },
  });
  const choices = control('考卷').children.filter((n) => n.name === '');
  choices[1].emit(Node.EventType.TOUCH_END);
  assert.deepEqual(socket.sent.at(-1), {
    type: 'input',
    input: { kind: 'answer', quizId: 'q1', choice: 1 },
  });
  socket.receive({ type: 'private', state: personal });
  const penalized = players.map((p) => p.id === 'p1' ? { ...p, status: 'OUT' as const, action: Action.Stand } : p);
  socket.receive({ type: 'public', state: { ...state, quizPause: null, players: penalized } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const standing = control('后墙罚站区域').children[0];
  const from = standing.position.y;
  root.update(0.4);
  const halfway = standing.position.y;
  root.update(0.41);
  assert.ok(from < halfway && halfway < standing.position.y);
  assert.ok(nodes(standing).some((part) => part.name === '站立全身像' && part.getComponent(Sprite)?.spriteFrame));
  assert.equal(control('在座学生').children.length, 3);
  assert.equal(control('课椅').children.length, 4);
  assert.ok(control('课椅').children[1].active);
  assert.equal(standing.children.find((part) => part.name === '学生原画')?.active, false);
  for (const key of classroomImages) fakeAssets.delete(key);
  socket.closed();
  await new Promise((r) => setTimeout(r, 900));
  const replacement = sockets.at(-1)!;
  replacement.opened();
  assert.deepEqual(replacement.sent[0], { type: 'resume', code: '1234', token: 'private-token' });
  replacement.receive({ type: 'welcome', code: '1234', id: 'p0', token: 'private-token' });
  replacement.receive({type:'public', state:{...state, quizPause:{studentId:'p2',remaining:1.8}}});
  assert.match(labels(), /等待同桌2回答.*1\.8 秒/);
  assert.ok(!nodes().includes(eatKey));
  replacement.receive({
    type: 'settlement',
    results: [
      {
        id: 'p0',
        nick: '同桌0',
        skin: 1,
        seat: 0,
        row: 0,
        score: 10,
        status: 'ACTIVE',
        completed: [Food.Turkey],
        foodPoints: [10],
        survivalPoints: 0,
        finishTime: null,
        title: Title.Eater,
        mocks: ['辣条藏在哪里？'],
      },
    ],
  });
  assert.match(labels(), /辣条藏在哪里/);
  click('跳过点评');
  assert.match(labels(), /下课成绩单/);
  click('再来一节课');
  assert.match(labels(), /入 班 登 记/);
  click('创建多人教室');
  const waiting = sockets.at(-1)!;
  waiting.opened();
  waiting.receive({ type: 'welcome', code: '5678', id: 'p0', token: 'lobby-token' });
  waiting.receive({
    type: 'public',
    state: { ...state, phase: 'lobby', code: '5678', players: [players[0]] },
  });
  click('离开教室');
  screen.windowSize = { width: 420, height: 900 };
  root.update(0.1);
  assert.match(labels(), /入 班 登 记/);
  assert.doesNotMatch(labels(), /5678/);
  console.log(
    '[PASS] Cocos lobby match size and private sequence configuration; independent exposed/covered desks, deliberate cover while holding, chosen gaze target, weather switch, phone, quiz, reconnect, settlement and replay',
  );
}
void run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    root.onDestroy();
    delete host.wx;
  });
