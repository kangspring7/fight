import { Color, Graphics, Node } from 'cc';
import { Action, Teacher } from '../protocol';
import { box, cinnabar, ellipse, ink, line, muted, node, pale, paper, polygon } from '../ui/InkUI';

const hair = new Color(49, 46, 44),
  cloth = new Color(163, 171, 161);
export class ProceduralInkMock {
  readonly n: Node;
  readonly g: Graphics;
  constructor(parent: Node) {
    this.n = node(parent, '水墨角色');
    this.g = this.n.addComponent(Graphics);
  }
  teacher(type: Teacher, clock: number, facing: number, gaze: number) {
    const g = this.g;
    g.clear();
    g.lineWidth = 2.5;
    const writing = Math.max(0, 1 - facing * 1.7);
    const wristX = 33 - facing * 10;
    const wristY = 6 + writing * Math.sin(clock * 6) * 3 - facing * 18;
    const reveal = Math.min(1, facing * 1.4);
    const faceInk = new Color(ink.r, ink.g, ink.b, Math.round(190 + 65 * reveal));
    const facePaper = new Color(paper.r, paper.g, paper.b, faceInk.a);
    const cheek = (1 - facing) * (4 + gaze * 5);
    const eyeLine = 14 - 3 * facing;
    this.n.angle = -gaze * facing * 3;
    const breath = Math.sin(clock * 3.2) * 0.008 * (1 - facing * 0.55);
    this.n.setScale(1 - breath, 1 + breath, 1);
    line(g, [-11, -32, -13, -49, -20, -50], ink, 5);
    line(g, [9, -32, 13, -49, 20, -49], ink, 5);
    polygon(g, [-18, -6, 16, -6, 22, -36, -22, -36], cloth);
    line(g, [-19, -33, 19, -33], ink, 2);
    line(g, [-15, -11, -25, -20, -30, -14], ink, 5);
    line(g, [14, -12, 26, -6 - 8 * facing, wristX, wristY], ink, 5);
    ellipse(g, 0, 12, 27, 27, paper, ink);
    if (type === Teacher.English) {
      line(g, [-25, 18, -23, 24, -19, 25], hair, 4);
      line(g, [20, 24, 25, 17], hair, 4);
      line(g, [wristX, wristY, wristX + 11 + facing * 8, wristY + 34 - facing * 22], ink, 2);
    } else if (type === Teacher.Math) {
      polygon(g, [-28, 20, -22, 34, 0, 40, 23, 30, 26, 18, 10, 24, -8, 21], hair);
      const cornerX = wristX - 7, cornerY = wristY - 15;
      line(g, [cornerX, cornerY, wristX + 15, wristY - 19, wristX + 3, wristY + 6, cornerX, cornerY], muted, 4);
      const temple = new Color(ink.r, ink.g, ink.b, Math.round(255 * (1 - reveal)));
      line(g, [-25, 13, -18, 10, 18, 10, 25, 14], temple, 2);
      ellipse(g, cheek - 10 * reveal, eyeLine, 4 + 6 * reveal, 10, facePaper, faceInk);
      ellipse(g, cheek + 10 * reveal, eyeLine, 4 + 6 * reveal, 10, facePaper, faceInk);
      line(g, [cheek - 2, eyeLine + 1, cheek + 2, eyeLine + 1], faceInk, 2);
    } else {
      ellipse(g, -15, 38, 14, 13, hair);
      line(g, [-32, 32, -1, 46], ink, 2);
      polygon(g, [-26, 17, -23, 33, -3, 41, 20, 32, 27, 17, 13, 23, 3, 18, -12, 26], hair);
      box(g, -42, -23, 22, 26, ink, 2);
      line(g, [-39, -9, -25, -7], paper, 1);
    }
    const eyeX = cheek + gaze * 3;
    const eyeSpan = 8 + 2 * reveal;
    ellipse(g, eyeX - eyeSpan, eyeLine, 1 + reveal, 1 + 2 * reveal, faceInk);
    ellipse(g, eyeX + eyeSpan, eyeLine, 1 + reveal, 1 + 2 * reveal, faceInk);
    const brow = eyeLine + 5 + 2 * facing;
    const browLift = facing * 2;
    line(g, [cheek - eyeSpan - 5, brow + browLift, cheek - eyeSpan + 3, brow - browLift], faceInk, 2);
    line(g, [cheek + eyeSpan - 3, brow - browLift, cheek + eyeSpan + 5, brow + browLift], faceInk, 2);
    line(g, [cheek - 4, 0, cheek + 1, 1 - facing * 3, cheek + 6, 0], faceInk, 2);
    const nape = new Color(muted.r, muted.g, muted.b, Math.round(255 * (1 - reveal)));
    line(g, [-7, -7, -2, -9, 8, -8], nape, 1.5);
    const chalk = new Color(paper.r, paper.g, paper.b, Math.round(writing * 255));
    line(g, [wristX - 4, wristY - 2, wristX + 1, wristY + 4], chalk, 4);
  }
  student(skin: number, pose: Action, red: number, risk: number, fx: string, clock: number) {
    const g = this.g;
    g.clear();
    g.lineWidth = 2;
    const eating = pose === Action.Slurp || pose === Action.Crunch || pose === Action.Drink;
    const standing = pose === Action.Stand;
    const pulse = standing ? 0 : Math.sin(clock * (eating ? 15 : 7)) * (eating ? 0.075 : 0.016);
    this.n.setScale(1 + pulse, 1 - pulse, 1);
    this.n.angle =
      pose === Action.Left
        ? 11
        : pose === Action.Right
          ? -11
          : standing ? 0 : Math.sin(clock * (eating ? 16 : 6)) * (eating ? 2 : 0.55);
    const wide = skin === 4 ? 1.2 : 1;
    polygon(g, [-23 * wide, -9, 18 * wide, -9, 25 * wide, -40, -25 * wide, -40], cloth);
    line(g, [-23 * wide, -29, -18, -12, 0, -19, 18, -12, 23 * wide, -29], paper, 4);
    if (standing) {
      // Straight sleeves, full-length trouser legs and planted shoes remain visible in the rear aisle.
      for (const dir of [-1, 1]) {
        polygon(g, [dir*5,-39, dir*19,-39, dir*17,-77, dir*6,-77], new Color(64, 78, 91));
        ellipse(g, dir*13, -79, 9, 4, ink);
        line(g, [dir*18,-14, dir*25,-23, dir*26,-39], cloth, 7);
        ellipse(g, dir*26,-41, 3, 4, paper, ink);
      }
    } else {
      // Bent knees and shoes are visible below the nearest row of desks.
      for (const dir of [-1, 1]) {
        line(g, [dir*9,-37,dir*19,-54,dir*12,-89], new Color(62, 81, 102), 9);
        ellipse(g, dir*13, -91, 8, 4, paper, ink);
      }
    }
    ellipse(g, 0, 12, 27 * wide, 26, paper, ink);
    if (skin === 1)
      polygon(
        g,
        [
          -27, 6, -28, 25, -22, 22, -23, 37, -14, 31, -10, 45, -3, 33, 9, 42, 9, 34, 21, 36, 26, 19,
          16, 21, 1, 17, -13, 22,
        ],
        hair,
      );
    if (skin === 2) {
      ellipse(g, -28, 10, 9, 18, hair);
      ellipse(g, 28, 10, 9, 18, hair);
      polygon(g, [-25, 15, -21, 33, 0, 41, 20, 33, 25, 15, 8, 22, 0, 17, -8, 23], hair);
    }
    if (skin === 3 || skin === 4) {
      polygon(
        g,
        [
          -26 * wide,
          11,
          -24 * wide,
          28,
          -14,
          37,
          4,
          39,
          21,
          33,
          26 * wide,
          17,
          26 * wide,
          11,
          0,
          18,
        ],
        hair,
      );
      if (skin === 4) line(g, [4, 34, 9, 42, 14, 44], ink, 3);
    }
    const dx = pose === Action.Left ? -5 : pose === Action.Idle || standing ? 0 : 5;
    const blush = new Color(cinnabar.r, cinnabar.g, cinnabar.b, Math.round(red * 2.55));
    ellipse(g, dx - 12, 4, 8, 5, blush);
    ellipse(g, dx + 13, 4, 7, 5, blush);
    // Four opera masks use different eye strokes, brow peaks and cheek patterns.
    if (skin === 1) line(g, [dx - 22, 16, dx - 14, 20, dx - 10, 11, dx - 3, 13], ink, 3);
    if (skin === 2) {
      line(g, [dx - 22, 18, dx - 15, 12, dx - 6, 14], ink, 3);
      line(g, [dx + 4, 13, dx + 13, 12, dx + 18, 18], ink, 3);
    }
    if (skin === 3) polygon(g, [dx - 7, 17, dx + 4, 15, dx + 7, 3, dx - 8, 2], pale);
    if (skin === 4) {
      line(g, [dx - 22, 10, dx - 16, 17, dx - 11, 10, dx - 5, 15], ink, 3);
      line(g, [dx + 3, 14, dx + 11, 19, dx + 16, 13], ink, 3);
    }
    ellipse(g, dx - 10, 12, 2.3, 3, ink);
    ellipse(g, dx + 10, 12, 2.3, 3, ink);
    ellipse(g, dx, -1, 4, eating ? 4 : 1.5, ink);
    if (pose === Action.Read) {
      polygon(g, [-26, 6, 0, 1, 25, 6, 25, -16, 0, -20, -26, -16], paper);
      line(g, [-26, 6, 0, 1, 25, 6, 25, -16, 0, -20, -26, -16, -26, 6]);
      line(g, [0, 1, 0, -20]);
    } else if (pose === Action.Hand || pose === Action.Shout)
      line(g, [17, -14, 33, 0, 32, 34], ink, 6);
    else if (pose === Action.Throw) {
      box(g, 27, 7, 13, 22, ink, 2);
      box(g, 30, 11, 7, 14, pale, 1);
    } else if (pose === Action.Drink) {
      polygon(g, [8, 1, 18, -7, 36, 14, 25, 23], pale);
      line(g, [9, 1, 15, 5], ink, 3);
    } else if (pose === Action.Slurp) {
      ellipse(g, 7, -15, 16, 7, ink);
      line(g, [2, -2, 4, -8, 1, -15], pale, 2);
      line(g, [8, -2, 8, -8, 7, -14], paper, 2);
    } else if (pose === Action.Crunch) {
      line(g, [17, -15, 24, -7, 10, 1], ink, 5);
    }
    if (risk >= 80 || fx === 'fx_sweat_panic') {
      for (let i = 0; i < 3; i++) {
        const y = 21 - ((clock * 25 + i * 9) % 20);
        line(g, [-27 - i * 2, y + 4, -29 - i * 2, y], muted, 2);
      }
    }
    if (fx === 'fx_gum_bubble')
      ellipse(g, 17, 0, 5 + ((clock * 23) % 12), 5 + ((clock * 23) % 12), pale, muted);
    if (fx === 'fx_stink_wave')
      for (let i = 0; i < 3; i++)
        line(
          g,
          [10 + i * 7, 20, 7 + i * 7, 29, 15 + i * 7, 40, 9 + i * 7, 48 + Math.sin(clock * 8) * 3],
          muted,
          2,
        );
    if (fx === 'fx_burp_hiccup') line(g, [18, 2, 28, 7, 25, 12, 38, 15], sealColor, 3);
  }
}
const sealColor = new Color(161, 57, 44);
