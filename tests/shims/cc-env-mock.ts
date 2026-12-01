// Headless adapters for platform, transport and optional resource probes.
const storage = new Map<string, string>();
export const sys = {
  isNative: false,
  os: 'web',
  OS: { ANDROID: 'Android', IOS: 'iOS' },
  localStorage: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  },
  getSafeAreaRect: () => ({ x: 0, y: 0, width: 960, height: 680 }),
};
export const native = {
  reflection: { callStaticMethod: (..._args: unknown[]) => undefined },
  copyTextToClipboard: (_text: string) => undefined,
};
export function installMiniPlatform(kind: 'wx' | 'tap') {
  const scope = globalThis as typeof globalThis & { wx?: unknown; tap?: unknown };
  const previous = scope[kind];
  const pulses: ('short' | 'long')[] = [];
  const messages: string[] = [];
  scope[kind] = {
    vibrateShort: () => pulses.push('short'),
    vibrateLong: () => pulses.push('long'),
    shareAppMessage: (data: { title: string }) => messages.push(data.title),
    setClipboardData: (data: { data: string }) => messages.push(data.data),
  };
  return {
    pulses,
    messages,
    restore() {
      if (previous === undefined) delete scope[kind];
      else scope[kind] = previous;
    },
  };
}
export const assetManager = {
  loadBundle: (_url: string, done: (err: Error) => void) =>
    done(new Error('no remote bundle in test')),
};
export const fakeAssets = new Set<string>();
export const resources = {
  getInfoWithPath: (path: string) => (fakeAssets.has(path) ? { path } : null),
  load: (path: string, type: unknown, done: (error: null, data: object) => void) =>
    done(null, type === SpriteFrame ? {
      path, texture: { path }, originalSize: path === 'classroom/actors/spriteFrame'
        ? { width: 1920, height: 1736 } : { width: 166, height: 420 },
    } : { path }),
};

