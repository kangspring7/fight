import {
  Color,
  EditBox,
  Graphics,
  Label,
  Layers,
  Node,
  UIOpacity,
  UITransform,
  Vec3,
  tween,
} from 'cc';

export const ink = new Color(44, 50, 46),
  paper = new Color(246, 243, 231),
  muted = new Color(98, 103, 95);
export const seal = new Color(173, 55, 43),
  cinnabar = new Color(230, 57, 70),
  pale = new Color(216, 215, 198);
export function node(parent: Node, name: string, x = 0, y = 0, w = 0, h = 0) {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  n.addComponent(UITransform).setContentSize(w, h);
  n.setPosition(x, y);
  return n;
}
export function box(g: Graphics, x: number, y: number, w: number, h: number, color: Color, r = 0) {
  g.fillColor = color;
  if (r) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
  g.fill();
}
export function ellipse(
  g: Graphics,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: Color,
  outline?: Color,
) {
  g.fillColor = fill;
  g.ellipse(x, y, rx, ry);
  g.fill();
  if (outline) {
    g.strokeColor = outline;
    g.ellipse(x, y, rx, ry);
    g.stroke();
  }
}
export function line(g: Graphics, points: number[], color = ink, thick = 2) {
  g.strokeColor = color;
  g.lineWidth = thick;
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.stroke();
}
export function polygon(g: Graphics, points: number[], color: Color) {
  g.fillColor = color;
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.close();
  g.fill();
}
export function panel(
  parent: Node,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color = paper,
  r = 10,
) {
  const n = node(parent, name, x, y, w, h);
  box(n.addComponent(Graphics), -w / 2, -h / 2, w, h, color, r);
  return n;
}
export function label(
  parent: Node,
  text: string,
  x: number,
  y: number,
  size: number,
  w: number,
  h = size * 1.55,
  color = ink,
) {
  const n = node(parent, '字', x, y, w, h);
  const l = n.addComponent(Label);
  l.string = text;
  l.fontSize = size;
  l.lineHeight = Math.round(size * 1.35);
  l.color = color;
  l.overflow = Label.Overflow.SHRINK;
  l.enableWrapText = true;
  l.horizontalAlign = Label.HorizontalAlign.CENTER;
  l.verticalAlign = Label.VerticalAlign.CENTER;
  return l;
}
export function button(
  parent: Node,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  click: () => void,
  accent = false,
) {
  const n = panel(parent, text, x, y, w, h, accent ? ink : pale, 7);
  const caption = label(n, text, 0, 0, 17, w - 10, h - 4, accent ? paper : ink);
  n.on(Node.EventType.TOUCH_END, click);
  return { n, caption };
}
export function holdButton(
  parent: Node,
  text: string,
  x: number,
  y: number,
  w: number,
  down: () => void,
  up: () => void,
) {
  const b = button(parent, text, x, y, w, 46, up, true);
  b.n.on(Node.EventType.TOUCH_START, down);
  b.n.on(Node.EventType.TOUCH_CANCEL, up);
  return b;
}
export function input(
  parent: Node,
  name: string,
  value: string,
  x: number,
  y: number,
  w: number,
  length: number,
) {
  const n = panel(parent, name, x, y, w, 42, new Color(226, 226, 211), 5);
  // EditBox builds its native input overlay from these labels and this node's UITransform.
  const edit = n.addComponent(EditBox);
  edit.textLabel = label(n, '', 0, 0, 18, w - 18, 38);
  edit.placeholderLabel = label(n, name, 0, 0, 16, w - 18, 38, muted);
  edit.inputMode = EditBox.InputMode.SINGLE_LINE;
  edit.maxLength = length;
  edit.placeholder = name;
  edit.string = value;
  return edit;
}
export function floatText(parent: Node, text: string, color = ink) {
  const l = label(parent, text, 0, 62, 21, 144, 34, color);
  tween(l.node.addComponent(UIOpacity)).delay(0.36).to(0.36, { opacity: 0 }).start();
  tween(l.node)
    .to(0.72, { position: new Vec3(8, 91, 0), scale: new Vec3(0.77, 0.77, 1) })
    .call(() => l.node.destroy())
    .start();
}
export interface Layout {
  w: number;
  h: number;
  portrait: boolean;
}
