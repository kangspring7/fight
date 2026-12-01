import { randomUUID } from 'node:crypto';
import {
  Action,
  Effect,
  Food,
  FOOD_CONFIGS,
  Intent,
  PrivatePlayerState,
  PublicPlayer,
  PublicRoomState,
  Result,
  RoomOptions,
  SEQUENCE_LIMITS,
  S2CMessage,
  Teacher,
  TEACHER_CONFIGS,
  TeacherPhase,
  Weather,
  WEATHER_CONFIGS,
} from '../../shared/protocol';
import {
  award,
  Lecture,
  LINES,
  makeQuestion,
  mockFood,
  pick,
  Random,
  shuffled,
  Stats,
} from '../../shared/contentBank';
import { BotController } from './BotController';

const DT = 0.1;
const REACTION_SECONDS = 1;
const QUIZ_SECONDS = 5;
const clamp = (value: number) => Math.min(100, Math.max(0, value));
export function roomSettings(options: RoomOptions = {}) {
  const {
    humanTarget = 4,
    sequenceLength = SEQUENCE_LIMITS.default,
    foodPool = Object.values(Food),
  } = options;
  if (![2, 3, 4].includes(humanTarget)) throw new Error('请选择 2、3 或 4 名真人同学');
  if (
    !Number.isInteger(sequenceLength) ||
    sequenceLength < SEQUENCE_LIMITS.min ||
    sequenceLength > SEQUENCE_LIMITS.max
  )
    throw new Error('每人食物数量应为 1 到 5');
  const foods = Object.values(Food);
  if (
    !Array.isArray(foodPool) ||
    !foodPool.length ||
    !foodPool.every((food) => foods.includes(food))
  )
    throw new Error('请选择至少一种有效食物');
  return {
    humanTarget,
    sequenceLength,
    foodPool: foods.filter((food) => foodPool.includes(food)),
    matchmaking: options.matchmaking === true,
  };
}
type TimedQuiz = {
  id: string;
  prompt: string;
  choices: string[];
  answer: number;
  deadline: number;
};
export interface Student {
  pub: PublicPlayer;
  foods: Food[];
  progress: number;
  emergency: boolean;
  emergencyOpened: boolean;
  opened: boolean;
  mode: 'idle' | 'eat' | 'water' | 'read';
  continuous: number;
  gas: number;
  sodaContinuous: number;
  gumClock: number;
  biteClock: number;
  cooldown: PrivatePlayerState['cooldowns'];
  quiz: TimedQuiz | null;
  nextCaught: number;
  gestureUntil: number;
  stats: Stats;
  lastFoodTime: number | null;
  token: string;
  disconnectedAt: number | null;
  brain: BotController;
}
export interface RoomIO {
  send: (id: string, message: S2CMessage) => void;
  ended: (room: ClassroomRoom) => void;
}
export class ClassroomRoom {
  readonly students = new Map<string, Student>();
  readonly state: PublicRoomState;
  readonly history: Lecture[] = [];
  readonly settings: ReturnType<typeof roomSettings>;
  elapsed = 0;
  private ticks = 0;
  private wallTicks = 0;
  private observedSeconds = 0;
  private warningVisibleUntil = 0;
  private startedAt = 0;
  private phaseUntil = 0;
  private nextLook = 0;
  private phoneReady = 0;
  private phoneAt = 0;
  private phoneSpawned = false;
  private pendingNoise = 0;
  private startedAngry = false;
  private latestPunish = -Infinity;
  private weatherChangeAt = 0;

