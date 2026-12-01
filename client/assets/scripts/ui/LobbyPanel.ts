import { BlockInputEvents, Color, Node, sys } from 'cc';
import { C2SMessage, Food, FOOD_CONFIGS, PublicRoomState, SEQUENCE_LIMITS } from '../protocol';
import { NetClient } from '../core/NetClient';
import { PlatformAdapter } from '../core/PlatformAdapter';
import { button, ink, input, label, Layout, muted, node, panel, paper, seal } from './InkUI';

export class LobbyPanel {
  readonly n: Node;
  private form: Node;
  private waiting: Node;
  private room;
  private attendees;
  private start;
  private nick;
  private address;
  private code;
  private skin = 1;
  private humanTarget: 2 | 3 | 4 = 4;
  private sequenceLength: number = SEQUENCE_LIMITS.default;
  private pool = new Set(Object.values(Food));
  constructor(
    parent: Node,
    layout: Layout,
    private net: NetClient,
    unlock: () => void,
    notice: (s: string) => void,
    leave: () => void,
  ) {
    this.n = node(parent, '入班登记');
    label(this.n, '上课偷吃大作战', 0, layout.h / 2 - 67, 44, layout.w - 50, 65, ink);
    this.form = panel(this.n, '课前登记', 0, -28, 520, 495, paper);
    label(this.form, '入 班 登 记', 0, 215, 19, 220, 30, seal);
    label(this.form, '昵称', -191, 164, 17, 65);
    this.nick = input(
      this.form,
      '你的昵称',
      sys.localStorage.getItem('classroomNick') ?? '同桌',
      47,
      164,
      320,
      12,
    );
    label(this.form, '脸谱', -191, 116, 17, 65);
    const skins = ['刺头', '花旦', '锅盖头', '小胖墩'];
    const faces = skins.map((name, i) =>
      button(this.form, name, -103 + 87 * i, 116, 80, 38, () => {
        this.skin = i + 1;
        faces.forEach((b, j) => (b.caption.string = (j === i ? '✓ ' : '') + skins[j]));
      }),
    );
    faces[0].caption.string = '✓ 刺头';
    label(this.form, '服务器', -191, 67, 17, 75);
    this.address = input(
      this.form,
      'ws:// 或 wss://',
      sys.localStorage.getItem('classroomUrl') ?? 'ws://localhost:8787',
      47,
      67,
      320,
      240,
    );
    label(this.form, '真人数', -191, 18, 17, 75);
    const sizes = ([2, 3, 4] as const).map((size, i) =>
      button(this.form, size + ' 人', -80 + i * 94, 18, 83, 38, () => {
        this.humanTarget = size;
        sizes.forEach((b, j) => (b.caption.string = (j === i ? '✓ ' : '') + (j + 2) + ' 人'));
      }),
    );
    sizes[2].caption.string = '✓ 4 人';
    const foodSettings = button(this.form, '食物序列设置', 0, -31, 420, 38, () => {
      const overlay = panel(
        this.n,
        '配置食物',
        0,
        0,
        layout.w,
        layout.h,
        new Color(32, 40, 34, 185),
        0,
      );
      overlay.addComponent(BlockInputEvents);
      const card = panel(overlay, '食物序列设置', 0, 0, 506, 410, paper);
      label(card, '每人独立抽取的食物序列', 0, 163, 25, 460, 48, ink);
      label(card, '每人份数', -159, 105, 17, 100);
      const lengths = Array.from({ length: SEQUENCE_LIMITS.max }, (_, i) =>
        button(card, i + 1 + ' 份', -69 + i * 62, 105, 56, 37, () => {
          this.sequenceLength = i + 1;
          lengths.forEach((b, j) => (b.caption.string = (j === i ? '✓ ' : '') + (j + 1)));
        }),
      );
      lengths.forEach(
        (b, i) => (b.caption.string = (this.sequenceLength === i + 1 ? '✓ ' : '') + (i + 1)),
      );
      const poolHint = label(card, '可抽到的食物', 0, 54, 17, 400, 28, muted);
      Object.values(Food).forEach((f, i) => {
        const name = FOOD_CONFIGS[f].name;
        const food = button(
          card,
          name,
          (i % 2 ? 1 : -1) * 111,
          12 - Math.floor(i / 2) * 38,
          202,
          33,
          () => {
            if (this.pool.has(f)) {
              if (this.pool.size === 1) {
                poolHint.string = '请至少保留一种食物';
                return;
              }
              this.pool.delete(f);
            } else this.pool.add(f);
            poolHint.string = '可抽到的食物';
            food.caption.string = (this.pool.has(f) ? '✓ ' : '') + name;
          },
        );
        food.caption.string = (this.pool.has(f) ? '✓ ' : '') + name;
      });
      button(
        card,
        '确定',
        0,
        -161,
        280,
        40,
        () => {
          foodSettings.caption.string = this.foodSummary();
          overlay.destroy();
        },
        true,
      );
    });
    foodSettings.caption.string = this.foodSummary();
    const rules = () => ({
      humanTarget: this.humanTarget,
      sequenceLength: this.sequenceLength,
      foodPool: [...this.pool],
    });
    const enter = (message: C2SMessage) => {
      unlock();
      sys.localStorage.setItem('classroomNick', this.nick.string.trim());
      sys.localStorage.setItem('classroomUrl', this.address.string.trim());
      this.net.enter(this.address.string.trim(), message);
    };
    const identity = () => ({ nick: this.nick.string.trim() || '同桌', skin: this.skin });
    button(
      this.form,
      '快速匹配',
      -105,
      -83,
      210,
      49,
      () => enter({ type: 'match', ...identity(), ...rules() }),
      true,
    );
    button(this.form, '创建多人教室', 114, -83, 192, 49, () =>
      enter({ type: 'create', solo: false, ...identity(), ...rules() }),
    );
    const invite = PlatformAdapter.mini()?.getLaunchOptionsSync?.().query?.room;
    this.code = input(this.form, '4 位教室号', invite ?? '', -112, -139, 194, 4);
    button(this.form, '凭号加入', 111, -139, 195, 42, () => {
      const code = this.code.string.trim();
      if (!/^\d{4}$/.test(code)) {
        notice('请输入 4 位数字教室号');
        return;
      }
      enter({ type: 'join', code, ...identity() });
    });
    button(this.form, '单人开课 · 3 位 AI', 0, -195, 420, 44, () =>
      enter({
        type: 'create',
        solo: true,
        ...identity(),
        sequenceLength: this.sequenceLength,
        foodPool: [...this.pool],
      }),
    );
    this.waiting = panel(this.n, '候课室', 0, -10, 510, 350, paper);
    this.waiting.active = false;
    this.room = label(this.waiting, '', 0, 117, 34, 440, 60);
    this.attendees = label(this.waiting, '', 0, 30, 20, 440, 90, muted);
    this.start = button(
      this.waiting,
      '开始上课',
      0,
      -55,
      260,
      46,
      () => net.send({ type: 'start' }),
      true,
    );
    button(
      this.waiting,
      '邀请同桌',
      -98,
      -121,
      175,
      40,
      () =>
        void PlatformAdapter.shareRoomInvite(net.code).catch(() => notice('教室号 ' + net.code)),
    );
    button(this.waiting, '离开教室', 98, -121, 175, 40, () => {
      net.send({ type: 'leave' });
      leave();
    });
  }
  private foodSummary() {
    return '食物序列  ·  每人 ' + this.sequenceLength + ' 份  ·  候选 ' + this.pool.size + ' 种';
  }
  set(state: PublicRoomState) {
    this.form.active = false;
    this.waiting.active = true;
    this.room.string = '教室 ' + state.code;
    this.attendees.string =
      state.players.map((p) => p.nick + (p.id === state.hostId ? '（班长）' : '')).join('   ') +
      '\n' +
      state.players.length +
      ' / ' +
      (state.humanTarget ?? 4) +
      ' 位真人  ·  每人 ' +
      (state.sequenceLength ?? 3) +
      ' 份食物';
    const host = state.hostId === this.net.id;
    this.start.n.active = host && !state.matchmaking;
    if (state.matchmaking) this.attendees.string += ' · 正在匹配，满员即开课';
    else if (!host) this.attendees.string += ' · 等待班长开课';
  }
  reset() {
    this.form.active = true;
    this.waiting.active = false;
  }
}
