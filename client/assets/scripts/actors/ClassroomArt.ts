import { Node, Rect, Size, Sprite, SpriteFrame, UIOpacity } from 'cc';
import { media } from '../core/Media';
import { node } from '../ui/InkUI';

const width = 192, height = 248, columns = 10;
let loaded: Promise<SpriteFrame[] | null> | undefined;

function loadFrames() {
  return loaded ??= media('classroom/actors/spriteFrame', SpriteFrame).then((sheet) => {
    if (!sheet) {
      loaded = undefined;
      return null;
    }
    // All 68 subframes share a single texture on Android and iOS.
    return Array.from({ length: 68 }, (_, i) => {
      const frame = new SpriteFrame();
      frame.reset({
        texture: sheet.texture,
        rect: new Rect(i % columns * width, Math.floor(i / columns) * height, width, height),
        originalSize: new Size(width, height),
      });
      frame.packable = false;
      return frame;
    });
  });
}

export class ClassroomArt {
  readonly n: Node;
  readonly opacity: UIOpacity;
  private sprite: Sprite;
  private frames?: SpriteFrame[];
  constructor(parent: Node, title: string, y: number, displayHeight: number) {
    this.n = node(parent, title, 0, y, displayHeight * width / height, displayHeight);
    this.opacity = this.n.addComponent(UIOpacity);
    this.sprite = this.n.addComponent(Sprite);
    this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    this.n.active = false;
    void loadFrames().then((frames) => {
      if (frames && this.n.isValid) this.frames = frames;
    });
  }
  show(frame: number, enabled: boolean) {
    this.n.active = enabled && !!this.frames;
    if (this.n.active) this.sprite.spriteFrame = this.frames![frame];
    return this.n.active;
  }
}
