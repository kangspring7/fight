import {
  Action,
  PublicRoomState,
  TeacherPhase,
  TEACHER_CONFIGS,
  Weather,
} from '../shared/protocol';

type Roster = PublicRoomState['players'][number];
const INK = '#253a32',
  PAPER = '#fff6dc';
// The reference places two desks on either side of the lectern, facing the camera.
const seatPositions = [174, 412, 868, 1106];
const rearRow = [[234, 381], [492, 332], [788, 332], [1051, 381]];
const weatherHint = {
  [Weather.Sunny]: '晴天 · 声音清晰',
  [Weather.Rain]: '雨天 · 雨声掩护',
  [Weather.Fog]: '雾天 · 视线模糊',
};
const faces: Partial<Record<Action, number>> = {
  [Action.Slurp]: 1,
  [Action.Crunch]: 2,
  [Action.Drink]: 4,
  [Action.Hand]: 5,
  [Action.Shout]: 5,
};
export const actionName = (p: Roster) =>
  p.status === 'OUT'
    ? '后排罚站'
    : p.status === 'FINISHED'
      ? '已完赛'
      : {
          [Action.Idle]: p.foodExposed ? '停嘴 · 食物露在桌上' : '坐好',
          [Action.Slurp]: '正在嗦面',
          [Action.Drink]: '正在喝水',
          [Action.Crunch]: '正在咀嚼',
          [Action.Read]: '举书遮挡',
          [Action.Left]: '向左盯人',
          [Action.Right]: '向右盯人',
          [Action.Hand]: '举手',
          [Action.Throw]: '抛出手机',
          [Action.Shout]: '喊下课',
          [Action.Stand]: '罚站',
        }[p.action];

