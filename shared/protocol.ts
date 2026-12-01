export enum Weather {
  Sunny = 'sunny',
  Rain = 'rain',
  Fog = 'fog',
}
export enum Teacher {
  English = 'english',
  Math = 'math',
  Chinese = 'chinese',
}
export enum FoodKind {
  Noodles = 'noodles',
  Crispy = 'crispy',
  Spicy = 'spicy',
  Water = 'water',
  Soda = 'soda',
  Tofu = 'tofu',
  Gum = 'gum',
}
export enum Food {
  Turkey = 'turkey',
  Beef = 'beef',
  Crispy = 'crispy',
  Spicy = 'spicy',
  Water = 'water',
  Soda = 'soda',
  Tofu = 'tofu',
  Gum = 'gum',
}
export enum Action {
  Idle = 'idle_back',
  Slurp = 'eat_slurp',
  Crunch = 'eat_crunch',
  Drink = 'drink_open_and_chug',
  Read = 'pretend_read',
  Left = 'peek_left',
  Right = 'peek_right',
  Hand = 'raise_hand',
  Throw = 'play_and_throw_phone',
  Shout = 'shout_countdown',
  Stand = 'punish_stand_back',
}
export enum TeacherPhase {
  Write = 'idle_write_board',
  Warn = 'warn_exclamation',
  Turn = 'turn_to_front',
  Scan = 'scan_angry',
  Back = 'turn_to_back',
  End = 'end_mock_walk',
}
export enum Title {
  Eater = '班级最能吃之人',
  Red = '火鸡面红温战神',
  Stink = '生化武器制造者',
  Blame = '绝命甩锅王',
  Phone = 'Timi传火人',
  Burp = '气头打嗝烈士',
  Shout = '下课倒计时恶魔',
  Safe = '滴水不漏老油条',
}
export interface FoodConfig {
  name: string;
  kind: FoodKind;
  sound: number;
  smell: number;
  difficulty: number;
  seconds: number;
  redness: number;
  hint: string;
  openSound?: number;
  cooling?: number;
  gasAfter?: number;
  gasPerSecond?: number;
  gasThreshold?: number;
  burpChance?: number;
  burpSound?: number;
  bubbleInterval?: number;
  bubbleChance?: number;
  bubbleSound?: number;
}
export const FOOD_CONFIGS: Record<Food, FoodConfig> = {
  [Food.Turkey]: {
    name: '火鸡面',
    kind: FoodKind.Noodles,
    sound: 100,
    smell: 30,
    difficulty: 1,
    seconds: 12,
    redness: 20,
    hint: '吸溜声最大，每秒红温 +20',
  },
  [Food.Beef]: {
    name: '酸菜牛肉面',
    kind: FoodKind.Noodles,
    sound: 100,
    smell: 30,
    difficulty: 1,
    seconds: 12,
    redness: 10,
    hint: '热气扑脸，每秒红温 +10',
  },
  [Food.Crispy]: {
    name: '干脆面',
    kind: FoodKind.Crispy,
    sound: 80,
    smell: 10,
    difficulty: 0.8,
    seconds: 9.6,
    redness: 0,
    hint: '咔嚓声容易引起老师注意',
  },
  [Food.Spicy]: {
    name: '辣条',
    kind: FoodKind.Spicy,
    sound: 10,
    smell: 40,
    difficulty: 0.5,
    seconds: 6,
    redness: 50,
    hint: '每秒红温 +50，喝水降温',
  },
  [Food.Water]: {
    name: '矿泉水',
    kind: FoodKind.Water,
    sound: 0,
    smell: 0,
    difficulty: 5 / 12,
    seconds: 5,
    redness: 0,
    openSound: 60,
    cooling: 45,
    hint: '开盖响一次，每秒降温 45',
  },
  [Food.Soda]: {
    name: '汽水',
    kind: FoodKind.Soda,
    sound: 0,
    smell: 0,
    difficulty: 5 / 12,
    seconds: 5,
    redness: 0,
    openSound: 75,
    gasAfter: 1.5,
    gasPerSecond: 25,
    gasThreshold: 50,
    burpChance: 0.25,
    burpSound: 95,
    hint: '猛喝会打嗝，老师气头上直接罚站',
  },
  [Food.Tofu]: {
    name: '臭豆腐',
    kind: FoodKind.Tofu,
    sound: 20,
    smell: 100,
    difficulty: 0.6,
    seconds: 7.2,
    redness: 0,
    hint: '气味满格，全班都闻得到',
  },
  [Food.Gum]: {
    name: '口香糖',
    kind: FoodKind.Gum,
    sound: 0,
    smell: 5,
    difficulty: 0.5,
    seconds: 6,
    redness: 0,
    bubbleInterval: 2.5,
    bubbleChance: 0.35,
    bubbleSound: 75,
    hint: '每 2.5 秒可能吹破一个泡泡',
  },
};
export const TEACHER_CONFIGS = {
  [Teacher.English]: { name: '英语老师', skin: 'skin_english', sound: 1.35, smell: 1.35 },
  [Teacher.Math]: { name: '数学老师', skin: 'skin_math', sound: 1, smell: 1 },
  [Teacher.Chinese]: { name: '语文老师', skin: 'skin_chinese', sound: 0.85, smell: 1.15 },
};
export const WEATHER_CONFIGS = {
  [Weather.Sunny]: { name: '晴天', sound: 1, redThreshold: 40 },
  [Weather.Rain]: { name: '雨天', sound: 0.7, redThreshold: 40 },
  [Weather.Fog]: { name: '雾天', sound: 1.1, redThreshold: 60 },
};
export type Status = 'ACTIVE' | 'FINISHED' | 'OUT';
export interface RoomOptions {
  humanTarget?: 2 | 3 | 4;
  sequenceLength?: number;
  foodPool?: Food[];
  matchmaking?: boolean;
}
export const SEQUENCE_LIMITS = { min: 1, max: 5, default: 3 } as const;
export interface PublicPlayer {
  id: string;
  nick: string;
  skin: number;
  seat: number;
  row: number;
  left: string;
  right: string;
  bot: boolean;
  online: boolean;
  status: Status;
  action: Action;
  faceRedness: number;
  suspicion: number;
  completed: number;
  foodExposed?: boolean;
}
export interface PublicRoomState {
  code: string;
  phase: 'lobby' | 'playing' | 'ended';
  solo: boolean;
  hostId: string;
  remaining: number;
  weather: Weather;
  teacher: Teacher;
  teacherPhase: TeacherPhase;
  warningRemaining?: number;
  quizPause?: { studentId: string; remaining: number } | null;
  suspicion: number;
  line: string;
  lineNo: number;
  phoneId: string | null;
  focusId?: string | null;
  humanTarget?: number;
  sequenceLength?: number;
  matchmaking?: boolean;
  players: PublicPlayer[];
}
export interface Quiz {
  id: string;
  prompt: string;
  choices: string[];
  remaining: number;
}
export interface PrivatePlayerState {
  id: string;
  foods: Food[];
  index: number;
  progress: number;
  emergencyWater: boolean;
  emergencyOpened: boolean;
  quiz: Quiz | null;
  cooldowns: { peek: number; hand: number; phone: number; shout: number };
}
export interface Result {
  id: string;
  nick: string;
  skin: number;
  seat: number;
  row: number;
  score: number;
  status: Status;
  completed: Food[];
  foodPoints: number[];
  survivalPoints: number;
  finishTime: number | null;
  title: Title;
  mocks: string[];
}
export type Effect =
  | 'evt_teacher_warn'
  | 'evt_teacher_turn_done'
  | 'evt_slurp_loop'
  | 'evt_bite_crunch'
  | 'evt_spicy'
  | 'evt_bottle_open'
  | 'evt_soda_open'
  | 'evt_drink'
  | 'evt_bubble_pop'
  | 'evt_burp'
  | 'evt_stink_wave'
  | 'evt_timi_sound'
  | 'evt_shout'
  | 'evt_stare'
  | 'evt_punish'
  | 'evt_quiz_right'
  | 'evt_quiz_wrong'
  | 'evt_emote';
export type Intent =
  | { kind: 'eat' | 'stop' | 'water' | 'read' | 'hand' | 'shout' }
  | { kind: 'peek'; side: 'left' | 'right' }
  | { kind: 'stare'; target: string }
  | { kind: 'throw'; target: string }
  | { kind: 'answer'; quizId: string; choice: number }
  | { kind: 'emote'; text: string };
type Identity = { nick: string; skin: number };
export type C2SMessage =
  | (({ type: 'create'; solo: boolean } | { type: 'match' }) &
      Identity &
      Omit<RoomOptions, 'matchmaking'>)
  | ({ type: 'join'; code: string } & Identity)
  | { type: 'resume'; code: string; token: string }
  | { type: 'start' | 'leave' | 'settle' }
  | { type: 'ping'; time: number }
  | { type: 'input'; input: Intent };
export type S2CMessage =
  | { type: 'welcome'; id: string; code: string; token: string }
  | { type: 'public'; state: PublicRoomState }
  | { type: 'private'; state: PrivatePlayerState }
  | { type: 'effect'; name: Effect; id?: string; target?: string; text?: string }
  | { type: 'settlement'; results: Result[] }
  | { type: 'error'; message: string }
  | { type: 'pong'; time: number };
