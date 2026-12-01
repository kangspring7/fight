import { BlockInputEvents, Color, Node } from 'cc';
import { Quiz } from '../protocol';
import { button, label, Layout, panel, paper, seal } from './InkUI';

export class QuizModal {
  readonly n: Node;
  private title;
  private sheet: Node;
  private waiting: Node;
  private waitText;
  private prompt;
  private choices;
  private id = '';
  private countdown = 0;
  private waitingFor = '';
  private sent = false;
  constructor(parent: Node, layout: Layout, answer: (id: string, index: number) => void) {
    this.n = panel(parent, '随堂抽查', 0, 0, layout.w, layout.h, new Color(30, 37, 33, 170), 0);
    this.n.addComponent(BlockInputEvents);
    const sheet = this.sheet = panel(this.n, '考卷', 0, 0, 520, 362, paper);
    this.title = label(sheet, '随堂抽查', 0, 143, 22, 440, 36, seal);
    this.prompt = label(sheet, '', 0, 78, 23, 452, 76);
    this.choices = [0, 1, 2].map((i) =>
      button(sheet, '', 0, 8 - i * 54, 450, 44, () => {
        if (this.sent || !this.id) return;
        this.sent = true;
        answer(this.id, i);
      }),
    );
    this.waiting = panel(this.n, '全班等候', 0, -layout.h * 0.19, 498, 80, paper);
    this.waitText = label(this.waiting, '', 0, 0, 21, 462, 58);
    this.n.active = false;
  }
  set(quiz: Quiz | null, waitingFor = '', remaining = 0) {
    this.n.active = !!quiz || !!waitingFor;
    this.sheet.active = !!quiz;
    this.waiting.active = !!waitingFor && !quiz;
    this.waitingFor = waitingFor;
    this.countdown = remaining;
    if (!quiz) {
      this.id = '';
      this.update(0);
      return;
    }
    if (this.id !== quiz.id) this.sent = false;
    this.id = quiz.id;
    this.countdown = quiz.remaining;
    this.prompt.string = quiz.prompt;
    this.choices.forEach(
      (b, i) => (b.caption.string = String.fromCharCode(65 + i) + '  ' + quiz.choices[i]),
    );
    this.update(0);
  }
  update(dt: number) {
    if (!this.n.active) return;
    this.countdown = Math.max(0, this.countdown - dt);
    if (this.waiting.active) {
      this.waitText.string = '课堂暂停  ·  等待' + this.waitingFor + '回答  ·  ' + this.countdown.toFixed(1) + ' 秒';
      return;
    }
    this.title.string = this.sent
      ? '答卷已交'
      : '随堂抽查  ·  ' + this.countdown.toFixed(1) + ' 秒';
  }
}
