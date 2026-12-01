import { Color, Graphics, Mask, Node, Sprite, SpriteFrame } from 'cc';
import { Weather } from '../protocol';
import { media } from '../core/Media';
import { box, ellipse, ink, line, muted, node, pale, paper, polygon } from '../ui/InkUI';

// Layout is measured against the 16:9 reference, with Cocos Y increasing upwards.
const frontX = [-311, -156, 148, 318];
const backX = [-271, -166, 164, 267];
export function seatPoint(seat: number, row: number, standing = false) {
  const depth = Math.min(2, Math.max(0, row));
  if (standing) return { x: backX[seat] ?? 0, y: 70, scale: 0.81 };
  return { x: frontX[seat] ?? 0, y: -26 - depth * 5, scale: 1.46 + depth * 0.06 };
}

export class InkWeatherStage {
  readonly n: Node;
  readonly room: Node;
  readonly students: Node;
  readonly backRow: Node;
  readonly instructor: Node;
  private weather: Graphics;
  private desks: Graphics;
  private deskImages: { base: Node; front: Node }[] = [];
  private gaze: Graphics;
  private clock = 0;
  private rainMix?: number;
  private shakeTime = 0;
  private intensity = 0;
  constructor(parent: Node) {
    this.n = node(parent, '课堂', 0, 0, 900, 506);
    this.n.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.room = node(this.n, '教室全景');
    const wall = node(this.room, '教室');
    const g = wall.addComponent(Graphics);
    box(g, -450, -253, 900, 506, new Color(246, 220, 172));
    box(g, -164, 77, 330, 106, new Color(58, 83, 65), 3);
    polygon(g, [-450, 5, -212, 39, 207, 39, 450, 4, 450, -253, -450, -253], new Color(200, 204, 179));
    for (let i = -4; i <= 4; i++) line(g, [i * 50, 38, i * 150, -253], pale, 1.5);
    for (const x of [255, 340]) box(g, x, 48, 76, 146, new Color(195, 217, 196), 2);
    box(g, -375, 44, 62, 142, new Color(167, 125, 89), 2);
    const image = node(this.room, '原画视角的教室', 0, 0, 900, 506.25).addComponent(Sprite);
    image.sizeMode = Sprite.SizeMode.CUSTOM;
    void media('classroom/room/spriteFrame', SpriteFrame).then((frame) => {
      if (frame && image.node.isValid) { image.spriteFrame = frame; wall.active = false; }
    });
    this.weather = node(this.room, '天气粒子').addComponent(Graphics);
    this.backRow = node(this.room, '后墙罚站区域');
    this.desks = node(this.room, '同学课桌').addComponent(Graphics);
    const bases = node(this.room, '课椅');
    this.students = node(this.room, '在座学生');
    const fronts = node(this.room, '桌面前沿');
    for (let i = 0; i < 4; i++) {
      const base = node(bases, '课桌椅', 0, 0, 156, 172);
      const front = node(fronts, '桌面', 0, 0, 156, 172);
      const backSprite = base.addComponent(Sprite);
      const frontSprite = front.addComponent(Sprite);
      backSprite.sizeMode = frontSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      frontSprite.type = Sprite.Type.FILLED;
      frontSprite.fillType = Sprite.FillType.VERTICAL;
      frontSprite.fillStart = 0;
      frontSprite.fillRange = 0.73;
      this.deskImages.push({ base, front });
    }
    void media('classroom/empty-desk/spriteFrame', SpriteFrame).then((frame) => {
      if (!frame || !this.n.isValid) return;
      for (const desk of this.deskImages)
        for (const part of [desk.base, desk.front]) part.getComponent(Sprite)!.spriteFrame = frame;
      this.desks.node.active = false;
    });
    const lectern = node(this.room, '中央前景讲台', 0, -156, 267, 182);
    const podium = lectern.addComponent(Sprite);
    podium.sizeMode = Sprite.SizeMode.CUSTOM;
    const podiumInk = node(lectern, '木讲台');
    const wood = podiumInk.addComponent(Graphics);
    box(wood, -119, -81, 238, 143, new Color(133, 82, 52), 3);
    polygon(wood, [-113, 84, 111, 84, 133, 45, -133, 45], new Color(175, 109, 61));
    void media('classroom/lectern/spriteFrame', SpriteFrame).then((frame) => {
      if (frame && lectern.isValid) { podium.spriteFrame = frame; podiumInk.active = false; }
    });
    this.instructor = node(this.room, '前景教师');
    this.gaze = node(this.room, '老师的视线').addComponent(Graphics);
  }
  seats(players: { id: string; seat: number; row: number }[], focus?: string | null) {
    this.gaze.clear();
    const target = players.find((p) => p.id === focus);
    if (target) {
      const { x, y } = seatPoint(target.seat, target.row);
      const tint = new Color(173, 55, 43, 160);
      for (let i = 2; i < 9; i++) {
        const a = i / 10, b = a + 0.046;
        line(this.gaze, [x*a, 41 + (y-8)*a, x*b, 41 + (y-8)*b], tint, 2);
      }
    }
    const g = this.desks;
    g.clear();
    for (const [seat, desk] of this.deskImages.entries()) {
      const row = players.find((p) => p.seat === seat)?.row ?? 0;
      const { x, y, scale } = seatPoint(seat, row);
      for (const part of [desk.base, desk.front]) {
        part.setPosition(x, y - 75*scale, 0);
        part.setScale(scale / 1.5, scale / 1.5, 1);
      }
      if (g.node.active && desk.base.active) {
        box(g, x-70, y-62, 140, 15, new Color(172, 107, 57), 2);
        line(g, [x-62,y-63,x-64,y-152], ink, 4);
        line(g, [x+62,y-63,x+64,y-152], ink, 4);
      }
    }
  }
  setDeskOccupiedByArt(seat: number, drawn: boolean) {
    const desk = this.deskImages[seat];
    if (desk) desk.base.active = desk.front.active = !drawn;
  }
  shakeCamera(intensity: number, duration: number) {
    this.intensity = intensity;
    this.shakeTime = duration;
  }
  update(dt: number, weather: Weather) {
    this.clock += dt;
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    const a = this.shakeTime ? this.intensity * Math.min(1, this.shakeTime / 0.14) : 0;
    this.room.setPosition(Math.sin(this.clock * 106) * a, Math.cos(this.clock * 93) * a, 0);
    const g = this.weather;
    g.clear();
    const t = this.clock, wet = weather === Weather.Rain ? 1 : 0;
    this.rainMix = this.rainMix === undefined ? wet : wet + (this.rainMix - wet) * Math.exp(-dt * 2.5);
    if (this.rainMix > 0.01) {
      box(g, -450, -253, 900, 506, new Color(73, 99, 114, Math.round(this.rainMix * 68)));
      const drops = new Color(224, 237, 242, Math.round(210 * this.rainMix));
      for (let i = 0; i < 36; i++) {
        const x = 249 + ((i * 47) % 192), y = 83 + ((i*19 + 104 - ((t*90)%104)) % 104);
        line(g, [x,y,x-4,y-10], drops, 1.6);
      }
    }
    if (weather === Weather.Fog) {
      for (let i = 0; i < 9; i++)
        ellipse(g, Math.sin(t*.17+i*3.1)*330, Math.cos(i*2+t*.2)*80 + 31, 102, 22, new Color(255,255,247,51));
    } else if (this.rainMix < 0.99) {
      const sun = 1 - this.rainMix;
      const beam = new Color(255, 237, 169, Math.round(45*sun));
      for (const x of [265, 359]) {
        const drift = Math.sin(t*.13)*12;
        polygon(g, [x,167,x+71,167,x-28+drift,-146,x-136+drift,-146], beam);
      }
      for (let i = 0; i < 10; i++)
        ellipse(g, Math.sin(t*.1+i*2.3)*380, Math.cos(t*.12+i)*110, 2+i%3, 2+i%3,
          new Color(paper.r,paper.g,218,Math.round(135*sun)));
    }
  }
}
