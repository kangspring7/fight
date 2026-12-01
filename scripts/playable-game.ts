import { ClassroomRoom, Student } from '../server/src/ClassroomRoom';
import { NetClient } from '../client/assets/scripts/core/NetClient';
import {
  Action,
  C2SMessage,
  Effect,
  Food,
  FOOD_CONFIGS,
  Intent,
  PrivatePlayerState,
  PublicRoomState,
  Result,
  RoomOptions,
  S2CMessage,
  TeacherPhase,
  Weather,
  WEATHER_CONFIGS,
} from '../shared/protocol';
import { ClassroomStage, actionName } from './classroom-stage';

interface Mixer {
  unlock(): Promise<void>;
  one(name: string, volume?: number): void;
  loop(channel: string, name: string | null, volume?: number): void;
  stop(): void;
}
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const btn = (id: string) => el(id) as HTMLButtonElement;
const show = (id: string, visible: boolean) => {
  el(id).hidden = !visible;
};
const set = (id: string, text: string) => {
  if (el(id).textContent !== text) el(id).textContent = text;
};
const ambience = {
  [Weather.Sunny]: 'sunny',
  [Weather.Rain]: 'rainy',
  [Weather.Fog]: 'foggy',
};
const phaseTitle = {
  [TeacherPhase.Write]: '老师板书',
  [TeacherPhase.Warn]: '回头预警',
  [TeacherPhase.Turn]: '老师转身',
  [TeacherPhase.Scan]: '老师扫视',
  [TeacherPhase.Back]: '转回黑板',
  [TeacherPhase.End]: '下课结算',
};
const sounds: Partial<Record<Effect, [string, string]>> = {
  evt_slurp_loop: ['slurp', '呲溜～'],
  evt_bite_crunch: ['crunch', '咔嚓'],
  evt_spicy: ['spicy', '嚼嚼'],
  evt_bottle_open: ['water_open', '啪咔'],
  evt_soda_open: ['soda_open', '呲——'],
  evt_bubble_pop: ['bubble', '啪！'],
  evt_burp: ['burp', '嗝！'],
  evt_stink_wave: ['tofu', '臭气'],
  evt_timi_sound: ['timi', 'Timi！'],
  evt_shout: ['shout', '下课啦！'],
  evt_stare: ['gaze', '看那边！'],
  evt_punish: ['wrong', '罚站'],
  evt_quiz_right: ['correct', '答对了'],
  evt_quiz_wrong: ['wrong', '答错了'],
  evt_teacher_turn_done: ['scan', ''],
};

