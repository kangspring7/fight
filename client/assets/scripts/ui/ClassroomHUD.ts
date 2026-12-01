import { BlockInputEvents, Color, Graphics, Node, Vec3 } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { NetClient } from '../core/NetClient';
import {
  Action,
  Effect,
  FOOD_CONFIGS,
  Food,
  Intent,
  PrivatePlayerState,
  PublicRoomState,
  TeacherPhase,
  TEACHER_CONFIGS,
  Weather,
  WEATHER_CONFIGS,
} from '../protocol';
import { InkWeatherStage, seatPoint } from '../actors/InkWeatherStage';
import { StudentActor } from '../actors/StudentActor';
import { TeacherActor } from '../actors/TeacherActor';
import {
  box,
  button,
  cinnabar,
  holdButton,
  ink,
  label,
  Layout,
  line,
  muted,
  node,
  pale,
  panel,
  paper,
  seal,
} from './InkUI';
import { QuizModal } from './QuizModal';

export class ClassroomHUD {
  readonly n: Node;
  readonly stage: InkWeatherStage;
  readonly teacher: TeacherActor;
  private actors = new Map<string, StudentActor>();
  private room?: PublicRoomState;
  private personal?: PrivatePlayerState;
  private clock;
  private lesson;
  private warning;
  private gauge: Graphics;
  private foodGauge: Graphics;
  private food;
  private hint;
  private controls: Node;
  private eat;
  private left;
  private right;
  private stare;
  private book;
  private hand;
  private water;
  private phone;
  private shout;
  private early;
  private quiz: QuizModal;
  private chooser?: Node;
  private choosing?: 'throw' | 'stare';
  private held: 'eat' | 'water' | null = null;
  private flight?: { n: Node; start: Vec3; end: Vec3; elapsed: number };
  private lineNo = -1;
  private elapsed = 0;
  private settled = false;
  constructor(
    parent: Node,
    private layout: Layout,
    private net: NetClient,
    private audio: AudioManager,
  ) {
    const { w, h, portrait } = layout;
    this.n = node(parent, '课堂');
    this.clock = label(this.n, '', -w * 0.24, h / 2 - 30, 22, w * 0.46, 37);
    this.warning = label(this.n, '', w * 0.25, h / 2 - 27, 16, w * 0.43, 28, seal);
    this.gauge = node(this.n, '老师怀疑度', w * 0.25, h / 2 - 45).addComponent(Graphics);
    this.lesson = label(this.n, '', 0, h / 2 - 86, 20, w - 45, 58, muted);
    this.stage = new InkWeatherStage(this.n);
    this.stage.n.setPosition(0, portrait ? 124 : 65, 0);
    const sceneScale = Math.min((w - 28) / 900, (portrait ? 400 : 364) / 506.25);
    this.stage.n.setScale(sceneScale, sceneScale, 1);
    this.teacher = new TeacherActor(this.stage.instructor, audio, (a, t) => this.stage.shakeCamera(a, t));
    this.teacher.rig.n.setPosition(0, -40, 0);
    this.teacher.rig.n.setScale(3.4, 3.4, 1);
    this.controls = node(this.n, '课桌抽屉', 0, portrait ? -159 : -194);
    this.food = label(this.controls, '', 0, portrait ? 104 : 65, 20, w - 40, 34);
    this.foodGauge = node(this.controls, '当前食物进度', 0, portrait ? 82 : 44).addComponent(
      Graphics,
    );
    this.hint = label(this.controls, '', 0, portrait ? 56 : 23, 15, w - 45, 31, muted);
    const act = (input: Intent) => this.intent(input);
    const hold = (kind: 'eat' | 'water') => {
      if (this.room?.quizPause || this.personal?.quiz) return;
      this.held = kind;
      act({ kind });
    };
    const end = (kind: 'eat' | 'water') => {
      if (this.held === kind) this.stopHold();
    };
    const topY = portrait ? 0 : -22;
    this.eat = holdButton(
      this.controls,
      '按住偷吃',
      -w * 0.27,
      topY,
      w * 0.39,
      () => hold('eat'),
      () => end('eat'),
    );
    this.water = holdButton(
      this.controls,
      '按住喝水',
      w * 0.09,
      topY,
      w * 0.27,
      () => hold('water'),
      () => end('water'),
    );
    this.book = button(this.controls, '举书遮挡', w * 0.36, topY, w * 0.22, 46, () => {
      // A later release of the eating finger must not lower the book.
      this.held = null;
      act({ kind: 'read' });
    });
    const midY = topY - 57;
    this.left = button(this.controls, '← 左瞄', -w * 0.365, midY, w * 0.21, 43, () =>
      act({ kind: 'peek', side: 'left' }),
    );
    this.right = button(this.controls, '右瞄 →', -w * 0.122, midY, w * 0.21, 43, () =>
      act({ kind: 'peek', side: 'right' }),
    );
    this.hand = button(this.controls, '举手回答', w * 0.365, midY, w * 0.21, 43, () =>
      act({ kind: 'hand' }),
    );
    this.stare = button(
      this.controls,
      '盯住同学',
      w * 0.122,
      midY,
      w * 0.21,
      43,
      () => this.pickTarget('stare'),
      true,
    );
    const lastY = midY - 53;
    this.phone = button(
      this.controls,
      '甩出手机',
      -w * 0.27,
      lastY,
      w * 0.3,
      40,
      () => this.pickTarget('throw'),
      true,
    );
    this.shout = button(
      this.controls,
      '大喊下课倒计时！',
      w * 0.11,
      lastY,
      w * 0.37,
      40,
      () => act({ kind: 'shout' }),
      true,
    );
    button(this.controls, '嘘', w * 0.39, lastY, w * 0.12, 40, () =>
      act({ kind: 'emote', text: '🤫' }),
    );
    this.early = button(
      this.n,
      '立即结算',
      0,
      -h / 2 + 85,
      210,
      45,
      () => net.send({ type: 'settle' }),
      true,
    );
    this.early.n.active = false;
    this.quiz = new QuizModal(this.n, layout, (quizId, choice) =>
      act({ kind: 'answer', quizId, choice }),
    );
  }
  private intent(input: Intent) {
    const pause = this.room?.quizPause;
    if (pause && (input.kind !== 'answer' || pause.studentId !== this.net.id)) return;
    this.net.send({ type: 'input', input });
  }
  stopHold() {
    if (this.held) {
      this.held = null;
      this.intent({ kind: 'stop' });
    }
  }
  private meter(g: Graphics, value: number, width: number, marks: boolean) {
    g.clear();
    box(g, -width / 2, -3, width, 6, pale, 3);
    if (value > 0)
      box(g, -width / 2, -3, width * Math.min(1, value), 6, value >= 0.6 && marks ? cinnabar : ink);
    if (marks)
      for (const mark of [0.4, 0.6])
        line(g, [(mark - 0.5) * width, -6, (mark - 0.5) * width, 6], seal, 2);
  }
  setPublic(st: PublicRoomState) {
    this.room = st;
    if (st.quizPause) {
      this.held = null;
      this.dismissChooser();
    }
    this.clock.string =
      Math.floor(Math.ceil(st.remaining) / 60) +
      ':' +
      String(Math.ceil(st.remaining) % 60).padStart(2, '0') +
      '  ·  ' +
      WEATHER_CONFIGS[st.weather].name +
      '  ·  ' +
      this.net.latency +
      'ms';
    const watched = st.players.find((p) => p.id === st.focusId);
    const attention = watched
      ? watched.id === this.net.id
        ? '老师在看你'
        : '老师在看' + watched.nick
      : '老师怀疑度';
    const reaction = st.warningRemaining === undefined ? '' : st.warningRemaining.toFixed(1) + ' 秒 · ';
    const warning = st.teacherPhase === TeacherPhase.Warn ? '回头预警 · ' + reaction : '';
    this.warning.string = warning + attention + '   ' + Math.floor(st.suspicion) + '%';
    this.meter(this.gauge, st.suspicion / 100, this.layout.w * 0.39, true);
    if (st.lineNo !== this.lineNo) {
      if (this.lineNo >= 0) this.audio.playOneShot('lecture');
      this.lineNo = st.lineNo;
    }
    this.lesson.string = TEACHER_CONFIGS[st.teacher].name + '   “' + st.line + '”';
    this.audio.setWeather(
      st.weather === Weather.Rain ? 'rainy' : st.weather === Weather.Fog ? 'foggy' : 'sunny',
    );
    const listeningTo = watched ?? st.players.find(
      (p) => p.status === 'ACTIVE' && [Action.Slurp, Action.Crunch, Action.Drink].includes(p.action),
    );
    const gaze = listeningTo ? (listeningTo.seat - 1.5) / 1.5 : 0;
    this.teacher.set(st.teacher, st.teacherPhase, st.suspicion, gaze, st.warningRemaining);
    this.teacher.rig.setPaused(!!st.quizPause);
    if (st.quizPause) {
      // A reconnect can finish loading the art while the class is still paused.
      this.teacher.update(0);
      this.stage.update(0, st.weather);
    }
    this.stage.seats(st.players, st.focusId);
    for (const p of st.players) {
      let actor = this.actors.get(p.id);
      if (!actor) {
        actor = new StudentActor(
          this.stage.students, this.audio,
          (a, t) => this.stage.shakeCamera(a, t),
          (seat, drawn) => this.stage.setDeskOccupiedByArt(seat, drawn),
        );
        this.actors.set(p.id, actor);
      }
      const layer = p.status === 'OUT' ? this.stage.backRow : this.stage.students;
      if (actor.n.parent !== layer) actor.n.setParent(layer);
      const food = this.personal?.foods[this.personal.index];
      actor.set(
        p,
        p.id === this.net.id,
        p.id === st.phoneId,
        p.id === this.net.id ? (this.held === 'water' ? Food.Water : food) : undefined,
        p.id === st.focusId,
      );
      actor.rig.setPaused(!!st.quizPause);
      if (st.quizPause) actor.update(0);
    }
    this.refresh();
  }
  setPrivate(p: PrivatePlayerState) {
    if (p.id !== this.net.id) return;
    this.personal = p;
    if (p.quiz) this.held = null;
    this.refresh();
  }
  private refresh() {
    const p = this.personal,
      st = this.room;
    if (!st) return;
    const pause = st.quizPause;
    const answering = pause?.studentId === this.net.id;
    const question = (answering || pause === undefined) ? p?.quiz ?? null : null;
    const name = st.players.find((student) => student.id === pause?.studentId)?.nick;
    this.quiz.set(question, pause ? (answering ? '你' : name ?? '同学') : '', pause?.remaining);
    if (!p) {
      this.controls.active = false;
      return;
    }
    const me = st.players.find((s) => s.id === this.net.id);
    if (!me) return;
    const canAct = me.status === 'ACTIVE' && !this.settled && !pause && !question;
    this.controls.active = canAct;
    this.early.n.active = me.status !== 'ACTIVE' && st.solo && !this.settled && !pause;
    this.water.n.active = p.emergencyWater;
    this.phone.n.active = st.phoneId === me.id;
    this.stare.n.active = st.focusId === me.id && canAct && !p.quiz;
    if (
      !canAct ||
      p.quiz ||
      (this.choosing === 'throw' && !this.phone.n.active) ||
      (this.choosing === 'stare' && !this.stare.n.active)
    )
      this.dismissChooser();
    this.book.caption.string = me.action === Action.Read ? '课本已挡好' : '举书遮挡';
    this.shout.n.active = st.remaining <= 10 && me.suspicion >= 80;
    const current = p.foods[p.index];
    this.food.string =
      '个人目标 ' +
      p.index +
      '/' +
      p.foods.length +
      '   ' +
      p.foods
        .map((f, i) =>
          i < p.index
            ? '✓ ' + FOOD_CONFIGS[f].name
            : i === p.index
              ? '【' + FOOD_CONFIGS[f].name + '】'
              : '锁 · 第' + (i + 1) + '样',
        )
        .join('   ');
    this.hint.string = current
      ? (st.focusId === me.id && me.foodExposed
          ? '食物露在桌上，举书遮挡或盯住同学'
          : FOOD_CONFIGS[current].hint) +
        '   ·   剩余 ' +
        Math.ceil((1 - p.progress) * 100) +
        '%'
      : '全部吃完';
    this.meter(this.foodGauge, p.progress, this.layout.w * 0.48, false);
    const cd = (title: string, delay: number) =>
      delay > 0 ? title + ' ' + Math.ceil(delay) + 's' : title;
    this.left.caption.string = cd('← 左瞄', p.cooldowns.peek);
    this.right.caption.string = cd('右瞄 →', p.cooldowns.peek);
    this.stare.caption.string = cd('盯住同学', p.cooldowns.peek);
    this.hand.caption.string = cd('举手答题', p.cooldowns.hand);
    this.phone.caption.string = cd('开机甩手机', p.cooldowns.phone);
    this.shout.caption.string = cd('大喊下课倒计时！', p.cooldowns.shout);
    this.eat.caption.string =
      current === Food.Water || current === Food.Soda ? '按住畅饮' : '按住偷吃';
  }
  private dismissChooser() {
    this.chooser?.destroy();
    this.chooser = undefined;
    this.choosing = undefined;
  }
  private pickTarget(kind: 'throw' | 'stare') {
    const cooldown =
      kind === 'throw' ? this.personal?.cooldowns.phone : this.personal?.cooldowns.peek;
    if (this.chooser || !this.room || this.room.quizPause || cooldown) return;
    const overlay = panel(
      this.n,
      kind === 'throw' ? '选择接手机的同学' : '选择盯住的同学',
      0,
      0,
      this.layout.w,
      this.layout.h,
      new Color(35, 42, 38, 165),
      0,
    );
    this.chooser = overlay;
    this.choosing = kind;
    overlay.addComponent(BlockInputEvents);
    const card = panel(overlay, '同桌名单', 0, 0, 430, 310, paper);
    label(card, kind === 'throw' ? '把手机甩给谁？' : '盯住哪位同学？', 0, 118, 25, 370, 40);
    this.room.players
      .filter((p) => p.id !== this.net.id && p.status === 'ACTIVE')
      .forEach((p, i) => {
        button(card, p.nick, 0, 57 - i * 53, 320, 43, () => {
          this.dismissChooser();
          if (!this.room?.players.some((seat) => seat.id === p.id && seat.status === 'ACTIVE'))
            return;
          this.stopHold();
          this.intent({ kind, target: p.id });
        });
      });
    button(card, '取消', 0, -114, 160, 36, () => this.dismissChooser());
  }
  effect(event: Effect, id?: string, target?: string, text?: string) {
    if (!id) {
      this.teacher.effect(event, text);
      return;
    }
    this.actors.get(id)?.effect(event, text);
    if (event === 'evt_timi_sound' && target) {
      const from = this.actors.get(id)?.n,
        to = this.actors.get(target)?.n;
      if (!from || !to) return;
      this.flight?.n.destroy();
      const phone = panel(this.stage.room, '飞行手机', 0, 0, 18, 28, ink, 4);
      box(phone.getComponent(Graphics)!, -6, -9, 12, 17, pale, 2);
      this.flight = {
        n: phone,
        start: from.position.clone(),
        end: to.position.clone(),
        elapsed: 0,
      };
    }
  }
  beginSettlement() {
    this.stopHold();
    this.settled = true;
    this.controls.active = false;
    this.early.n.active = false;
    this.quiz.set(null);
    this.dismissChooser();
    this.audio.setWeather();
    this.teacher.rig.setPaused(false);
    for (const actor of this.actors.values()) actor.rig.setPaused(false);
    if (this.room) this.teacher.set(this.room.teacher, TeacherPhase.End);
  }
  mockAt(result: { seat: number; row: number; nick: string }, text: string) {
    const pos = seatPoint(result.seat, result.row);
    this.teacher.approach(pos.x, pos.y);
    this.lesson.string = result.nick + '，' + text;
  }
  update(dt: number) {
    this.quiz.update(dt);
    if (this.room?.quizPause && !this.settled) return;
    this.elapsed += dt;
    if (this.room) this.stage.update(dt, this.room.weather);
    this.teacher.update(dt);
    for (const actor of this.actors.values()) actor.update(dt);
    if (this.shout.n.active) this.shout.n.angle = Math.sin(this.elapsed * 22) * 2;
    if (this.flight) {
      const f = this.flight;
      f.elapsed += dt;
      const t = Math.min(1, f.elapsed / 0.6);
      f.n.setPosition(
        f.start.x + (f.end.x - f.start.x) * t,
        f.start.y + (f.end.y - f.start.y) * t + 35 + 88 * 4 * t * (1 - t),
        0,
      );
      f.n.angle = t * 300;
      if (t === 1) {
        f.n.destroy();
        this.flight = undefined;
      }
    }
  }
}