  constructor(
    code: string,
    solo: boolean,
    private readonly io: RoomIO,
    readonly random: Random = Math.random,
    options: RoomOptions = {},
  ) {
    this.settings = roomSettings(options);
    this.state = {
      code,
      solo,
      phase: 'lobby',
      hostId: '',
      remaining: 120,
      weather: Weather.Sunny,
      teacher: Teacher.English,
      teacherPhase: TeacherPhase.Write,
      warningRemaining: 0,
      quizPause: null,
      suspicion: 0,
      line: '准备上课',
      lineNo: 0,
      phoneId: null,
      focusId: null,
      humanTarget: solo ? 1 : this.settings.humanTarget,
      sequenceLength: this.settings.sequenceLength,
      matchmaking: this.settings.matchmaking,
      players: [],
    };
  }
  add(nick: string, skin: number, bot = false): Student {
    const capacity = bot ? 4 : this.state.solo ? 1 : this.settings.humanTarget;
    if (this.students.size >= capacity || this.state.phase !== 'lobby')
      throw new Error('座位已满或已开课');
    const seat = this.students.size;
    const id = randomUUID();
    const pub: PublicPlayer = {
      id,
      nick,
      skin,
      seat,
      row: 1,
      left: id,
      right: id,
      bot,
      online: !bot,
      status: 'ACTIVE',
      action: Action.Idle,
      faceRedness: 0,
      suspicion: 0,
      completed: 0,
      foodExposed: false,
    };
    const student: Student = {
      pub,
      foods: [],
      progress: 0,
      emergency: false,
      emergencyOpened: false,
      opened: false,
      mode: 'idle',
      continuous: 0,
      gas: 0,
      sodaContinuous: 0,
      gumClock: 0,
      biteClock: 0,
      cooldown: { peek: 0, hand: 0, phone: 0, shout: 0 },
      quiz: null,
      nextCaught: 0,
      gestureUntil: 0,
      stats: { maxRed: 0, tofuSeconds: 0, peeks: 0, throws: 0, fatalBurp: false, shouts: 0 },
      lastFoodTime: null,
      token: randomUUID(),
      disconnectedAt: null,
      brain: new BotController(),
    };
    this.students.set(id, student);
    if (!this.state.hostId) this.state.hostId = id;
    this.updatePlayers();
    return student;
  }
  private updatePlayers() {
    this.state.players = Array.from(this.students.values(), (s) => s.pub).sort(
      (a, b) => a.seat - b.seat,
    );
  }
  private broadcast(message: S2CMessage) {
    for (const s of this.students.values()) if (s.pub.online) this.io.send(s.pub.id, message);
  }
  private effect(name: Effect, id?: string, target?: string, text?: string) {
    this.broadcast({ type: 'effect', name, id, target, text });
  }
  private active() {
    return Array.from(this.students.values()).filter((s) => s.pub.status === 'ACTIVE');
  }
  private givePhone(exclude?: string) {
    const candidates = this.active().filter((s) => s.pub.id !== exclude);
    this.state.phoneId = candidates.length ? pick(candidates, this.random).pub.id : null;
  }
  private dealFoods(): Food[] {
    const result: Food[] = [];
    while (result.length < this.settings.sequenceLength) {
      const round = shuffled(this.settings.foodPool, this.random);
      result.push(...round.slice(0, this.settings.sequenceLength - result.length));
    }
    return result;
  }
  private scheduleWeatherChange() {
    this.weatherChangeAt = this.elapsed + 25 + Math.floor(this.random() * 16);
  }
  start(now = performance.now()) {
    if (this.state.phase !== 'lobby') return;
    while (this.students.size < 4) {
      const i = this.students.size;
      const unused = [1, 2, 3, 4].filter(
        (n) => !Array.from(this.students.values()).some((s) => s.pub.skin === n),
      );
      this.add(['小卷', '阿梨', '锅仔', '墩墩'][i] + '同学', unused[0] ?? i + 1, true);
    }
    const seats = shuffled(Array.from(this.students.values()), this.random);
    const rows = shuffled([0, 1, 1, 2], this.random);
    seats.forEach((s, i) => {
      s.pub.seat = i;
      s.pub.row = rows[i];
      s.pub.left = seats[(i + 3) % 4].pub.id;
      s.pub.right = seats[(i + 1) % 4].pub.id;
      s.foods = this.dealFoods();
      s.emergency = s.foods.some((f) => FOOD_CONFIGS[f].redness > 0);
    });
    this.updatePlayers();
    this.startedAt = now;
    this.state.phase = 'playing';
    this.state.weather = pick([Weather.Sunny, Weather.Rain], this.random);
    this.scheduleWeatherChange();
    this.state.teacher = pick(Object.values(Teacher), this.random);
    this.lecture();
    this.phoneAt = this.random() < 0.5 ? 0 : 20;
    if (!this.phoneAt) {
      this.givePhone();
      this.phoneSpawned = true;
    }
    this.publish();
  }
  private lecture() {
    const prior = this.state.line;
    this.state.line = pick(
      LINES[this.state.teacher].filter((line) => line !== prior),
      this.random,
    );
    this.state.lineNo++;
    this.history.push({ at: this.elapsed, text: this.state.line });
    if (this.history.length > 5) this.history.shift();
  }
  privateState(s: Student): PrivatePlayerState {
    const cooldowns = { ...s.cooldown, phone: this.phoneReady };
    for (const k of Object.keys(cooldowns) as (keyof typeof cooldowns)[])
      cooldowns[k] = Math.max(0, cooldowns[k] - this.elapsed);
    const q = s.quiz;
    return {
      id: s.pub.id,
      foods: s.foods.slice(),
      index: s.pub.completed,
      progress: s.progress,
      emergencyWater: s.emergency,
      emergencyOpened: s.emergencyOpened,
      cooldowns,
      quiz: q
        ? {
            id: q.id,
            prompt: q.prompt,
            choices: q.choices.slice(),
            remaining: this.state.quizPause!.remaining,
          }
        : null,
    };
  }
  sync(s: Student) {
    this.io.send(s.pub.id, { type: 'public', state: this.state });
    this.io.send(s.pub.id, { type: 'private', state: this.privateState(s) });
  }
  publish() {
    if (this.state.teacherPhase === TeacherPhase.Warn && this.warningVisibleUntil === Infinity) {
      // Delayed timer callbacks may batch many steps into a single visible snapshot.
      this.warningVisibleUntil = this.observedSeconds + REACTION_SECONDS;
      this.phaseUntil = this.elapsed + REACTION_SECONDS;
    }
    for (const s of this.students.values()) if (s.pub.online) this.sync(s);
  }
  depart(s: Student, permanent: boolean) {
    if (this.state.phase === 'lobby') {
      this.students.delete(s.pub.id);
      let seat = 0;
      for (const p of this.students.values()) p.pub.seat = seat++;
      if (this.state.hostId === s.pub.id)
        this.state.hostId = this.students.keys().next().value ?? '';
      this.updatePlayers();
    } else {
      s.pub.online = false;
      s.disconnectedAt = Date.now();
      if (s.pub.status === 'ACTIVE' && !s.quiz) this.setMode(s, 'read');
      if (permanent) {
        s.token = '';
        s.pub.bot = true;
        if (s.quiz) this.answer(s, false);
      }
    }
    this.publish();
  }
  private setMode(s: Student, mode: Student['mode']) {
    if (s.mode !== mode) {
      s.continuous = 0;
      s.sodaContinuous = 0;
      s.biteClock = 0;
    }
    s.mode = mode;
    if (mode === 'read') s.pub.foodExposed = false;
    if (mode === 'eat' || mode === 'water') s.pub.foodExposed = true;
    s.gestureUntil = 0;
    const f = s.foods[s.pub.completed];
    if (mode === 'water' || (mode === 'eat' && (f === Food.Water || f === Food.Soda)))
      s.pub.action = Action.Drink;
    else if (mode === 'eat')
      s.pub.action = f === Food.Turkey || f === Food.Beef ? Action.Slurp : Action.Crunch;
    else s.pub.action = mode === 'read' ? Action.Read : Action.Idle;
  }
  private gesture(s: Student, action: Action) {
    this.setMode(s, 'idle');
    s.pub.action = action;
    s.gestureUntil = this.elapsed + 0.65;
  }
  private addSuspicion(s: Student, amount: number) {
    if (s.pub.status !== 'ACTIVE' || (s.quiz && amount > 0)) return;
    s.pub.suspicion = clamp(s.pub.suspicion + amount);
    if (s.pub.suspicion >= 100 && this.state.teacherPhase !== TeacherPhase.Warn) this.punish(s);
  }
  private punish(s: Student) {
    if (s.pub.status !== 'ACTIVE') return;
    this.setMode(s, 'idle');
    s.quiz = null;
    s.pub.status = 'OUT';
    s.pub.foodExposed = false;
    s.pub.action = Action.Stand;
    s.pub.suspicion = 100;
    this.latestPunish = this.elapsed;
    this.effect('evt_punish', s.pub.id);
    if (this.state.phoneId === s.pub.id) this.givePhone(s.pub.id);
  }
  private ask(s: Student) {
    if (this.state.quizPause || s.pub.status !== 'ACTIVE' || this.state.remaining <= 0) return;
    for (const peer of this.active()) {
      if (peer.mode === 'eat' || peer.mode === 'water') this.setMode(peer, 'idle');
    }
    this.setMode(s, 'idle');
    s.pub.action = Action.Hand;
    s.quiz = {
      ...makeQuestion(this.state.teacher, this.history, this.elapsed, this.random),
      id: randomUUID(),
      deadline: this.observedSeconds + QUIZ_SECONDS,
    };
    this.state.quizPause = { studentId: s.pub.id, remaining: QUIZ_SECONDS };
    this.publish();
  }
  private answer(s: Student, right: boolean) {
    s.quiz = null;
    this.state.quizPause = null;
    s.nextCaught = this.elapsed + 6;
    this.setMode(s, s.pub.online || s.pub.bot ? 'idle' : 'read');
    this.effect(right ? 'evt_quiz_right' : 'evt_quiz_wrong', s.pub.id);
    this.addSuspicion(s, right ? -30 : 25);
  }
  input(s: Student, input: Intent) {
    if (this.state.phase !== 'playing' || s.pub.status !== 'ACTIVE') return;
    if (this.state.quizPause) {
      if (
        s.quiz &&
        this.state.quizPause.studentId === s.pub.id &&
        input.kind === 'answer' &&
        s.quiz.id === input.quizId &&
        Number.isInteger(input.choice) &&
        input.choice >= 0 &&
        input.choice < 3
      ) {
        this.answer(s, this.observedSeconds < s.quiz.deadline && input.choice === s.quiz.answer);
        this.publish();
      }
      return;
    }
    switch (input.kind) {
      case 'eat':
        this.setMode(s, 'eat');
        break;
      case 'stop':
        if (s.mode === 'eat' || s.mode === 'water') this.setMode(s, 'idle');
        break;
      case 'read':
        this.setMode(s, 'read');
        break;
      case 'water':
        if (s.emergency) this.setMode(s, 'water');
        break;
      case 'peek':
      case 'stare': {
        const canRedirect = this.state.focusId === s.pub.id;
        if (input.kind === 'stare' && !canRedirect) return;
        const targetId =
          input.kind === 'stare' ? input.target : input.side === 'left' ? s.pub.left : s.pub.right;
        const target = this.students.get(targetId);
        if (
          s.cooldown.peek > this.elapsed ||
          target === s ||
          target?.pub.status !== 'ACTIVE' ||
          target.quiz
        )
          return;
        const left = input.kind === 'peek' ? input.side === 'left' : target.pub.seat < s.pub.seat;
        this.gesture(s, left ? Action.Left : Action.Right);
        s.cooldown.peek = this.elapsed + 3;
        s.stats.peeks++;
        this.addSuspicion(target, 12);
        if (canRedirect) {
          this.state.focusId = target.pub.status === 'ACTIVE' ? targetId : null;
          this.effect('evt_stare', s.pub.id, targetId);
        }
        break;
      }
      case 'hand':
        if (s.cooldown.hand <= this.elapsed && this.elapsed - this.latestPunish >= 0.65) {
          s.cooldown.hand = this.elapsed + 15;
          this.ask(s);
        }
        break;
      case 'throw': {
        const target = this.students.get(input.target);
        if (
          this.state.phoneId !== s.pub.id ||
          this.phoneReady > this.elapsed ||
          !target ||
          target === s ||
          target.pub.status !== 'ACTIVE'
        )
          return;
        this.state.phoneId = target.pub.id;
        this.phoneReady = this.elapsed + 4;
        s.stats.throws++;
        this.gesture(s, Action.Throw);
        this.effect('evt_timi_sound', s.pub.id, target.pub.id);
        this.pendingNoise += 95;
        this.addSuspicion(target, 35);
        break;
      }
      case 'shout':
        if (
          this.state.remaining <= 10 &&
          s.pub.suspicion >= 80 &&
          s.cooldown.shout <= this.elapsed
        ) {
          s.cooldown.shout = this.elapsed + 2;
          s.stats.shouts++;
          this.gesture(s, Action.Shout);
          this.effect('evt_shout', s.pub.id);
          for (const p of this.active()) this.addSuspicion(p, 15);
          this.raiseTeacherSuspicion(20);
        }
        break;
      case 'emote':
        if (['🤫', '👀', '📚', '😅'].includes(input.text))
          this.effect('evt_emote', s.pub.id, undefined, input.text);
        break;
    }
  }
  private consume(s: Student): { sound: number; smell: number } {
    if (s.mode !== 'eat' && s.mode !== 'water') {
      s.pub.faceRedness = clamp(s.pub.faceRedness - 5 * DT);
      return { sound: 0, smell: 0 };
    }
    const emergency = s.mode === 'water';
    const food = emergency ? Food.Water : s.foods[s.pub.completed];
    const cfg = FOOD_CONFIGS[food];
    let sound = cfg.sound;
    const smell = cfg.smell;
    s.continuous += DT;
    s.biteClock += DT;
    if (cfg.openSound && !(emergency ? s.emergencyOpened : s.opened)) {
      sound += cfg.openSound;
      if (emergency) s.emergencyOpened = true;
      else s.opened = true;
      this.effect(food === Food.Soda ? 'evt_soda_open' : 'evt_bottle_open', s.pub.id);
    }
    const delta = cfg.cooling ? -cfg.cooling : cfg.redness || -5;
    s.pub.faceRedness = clamp(s.pub.faceRedness + delta * DT);
    s.stats.maxRed = Math.max(s.stats.maxRed, s.pub.faceRedness);
    if (food === Food.Tofu) s.stats.tofuSeconds += DT;
    if (s.biteClock >= 0.8) {
      s.biteClock = 0;
      const fx: Partial<Record<Food, Effect>> = {
        [Food.Turkey]: 'evt_slurp_loop',
        [Food.Beef]: 'evt_slurp_loop',
        [Food.Crispy]: 'evt_bite_crunch',
        [Food.Spicy]: 'evt_spicy',
        [Food.Tofu]: 'evt_stink_wave',
        [Food.Water]: 'evt_drink',
        [Food.Soda]: 'evt_drink',
      };
      const event = fx[food];
      if (event) this.effect(event, s.pub.id);
    }
    if (food === Food.Soda) s.sodaContinuous += DT;
    if (food === Food.Soda && s.sodaContinuous > (cfg.gasAfter ?? 1.5) + 1e-8) {
      s.gas += (cfg.gasPerSecond ?? 25) * DT;
      if (s.gas >= (cfg.gasThreshold ?? 50)) {
        // Convert a per-second probability to an equivalent independent tick probability.
        if (this.random() < 1 - Math.pow(1 - (cfg.burpChance ?? 0.25), DT)) {
          s.gas = 0;
          sound += cfg.burpSound ?? 95;
          this.effect('evt_burp', s.pub.id);
          if (
            (this.state.suspicion >= 60 && this.state.teacherPhase !== TeacherPhase.Warn) ||
            this.state.teacherPhase === TeacherPhase.Scan ||
            this.state.teacherPhase === TeacherPhase.Turn
          ) {
            s.stats.fatalBurp = true;
            this.punish(s);
            return { sound, smell };
          }
        }
      }
    }
    if (food === Food.Gum) {
      s.gumClock += DT;
      if (s.gumClock + 1e-8 >= (cfg.bubbleInterval ?? 2.5)) {
        s.gumClock = 0;
        if (this.random() < (cfg.bubbleChance ?? 0.35)) {
          sound += cfg.bubbleSound ?? 75;
          this.effect('evt_bubble_pop', s.pub.id);
        }
      }
    }
    if (!emergency) {
      const speed = this.state.phoneId === s.pub.id && s.continuous > 1.5 + 1e-8 ? 2 : 1;
      s.progress += (speed * DT) / cfg.seconds;
      if (s.progress >= 1 - 1e-8) {
        s.pub.completed++;
        s.lastFoodTime = this.elapsed;
        s.progress = 0;
        s.gumClock = 0;
        s.gas = 0;
        s.sodaContinuous = 0;
        s.opened = false;
        if (s.pub.completed === s.foods.length) {
          this.setMode(s, 'idle');
          s.pub.status = 'FINISHED';
          s.pub.foodExposed = false;
          if (this.state.phoneId === s.pub.id) this.givePhone(s.pub.id);
        } else {
          this.setMode(s, 'eat');
          s.biteClock = 0;
        }
      }
    }
    return { sound, smell };
  }
  private raiseTeacherSuspicion(amount: number) {
    const st = this.state;
    const previous = st.suspicion;
    st.suspicion = clamp(previous + amount);
    if (st.teacherPhase !== TeacherPhase.Write || st.suspicion < 40) return;
    const angry = st.suspicion >= 60;
    const crossedThreshold = previous < 40 || (previous < 60 && angry);
    // A fresh upward crossing warns immediately. Ongoing noise at the cap can still prompt a recheck.
    if (!crossedThreshold && this.elapsed < this.nextLook) return;
    st.teacherPhase = TeacherPhase.Warn;
    this.pickFocus();
    this.phaseUntil = this.warningVisibleUntil = Infinity;
    st.warningRemaining = REACTION_SECONDS;
    this.effect('evt_teacher_warn');
  }
  private teacher(sound: number, smell: number) {
    const st = this.state;
    const t = TEACHER_CONFIGS[st.teacher];
    const w = WEATHER_CONFIGS[st.weather];
    if (sound || smell) {
      this.raiseTeacherSuspicion(DT * (sound * w.sound * t.sound * 0.08 + smell * t.smell * 0.06));
    } else if (st.teacherPhase !== TeacherPhase.Scan) st.suspicion = clamp(st.suspicion - 4 * DT);
    const angry = st.suspicion >= 60;
    if (st.teacherPhase === TeacherPhase.Warn) {
      st.warningRemaining = Math.min(REACTION_SECONDS, Math.max(
        0, this.phaseUntil - this.elapsed, this.warningVisibleUntil - this.wallTicks / 10,
      ));
      if (st.warningRemaining > 1e-8) return;
      st.warningRemaining = 0;
    }
    if (st.teacherPhase !== TeacherPhase.Write && this.elapsed + 1e-8 >= this.phaseUntil) {
      switch (st.teacherPhase) {
        case TeacherPhase.Warn:
          st.teacherPhase = TeacherPhase.Turn;
          for (const student of this.active()) if (student.pub.suspicion >= 100) this.punish(student);
          this.phaseUntil = this.elapsed + (angry ? 0.2 : 0.4);
          this.startedAngry = angry;
          break;
        case TeacherPhase.Turn:
          st.teacherPhase = TeacherPhase.Scan;
          this.phaseUntil = this.elapsed + (angry ? 2.4 : 1.6);
          this.effect(
            'evt_teacher_turn_done',
            undefined,
            undefined,
            this.startedAngry || angry ? 'angry' : 'normal',
          );
          break;
        case TeacherPhase.Scan:
          st.teacherPhase = TeacherPhase.Back;
          st.focusId = null;
          this.phaseUntil = this.elapsed + 0.4;
          break;
        case TeacherPhase.Back:
          st.teacherPhase = TeacherPhase.Write;
          this.nextLook = this.elapsed + (angry ? 0.8 : 2) + this.random() * (angry ? 1 : 3);
          break;
      }
    }
  }
  private pickFocus() {
    const eligible = this.active().filter((student) => !student.quiz);
    const exposed = eligible.filter((student) => student.pub.foodExposed);
    const candidates = exposed.length ? exposed : eligible;
    this.state.focusId = candidates.length ? pick(candidates, this.random).pub.id : null;
  }
  private scan() {
    const phase = this.state.teacherPhase;
    if (phase === TeacherPhase.Warn || phase === TeacherPhase.Turn || phase === TeacherPhase.Scan) {
      const focus = this.students.get(this.state.focusId ?? '');
      if (focus?.pub.status !== 'ACTIVE' || focus.quiz) this.pickFocus();
    }
    const overflow: Student[] = [];
    const caught: Student[] = [];
    for (const s of this.active()) {
      if (s.quiz) continue;
      if (this.state.teacherPhase === TeacherPhase.Write && s.mode === 'read') {
        this.addSuspicion(s, -6 * DT);
        continue;
      }
      if (this.state.teacherPhase !== TeacherPhase.Scan || this.state.focusId !== s.pub.id)
        continue;
      const hidden = s.mode === 'read' ? 20 : 0;
      const rate =
        s.mode === 'eat' || s.mode === 'water'
          ? 28
          : s.pub.foodExposed ||
              s.pub.faceRedness >= WEATHER_CONFIGS[this.state.weather].redThreshold + hidden
            ? 15
            : 0;
      if (!rate) continue;
      this.addSuspicion(s, rate * DT);
      if (s.pub.suspicion >= 80) overflow.push(s);
      const threshold =
        this.state.teacher === Teacher.English ? 88 : this.state.teacher === Teacher.Math ? 60 : 42;
      if (
        s.pub.status === 'ACTIVE' &&
        s.pub.suspicion >= threshold &&
        this.elapsed >= s.nextCaught &&
        this.random() < { english: 0.08, math: 0.18, chinese: 0.3 }[this.state.teacher]
      )
        caught.push(s);
    }
    for (const s of overflow)
      for (const id of [s.pub.left, s.pub.right]) {
        const neighbor = this.students.get(id);
        if (neighbor) this.addSuspicion(neighbor, 5 * DT);
      }
    for (const s of caught) this.ask(s);
  }
  advanceTo(now: number) {
    if (this.state.phase !== 'playing') return;
    this.observedSeconds = Math.max(this.observedSeconds, (now - this.startedAt) / 1000);
    const target = Math.floor((now - this.startedAt) / 100);
    while (this.wallTicks < target && this.state.phase === 'playing') {
      this.tick(this.wallTicks + 1 === target);
    }
  }
  tick(publish = true) {
    if (this.state.phase !== 'playing') return;
    const wallTime = ++this.wallTicks / 10;
    this.observedSeconds = Math.max(this.observedSeconds, wallTime);
    const pause = this.state.quizPause;
    if (pause) {
      const student = this.students.get(pause.studentId)!;
      const quiz = student.quiz!;
      pause.remaining = Math.min(QUIZ_SECONDS, Math.max(0, quiz.deadline - wallTime));
      if (pause.remaining <= 1e-8) this.answer(student, false);
      else if (student.pub.bot && pause.remaining <= QUIZ_SECONDS - 1)
        this.answer(student, Math.floor(this.random() * quiz.choices.length) === quiz.answer);
      if (!this.active().length) this.finish();
      else if (publish) this.publish();
      return;
    }
    this.elapsed = ++this.ticks / 10;
    this.state.remaining = Math.max(0, 120 - this.elapsed);
    if (this.elapsed >= this.weatherChangeAt) {
      const otherWeather = Object.values(Weather).filter((weather) => weather !== this.state.weather);
      this.state.weather = pick(otherWeather, this.random);
      this.scheduleWeatherChange();
    }
    if (!this.phoneSpawned && this.elapsed >= this.phoneAt) {
      this.givePhone();
      this.phoneSpawned = true;
    }
    if (this.ticks % 10 === 0 && this.state.teacherPhase === TeacherPhase.Write) this.lecture();
    for (const s of this.active()) {
      if (s.pub.bot) {
        const input = s.brain.choose(
          this.elapsed,
          this.state,
          s.pub,
          this.privateState(s),
          this.random,
        );
        if (input) this.input(s, input);
        if (this.state.quizPause) return;
      }
    }
    let sound = this.pendingNoise,
      smell = 0;
    this.pendingNoise = 0;
    for (const s of this.active()) {
      if (s.gestureUntil && this.elapsed >= s.gestureUntil) this.setMode(s, 'idle');
      const senses = this.consume(s);
      sound += senses.sound;
      smell += senses.smell;
    }
    this.teacher(sound, smell);
    this.scan();
    if (this.elapsed >= 120 || this.active().length === 0) this.finish();
    else if (publish) this.publish();
  }
  finish() {
    if (this.state.phase !== 'playing' || this.state.quizPause) return;
    this.state.phase = 'ended';
    this.state.teacherPhase = TeacherPhase.End;
    this.state.focusId = null;
    this.publish();
    const results: Result[] = Array.from(this.students.values(), (s) => {
      const completed = s.foods.slice(0, s.pub.completed);
      const foodPoints = completed.map((f) => Math.round(100 * FOOD_CONFIGS[f].difficulty));
      const survivalPoints = s.pub.status === 'OUT' ? 0 : 30;
      return {
        id: s.pub.id,
        nick: s.pub.nick,
        skin: s.pub.skin,
        seat: s.pub.seat,
        row: s.pub.row,
        status: s.pub.status,
        score: foodPoints.reduce((a, b) => a + b, survivalPoints),
        survivalPoints,
        foodPoints,
        completed,
        finishTime: s.lastFoodTime,
        title: award(s.stats, completed.length, s.foods.length),
        mocks: s.foods.slice(s.pub.completed).map(mockFood),
      };
    }).sort(
      (a, b) =>
        b.completed.length - a.completed.length ||
        (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) ||
        b.score - a.score ||
        a.seat - b.seat,
    );
    this.broadcast({ type: 'settlement', results });
    this.io.ended(this);
  }
}
