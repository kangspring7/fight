import { Color, Graphics, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { media } from '../core/Media';
import { AudioManager, Sound } from '../core/AudioManager';
import { PlatformAdapter } from '../core/PlatformAdapter';
import { Action, Effect, Food, FOOD_CONFIGS, PublicPlayer } from '../protocol';
import { cinnabar, floatText, ink, label, line, muted, node, pale, polygon, seal } from '../ui/InkUI';
import { seatPoint } from './InkWeatherStage';
import { InkRig } from './InkRig';
import { ClassroomArt } from './ClassroomArt';

const cues: Partial<Record<Effect, [Sound | null, string]>> = {
  evt_slurp_loop: ['slurp', '呲溜～'],
  evt_bite_crunch: ['crunch', '咔嚓！'],
  evt_bottle_open: ['water_open', '啪咔'],
  evt_soda_open: ['soda_open', '呲——'],
  evt_spicy: ['spicy', '嚼嚼'],
  evt_drink: [null, '吨吨吨'],
  evt_bubble_pop: ['bubble', '啪！'],
  evt_burp: ['burp', '嗝～！'],
  evt_stink_wave: ['tofu', '什么味？'],
  evt_timi_sound: ['timi', 'Timi！'],
  evt_stare: ['gaze', '看那边！'],
  evt_shout: ['shout', '快下课啦！'],
  evt_punish: ['wrong', '去后排！'],
  evt_quiz_right: ['correct', '答对了！'],
  evt_quiz_wrong: ['wrong', '答错了 ×'],
};
const poses: Record<Action, string> = {
  [Action.Idle]: '',
  [Action.Slurp]: '吸面中',
  [Action.Crunch]: '咀嚼中',
  [Action.Drink]: '喝水中',
  [Action.Read]: '举书遮挡',
  [Action.Left]: '看向左侧',
  [Action.Right]: '看向右侧',
  [Action.Hand]: '举手',
  [Action.Throw]: '甩手机',
  [Action.Shout]: '喊下课',
  [Action.Stand]: '罚站',
};
export class StudentActor {
  readonly n: Node;
  readonly rig: InkRig;
  private name;
  private riskLabel;
  private poseLabel;
  private meter: Graphics;
  private deskFood: Node;
  private clock = 0;
  private displayRed = 0;
  private last = new Map<string, number>();
  private pending = new Map<Effect, { expires: number; text?: string }>();
  private fx = '';
  private fxUntil = 0;
  private state?: PublicPlayer;
  private ownFood?: Food;
  private nextBeat = 0;
  private stand: Sprite;
  private seated: ClassroomArt;
  private book: Node;
  private paintedDesk = false;
  private standSkin = 0;
  private move?: { fromX: number; fromY: number; fromScale: number; time: number };
  constructor(
    parent: Node,
    private audio: AudioManager,
    private shake: (amount: number, seconds: number) => void,
    private onDeskArt?: (seat: number, drawn: boolean) => void,
  ) {
    this.n = node(parent, '同学');
    this.rig = new InkRig(this.n, 'student', (name) => this.onSpineFrame(name as Effect));
    this.seated = new ClassroomArt(this.n, '学生原画', -30, 158);
    this.book = node(this.n, '举起的课本', 0, -10);
    const cover = this.book.addComponent(Graphics);
    const outline = [-33, 11, 0, 7, 33, 12, 33, -12, 0, -17, -33, -12, -33, 11];
    polygon(cover, outline, new Color(230, 231, 198));
    line(cover, outline, ink, 1.6);
    line(cover, [0, 7, 0, -17], muted, 1);
    label(this.book, '课 本', 0, -2, 8, 53, 14);
    this.book.active = false;
    this.stand = node(this.n, '站立全身像', 0, -17).addComponent(Sprite);
    this.stand.sizeMode = Sprite.SizeMode.CUSTOM;
    this.stand.node.active = false;
    // Public desks show a folded wrapper. The identity of each food stays private.
    this.deskFood = node(this.n, '桌上未遮挡的食物', -27, -13);
    const wrapper = this.deskFood.addComponent(Graphics);
    wrapper.fillColor = pale;
    wrapper.roundRect(-10, -4, 20, 11, 2);
    wrapper.fill();
    wrapper.strokeColor = ink;
    wrapper.lineWidth = 2;
    wrapper.moveTo(-9, 6);
    wrapper.lineTo(1, 0);
    wrapper.lineTo(9, 6);
    wrapper.stroke();
    this.deskFood.active = false;
    this.name = label(this.n, '', 0, -65, 17, 190, 24);
    this.poseLabel = label(this.n, '', 0, 64, 14, 136, 21, muted);
    this.riskLabel = label(this.n, '', 48, 38, 14, 100, 25, muted);
    this.meter = node(this.n, '怀疑度', 48, 38).addComponent(Graphics);
    this.riskLabel.node.setSiblingIndex(this.n.children.length - 1);
  }
  set(state: PublicPlayer, me: boolean, phone: boolean, food?: Food, focused = false) {
    const changed = state.action !== this.state?.action;
    const standing = state.status === 'OUT';
    if (standing && this.state && this.state.status !== 'OUT')
      this.move = { fromX: this.n.position.x, fromY: this.n.position.y, fromScale: this.n.scale.x, time: 0 };
    if (this.state && changed && state.action === Action.Read) this.audio.playOneShot('cover');
    this.state = state;
    this.deskFood.active =
      !!state.foodExposed && state.action === Action.Idle && state.status === 'ACTIVE';
    this.ownFood = food;
    this.poseLabel.string =
      state.foodExposed && state.action === Action.Idle ? '食物露在桌上' : poses[state.action];
    const { x, y, scale } = seatPoint(state.seat, state.row, standing);
    if (!this.move) {
      this.n.setPosition(x, y, 0);
      this.n.setScale(scale, scale, 1);
    }
    this.name.node.setPosition(0, standing ? -112 : -125, 0);
    this.poseLabel.node.setPosition(0, standing ? 78 : 62, 0);
    this.riskLabel.node.active = this.meter.node.active = !standing;
    if (standing && this.standSkin !== state.skin) {
      const skin = this.standSkin = state.skin;
      void media('classroom/stand-' + skin + '/spriteFrame', SpriteFrame).then((frame) => {
        if (!frame || !this.n.isValid || this.standSkin !== skin) return;
        this.stand.spriteFrame = frame;
        this.stand.node.getComponent(UITransform)!.setContentSize(158 * frame.originalSize.width / frame.originalSize.height, 158);
        this.stand.node.active = this.state?.status === 'OUT' && !this.rig.skeleton?.findAnimation(Action.Stand);
        this.rig.n.active = !this.stand.node.active;
      });
    }
    this.stand.node.active = standing && !!this.stand.spriteFrame && !this.rig.skeleton?.findAnimation(Action.Stand);
    this.rig.n.active = !this.stand.node.active;
    if (standing) this.paintStudent(state, false);
    this.rig.bindSkin('skin_student_' + state.skin);
    this.rig.animate(0, state.action);
    this.name.string =
      (focused ? '被注视 · ' : '') +
      (standing ? '罚站 · ' : '') + (me ? '我 · ' : '') +
      state.nick +
      (phone ? ' ▣' : '') +
      (state.status === 'FINISHED' ? ' ✓' : '');
    this.riskLabel.string =
      state.suspicion >= 80
        ? '‹ ' + Math.round(state.suspicion) + ' ›'
        : String(Math.round(state.suspicion));
    if (changed) this.nextBeat = this.clock + 0.45;
  }
  private paintStudent(p: PublicPlayer, enabled: boolean) {
    const eating = [Action.Slurp, Action.Crunch, Action.Drink].includes(p.action);
    let pose = 0;
    if (p.action === Action.Slurp) pose = 1;
    if (p.action === Action.Crunch) pose = 2;
    if (p.action === Action.Drink) pose = 4;
    if (p.action === Action.Hand || p.action === Action.Shout || p.action === Action.Throw) pose = 5;
    if (eating && this.displayRed > 58) pose = 3;
    if (p.action === Action.Crunch && this.fx === 'fx_gum_bubble' && this.clock < this.fxUntil) pose = 7;
    const drawn = this.seated.show((p.skin - 1) * 8 + pose, enabled);
    this.book.active = drawn && p.action === Action.Read;
    if (drawn !== this.paintedDesk) {
      this.paintedDesk = drawn;
      this.onDeskArt?.(p.seat, drawn);
    }
    if (drawn) {
      const pulse = eating ? Math.sin(this.clock * 12 + p.seat) * .016 : 0;
      this.seated.n.setScale(1 - pulse, 1 + pulse, 1);
      this.seated.n.angle = p.action === Action.Left ? 3.5 : p.action === Action.Right ? -3.5 : 0;
    }
    return drawn;
  }
  private onSpineFrame(event: Effect) {
    const pending = this.pending.get(event);
    if (!pending) return;
    this.pending.delete(event);
    this.cue(event, pending.text);
  }
  effect(event: Effect, text?: string) {
    if (
      this.rig.skeleton &&
      cues[event] &&
      event !== 'evt_punish' &&
      event !== 'evt_quiz_right' &&
      event !== 'evt_quiz_wrong'
    ) {
      this.pending.set(event, { expires: this.clock + 0.12, text });
    } else this.cue(event, text);
  }
  private cue(event: Effect, text?: string) {
    if (event === 'evt_emote') {
      floatText(this.n, text ?? '嘿');
      return;
    }
    const cue = cues[event];
    if (!cue) return;
    const now = Date.now();
    if (now - (this.last.get(event) ?? 0) < 450) return;
    this.last.set(event, now);
    if (cue[0]) this.audio.playOneShot(cue[0]);
    floatText(this.n, cue[1], event === 'evt_punish' || event === 'evt_quiz_wrong' ? seal : ink);
    if (event === 'evt_bubble_pop' || event === 'evt_burp' || event === 'evt_stink_wave') {
      this.fx =
        event === 'evt_bubble_pop'
          ? 'fx_gum_bubble'
          : event === 'evt_burp'
            ? 'fx_burp_hiccup'
            : 'fx_stink_wave';
      this.fxUntil = this.clock + 1;
    }
    if (event === 'evt_punish' || event === 'evt_quiz_wrong') {
      PlatformAdapter.vibrateDanger();
      this.shake(5, 0.32);
    }
  }
  update(dt: number) {
    this.clock += dt;
    for (const [event, data] of this.pending)
      if (this.clock >= data.expires) this.onSpineFrame(event);
    const p = this.state;
    if (!p) return;
    if (this.move) {
      const m = this.move;
      m.time = Math.min(1, m.time + dt / 0.8);
      const t = m.time * m.time * (3 - 2 * m.time);
      const dest = seatPoint(p.seat, p.row, true);
      this.n.setPosition(m.fromX + (dest.x-m.fromX)*t, m.fromY + (dest.y-m.fromY)*t + 18*Math.sin(t*Math.PI), 0);
      const size = m.fromScale + (dest.scale-m.fromScale)*t;
      this.n.setScale(size, size, 1);
      if (m.time === 1) this.move = undefined;
    }
    if (this.stand.node.active) return;
    this.displayRed += (p.faceRedness - this.displayRed) * (1 - Math.exp(-18 * dt));
    const fx = this.clock < this.fxUntil ? this.fx : p.suspicion >= 80 ? 'fx_sweat_panic' : '';
    this.rig.animate(1, fx);
    const sk = this.rig.skeleton;
    const drawn = this.paintStudent(p, !sk && p.status !== 'OUT');
    this.rig.mock.n.active = !drawn && !sk;
    if (sk) {
      const blush = sk.findSlot('slot_face_blush');
      if (blush) {
        blush.color.r = 230 / 255;
        blush.color.g = 57 / 255;
        blush.color.b = 70 / 255;
        blush.color.a = this.displayRed / 100;
      }
      const item = sk.findSlot('slot_food_item');
      if (item) {
        const eating = [Action.Slurp, Action.Crunch, Action.Drink].includes(p.action);
        const key = eating && this.ownFood && FOOD_CONFIGS[this.ownFood].kind;
        const attachment = key ? sk.getAttachment('slot_food_item', key) : null;
        if (key && attachment) sk.setAttachment('slot_food_item', key);
        item.color.a = attachment ? 1 : 0;
      }
    } else {
      if (!drawn) this.rig.mock.student(p.skin, p.action, this.displayRed, p.suspicion, fx, this.clock);
      if (dt > 0 && this.clock >= this.nextBeat) {
        this.nextBeat = this.clock + 1;
        if (p.action === Action.Slurp) this.effect('evt_slurp_loop');
        else if (p.action === Action.Crunch && this.ownFood === Food.Crispy)
          this.effect('evt_bite_crunch');
      }
    }
    const g = this.meter;
    g.clear();
    g.lineWidth = 2;
    g.strokeColor = pale;
    g.circle(0, 0, 18);
    g.stroke();
    if (p.suspicion > 0) {
      g.strokeColor =
        p.suspicion >= 80
          ? new Color(cinnabar.r, cinnabar.g, cinnabar.b, 155 + Math.sin(this.clock * 13) * 90)
          : ink;
      const segments = Math.ceil(p.suspicion / 4);
      g.moveTo(0, 18);
      for (let i = 1; i <= segments; i++) {
        const angle = Math.PI / 2 - (2 * Math.PI * p.suspicion * i) / (100 * segments);
        g.lineTo(18 * Math.cos(angle), 18 * Math.sin(angle));
      }
      g.stroke();
    }
  }
}
