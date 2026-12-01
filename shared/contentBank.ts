import { Food, FOOD_CONFIGS, FoodKind, Teacher, Title } from './protocol';

export const LINES: Record<Teacher, string[]> = {
  [Teacher.English]: [
    'Apple 是苹果，桌子底下那颗先放回去。',
    'Open your book，别 open your lunch。',
    'Quiet 的反义词是后排。',
    '今天区分 eat 和 ate。',
    'Water 不可数，瓶盖可数。',
    'Listen，听见那个咔嚓了吗？',
    'Lunch break 还有两分钟。',
    'Repeat after me：no noodles。',
    'Hungry 不是举手的暗号。',
    'Desk 少一个字母就装不下饭盒。',
    'How are you？我闻到豆腐。',
    'Class，注意 class 的复数。',
    'Snack 的首字母不发出吸溜声。',
    '读 thirsty，嘴巴不用真的喝水。',
    'Chalk 是粉笔，禁止品尝。',
  ],
  [Teacher.Math]: [
    '三角形内角和是一百八十度。',
    '一碗分两半，每半是二分之一。',
    '零乘任何数都等于零。',
    '圆周率先记三点一四。',
    '平行线不会排到同一个窗口。',
    '负负得正，饿饿得吃吗？',
    '直径是半径的两倍。',
    '十根辣条吃八根还剩两根。',
    '单位不同不能直接相加。',
    '一打汽水是十二瓶。',
    '直角九十度，别用脖子量。',
    '正方形四条边一样长。',
    '偶数能被二整除。',
    '一分钟有六十秒。',
    '等号两边必须公平。',
  ],
  [Teacher.Chinese]: [
    '床前明月光，桌下塑料汤。',
    '春眠不觉晓，窗外闻啼鸟。',
    '举头望明月，低头看课本。',
    '鹅鹅鹅，曲项向天歌。',
    '海内存知己，天涯若比邻。',
    '白日依山尽，黄河入海流。',
    '明月松间照，清泉石上流。',
    '风声雨声读书声，还有咀嚼声。',
    '锄禾日当午，汗滴禾下土。',
    '欲穷千里目，更上一层楼。',
    '千山鸟飞绝，万径人踪灭。',
    '山重水复疑无路，柳暗花明又一村。',
    '沉舟侧畔千帆过，别忙着传纸条。',
    '两个黄鹂鸣翠柳，一行白鹭上青天。',
    '纸上得来终觉浅，零食别藏书里面。',
  ],
};
type Triple = [string, string, string, string];
const QUESTIONS: Record<Teacher, Triple[]> = {
  [Teacher.English]: [
    ['Apple 是什么？', '苹果', '黑板擦', '三角板'],
    ['Water 是什么？', '水', '火锅底料', '班长'],
    ['Teacher 指谁？', '老师', '跑腿同学', '自动饭勺'],
    ['Book 是什么？', '书', '煎饼', '耳机'],
    ['Quiet 请你做什么？', '安静', '吹泡泡', '大喊下课'],
    ['Desk 是什么？', '课桌', '吸管', '抽奖箱'],
    ['Hungry 的意思？', '饿了', '背会了', '迟到了'],
    ['Three 是几？', '三', '半瓶', '一整袋'],
  ],
  [Teacher.Math]: [
    ['三角形有几条边？', '三条', '一把辣条', '四条半'],
    ['一分钟有多少秒？', '60', '100', '看老师心情'],
    ['7 减去 4 是多少？', '3', '吃饱了', '零下四度'],
    ['一打汽水有几瓶？', '12', '2', '一书包'],
    ['直角是多少度？', '90', '37.5', '热汤的温度'],
    ['正方形几条边相等？', '四条', '只看得见两条', '问食堂阿姨'],
    ['哪个是偶数？', '8', '7', '一根辣条'],
    ['圆的直径等于几个半径？', '2', '3.14', '一双筷子'],
  ],
  [Teacher.Chinese]: [
    ['“举头望明月”下一句？', '低头思故乡', '低头嗦碗面', '扭头看同桌'],
    ['“鹅鹅鹅”下一句？', '曲项向天歌', '汽水冒泡多', '小声嚼饼干'],
    ['“白日依山尽”下一句？', '黄河入海流', '薯片顺风游', '汤汁往下流'],
    ['“欲穷千里目”下一句？', '更上一层楼', '先喝一口粥', '就买望远镜'],
    ['“春眠不觉晓”下一句？', '处处闻啼鸟', '下课铃声小', '早餐吃不饱'],
    ['“谁知盘中餐”下一句？', '粒粒皆辛苦', '辣条压书本', '同桌也想吃'],
    ['“明月松间照”下一句？', '清泉石上流', '泡面碗中漂', '土豆到处跑'],
    ['“两个黄鹂鸣翠柳”下一句？', '一行白鹭上青天', '两根辣条塞半天', '三张考卷看不见'],
  ],
};
export type Random = () => number;
export function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.floor(random() * items.length)];
}
export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export interface Lecture {
  text: string;
  at: number;
}
export function makeQuestion(teacher: Teacher, history: Lecture[], now: number, random: Random) {
  const available = history.filter((line) => line.at >= now - 3 && line.at <= now);
  const withinTwo = available.filter((line) => line.at >= now - 2);
  const recent = withinTwo.length ? withinTwo : available;
  let prompt: string, correct: string, wrong1: string, wrong2: string;
  if (random() < 0.5 && recent.length) {
    prompt = '老师刚才讲了一句什么？';
    correct = pick(recent, random).text;
    wrong1 = '今天的作业是把辣条吃完。';
    wrong2 = '现在开始自由点外卖。';
  } else {
    [prompt, correct, wrong1, wrong2] = pick(QUESTIONS[teacher], random);
  }
  const choices = shuffled([correct, wrong1, wrong2], random);
  return { prompt, choices, answer: choices.indexOf(correct) };
}
export interface Stats {
  maxRed: number;
  tofuSeconds: number;
  peeks: number;
  throws: number;
  fatalBurp: boolean;
  shouts: number;
}
export const TITLE_RULES: Record<Title, string> = {
  [Title.Eater]: '顺利吃完自己的全部食物',
  [Title.Red]: '吃到脸红至少八成',
  [Title.Stink]: '累计吃臭豆腐至少三秒',
  [Title.Blame]: '成功甩锅至少两次',
  [Title.Phone]: '开机传给别人的次数最突出',
  [Title.Burp]: '老师气头上打嗝罚站',
  [Title.Shout]: '最后十秒带头喊下课',
  [Title.Safe]: '安静度过这节课',
};
export function award(stats: Stats, completed: number, goal = 3): Title {
  if (stats.fatalBurp) return Title.Burp;
  if (stats.shouts) return Title.Shout;
  const feats: [Title, number][] = [
    [Title.Eater, completed === goal ? 1 : 0],
    [Title.Phone, stats.throws],
    [Title.Red, stats.maxRed / 80],
    [Title.Blame, stats.peeks / 2],
    [Title.Stink, stats.tofuSeconds / 3],
  ];
  const best = feats.sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 1 ? best[0] : Title.Safe;
}
const MOCKS: Record<FoodKind, string> = {
  [FoodKind.Noodles]: '面都要泡成课堂笔记了，你还没抄完？',
  [FoodKind.Crispy]: '一口响到隔壁班，怎么才嚼了半块？',
  [FoodKind.Spicy]: '脸比批改作业的红笔还红，辣条倒剩下了。',
  [FoodKind.Water]: '上课喝水就算了，一瓶还喝不完？',
  [FoodKind.Soda]: '这瓶气比你举手的勇气还足。',
  [FoodKind.Tofu]: '我在讲台都闻饱了，你怎么还有剩的？',
  [FoodKind.Gum]: '泡泡还没吹起来，下课铃先响了。',
};
export function mockFood(food: Food): string {
  return FOOD_CONFIGS[food].name + '：' + MOCKS[FOOD_CONFIGS[food].kind];
}