export class ClassroomStage {
  private rain = 0;
  private fog = 0;
  private attention = 0;
  private stageTime = 0;
  private standProgress = new Map<string, number>();
  private turn = 0;
  private expression = 0;
  private gaze = 0;
  private writingTime = 0;
  private teacherFrame = document.createElement('canvas');
  private teacherPaint: CanvasRenderingContext2D;
  private markers = new Map<string, { text: string; until: number }>();
  constructor(
    private ctx: CanvasRenderingContext2D,
    private art: Record<string, HTMLImageElement>,
  ) {
    // The strip contains ten equal turn intervals and one additional angry face.
    this.teacherFrame.width = 280;
    this.teacherFrame.height = 364;
    this.teacherPaint = this.teacherFrame.getContext('2d')!;
  }
  note(id: string, text: string) {
    this.markers.set(id, { text, until: this.stageTime + 0.85 });
  }
  clear() {
    this.markers.clear();
    this.standProgress.clear();
    this.stageTime = 0;
    this.rain = 0;
    this.fog = 0;
    this.attention = this.turn = this.expression = this.gaze = this.writingTime = 0;
  }
  private rect(x: number, y: number, w: number, h: number, color: string, r = 0) {
    const c = this.ctx;
    c.fillStyle = color;
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r);
    else c.rect(x, y, w, h);
    c.fill();
  }
  private text(
    s: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
  ) {
    const c = this.ctx;
    c.font = '600 ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(s, x, y);
  }
  private image(key: string, x: number, bottom: number, h: number) {
    const img = this.art[key];
    if (!img) return;
    const w = (h * img.width) / img.height;
    this.ctx.drawImage(img, x - w / 2, bottom - h, w, h);
  }
  private teacher(st: PublicRoomState, t: number, dt: number) {
    const c = this.ctx;
    const phase = st.teacherPhase;
    const hearing = Math.max(0, Math.min(1, (st.suspicion - 8) / 32));
    const scanning = phase === TeacherPhase.Scan || phase === TeacherPhase.Turn;
    const warning = phase === TeacherPhase.Warn;
    const blend = 1 - Math.exp(-dt * 8);
    // Before the official cue only the chalking rhythm, posture and eyes change.
    this.attention += (hearing - this.attention) * blend;

    const expressionTo = scanning || warning ? (st.suspicion >= 60 ? 3 : 2) : Math.min(1, hearing * 1.6);
    this.expression += (expressionTo - this.expression) * blend;
    const watched = st.players.find((p) => p.id === st.focusId);
    let seatX = 640;
    if (watched) seatX = seatPositions[watched.seat];
    else if (phase === TeacherPhase.Write) {
      // Before a desk is singled out, react to the public eating gestures around the room.
      const eating = st.players.filter((p) => p.action === Action.Slurp || p.action === Action.Crunch);
      if (eating.length) {
        const average = eating.reduce((sum, p) => sum + seatPositions[p.seat], 0) / eating.length;
        seatX += (average - seatX) * this.attention;
      }
    }
    this.gaze += ((seatX - 640) / 540 - this.gaze) * (1 - Math.exp(-dt * 6));

    const turnTo = (scanning ? 2 : warning ? 1 - (st.warningRemaining ?? 0) : 0) * (seatX > 640 ? 1 : -1);
    this.turn += (turnTo - this.turn) * (1 - Math.exp(-dt * 7));
    const writing = Math.max(0, 1 - Math.abs(this.turn)) * (1 - this.attention);
    this.writingTime += dt * (1 + writing * 6);
    const stroke = Math.sin(this.writingTime) * writing;
    c.save();
    c.translate(640 + this.gaze * 6, 829);
    c.transform(1, 0, (this.attention * 0.031 - this.gaze * 0.043) - stroke * 0.012, 1, 0, 0);
    c.scale(1, 1 + this.attention * 0.023 + stroke * 0.005);
    // Go through the side drawing on the way out AND on the way back. The
    // silhouettes are registered at the feet, including props outside the body.
    const strip = this.art[st.teacher + '-turn'];
    if (strip) {
      const paint = this.teacherPaint;
      const { width, height } = this.teacherFrame;
      const position = Math.min(10, Math.abs(this.turn) * 5);
      const from = Math.floor(position);
      const mix = position - from;
      const sideEye = Math.min(1, this.expression);
      paint.clearRect(0, 0, width, height);
      paint.globalCompositeOperation = 'lighter';
      const draw = (frame: number, weight: number) => {
        if (weight <= 0) return;
        paint.globalAlpha = weight;
        paint.drawImage(strip, frame * width, 0, width, height, 0, 0, width, height);
      };
      // Mirror only the turning drawings; the frontal uniform and hair stay
      // registered even when attention moves between the left and right desks.
      const facingFront = from === 0 ? 1 - mix : 0;
      draw(0, facingFront * (1 - sideEye));
      draw(11, facingFront * sideEye);
      paint.save();
      if (this.turn > 0) {
        paint.translate(width, 0);
        paint.scale(-1, 1);
      }
      if (from > 0) draw(from, 1 - mix);
      if (from < 10) draw(from + 1, mix);
      paint.restore();
      const h = 658;
      c.drawImage(this.teacherFrame, -h*width/(2*height), -h, h*width/height, h);
    }
    c.restore();
    if (warning) this.text('!', 743, 177 + Math.sin(t * 15) * 4, 63, '#c73428');
  }
  private teacherMeter(st: PublicRoomState) {
    const c = this.ctx;
    this.rect(974, 15, 276, 66, '#293f35', 12);
    // A close-up keeps the sideways glance and brow visible on a phone. The
    // registered portraits are opaque, so their shared face outline stays solid.
    c.save();
    c.beginPath();
    c.arc(1013, 48, 31, 0, Math.PI * 2);
    c.clip();
    const from = Math.min(3, Math.floor(this.expression));
    const mix = this.expression - from;
    this.image(st.teacher + '-face-' + from, 1013, 81, 66);
    if (from < 3 && mix > 0) {
      c.globalAlpha = mix * mix * (3 - 2 * mix);
      this.image(st.teacher + '-face-' + (from + 1), 1013, 81, 66);
    }
    c.restore();
    this.text('老师怀疑度  ' + Math.floor(st.suspicion) + '%', 1144, 41, 21, PAPER);
    this.rect(1060, 60, 164, 5, '#5e7062', 2);
    if (st.suspicion > 0) this.rect(1060, 60, 1.64 * st.suspicion, 5, '#e7bd78', 2);
  }
  private room(st: PublicRoomState, t: number, dt: number) {
    const c = this.ctx;
    const blend = 1 - Math.exp(-dt * 3);
    this.rain += (Number(st.weather === Weather.Rain) - this.rain) * blend;
    this.fog += (Number(st.weather === Weather.Fog) - this.fog) * blend;
    c.drawImage(this.art.room, 0, 0, 1280, 720);

    // Restrict the moving weather to the two banks of glass on the right wall.
    c.save();
    c.beginPath();
    for (const pane of [
      [[966,103],[1086,57],[1086,296],[966,264]],
      [[1135,75],[1279,38],[1279,335],[1135,300]],
    ]) {
      c.moveTo(pane[0][0], pane[0][1]);
      for (const [x, y] of pane.slice(1)) c.lineTo(x, y);
      c.closePath();
    }
    c.clip();
    c.fillStyle = 'rgba(57,82,107,' + this.rain * 0.51 + ')';
    c.fillRect(950, 25, 330, 320);
    c.strokeStyle = 'rgba(239,249,255,' + this.rain * 0.89 + ')';
    c.lineWidth = 1.5;
    for (let i = 0; i < 78; i++) {
      const x = 950 + (i * 71 + 340 - (t * 30) % 340) % 340;
      const y = 20 + (i * 43 + t * 200) % 322;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 4, y + 13);
      c.stroke();
    }
    if (this.fog > 0.01) {
      c.fillStyle = 'rgba(216,229,223,' + this.fog * 0.82 + ')';
      c.fillRect(950, 25, 330, 320);
      c.fillStyle = 'rgba(249,248,232,' + this.fog * 0.35 + ')';
      for (let i = 0; i < 5; i++) {
        c.beginPath();
        c.ellipse(1100 + Math.sin(t * .29 + i) * 60, 85 + i * 49, 128, 11, -.08, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
    c.fillStyle = 'rgba(48,71,96,' + this.rain * 0.23 + ')';
    c.fillRect(0, 0, 1280, 720);
    c.fillStyle = 'rgba(226,232,224,' + this.fog * 0.27 + ')';
    c.fillRect(0, 0, 1280, 720);
  }

  private stand(p: Roster, amount: number) {
    // The first part of the motion unfolds the knees at the old desk. Only
    // then does the student walk back, becoming smaller with perspective.
    const rising = Math.min(1, amount / 0.2);
    const walking = Math.max(0, (amount - 0.2) / 0.8);
    const travel = walking * walking * (3 - 2 * walking);
    const [rearX, rearY] = rearRow[p.seat];
    const seatY = 610 + p.row * 14;
    const x = seatPositions[p.seat] + (rearX - seatPositions[p.seat]) * travel;
    const y = seatY + (rearY - seatY) * travel;
    const h = (295 + (148 - 295) * travel) * (0.76 + 0.24 * rising);
    const c = this.ctx;
    c.fillStyle = 'rgba(58,50,34,0.20)';
    c.beginPath();
    c.ellipse(x, y - 1, h * 0.17, h * .029, 0, 0, Math.PI * 2);
    c.fill();
    const step = Math.sin(walking * Math.PI * 6) * (1 - travel) * 4;
    this.image('stand-' + p.skin, x + step, y - Math.abs(step) * .5, h);
    if (amount > 0.85) {
      this.rect(x - 61, y - h - 30, 122, 25, '#774336', 8);
      this.text('罚站 · ' + p.nick, x, y - h - 17, 14, PAPER);
    }
  }

  draw(st: PublicRoomState, own: string, t: number, dt: number) {
    this.stageTime = t;
    this.room(st, t, dt);
    const c = this.ctx;
    for (const p of st.players) {
      if (p.status !== 'OUT') {
        this.standProgress.set(p.id, 0);
        continue;
      }
      // Reconnecting spectators see the established rear position immediately.
      const progress = Math.min(1, (this.standProgress.get(p.id) ?? 1) + dt / .95);
      this.standProgress.set(p.id, progress);
      this.stand(p, progress);
    }
    for (const p of [...st.players].sort((a, b) => a.row - b.row)) {
      const x = seatPositions[p.seat];
      const y = 610 + p.row * 14;
      const h = 291 + p.row * 12;
      if (p.status === 'OUT') {
        const desk = this.art['empty-desk'];
        c.drawImage(desk, x - h * .32, y - h * .55, h * .64, h * .55);
        continue;
      }
      const isMe = p.id === own,
        focused = p.id === st.focusId;
      const isEating = [Action.Slurp, Action.Crunch, Action.Drink].includes(p.action);
      const pulse = isEating ? Math.sin(t * 12 + p.seat) * 0.024 : 0;
      let pose = faces[p.action] ?? 0;
      if (isEating && p.faceRedness > 58) pose = 3;
      if (p.action === Action.Crunch && this.markers.get(p.id)?.text === '啪！') pose = 7;
      c.save();
      c.translate(x, y);
      c.rotate(p.action === Action.Left ? -0.08 : p.action === Action.Right ? 0.08 : 0);
      c.scale(1 - pulse, 0.996 + pulse);
      this.image('s' + p.skin + '-' + pose, 0, 0, h);
      if (!isEating && p.foodExposed) {
        this.rect(-23, -h * 0.46, 46, 16, '#ba7647', 3);
        this.rect(-20, -h * 0.46 + 4, 40, 4, '#f2d3a1', 2);
      }
      if (p.action === Action.Read) {
        const by = -h * 0.68,
          bookW = h * 0.45;
        c.fillStyle = '#e7e4c4';
        c.strokeStyle = '#3e5947';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(-bookW / 2, by);
        c.lineTo(0, by + 6);
        c.lineTo(bookW / 2, by - 2);
        c.lineTo(bookW / 2, by + 42);
        c.lineTo(0, by + 49);
        c.lineTo(-bookW / 2, by + 42);
        c.closePath();
        c.fill();
        c.stroke();
        c.beginPath();
        c.moveTo(0, by + 6);
        c.lineTo(0, by + 48);
        c.stroke();
        this.text('课 本', 0, by + 23, 14, INK);
      }
      c.restore();
      this.rect(x - 102, y + 4, 204, 50, focused ? '#8b352f' : isMe ? '#294b3e' : '#f4edd9', 7);
      this.text(
        (isMe ? '我 · ' : '') + p.nick + (p.bot ? ' · AI' : '') + (st.phoneId === p.id ? ' ▣' : ''),
        x,
        y + 19,
        19,
        focused || isMe ? PAPER : INK,
      );
      this.text(
        actionName(p) + '   ' + Math.round(p.suspicion) + '%',
        x,
        y + 41,
        15,
        focused || isMe ? '#e7ddbe' : '#4c6152',
      );
      if (focused) {
        this.rect(x - 66, y - h - 38, 132, 29, '#a33427', 12);
        this.text('老师正盯着', x, y - h - 22, 16, PAPER);
      }
      const mark = this.markers.get(p.id);
      if (mark && t < mark.until)
        this.text(mark.text, x + 85, y - h * 0.83, 22, '#a73a26');
    }
    // The foreground lectern and teacher are in front of the pupils. Their
    // feet fall below the camera, preserving the original waist-up framing.
    c.drawImage(this.art.lectern, 487, 563, 306, 218);
    this.teacher(st, t, dt);
    this.rect(22, 16, 161, 37, '#293f35', 10);
    this.text(weatherHint[st.weather], 102, 35, 17, PAPER);
    const line = st.line.replace(/[。！]$/, '');
    c.font = '600 18px "PingFang SC","Microsoft YaHei",sans-serif';
    const lineWidth = Math.min(630, c.measureText(line).width + 36);
    this.rect(640 - lineWidth / 2, 13, lineWidth, 39, '#fff5de', 13);
    this.text(line || TEACHER_CONFIGS[st.teacher].name, 640, 33, 18, INK);
    this.teacherMeter(st);
  }
}