export class Vec3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}
  clone() {
    return new Vec3(this.x, this.y, this.z);
  }
}
export class Color {
  constructor(
    public r = 0,
    public g = 0,
    public b = 0,
    public a = 255,
  ) {}
}
export class Component {
  node!: Node;
}
type Constructor<T> = new () => T;
export class Node {
  static EventType = {
    TOUCH_START: 'touch-start',
    TOUCH_END: 'touch-end',
    TOUCH_CANCEL: 'touch-cancel',
  };
  parent?: Node;
  children: Node[] = [];
  isValid = true;
  active = true;
  position = new Vec3();
  scale = new Vec3(1, 1, 1);
  angle = 0;
  private components: Component[] = [];
  private events = new Map<string, Set<() => void>>();
  constructor(public name = '') {}
  setPosition(x: number, y: number, z = 0) {
    this.position = new Vec3(x, y, z);
  }
  setScale(x: number, y: number, z: number) {
    this.scale = new Vec3(x, y, z);
  }
  addChild(n: Node) {
    this.children.push(n);
    n.parent = this;
  }
  setParent(parent: Node) {
    const siblings = this.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    parent.addChild(this);
  }
  setSiblingIndex(i: number) {
    const children = this.parent?.children;
    if (children) {
      children.splice(children.indexOf(this), 1);
      children.splice(i, 0, this);
    }
  }
  addComponent<T extends Component>(type: Constructor<T>) {
    const c = new type();
    c.node = this;
    this.components.push(c);
    return c;
  }
  getComponent<T extends Component>(type: Constructor<T>) {
    return this.components.find((c): c is T => c instanceof type) ?? null;
  }
  on(event: string, callback: () => void, context?: object) {
    const all = this.events.get(event) ?? new Set();
    all.add(callback.bind(context));
    this.events.set(event, all);
  }
  emit(event: string) {
    for (const f of this.events.get(event) ?? []) f();
  }
  destroy() {
    this.isValid = false;
    this.active = false;
    for (const c of this.children.slice()) c.destroy();
    const list = this.parent?.children;
    if (list) list.splice(list.indexOf(this), 1);
  }
}
export class UIOpacity extends Component {
  opacity = 255;
}
export class UITransform extends Component {
  width = 0;
  height = 0;
  setContentSize(w: number | { width: number; height: number }, h?: number) {
    this.width = typeof w === 'number' ? w : w.width;
    this.height = typeof w === 'number' ? (h ?? 0) : w.height;
  }
}
export class Graphics extends Component {
  count = 0;
  clear() {
    this.count = 0;
  }
  fill() {
    this.count++;
  }
  stroke() {
    this.count++;
  }
  rect() {}
  roundRect() {}
  ellipse(_x: number, _y: number, _rx: number, _ry: number) {}
  circle() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  close() {}
}
export class Label extends Component {
  static Overflow = { SHRINK: 2 };
  static HorizontalAlign = { CENTER: 1 };
  static VerticalAlign = { CENTER: 1 };
  string = '';
}
export class EditBox extends Component {
  static InputMode = { SINGLE_LINE: 0 };
  string = '';
}
export class Camera extends Component {
  static ProjectionType = { ORTHO: 0 };
  static ClearFlag = { SOLID_COLOR: 1 };
}
export class Canvas extends Component {
  cameraComponent?: Camera;
}
export class AudioSource extends Component {
  clip: { path: string } | null = null;
  playing = false;
  history: string[] = [];
  stop() {
    this.playing = false;
  }
  play() {
    this.playing = true;
    if (this.clip) this.history.push(this.clip.path);
  }
  playOneShot(clip: { path: string }) {
    this.history.push(clip.path);
  }
}
export class AudioClip {}
export class Rect {
  constructor(public x: number, public y: number, public width: number, public height: number) {}
}
export class Size {
  constructor(public width: number, public height: number) {}
}
export class SpriteFrame {
  rect?: Rect;
  texture?: { path: string };
  originalSize?: Size;
  reset(options: { rect: Rect; originalSize: Size; texture: { path: string } }) {
    Object.assign(this, options);
  }
}
export class Mask extends Component {
  static Type = { GRAPHICS_RECT: 0 };
}
export class Sprite extends Component {
  static SizeMode = { CUSTOM: 0 };
  static Type = { FILLED: 3 };
  static FillType = { VERTICAL: 1 };
  spriteFrame: SpriteFrame | null = null;
}
export class BlockInputEvents extends Component {}
export class TestSkeleton extends Component {
  tracks = new Map<number, { name: string; loop: boolean }>();
  mixes: { from: string; to: string; duration: number }[] = [];
  timeScale = 1;
  skin = '';
  event = (_entry: unknown, _event: { data: { name: string } }) => {};
  setEventListener(callback: typeof this.event) {
    this.event = callback;
  }
  setSkin(s: string) {
    this.skin = s;
  }
  findAnimation(name: string) {
    return { name };
  }
  setAnimation(track: number, name: string, loop: boolean) {
    this.tracks.set(track, { name, loop });
  }
  setMix(from: string, to: string, duration: number) {
    this.mixes.push({ from, to, duration });
  }
  clearTrack(track: number) {
    this.tracks.delete(track);
  }
  findSlot(_name: string) {
    return { color: { r: 1, g: 1, b: 1, a: 1 } };
  }
  setAttachment(_slot: string, _name: string) {}
  getAttachment(_slot: string, name: string) {
    return { name };
  }
}
export const sp = { SkeletonData: class {}, Skeleton: TestSkeleton };
export const _decorator = {
  ccclass:
    (_name: string) =>
    <T extends Function>(c: T) =>
      c,
};
export const Layers = { Enum: { UI_2D: 33554432 } };
export const ResolutionPolicy = { FIXED_HEIGHT: 1 };
export const screen = { windowSize: { width: 960, height: 680 } };
export const view = {
  getVisibleSize: () => screen.windowSize,
  setDesignResolutionSize: () => undefined,
};
export const Game = { EVENT_HIDE: 'hide' };
export const game = { on: () => undefined, off: () => undefined };
export class Tween {
  static stopAllByTarget(_target: object) {}
  delay() {
    return this;
  }
  to() {
    return this;
  }
  call() {
    return this;
  }
  repeatForever() {
    return this;
  }
  start() {
    return this;
  }
}
export function tween() {
  return new Tween();
}
