import { Node, sp } from 'cc';
import { media } from '../core/Media';
import { node } from '../ui/InkUI';
import { ProceduralInkMock } from './ProceduralInkMock';

const oneShots = new Set([
  'drink_open_and_chug',
  'warn_exclamation',
  'turn_to_front',
  'turn_to_back',
  'play_and_throw_phone',
  'shout_countdown',
]);

export class InkRig {
  readonly n: Node;
  readonly mock: ProceduralInkMock;
  skeleton?: sp.Skeleton;
  private skin = '';
  private paused = false;
  private tracks = ['', ''];
  constructor(parent: Node, kind: 'teacher' | 'student', onEvent: (name: string) => void) {
    this.n = node(parent, kind);
    this.mock = new ProceduralInkMock(this.n);
    void media('spine/' + kind + '/' + kind, sp.SkeletonData).then((data) => {
      if (!data || !this.n.isValid) return;
      const spineNode = node(this.n, '骨骼');
      const s = spineNode.addComponent(sp.Skeleton);
      s.skeletonData = data;
      s.paused = this.paused;
      s.setEventListener((_entry, event) => {
        if (typeof event !== 'number') onEvent(event.data.name);
      });
      if (this.skin) s.setSkin(this.skin);
      this.tracks.forEach((animation, track) => {
        if (animation && s.findAnimation(animation))
          s.setAnimation(track, animation, !oneShots.has(animation));
      });
      this.skeleton = s;
      this.mock.n.active = false;
    });
  }
  setPaused(paused: boolean) {
    this.paused = paused;
    if (this.skeleton) this.skeleton.paused = paused;
  }
  bindSkin(skin: string) {
    if (skin === this.skin) return;
    this.skin = skin;
    this.skeleton?.setSkin(skin);
  }
  animate(track: number, animation: string, mixSeconds = 0) {
    const previous = this.tracks[track];
    if (previous === animation) return;
    this.tracks[track] = animation;
    if (!this.skeleton) return;
    if (animation && this.skeleton.findAnimation(animation)) {
      if (mixSeconds && previous && this.skeleton.findAnimation(previous))
        this.skeleton.setMix(previous, animation, mixSeconds);
      this.skeleton.setAnimation(track, animation, !oneShots.has(animation));
    } else this.skeleton.clearTrack(track);
  }
}
