import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { ClassroomRoom, Student } from '../server/src/ClassroomRoom';
import { startServer } from '../server/src/index';
import {
  Action,
  C2SMessage,
  Food,
  FOOD_CONFIGS,
  PublicPlayer,
  RoomOptions,
  S2CMessage,
  Teacher,
  TeacherPhase,
  Weather,
} from '../shared/protocol';
import { makeQuestion } from '../shared/contentBank';
import { installMiniPlatform } from './shims/cc-env-mock';
import { PlatformAdapter } from '../client/assets/scripts/core/PlatformAdapter';

const pass = (label: string) => console.log('[PASS] ' + label);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function fixture(startAt = performance.now()) {
  let roll = 0.99;
  const events: Extract<S2CMessage, { type: 'effect' }>[] = [];
  let results: Extract<S2CMessage, { type: 'settlement' }> | undefined;
  const room = new ClassroomRoom(
    '4321',
    false,
    {
      send: (id, msg) => {
        if (id !== room.state.hostId) return;
        if (msg.type === 'effect') events.push(msg);
        if (msg.type === 'settlement') results = msg;
      },
      ended: () => undefined,
    },
    () => roll,
  );
  const players: Student[] = Array.from({ length: 4 }, (_, i) => room.add('测试' + i, i + 1));
  room.start(startAt);
  room.state.phoneId = null;
  room.state.teacher = Teacher.Math;
  room.state.weather = Weather.Sunny;
  return {
    room,
    players,
    events,
    tick: (n: number) => {
      for (let i = 0; i < n; i++) room.tick();
    },
    roll: (value: number) => {
      roll = value;
    },
    results: () => results,
  };
}
function setFood(p: Student, food: Food) {
  p.foods = [food, food, food];
  p.pub.completed = 0;
  p.opened = false;
  p.progress = 0;
  p.continuous = 0;
  p.emergency = true;
  p.emergencyOpened = false;
}
function coreChecks() {
  {
    const {
      room,
      players: [a, b, c, d],
      tick,
      events,
    } = fixture();
    setFood(a, Food.Crispy);
    setFood(b, Food.Water);
    room.input(a, { kind: 'eat' });
    room.input(b, { kind: 'eat' });
    tick(5);
    near(a.progress, 0.5 / FOOD_CONFIGS[Food.Crispy].seconds);
    near(b.progress, 0.5 / FOOD_CONFIGS[Food.Water].seconds);
    near(c.progress, 0);
    near(d.progress, 0);
    room.input(b, { kind: 'read' });
    room.state.suspicion = 39.9;
    tick(1);
    room.input(a, { kind: 'stop' });
    assert.equal(a.pub.foodExposed, true);
    assert.equal(b.pub.foodExposed, false);
    assert.equal(room.state.focusId, a.pub.id);
    room.input(b, { kind: 'eat' });
    tick(14);
    assert.equal(room.state.teacherPhase, TeacherPhase.Scan);
    near(a.pub.suspicion, 1.5);
    near(b.pub.suspicion, 0);
    room.input(a, { kind: 'read' });
    room.input(a, { kind: 'stop' }); // Late release from the previous held button.
    assert.equal(a.pub.action, Action.Read);
    tick(1);
    near(a.pub.suspicion, 1.5);
    room.input(d, { kind: 'stare', target: b.pub.id });
    assert.equal(room.state.focusId, a.pub.id);
    room.input(a, { kind: 'stare', target: a.pub.id });
    assert.equal(room.state.focusId, a.pub.id);
    room.input(a, { kind: 'stare', target: b.pub.id });
    assert.equal(room.state.focusId, b.pub.id);
    assert.ok(events.some((e) => e.name === 'evt_stare' && e.id === a.pub.id && e.target === b.pub.id));
    tick(1);
    near(a.pub.suspicion, 1.5);
    near(b.pub.suspicion, 14.8);
    assert.equal(b.pub.action, Action.Drink);
    assert.ok(b.progress > a.progress);
    near(c.progress, 0);
    near(d.progress, 0);
    pass('四座独立进度，松手食物仍暴露、主动举书保护，定向盯人真实转移老师检查目标');
  }
  {
    for (const roll of [0, 0.99]) {
      const room = new ClassroomRoom('7890', false, { send: () => {}, ended: () => {} }, () => roll, {
        sequenceLength: 5,
        foodPool: [Food.Water, Food.Spicy],
      });
      const p = room.add('同学', 1);
      for (let skin = 2; skin <= 4; skin++) room.add('同学' + skin, skin);
      room.start(0);
      assert.equal(room.state.weather, roll === 0 ? Weather.Sunny : Weather.Rain);
      const opening = room.state.weather;
      const interval = roll === 0 ? 25_000 : 40_000;
      room.advanceTo(interval - 100);
      assert.equal(room.state.weather, opening);
      room.advanceTo(interval);
      assert.notEqual(room.state.weather, opening);
      const intermediate = room.state.weather;
      assert.equal(intermediate, roll === 0 ? Weather.Rain : Weather.Fog);
      room.advanceTo(interval * 2);
      assert.notEqual(room.state.weather, intermediate);
      assert.equal(room.state.weather, opening);
      for (const student of room.students.values()) {
        assert.equal(student.foods.length, 5);
        assert.ok(student.foods.every((f) => f === Food.Water || f === Food.Spicy));
        assert.equal(new Set(student.foods.slice(0, 2)).size, 2);
        assert.ok(student.emergency);
      }
      p.pub.completed = 2;
      p.progress = 0.99999;
      room.input(p, { kind: 'eat' });
      room.tick();
      assert.equal(p.pub.completed, 3);
      assert.equal(p.pub.status, 'ACTIVE');
      p.pub.completed = 4;
      p.progress = 0.99999;
      room.tick();
      assert.equal(p.pub.status, 'FINISHED');
    }
    pass('开局只选晴/雨；25–40 秒到点必换天气，晴雨可互转，雾天可进入和退出；五份食物独立完赛');
  }
  {
    const { room, results } = fixture(1000);
    room.advanceTo(2120);
    near(room.elapsed, 1.1);
    room.advanceTo(2150);
    near(room.elapsed, 1.1);
    room.advanceTo(120999);
    near(room.state.remaining, 0.1);
    assert.equal(room.state.phase, 'playing');
    room.advanceTo(121000);
    assert.equal(room.state.phase, 'ended');
    assert.equal(results()?.results.length, 4);
    pass('定时回调抖动后补齐 100ms 步长，按单调时钟恰在第 120 秒结算');
  }
  const levels = (teacher: Teacher, weather: Weather) => {
    const {
      room,
      players: [p],
    } = fixture();
    room.state.teacher = teacher;
    room.state.weather = weather;
    setFood(p, Food.Turkey);
    room.input(p, { kind: 'eat' });
    room.tick();
    return room.state.suspicion;
  };
  near(levels(Teacher.Math, Weather.Sunny), 0.98);
  near(levels(Teacher.Math, Weather.Rain), 0.74);
  near(levels(Teacher.Math, Weather.Fog), 1.06);
  near(levels(Teacher.English, Weather.Sunny), 0.98 * 1.35);
  near(levels(Teacher.Chinese, Weather.Sunny), 0.8 * 0.85 + 0.18 * 1.15);
  pass('晴雨雾及三科教师按声音、气味双系数演算');
  {
    const {
      room,
      players: [p],
      tick,
      events,
    } = fixture();
    setFood(p, Food.Spicy);
    room.input(p, { kind: 'eat' });
    tick(10);
    near(p.pub.faceRedness, 50);
    room.input(p, { kind: 'water' });
    tick(10);
    near(p.pub.faceRedness, 5);
    near(p.progress, 1 / 6);
    room.input(p, { kind: 'stop' });
    tick(2);
    near(p.pub.faceRedness, 4);
    room.input(p, { kind: 'water' });
    tick(2);
    assert.equal(events.filter((e) => e.name === 'evt_bottle_open').length, 1);
    assert.equal(p.pub.completed, 0);
    for (const [food, red] of [
      [Food.Turkey, 20],
      [Food.Beef, 10],
    ] as const) {
      setFood(p, food);
      p.pub.faceRedness = 0;
      room.input(p, { kind: 'eat' });
      tick(10);
      near(p.pub.faceRedness, red);
    }
    pass('辣条及两款热面红温、自然褪红、应急矿泉水首次开瓶与 -45/s');
  }
  {
    const {
      room,
      players: [p],
      tick,
      events,
    } = fixture();
    setFood(p, Food.Crispy);
    p.foods = [Food.Crispy, Food.Soda, Food.Tofu];
    room.input(p, { kind: 'eat' });
    tick(1);
    near(room.state.suspicion, 0.7);
    tick(9);
    near(p.pub.faceRedness, 0);
    assert.ok(events.some((e) => e.name === 'evt_bite_crunch'));
    // Isolate net eating time from teacher interruption near the end of the first item.
    p.progress = 1 - 0.1 / FOOD_CONFIGS[Food.Crispy].seconds;
    tick(1);
    assert.equal(p.pub.completed, 1);
    near(p.progress, 0);
    assert.equal(room.privateState(p).foods[p.pub.completed], Food.Soda);
    tick(15);
    near(p.gas, 0);
    tick(1);
    near(p.gas, 2.5);
    assert.equal(events.filter((e) => e.name === 'evt_soda_open').length, 1);
    pass('干脆面咔嚓不脸红、按序自动切换食物、汽水从本瓶首口开始计时');
  }
  {
    const {
      room,
      players: [p],
      tick,
    } = fixture();
    const left = room.students.get(p.pub.left)!,
      right = room.students.get(p.pub.right)!;
    room.input(p, { kind: 'peek', side: 'left' });
    near(left.pub.suspicion, 12);
    near(right.pub.suspicion, 0);
    room.input(p, { kind: 'peek', side: 'right' });
    near(right.pub.suspicion, 0);
    tick(30);
    room.input(p, { kind: 'peek', side: 'right' });
    near(right.pub.suspicion, 12);
    p.pub.suspicion = 55;
    room.input(p, { kind: 'read' });
    tick(10);
    near(p.pub.suspicion, 49);
    pass('左瞄与右瞄只影响对应邻座，冷却三秒，看书每秒减六');
  }
  for (const angry of [false, true]) {
    const {
      room,
      players: [p],
      roll,
      tick,
      events,
    } = fixture();
    setFood(p, Food.Soda);
    roll(0);
    room.input(p, { kind: 'eat' });
    tick(30);
    assert.equal(events.filter((e) => e.name === 'evt_soda_open').length, 1);
    assert.ok(!events.some((e) => e.name === 'evt_burp'));
    room.state.suspicion = angry ? 70 : 0;
    tick(6);
    assert.ok(events.some((e) => e.name === 'evt_burp'));
    assert.equal(p.pub.status, angry ? 'OUT' : 'ACTIVE');
  }
  pass('汽水首次泄气、积气后打嗝，平静存活、暴怒直接罚站');
  for (const baseline of [39.9, 60]) {
    const { room, players } = fixture(0);
    for (const student of players) {
      setFood(student, Food.Crispy);
      student.pub.suspicion = 98;
      room.input(student, { kind: 'eat' });
    }
    room.state.suspicion = baseline;
    // The first timer callback is late. No step before the visible warning may use up the grace period.
    room.advanceTo(1419);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    near(room.state.warningRemaining!, 1);
    room.advanceTo(2418);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    assert.ok(room.state.warningRemaining! > 0);
    for (const student of players) {
      assert.equal(student.pub.suspicion, 98);
      assert.equal(student.pub.status, 'ACTIVE');
      assert.equal(student.quiz, null);
      room.input(student, { kind: 'read' });
      assert.equal(student.pub.foodExposed, false);
    }
    room.advanceTo(2950);
    assert.equal(room.state.teacherPhase, TeacherPhase.Scan);
    assert.ok(players.every((student) => student.pub.status === 'ACTIVE' && student.pub.suspicion === 98));
  }
  pass('普通与暴怒预警首个可见快照后至少 1 秒，全班四席可在临界点举书，延迟补步不提前抓人');
  {
    const { room, players: [a, b], tick, roll, events } = fixture();
    setFood(a, Food.Beef);
    room.state.suspicion = 60;
    room.input(a, { kind: 'eat' });
    tick(1);
    setFood(b, Food.Soda);
    b.opened = true;
    b.gas = 55;
    room.input(b, { kind: 'eat' });
    b.sodaContinuous = 1.6;
    roll(0);
    tick(1);
    assert.ok(events.some(e => e.name === 'evt_burp'));
    assert.equal(b.pub.status, 'ACTIVE');
    room.input(b, { kind: 'read' });
    a.pub.suspicion = 70;
    tick(9);
    assert.equal(room.state.teacherPhase, TeacherPhase.Turn);
    assert.equal(a.quiz, null);
    tick(2);
    assert.equal(room.state.quizPause?.studentId, a.pub.id);
    const caughtAt = room.elapsed;
    tick(49);
    assert.equal(room.elapsed, caughtAt);
    assert.equal(room.state.teacherPhase, TeacherPhase.Scan);
    assert.equal(room.privateState(b).quiz, null);
    tick(1);
    assert.equal(room.state.quizPause, null);
    assert.equal(events.filter(e => e.name === 'evt_quiz_wrong').length, 1);
    pass('暴怒预警中打嗝保留反应机会，扫视自动抽查同样暂停全班，5 秒无人作答只结算一次');
  }
  {
    const {
      room,
      players: [p],
      roll,
      tick,
      events,
    } = fixture();
    setFood(p, Food.Tofu);
    room.input(p, { kind: 'eat' });
    tick(1);
    near(room.state.suspicion, 0.76);
    setFood(p, Food.Gum);
    roll(0);
    room.state.suspicion = 0;
    tick(24);
    near(room.state.suspicion, 24 * 0.03);
    tick(1);
    near(room.state.suspicion, 25 * 0.03 + 0.6);
    assert.ok(events.some((e) => e.name === 'evt_bubble_pop'));
    pass('臭豆腐 100 气味与口香糖 2.5 秒泡泡爆雷');
  }
  {
    const {
      room,
      players: [p],
      events,
      tick,
    } = fixture();
    setFood(p, Food.Beef);
    room.state.suspicion = 39.5;
    room.input(p, { kind: 'eat' });
    tick(1);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    assert.ok(events.some((e) => e.name === 'evt_teacher_warn'));
    room.input(p, { kind: 'stop' });
    tick(9);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    near(room.state.warningRemaining!, 0.1);
    tick(1);
    assert.equal(room.state.teacherPhase, TeacherPhase.Turn);
    tick(4);
    assert.equal(room.state.teacherPhase, TeacherPhase.Scan);
    p.pub.suspicion = 80;
    room.input(p, { kind: 'eat' });
    tick(1);
    near(p.pub.suspicion, 82.8);
    near(room.students.get(p.pub.left)!.pub.suspicion, 0.5);
    near(room.students.get(p.pub.right)!.pub.suspicion, 0.5);
    room.input(p, { kind: 'read' });
    p.pub.faceRedness = 65;
    room.state.weather = Weather.Fog;
    tick(1);
    near(p.pub.suspicion, 82.8);
    room.state.weather = Weather.Sunny;
    tick(1);
    near(p.pub.suspicion, 84.3);
    pass('40% 预警整 1 秒后转身，80% 连坐，雾天与书本遮脸阈值');
  }
  {
    for (const releaseAtFirstWarning of [false, true]) {
      const { room, players: [p], events, tick } = fixture();
      const warnings = () => events.filter((event) => event.name === 'evt_teacher_warn').length;
      setFood(p, Food.Beef);
      room.input(p, { kind: 'eat' });
      tick(40);
      near(room.state.suspicion, 39.2);
      assert.equal(warnings(), 0);
      tick(1);
      near(room.state.suspicion, 40.18);
      assert.equal(warnings(), 1);
      if (releaseAtFirstWarning) room.input(p, { kind: 'stop' });
      tick(34);
      assert.equal(room.state.teacherPhase, TeacherPhase.Write);
      assert.equal(warnings(), 1);
      if (releaseAtFirstWarning) {
        room.input(p, { kind: 'eat' });
        tick(7);
        assert.ok(room.state.suspicion < 40);
        tick(1);
        assert.ok(room.state.suspicion >= 40);
        assert.equal(warnings(), 2);
        assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
      } else {
        room.input(p, { kind: 'stop' });
        tick(50);
        near(room.state.suspicion, 53.50);
        assert.equal(warnings(), 1);
        assert.equal(room.state.teacherPhase, TeacherPhase.Write);
        setFood(p, Food.Water);
        p.opened = true;
        room.input(p, { kind: 'eat' });
        tick(10);
        near(room.state.suspicion, 49.50);
        assert.equal(warnings(), 1);
        setFood(p, Food.Beef);
        room.input(p, { kind: 'eat' });
        tick(1);
        assert.equal(warnings(), 2);
      }
    }
    pass('持续进食跨过 40% 当步预警，冷却期重新上穿立即响应；松手下降穿过复查时点不会新发预警');
  }
  {
    const { room, players: [p], events, tick } = fixture();
    setFood(p, Food.Beef);
    room.input(p, { kind: 'eat' });
    tick(61);
    room.input(p, { kind: 'stop' });
    tick(14);
    assert.equal(room.state.teacherPhase, TeacherPhase.Write);
    assert.equal(events.filter((e) => e.name === 'evt_teacher_warn').length, 1);
    room.input(p, { kind: 'eat' });
    while (room.state.suspicion + 0.98 < 60) tick(1);
    assert.ok(room.state.suspicion < 60);
    tick(1);
    assert.ok(room.state.suspicion >= 60);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    assert.equal(events.filter((e) => e.name === 'evt_teacher_warn').length, 2);
    pass('老师回到板书后上穿 60% 立即进入暴怒预警');
  }
  {
    const { room, players: [p], events, tick } = fixture();
    setFood(p, Food.Beef);
    room.state.suspicion = 99.5;
    room.input(p, { kind: 'eat' });
    tick(60);
    near(room.state.suspicion, 100);
    assert.equal(events.filter((e) => e.name === 'evt_teacher_warn').length, 2);
    pass('怀疑度达到 100% 后仍有进食声，老师继续按暴怒频率复查');
  }
  {
    const {
      room,
      players: [p, n],
      roll,
      tick,
    } = fixture();
    tick(60);
    assert.equal(room.history.length, 5);
    roll(0);
    room.input(p, { kind: 'hand' });
    const quiz = p.quiz!;
    assert.ok(quiz.prompt.includes('刚才'));
    assert.ok(
      room.history.some((line) => line.text === quiz.choices[quiz.answer] && line.at >= room.elapsed - 2),
    );
    p.pub.suspicion = 55;
    room.input(p, { kind: 'eat' });
    room.state.phoneId = n.pub.id;
    room.input(n, { kind: 'throw', target: p.pub.id });
    tick(1);
    near(p.pub.suspicion, 55);
    near(p.progress, 0);
    assert.ok(!('answer' in room.privateState(p).quiz!));
    room.input(p, { kind: 'answer', quizId: quiz.id, choice: quiz.answer });
    near(p.pub.suspicion, 25);
    room.input(p, { kind: 'hand' });
    assert.equal(p.quiz, null);
    room.input(n, { kind: 'hand' });
    n.pub.suspicion = 80;
    tick(50);
    assert.equal(n.pub.status, 'OUT');
    assert.ok(!makeQuestion(Teacher.Chinese, room.history, room.elapsed, () => 0.99).prompt.includes('刚才'));
    pass('最近两秒真实课堂台词、答题保护、正确减 30、超时罚站、举手冷却');
  }
  {
    const { room, players: [a, b, c, d], tick, events } = fixture(0);
    setFood(b, Food.Beef);
    room.input(b, { kind: 'eat' });
    tick(5);
    room.state.suspicion = 39.9;
    tick(1);
    near(room.state.warningRemaining!, 1);
    const cooldown = room.privateState(a).cooldowns.peek;
    room.input(a, { kind: 'hand' });
    const q = a.quiz!;
    const before = structuredClone(room.state);
    const progress = b.progress;
    assert.equal(before.quizPause?.studentId, a.pub.id);
    assert.equal(b.pub.foodExposed, true);
    room.input(b, { kind: 'eat' });
    room.input(b, { kind: 'hand' });
    room.input(c, { kind: 'answer', quizId: q.id, choice: q.answer });
    room.input(d, { kind: 'peek', side: 'left' });
    room.finish();
    tick(49);
    near(room.state.quizPause!.remaining, 0.1);
    assert.deepEqual({ ...room.state, quizPause: before.quizPause }, before);
    assert.equal(room.elapsed, 0.6);
    assert.equal(b.progress, progress);
    near(room.privateState(a).cooldowns.peek, cooldown);
    assert.equal(room.privateState(b).quiz, null);
    room.input(a, { kind: 'answer', quizId: q.id, choice: q.answer });
    assert.equal(room.state.quizPause, null);
    room.input(a, { kind: 'answer', quizId: q.id, choice: q.answer });
    assert.equal(events.filter(e => e.name === 'evt_quiz_right').length, 1);
    tick(1);
    near(room.elapsed, 0.7);
    near(room.state.warningRemaining!, 0.9);
    assert.equal(b.progress, progress);
    room.input(b, { kind: 'eat' });
    tick(1);
    assert.ok(b.progress > progress);
    room.input(b, { kind: 'hand' });
    room.depart(b, true);
    assert.equal(room.state.quizPause, null);
    assert.equal(events.filter(e => e.name === 'evt_quiz_wrong').length, 1);
    // A bot is allowed to answer its own question while every other bot and the class clock are stopped.
    c.pub.bot = true;
    room.input(c, { kind: 'hand' });
    const frozen = room.elapsed;
    tick(9);
    assert.equal(room.privateState(c).quiz?.id, c.quiz!.id);
    tick(1);
    assert.equal(room.state.quizPause, null);
    assert.equal(room.elapsed, frozen);
    pass('唯一被提问者、全班动作与预警及课堂时钟冻结、私有作答/超时/退出/AI 作答和恢复后重新按住进食');
  }
  {
    const {
      room,
      players: [p, n, k],
      tick,
      events,
    } = fixture();
    setFood(p, Food.Water);
    room.state.phoneId = p.pub.id;
    room.input(p, { kind: 'eat' });
    tick(20);
    near(p.progress, (1.5 + 0.5 * 2) / 5);
    room.input(p, { kind: 'throw', target: n.pub.id });
    assert.equal(room.state.phoneId, n.pub.id);
    near(n.pub.suspicion, 35);
    room.input(n, { kind: 'throw', target: p.pub.id });
    assert.equal(room.state.phoneId, n.pub.id);
    assert.ok(events.some((e) => e.name === 'evt_timi_sound'));
    k.pub.status = 'FINISHED';
    p.pub.suspicion = 80;
    room.input(p, { kind: 'shout' });
    near(p.pub.suspicion, 80);
    room.state.remaining = 10;
    room.state.suspicion = 20;
    room.input(p, { kind: 'shout' });
    near(room.state.suspicion, 40);
    assert.equal(room.state.teacherPhase, TeacherPhase.Warn);
    assert.equal(events.filter((e) => e.name === 'evt_teacher_warn').length, 1);
    near(p.pub.suspicion, 95);
    near(n.pub.suspicion, 50);
    near(k.pub.suspicion, 0);
    room.input(p, { kind: 'shout' });
    near(p.pub.suspicion, 95);
    pass('连续吃 1.5 秒后持机双倍速度、Timi +35 及冷却、末十秒呐喊与完赛保护');
  }
  {
    const {
      room,
      players: [p, n],
      tick,
      results,
    } = fixture();
    p.foods = [Food.Water, Food.Gum, Food.Crispy];
    p.pub.completed = 2;
    p.progress = 0.9999;
    room.state.phoneId = p.pub.id;
    room.input(p, { kind: 'eat' });
    tick(1);
    assert.equal(p.pub.status, 'FINISHED');
    assert.notEqual(room.state.phoneId, p.pub.id);
    n.foods = [Food.Beef, Food.Tofu, Food.Soda];
    n.pub.completed = 1;
    room.finish();
    const board = results()!.results;
    assert.equal(board[0].id, p.pub.id);
    assert.deepEqual(
      board[0].foodPoints,
      p.foods.map((f) => Math.round(100 * FOOD_CONFIGS[f].difficulty)),
    );
    const loser = board.find((r) => r.id === n.pub.id)!;
    assert.equal(loser.mocks.length, 2);
    assert.ok(loser.mocks[0].includes('臭豆腐'));
    assert.ok(loser.mocks[1].includes('汽水'));
    pass('三份食物安全完赛、手机转移、按明细计分与针对剩余食物逐项嘲讽');
  }
}
type Typed<T extends S2CMessage['type']> = Extract<S2CMessage, { type: T }>;
class Peer {
  readonly inbox: S2CMessage[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => {
      if (this.inbox.length >= 300) this.inbox.shift();
      this.inbox.push(JSON.parse(d.toString()) as S2CMessage);
    });
  }
  static async open(port: number) {
    const ws = new WebSocket('ws://127.0.0.1:' + port);
    const peer = new Peer(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    return peer;
  }
  send(message: C2SMessage) {
    this.ws.send(JSON.stringify(message));
  }
  async wait<T extends S2CMessage['type']>(
    type: T,
    where: (m: Typed<T>) => boolean = () => true,
  ): Promise<Typed<T>> {
    for (let i = 0; i < 250; i++) {
      const msg = this.inbox.find((m) => m.type === type && where(m as Typed<T>));
      if (msg) return msg as Typed<T>;
      await sleep(10);
    }
    throw new Error('等待消息超时：' + type);
  }
}
async function networkCheck() {
  const server = await startServer(0, '127.0.0.1');
  const peers: Peer[] = [];
  try {
    for (let i = 0; i < 4; i++) peers.push(await Peer.open(server.port));
    const [host, ...others] = peers;
    host.send({ type: 'create', solo: false, nick: '班长', skin: 1 });
    const welcome = await host.wait('welcome');
    assert.match(welcome.code, /^\d{4}$/);
    for (const [i, p] of others.entries())
      p.send({ type: 'join', code: welcome.code, nick: '同学' + i, skin: i + 2 });
    await host.wait('public', (m) => m.state.players.length === 4);
    host.send({ type: 'start' });
    const room = server.manager.rooms.get(welcome.code)!;
    const secrets = await Promise.all(peers.map((p) => p.wait('private', (m) => m.state.foods.length === 3)));
    const publicKeys: (keyof PublicPlayer)[] = [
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
    ];
    for (const p of peers) {
      const own = await p.wait('welcome');
      assert.ok(p.inbox.every((m) => m.type !== 'private' || m.state.id === own.id));
      const pub = (await p.wait('public', (m) => m.state.phase === 'playing')).state;
      for (const seat of pub.players) {
        assert.deepEqual(Object.keys(seat).sort(), [...publicKeys].sort());
        assert.notEqual(seat.left, seat.right);
      }
      assert.ok(!('foods' in pub));
      assert.equal(pub.players.length, 4);
    }
    assert.equal(new Set(secrets.map((m) => m.state.id)).size, 4);
    pass('真实 ws 服务连接四个无头客户端，4 位房号、随机座位与私有食物隔离');
    host.send({ type: 'input', input: { kind: 'hand' } });
    const q = (await host.wait('private', (m) => m.state.quiz !== null)).state.quiz!;
    for (const p of others) {
      const paused = (await p.wait('public', m => m.state.quizPause?.studentId === welcome.id)).state;
      assert.deepEqual(Object.keys(paused.quizPause!).sort(), ['remaining', 'studentId']);
      assert.ok(!JSON.stringify(paused).includes(q.prompt));
    }
    assert.ok(others.every((p) => p.inbox.every((m) => m.type !== 'private' || m.state.quiz === null)));
    const expected = room.students.get(welcome.id)!.quiz!.answer;
    host.send({ type: 'input', input: { kind: 'answer', quizId: q.id, choice: expected } });
    await host.wait('effect', (m) => m.name === 'evt_quiz_right');
    host.send({ type: 'ping', time: 100 });
    await host.wait('pong', (m) => m.time === 100);
    const old = await peers[1].wait('welcome');
    const oldFood = secrets[1].state.foods;
    peers[1].send({ type: 'input', input: { kind: 'hand' } });
    const beforeDrop = (await peers[1].wait('private', (m) => m.state.quiz !== null)).state.quiz!;
    peers[1].ws.terminate();
    await host.wait('public', (m) => m.state.players.some((p) => p.id === old.id && !p.online));
    const resumed = await Peer.open(server.port);
    peers.push(resumed);
    resumed.send({ type: 'resume', code: old.code, token: old.token });
    assert.equal((await resumed.wait('welcome')).id, old.id);
    const recovered = (await resumed.wait('private')).state;
    assert.deepEqual(recovered.foods, oldFood);
    assert.equal(recovered.quiz?.id, beforeDrop.id);
    assert.ok(recovered.quiz!.remaining <= beforeDrop.remaining);
    pass('WebSocket 私有答题、延迟回声、断线保座及凭证重连全量同步');
    // Fast-forward the production 100ms simulation after fixing the final hazards.
    const p = room.students.get(welcome.id)!;
    setFood(p, Food.Tofu);
    p.pub.completed = 1;
    await fastForward(room);
    const settlement = await host.wait('settlement');
    assert.equal(settlement.results.length, 4);
    assert.equal(server.manager.rooms.size, 0);
    assert.equal(room.students.size, 0);
    assert.equal(room.history.length, 0);
    for (const session of server.manager.sessions.values()) {
      assert.equal(session.room, undefined);
      assert.equal(session.student, undefined);
    }
    pass('120 秒结算下发并释放房间、学生、台词及连接上的房间引用');
    host.inbox.length = 0;
    host.send({ type: 'create', solo: true, nick: '独自开课', skin: 2 });
    const solo = await host.wait('public', (m) => m.state.phase === 'playing');
    assert.equal(solo.state.players.filter((p) => p.bot).length, 3);
    const soloRoom = server.manager.rooms.get(solo.state.code)!;
    const user = soloRoom.students.get(solo.state.hostId)!;
    user.pub.status = 'OUT';
    host.send({ type: 'settle' });
    await host.wait('settlement');
    assert.equal(server.manager.rooms.size, 0);
    pass('同连接再开单人房、AI 补足四席、真人出局立即结算');
  } finally {
    for (const p of peers) p.ws.terminate();
    await server.close();
  }
}
async function matchingCheck() {
  const server = await startServer(0, '127.0.0.1');
  const peers: Peer[] = [];
  const open = async () => {
    const peer = await Peer.open(server.port);
    peers.push(peer);
    return peer;
  };
  const match = async (options: RoomOptions) => {
    const peer = await open();
    peer.send({ type: 'match', nick: '匹配同学', skin: 1, ...options });
    const welcome = await peer.wait('welcome');
    return { peer, code: welcome.code };
  };
  try {
    const malformed = await open();
    for (const options of [{ sequenceLength: 0 }, { sequenceLength: 6 }, { foodPool: [] }]) {
      malformed.inbox.length = 0;
      malformed.send({ type: 'match', nick: '测试', skin: 1, ...options });
      await malformed.wait('error');
    }
    assert.equal(server.manager.rooms.size, 0);
    const trio: RoomOptions = { humanTarget: 3, sequenceLength: 1, foodPool: [Food.Gum, Food.Spicy] };
    const first = await match(trio);
    first.peer.send({ type: 'start' });
    await first.peer.wait('error');
    malformed.send({ type: 'join', code: first.code, skin: 2, nick: '试图插队' });
    await malformed.wait('error', (m) => m.message.includes('快速匹配'));
    const pair = await match({ ...trio, humanTarget: 2 });
    const long = await match({ ...trio, sequenceLength: 5 });
    const otherPool = await match({ ...trio, foodPool: [Food.Water] });
    assert.equal(new Set([pair.code, long.code, otherPool.code, first.code]).size, 4);
    const second = await match({ ...trio, foodPool: [Food.Spicy, Food.Gum] });
    assert.equal(second.code, first.code);
    const inLobby = await first.peer.wait('public', (m) => m.state.players.length === 2);
    assert.equal(inLobby.state.phase, 'lobby');
    const third = await match(trio);
    const fourth = await match({ ...trio, humanTarget: 2 });
    assert.equal(third.code, first.code);
    assert.equal(fourth.code, pair.code);
    for (const [p, count] of [
      [third, 3],
      [fourth, 2],
    ] as const) {
      const playing = (await p.peer.wait('public', (m) => m.state.phase === 'playing')).state;
      assert.equal(playing.humanTarget, count);
      assert.equal(playing.sequenceLength, 1);
      assert.equal(playing.players.filter((x) => x.bot).length, 4 - count);
      const own = (await p.peer.wait('private', (m) => m.state.foods.length > 0)).state;
      assert.equal(own.foods.length, 1);
      assert.ok([Food.Spicy, Food.Gum].includes(own.foods[0]));
      assert.ok(!JSON.stringify(playing).includes('"foods"'));
    }
    pass('真实 WebSocket 双人/三人匹配按目标人数自动开课、按设置分队，禁止提前开课与房号插队');
    first.peer.send({ type: 'input', input: { kind: 'eat' } });
    second.peer.send({ type: 'input', input: { kind: 'eat' } });
    const began = await Promise.all(
      [first, second].map((p) => p.peer.wait('private', (m) => m.state.progress > 0.02)),
    );
    first.peer.send({ type: 'input', input: { kind: 'read' } });
    const covered = await first.peer.wait('public', (m) =>
      m.state.players.some((p) => p.id === began[0].state.id && p.action === Action.Read),
    );
    assert.equal(covered.state.players.find((p) => p.id === began[0].state.id)?.foodExposed, false);
    const frozen = server.manager.rooms.get(first.code)!.students.get(began[0].state.id)!.progress;
    await second.peer.wait('private', (m) => m.state.progress > began[1].state.progress + 0.025);
    assert.equal(server.manager.rooms.get(first.code)!.students.get(began[0].state.id)!.progress, frozen);
    const thirdId = (await third.peer.wait('welcome')).id;
    near(server.manager.rooms.get(first.code)!.students.get(thirdId)!.progress, 0);
    assert.ok(
      [first, second, third].every((p) =>
        p.peer.inbox
          .filter((m) => m.type === 'private')
          .every((m) => m.state.id === p.peer.inbox.find((e) => e.type === 'welcome')?.id),
      ),
    );
    pass('三真人实联：两人可同时吃，第一人举书后第二人继续推进，第三人保持零进度并只收到自己的序列');
  } finally {
    for (const p of peers) p.ws.terminate();
    await server.close();
  }
}
async function fastForward(room: ClassroomRoom) {
  while (room.state.phase === 'playing') {
    for (let i = 0; i < 20; i++) room.tick();
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}
async function playClass(port: number, rooms: Map<string, ClassroomRoom>, round: number) {
  const peers: Peer[] = [];
  try {
    const count = round % 2 === 0 ? 2 : 4;
    for (let i = 0; i < count; i++) peers.push(await Peer.open(port));
    const host = peers[0];
    if (count === 2) {
      host.send({ type: 'create', solo: false, nick: '双人房主', skin: 1 });
      const welcome = await host.wait('welcome');
      peers[1].send({ type: 'join', code: welcome.code, nick: '双人同桌', skin: 2 });
      await host.wait('public', (m) => m.state.phase === 'lobby' && m.state.players.length === 2);
      host.send({ type: 'start' });
    } else peers.forEach((p, i) => p.send({ type: 'match', nick: '匹配同学' + i, skin: i + 1 }));
    const joined = await Promise.all(peers.map((p) => p.wait('public', (m) => m.state.phase === 'playing')));
    const state = joined[0].state;
    assert.ok(joined.every((m) => m.state.code === state.code));
    assert.equal(state.players.filter((p) => p.bot).length, 4 - count);
    const room = rooms.get(state.code)!;
    // Keep both humans in the room for the full timed memory sample. Bots still eat and take cover,
    // but random repeated gaze/phone attacks would occasionally eliminate the last idle human early.
    Object.assign(room, { random: () => 0.5 });
    await fastForward(room);
    const boards = await Promise.all(peers.map((p) => p.wait('settlement')));
    assert.ok(boards.every((m) => m.results.length === 4));
    near(room.elapsed, 120);
  } finally {
    await Promise.all(
      peers.map(
        (p) =>
          new Promise<void>((resolve) => {
            if (p.ws.readyState === WebSocket.CLOSED) {
              resolve();
              return;
            }
            p.ws.once('close', resolve);
            p.ws.close();
          }),
      ),
    );
  }
}
const timeoutCount = () => process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
async function memoryCheck() {
  const collect = global.gc;
  assert.ok(collect, '请通过 npm test 启用 --expose-gc');
  const beforeTimers = timeoutCount();
  const server = await startServer(0, '127.0.0.1');
  const serverTimers = timeoutCount();
  assert.equal(serverTimers - beforeTimers, 2);
  const mib = (bytes: number) => (bytes / 1048576).toFixed(2);
  collect();
  const initial = process.memoryUsage().heapUsed;
  let maxBefore = 0,
    last = initial,
    observedReclaim = false;
  try {
    for (let round = 1; round <= 10; round++) {
      await playClass(server.port, server.manager.rooms, round);
      for (let i = 0; i < 100 && server.manager.sessions.size; i++) await sleep(5);
      assert.deepEqual(server.manager.diagnostics(), { rooms: 0, routes: 0, sessions: 0, matchQueue: 0 });
      assert.equal(timeoutCount(), serverTimers);
      const before = process.memoryUsage().heapUsed;
      maxBefore = Math.max(maxBefore, before);
      collect();
      last = process.memoryUsage().heapUsed;
      if (last < before) observedReclaim = true;
      console.log(
        '  第 ' +
          round +
          ' 局 · GC 前/后堆 ' +
          mib(before) +
          ' / ' +
          mib(last) +
          ' MiB · 房间/路由/连接 0/0/0 · 服务定时器 ' +
          serverTimers,
      );
    }
    assert.ok(observedReclaim);
  } finally {
    await server.close();
  }
  assert.equal(timeoutCount(), beforeTimers);
  console.log(
    '  初始堆 ' +
      mib(initial) +
      ' MiB，局末采样峰值 ' +
      mib(maxBefore) +
      ' MiB，末局回收后 ' +
      mib(last) +
      ' MiB',
  );
  pass('同进程十局各跑满 120 秒，双人补两 AI 与四人快配，客户端全退，无房间/路由/会话/匹配或新增定时器残留');
}
async function hapticsCheck() {
  for (const platform of ['wx', 'tap'] as const) {
    const mini = installMiniPlatform(platform);
    try {
      const {
        room,
        players: [student],
        tick,
        events,
      } = fixture();
      room.state.suspicion = 65;
      room.input(student, { kind: 'eat' });
      tick(1);
      assert.equal(events[0]?.name, 'evt_teacher_warn');
      PlatformAdapter.vibrateWarning();
      assert.deepEqual(mini.pulses, ['short']);
      await sleep(140);
      assert.deepEqual(mini.pulses, ['short', 'short']);
      tick(12);
      assert.ok(events.some((e) => e.name === 'evt_teacher_turn_done' && e.text === 'angry'));
      PlatformAdapter.vibrateDanger();
      assert.deepEqual(mini.pulses, ['short', 'short', 'long']);
    } finally {
      mini.restore();
    }
  }
  pass('wx 与 tap 运行桩验证双短震及气头扫视长震调用');
}
async function main() {
  coreChecks();
  await hapticsCheck();
  await networkCheck();
  await matchingCheck();
  await memoryCheck();
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