export class PlaySession {
  private ui: 'setup' | 'queue' | 'playing' | 'results' = 'setup';
  private visible = false;
  private local?: ClassroomRoom;
  private student?: Student;
  private net: NetClient;
  private myId = '';
  private state?: PublicRoomState;
  private personal?: PrivatePlayerState;
  private held: 'eat' | 'water' | null = null;
  private targeting: 'stare' | 'throw' | null = null;
  private targetKey = '';
  private sequenceKey = '';
  private quizId = '';
  private quizSubmitted = false;
  private sceneTime = 0;
  private stage: ClassroomStage;
  private readonly announce = (message: string) => set('status', message);
  constructor(
    ctx: CanvasRenderingContext2D,
    art: Record<string, HTMLImageElement>,
    private audio: Mixer,
  ) {
    this.stage = new ClassroomStage(ctx, art);
    this.net = new NetClient(
      (msg) => this.receive(msg),
      (message) => {
        if (message === '连接失败，请检查地址与服务器' && this.ui === 'queue' && !this.myId) {
          this.leave();
          this.announce('无法连接房间服务。请确认 npm run play 已启动，或选择单人练习。');
        } else this.announce(message);
      },
      () => this.leave(),
    );
    input('server').value =
      location.protocol === 'http:' || location.protocol === 'https:'
        ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host
        : 'ws://localhost:8787';
    for (const f of Object.values(Food)) {
      const label = document.createElement('label'),
        check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = true;
      check.value = f;
      label.append(check, FOOD_CONFIGS[f].name);
      el('pool').append(label);
    }
    for (const id of ['practice', 'match', 'create', 'join'] as const)
      btn(id).onclick = () => this.enter(id);
    btn('startRoom').onclick = () => this.net.send({ type: 'start' });
    for (const id of ['cancelQueue', 'leave', 'again']) btn(id).onclick = () => this.leave();
    btn('early').onclick = () => {
      if (this.local) this.local.finish();
      else this.net.send({ type: 'settle' });
    };
    btn('cover').onclick = () => this.cover();
    btn('gaze').onclick = () => this.targets('stare');
    btn('phone').onclick = () => this.targets('throw');
    btn('shout').onclick = () => this.send({ kind: 'shout' });
    btn('hand').onclick = () => {
      this.held = null;
      this.send({ kind: 'hand' });
    };
    for (const id of ['eat', 'water'] as const) {
      const button = btn(id);
      button.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.hold(id);
      };
      const end = () => {
        if (this.held === id) this.release();
      };
      button.onpointerup = end;
      button.onpointercancel = end;
      button.onlostpointercapture = end;
      button.onclick = (e) => {
        if (e.detail === 0) {
          if (this.held === id) this.release();
          else this.hold(id);
        }
      };
    }
  }
  get busy() {
    return this.ui === 'queue' || this.ui === 'playing';
  }
  get playing() {
    return this.ui === 'playing';
  }
  display(visible: boolean) {
    this.visible = visible;
    document.body.classList.toggle('in-class', visible && this.ui === 'playing');
    show('setup', visible && this.ui === 'setup');
    show('queue', visible && this.ui === 'queue');
    show('desk', visible && this.ui === 'playing');
    show('results', visible && this.ui === 'results');
    if (!visible || this.ui !== 'playing') {
      show('quizSheet', false);
      show('quizWait', false);
    }
    btn('auto').disabled = this.busy;
  }
  private settings(): RoomOptions {
    const foodPool = Array.from(
      document.querySelectorAll<HTMLInputElement>('#pool input:checked'),
      (c) => c.value as Food,
    );
    if (!foodPool.length) throw Error('请至少选择一种候选食物。');
    return {
      humanTarget: Number(input('party').value) as 2 | 3 | 4,
      sequenceLength: Number(input('length').value),
      foodPool,
    };
  }
  private enter(kind: 'practice' | 'match' | 'create' | 'join') {
    if (this.busy) return;
    const nick = input('nickname').value.trim() || '同桌',
      skin = 1 + Math.floor(Math.random() * 4);
    const code = input('joinCode').value.trim(),
      url = input('server').value.trim();
    if (kind === 'join' && !/^\d{4}$/.test(code)) {
      this.announce('请输入四位房间号。');
      return;
    }
    if (kind !== 'practice' && !/^wss?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(url)) {
      this.announce('请填写有效的房间服务地址。');
      return;
    }
    let opts: RoomOptions = {};
    try {
      if (kind !== 'join') opts = this.settings();
    } catch (error) {
      this.announce(String((error as Error).message));
      return;
    }
    void this.audio.unlock().catch(() => this.announce('点击声音按钮可重新开启音频。'));
    this.leave();
    this.ui = 'queue';
    this.display(true);
    set('queueText', '正在连接教室…');
    if (kind === 'practice') {
      const room = new ClassroomRoom(
        '0000',
        true,
        {
          send: (id, msg) => {
            if (id === this.myId) this.receive(JSON.parse(JSON.stringify(msg)) as S2CMessage);
          },
          ended: () => {
            this.local = undefined;
            this.student = undefined;
          },
        },
        Math.random,
        opts,
      );
      this.local = room;
      this.student = room.add(nick, skin);
      this.myId = this.student.pub.id;
      room.start();
      return;
    }
    const msg: C2SMessage =
      kind === 'join'
        ? { type: 'join', code, nick, skin }
        : kind === 'match'
          ? { type: 'match', nick, skin, ...opts }
          : { type: 'create', solo: false, nick, skin, ...opts };
    this.net.enter(url, msg);
  }
  leave() {
    this.release();
    if (!this.local && (this.net.id || this.ui === 'queue')) this.net.send({ type: 'leave' });
    this.net.close();
    this.local = undefined;
    this.student = undefined;
    this.myId = '';
    this.state = undefined;
    this.personal = undefined;
    this.held = null;
    this.targeting = null;
    this.targetKey = '';
    this.quizId = '';
    this.sequenceKey = '';
    this.quizSubmitted = false;
    this.sceneTime = 0;
    this.stage.clear();
    this.audio.stop();
    this.ui = 'setup';
    this.display(this.visible);
    this.announce('');
    show('targets', false);
    show('startRoom', false);
  }
  private send(intent: Intent) {
    if (!this.playing) return;
    const pause = this.state?.quizPause;
    if (pause && (intent.kind !== 'answer' || pause.studentId !== this.myId)) return;
    const local = this.local,
      student = this.student;
    if (local && student) {
      local.advanceTo(performance.now());
      local.input(student, intent);
    } else this.net.send({ type: 'input', input: intent });
  }
  hold(kind: 'eat' | 'water' = 'eat') {
    if (
      !this.playing ||
      this.held === kind ||
      this.state?.quizPause ||
      this.personal?.quiz ||
      this.state?.players.find((p) => p.id === this.myId)?.status !== 'ACTIVE'
    )
      return;
    this.held = kind;
    this.send({ kind });
  }
  release() {
    if (this.held) {
      this.held = null;
      this.send({ kind: 'stop' });
    }
  }
  cover() {
    if (this.playing) {
      this.held = null;
      this.send({ kind: 'read' });
    }
  }
  private targets(kind: 'stare' | 'throw') {
    if (this.state?.quizPause) return;
    this.targeting = this.targeting === kind ? null : kind;
    this.targetKey = '';
    this.controls();
  }
  private receive(msg: S2CMessage) {
    switch (msg.type) {
      case 'welcome':
        this.myId = msg.id;
        break;
      case 'error':
        if (!this.myId && this.ui === 'queue') this.leave();
        this.announce(msg.message);
        break;
      case 'public': {
        const s = msg.state,
          prev = this.state;
        this.state = s;
        if (s.phase === 'lobby') {
          this.ui = 'queue';
          this.display(true);
          const count = s.players.filter((p) => !p.bot).length;
          set(
            'queueText',
            (s.matchmaking ? '正在匹配' : '好友房 ' + s.code) +
              ' · ' +
              count +
              ' / ' +
              s.humanTarget +
              ' 位真人已入座',
          );
          set('phase', s.matchmaking ? '等待匹配' : '等待好友');
          set('time', count + ' / ' + s.humanTarget);
          show('startRoom', !s.matchmaking && s.hostId === this.myId && count >= 2);
          return;
        }
        if (s.phase !== 'playing') return;
        this.ui = 'playing';
        this.display(true);
        if (s.teacherPhase === TeacherPhase.Warn && prev?.teacherPhase !== TeacherPhase.Warn)
          this.audio.one('warn', 0.7);
        this.audio.loop('weather', ambience[s.weather], 0.23);
        this.audio.loop('board', !s.quizPause && s.teacherPhase === TeacherPhase.Write ? 'board' : null, 0.26);
        if (s.quizPause && s.quizPause.studentId !== prev?.quizPause?.studentId) {
          this.audio.one('quiz');
          this.held = null;
          this.targeting = null;
        }
        if (!s.quizPause && prev && prev.lineNo !== s.lineNo) this.audio.one('lecture', 0.28);
        for (const p of s.players)
          if (
            p.action === Action.Read &&
            prev?.players.find((old) => old.id === p.id)?.action !== Action.Read
          )
            this.audio.one('cover', p.id === this.myId ? 0.66 : 0.3);
        this.controls();
        break;
      }
      case 'private':
        if (msg.state.id !== this.myId) return;
        this.personal = msg.state;
        this.controls();
        break;
      case 'effect': {
        const cue = sounds[msg.name];
        if (cue) {
          this.audio.one(cue[0], msg.id && msg.id !== this.myId ? 0.44 : 0.7);
          if (msg.id) this.stage.note(msg.id, cue[1]);
        }
        break;
      }
      case 'settlement':
        this.end(msg.results);
        break;
    }
  }
  private controls() {
    const s = this.state,
      p = this.personal,
      me = s?.players.find((peer) => peer.id === this.myId);
    if (!s || !p || !me || this.ui !== 'playing') return;
    const pause = s.quizPause;
    const quiz = pause === undefined || pause?.studentId === this.myId ? p.quiz : null;
    const active = me.status === 'ACTIVE' && !pause && !quiz,
      focus = s.focusId === me.id;
    const reacting = !pause && s.teacherPhase === TeacherPhase.Warn;
    const reactionTime = Math.ceil((s.warningRemaining ?? 1) * 10) / 10;
    const title = pause ? '全班暂停' : phaseTitle[s.teacherPhase];
    set('phase', title + ' · ' + (reacting ? reactionTime.toFixed(1) + ' 秒' : WEATHER_CONFIGS[s.weather].name));
    el('phase').classList.toggle('warning', reacting);
    const seconds = Math.ceil(s.remaining);
    set('time', Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
    el('fill').style.width = String((120 - s.remaining) / 1.2) + '%';
    const key = p.foods.join('/') + '#' + p.index;
    if (key !== this.sequenceKey) {
      this.sequenceKey = key;
      const list = el('sequence');
      list.replaceChildren();
      for (const [i, f] of p.foods.entries()) {
        const item = document.createElement('span');
        item.textContent =
          (i < p.index ? '✓ ' : i === p.index ? '当前 · ' : '待解锁 · ') + FOOD_CONFIGS[f].name;
        item.className = i === p.index ? 'current' : i < p.index ? 'done' : '';
        list.append(item);
      }
    }
    (el('ownFood') as HTMLProgressElement).value = p.index === p.foods.length ? 1 : p.progress;
    set(
      'seatName',
      '我的课桌 · ' + (me.seat + 1) + ' 号　' + me.completed + ' / ' + p.foods.length + ' 份',
    );
    const watching = s.players.find((peer) => peer.id === s.focusId);
    set(
      'focusHint',
      pause ? '随堂提问中，课堂倒计时已暂停。' : actionName(me) +
        '　｜　' +
        (focus
          ? '老师正盯你。举书遮挡或盯向另一位同学。'
          : watching
            ? '老师正看向' + watching.nick
            : '按住偷吃，松手停嘴；举书才能把食物遮住。'),
    );
    el('desk').dataset.action = me.action;
    el('desk').dataset.exposed = String(!!me.foodExposed);
    el('desk').dataset.weather = s.weather;
    const canStare = active && focus && p.cooldowns.peek <= 0;
    btn('gaze').disabled = !canStare;
    btn('eat').disabled = !active;
    btn('cover').disabled = !active;
    btn('hand').disabled = !active || p.cooldowns.hand > 0;
    show('water', p.emergencyWater);
    btn('water').disabled = !active;
    show('phone', s.phoneId === this.myId && active);
    btn('phone').disabled = p.cooldowns.phone > 0;
    show('early', !pause && s.solo && me.status !== 'ACTIVE');
    show('shout', s.remaining <= 10 && me.suspicion >= 80 && active);
    btn('shout').disabled = p.cooldowns.shout > 0;
    if (p.quiz || !active) this.held = null;
    if (
      pause || (this.targeting === 'stare' && !canStare) ||
      (this.targeting === 'throw' && s.phoneId !== this.myId)
    )
      this.targeting = null;
    const targets = s.players.filter((a) => a.id !== me.id && a.status === 'ACTIVE');
    const targetKey = (this.targeting ?? '') + targets.map((a) => a.id).join();
    show('targets', !!this.targeting);
    if (this.targeting && targetKey !== this.targetKey) {
      el('targets').replaceChildren();
      const kind = this.targeting;
      for (const target of targets) {
        const b = document.createElement('button');
        b.textContent = (kind === 'stare' ? '盯向 ' : '扔给 ') + target.nick;
        b.onclick = () => {
          this.targeting = null;
          this.held = null;
          this.send({ kind, target: target.id });
          this.controls();
        };
        el('targets').append(b);
      }
    }
    this.targetKey = targetKey;
    const waiting = !!pause && pause.studentId !== this.myId;
    show('quizWait', waiting && this.visible);
    if (waiting) {
      const responder = s.players.find((player) => player.id === pause.studentId);
      set('waitingFor', '正在等' + (responder?.nick || '同学') + '回答');
      set('waitClock', Math.ceil(pause.remaining) + ' 秒');
    }
    show('quizSheet', !!quiz && this.visible);
    if (quiz) {
      set('quizClock', '随堂抽查 · ' + Math.ceil(quiz.remaining) + ' 秒');
      set('quizPrompt', quiz.prompt);
      if (quiz.id !== this.quizId) {
        this.quizId = quiz.id;
        this.quizSubmitted = false;
        if (pause === undefined) this.audio.one('quiz');
        el('quizChoices').replaceChildren();
        quiz.choices.forEach((choice, i) => {
          const b = document.createElement('button');
          b.textContent = choice;
          b.onclick = () => {
            if (this.quizSubmitted) return;
            this.quizSubmitted = true;
            el('quizChoices').querySelectorAll('button').forEach((button) => { button.disabled = true; });
            this.send({ kind: 'answer', quizId: quiz.id, choice: i });
          };
          el('quizChoices').append(b);
        });
      }
    } else if (this.quizId) {
      this.quizId = '';
      set('quizPrompt', '');
      el('quizChoices').replaceChildren();
    }
  }
  private end(results: Result[]) {
    this.held = null;
    this.ui = 'results';
    this.audio.stop();
    this.audio.one('bell');
    this.display(true);
    const scores = el('scores');
    scores.replaceChildren();
    for (const r of results) {
      const item = document.createElement('li');
      item.textContent =
        r.nick + ' · ' + r.completed.length + ' 份 · ' + r.score + ' 分 · ' + r.title;
      scores.append(item);
    }
    set('phase', '下课结算');
    set('time', '');
    this.net.close();
  }
  frame(dt: number) {
    this.local?.advanceTo(performance.now());
    if (!this.visible) return false;
    if (this.state && (this.playing || this.ui === 'results')) {
      const sceneDelta = this.state.quizPause ? 0 : dt;
      this.sceneTime += sceneDelta;
      this.stage.draw(this.state, this.myId, this.sceneTime, sceneDelta);
      return true;
    }
    if (this.ui === 'setup') {
      set('phase', '候课室');
      set('time', '每节课 120 秒');
      el('fill').style.width = '0%';
    }
    return false;
  }
}
