import {
  _decorator,
  Camera,
  Canvas,
  Color,
  Component,
  game,
  Game,
  Label,
  Layers,
  Node,
  ResolutionPolicy,
  screen,
  sys,
  UITransform,
  view,
} from 'cc';
import { AudioManager } from './core/AudioManager';
import { NetClient } from './core/NetClient';
import { PrivatePlayerState, PublicRoomState, Result, S2CMessage, TeacherPhase } from './protocol';
import { ClassroomHUD } from './ui/ClassroomHUD';
import { LobbyPanel } from './ui/LobbyPanel';
import { SettlementView } from './ui/SettlementView';
import { label, Layout, node, seal } from './ui/InkUI';

const { ccclass } = _decorator;
@ccclass('GameRoot')
export class GameRoot extends Component {
  private net!: NetClient;
  private audio!: AudioManager;
  private page!: Node;
  private notice!: Label;
  private lobby!: LobbyPanel;
  private hud?: ClassroomHUD;
  private settlement?: SettlementView;
  private room?: PublicRoomState;
  private personal?: PrivatePlayerState;
  private results?: Result[];
  private layout: Layout = { w: 960, h: 680, portrait: false };
  private sizeKey = '';
  private noticeUntil = 0;
  private frameFault = false;
  onLoad() {
    const canvas = this.node.getComponent(Canvas) ?? this.node.addComponent(Canvas);
    if (!canvas.cameraComponent) {
      const n = new Node('课堂镜头');
      this.node.addChild(n);
      n.setPosition(0, 0, 1000);
      const camera = n.addComponent(Camera);
      camera.projection = Camera.ProjectionType.ORTHO;
      camera.visibility = Layers.Enum.UI_2D;
      camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
      camera.clearColor = new Color(234, 232, 217, 255);
      camera.near = 1;
      camera.far = 2000;
      canvas.cameraComponent = camera;
    }
    this.audio = new AudioManager(this.node);
    this.net = new NetClient(
      (msg) => this.guard(() => this.receive(msg)),
      (message) => this.tell(message),
      () => this.home(),
    );
    this.resize();
    this.node.on(Node.EventType.TOUCH_START, this.unlock, this, true);
    game.on(Game.EVENT_HIDE, this.suspend, this);
  }
  private unlock() {
    this.audio.unlock();
  }
  private suspend() {
    this.hud?.stopHold();
  }
  private tell(message: string) {
    if (!this.notice) return;
    this.notice.string = message;
    this.noticeUntil = Date.now() + 5000;
  }
  private guard(work: () => void) {
    try {
      work();
    } catch (error) {
      console.error(error);
      this.tell('课堂显示异常，点击此处回大厅');
      this.frameFault = true;
    }
  }
  private resize() {
    const window = screen.windowSize;
    const key = window.width + 'x' + window.height;
    if (key === this.sizeKey) return;
    this.sizeKey = key;
    const portrait = window.height > window.width;
    const rebuild = !this.page || portrait !== this.layout.portrait;
    const w = portrait ? 610 : 960,
      h = portrait ? 900 : 680;
    this.layout = { w, h, portrait };
    view.setDesignResolutionSize(w, h, ResolutionPolicy.FIXED_HEIGHT);
    const visible = view.getVisibleSize();
    const root = this.node.getComponent(UITransform)!;
    root.setContentSize(visible);
    this.node.setPosition(visible.width / 2, visible.height / 2, 0);
    const safe = sys.getSafeAreaRect(false);
    if (rebuild) {
      this.hud?.stopHold();
      this.page?.destroy();
      this.hud = undefined;
      this.settlement = undefined;
      this.page = node(this.node, '安全区', 0, 0, w, h);
      this.lobby = new LobbyPanel(
        this.page,
        this.layout,
        this.net,
        () => this.unlock(),
        (s) => this.tell(s),
        () => this.home(),
      );
      this.notice = label(this.page, '', 0, -h / 2 + 12, 15, w - 32, 26, seal);
      this.notice.node.on(Node.EventType.TOUCH_END, () => {
        if (this.frameFault) this.home();
      });
      if (this.room) this.showRoom(this.room);
      this.restorePrivate();
      if (this.results) this.showResults(this.results);
    }
    const scale = Math.min(safe.width / w, safe.height / h) || 1;
    this.page.setScale(scale, scale, 1);
    this.page.setPosition(
      safe.x + safe.width / 2 - visible.width / 2,
      safe.y + safe.height / 2 - visible.height / 2,
      0,
    );
  }
  private restorePrivate() {
    if (this.personal) this.hud?.setPrivate(this.personal);
  }
  private home() {
    this.net.close();
    this.hud?.n.destroy();
    this.settlement?.n.destroy();
    this.hud = undefined;
    this.settlement = undefined;
    this.room = undefined;
    this.personal = undefined;
    this.results = undefined;
    this.frameFault = false;
    this.audio.setWeather();
    this.audio.setQuiz();
    this.audio.setPhase();
    this.lobby.reset();
    this.lobby.n.active = true;
    this.tell('');
  }
  private showRoom(st: PublicRoomState) {
    if (st.phase === 'lobby') {
      this.lobby.set(st);
      return;
    }
    this.lobby.n.active = false;
    if (!this.hud) this.hud = new ClassroomHUD(this.page, this.layout, this.net, this.audio);
    this.hud.setPublic(st);
    this.notice.node.setSiblingIndex(this.page.children.length - 1);
  }
  private showResults(results: Result[]) {
    if (!this.hud || this.settlement) return;
    this.settlement = new SettlementView(
      this.page,
      this.layout,
      results,
      this.hud,
      this.net.id,
      () => this.home(),
      (s) => this.tell(s),
    );
    this.notice.node.setSiblingIndex(this.page.children.length - 1);
  }
  private receive(msg: S2CMessage) {
    switch (msg.type) {
      case 'public':
        if (msg.state.phase !== 'lobby')
          this.audio.setPhase(
            msg.state.phase === 'ended' ? TeacherPhase.End : msg.state.teacherPhase,
            !!msg.state.quizPause,
          );
        if (msg.state.quizPause !== undefined) this.audio.setQuiz(msg.state.quizPause?.studentId);
        this.room = msg.state;
        this.showRoom(msg.state);
        if (this.personal) this.hud?.setPrivate(this.personal);
        break;
      case 'private':
        if (msg.state.id !== this.net.id) return;
        if (this.room?.quizPause === undefined) this.audio.setQuiz(msg.state.quiz?.id);
        this.personal = msg.state;
        this.hud?.setPrivate(msg.state);
        break;
      case 'effect':
        this.hud?.effect(msg.name, msg.id, msg.target, msg.text);
        break;
      case 'settlement':
        this.audio.setPhase(TeacherPhase.End);
        this.audio.setQuiz();
        this.results = msg.results;
        this.showResults(msg.results);
        break;
      case 'error':
        this.tell(msg.message);
        break;
    }
  }
  update(dt: number) {
    if (this.frameFault) return;
    this.guard(() => {
      this.resize();
      this.audio.update(dt);
      if (this.hud?.n.active) this.hud.update(dt);
      this.settlement?.update(dt);
      if (this.notice.string && Date.now() > this.noticeUntil) this.notice.string = '';
    });
  }
  onDestroy() {
    game.off(Game.EVENT_HIDE, this.suspend, this);
    this.net?.close();
    this.audio?.destroy();
  }
}
