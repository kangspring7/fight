import { BlockInputEvents, Node } from 'cc';
import { PlatformAdapter } from '../core/PlatformAdapter';
import { FOOD_CONFIGS, Result } from '../protocol';
import { ClassroomHUD } from './ClassroomHUD';
import { button, label, Layout, muted, node, panel, paper, seal } from './InkUI';

export class SettlementView {
  readonly n: Node;
  private tour: { player: Result; line: string }[];
  private board: Node;
  private skip;
  private next = 0;
  private index = 0;
  constructor(
    parent: Node,
    layout: Layout,
    results: Result[],
    private hud: ClassroomHUD,
    me: string,
    replay: () => void,
    notice: (text: string) => void,
  ) {
    this.n = node(parent, '下课结算');
    this.tour = results.flatMap((player) => player.mocks.map((line) => ({ player, line })));
    this.skip = button(this.n, '跳过点评', 0, -layout.h / 2 + 94, 156, 40, () => this.showBoard());
    const w = Math.min(675, layout.w - 38);
    this.board = panel(this.n, '下课成绩单', 0, 0, w, 524, paper);
    this.board.addComponent(BlockInputEvents);
    label(this.board, '下课成绩单', 0, 213, 37, w - 55, 58);
    results.forEach((r, i) => {
      const y = 139 - i * 78;
      label(
        this.board,
        i + 1 + '  ' + r.nick + (r.id === me ? '（我）' : ''),
        -w * 0.29,
        y,
        22,
        w * 0.36,
        35,
      );
      label(this.board, r.title, w * 0.055, y, 18, w * 0.34, 34, seal);
      label(this.board, r.score + ' 分', w * 0.365, y, 22, w * 0.19, 36);
      const foods = r.completed
        .map((f, j) => FOOD_CONFIGS[f].name + ' +' + r.foodPoints[j])
        .join(' · ');
      label(
        this.board,
        (foods || '本节未吃完') + '   生存 +' + r.survivalPoints,
        0,
        y - 29,
        15,
        w - 55,
        28,
        muted,
      );
    });
    button(this.board, '再来一节课', -w * 0.22, -194, w * 0.36, 46, replay, true);
    const my = results.find((r) => r.id === me);
    const share = my
      ? '我在《上课偷吃大作战》得了 ' + my.score + ' 分，获封「' + my.title + '」！'
      : '来挑战《上课偷吃大作战》！';
    button(
      this.board,
      '炫耀战绩',
      w * 0.22,
      -194,
      w * 0.36,
      46,
      () => void PlatformAdapter.share(share).catch(() => notice(share)),
    );
    this.board.active = false;
    this.hud.beginSettlement();
    this.update(0);
  }
  private showBoard() {
    this.board.active = true;
    this.skip.n.active = false;
    this.hud.n.active = false;
  }
  update(dt: number) {
    if (this.board.active) return;
    this.next -= dt;
    if (this.next > 0) return;
    const stop = this.tour[this.index++];
    if (!stop) {
      this.showBoard();
      return;
    }
    this.hud.mockAt(stop.player, stop.line);
    this.next = 2.3;
  }
}
