import { Node, tween, Vec3 } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { PlatformAdapter } from '../core/PlatformAdapter';
import { Teacher, TeacherPhase, TEACHER_CONFIGS } from '../protocol';
import { cinnabar, label } from '../ui/InkUI';
import { InkRig } from './InkRig';
import { ClassroomArt } from './ClassroomArt';

const facingByPhase: Partial<Record<TeacherPhase, number>> = {
  [TeacherPhase.Warn]: 0.66,
  [TeacherPhase.Turn]: 1,
  [TeacherPhase.Scan]: 1,
  [TeacherPhase.Back]: 0.16,
  [TeacherPhase.End]: 1,
};

export class TeacherActor {
  readonly rig: InkRig;
  private warning;
  private type = Teacher.English;
  private phase = TeacherPhase.Write;
  private clock = 0;
  private suspicion = 0;
  private facing = 0;
  private gaze = 0;
  private gazeTarget = 0;
  private turn = 0;
  private glance = 0;
  private warningRemaining = 1;
  private body: ClassroomArt;
  private transition: ClassroomArt;
  private warningPlayed = false;
  private dangerPlayed = false;
  constructor(
    parent: Node,
    private audio: AudioManager,
    private shake: (amount: number, seconds: number) => void,
  ) {
    this.rig = new InkRig(parent, 'teacher', (name) => this.effect(name));
    this.body = new ClassroomArt(this.rig.n, '教师原画', -16, 138);
    this.transition = new ClassroomArt(this.rig.n, '教师转身过渡', -16, 138);
    this.warning = label(this.rig.n, '!', 28, 40, 23, 30, 33, cinnabar).node;
    this.warning.active = false;
    this.rig.n.setPosition(0, 65, 0);
  }
  set(teacher: Teacher, phase: TeacherPhase, suspicion = 0, gazeTarget = 0, warningRemaining = 1) {
    const changed = phase !== this.phase;
    this.type = teacher;
    this.phase = phase;
    this.suspicion = suspicion;
    this.gazeTarget = gazeTarget;
    this.warningRemaining = warningRemaining;
    if (changed) this.warningPlayed = false;
    if (changed && phase === TeacherPhase.Write) this.dangerPlayed = false;
    this.rig.bindSkin(TEACHER_CONFIGS[teacher].skin);
    this.rig.animate(0, phase, phase === TeacherPhase.Turn ? 0.14 : 0.22);
    this.warning.active = phase === TeacherPhase.Warn && !this.rig.skeleton;
    if (changed && this.warning.active) {
      this.warning.setScale(0.1, 0.1, 1);
      tween(this.warning)
        .to(0.16, { scale: new Vec3(1.25, 1.25, 1) })
        .to(0.1, { scale: new Vec3(1, 1, 1) })
        .start();
    }
    if (changed && phase === TeacherPhase.Warn) this.effect('evt_teacher_warn');
  }
  effect(event: string, turn?: string) {
    // A frame event from an outgoing Spine track can arrive during its crossfade.
    if (event === 'evt_teacher_warn' && this.phase === TeacherPhase.Warn && !this.warningPlayed) {
      this.warningPlayed = true;
      PlatformAdapter.vibrateWarning();
      this.audio.playOneShot('warn');
    }
    // Only the room knows whether the teacher was already angry at the start of the turn.
    if (event === 'evt_teacher_turn_done' && turn === 'angry' && !this.dangerPlayed) {
      this.dangerPlayed = true;
      PlatformAdapter.vibrateDanger();
      this.shake(5, 0.35);
    }
  }
  update(dt: number) {
    this.clock += dt;
    const attention = Math.max(0, Math.min(1, (this.suspicion - 10) / 30));
    const target = facingByPhase[this.phase] ?? attention * 0.44;
    const blend = 1 - Math.exp(-dt * (this.phase === TeacherPhase.Turn ? 11 : 6));
    this.facing += (target - this.facing) * blend;
    this.gaze += (this.gazeTarget - this.gaze) * blend;
    const skeleton = this.rig.skeleton;
    const looking = this.phase === TeacherPhase.Turn || this.phase === TeacherPhase.Scan;
    const turnTo = looking ? 10 : this.phase === TeacherPhase.Warn ? (1 - this.warningRemaining) * 5 : 0;
    this.turn += ((this.gazeTarget > 0 ? turnTo : -turnTo) - this.turn) * blend;
    this.glance += (Math.min(1, attention * 1.6) - this.glance) * blend;
    const base = this.type === Teacher.English ? 32 : this.type === Teacher.Math ? 44 : 56;
    const turn = Math.min(10, Math.abs(this.turn));
    const from = Math.floor(turn);
    const headTurn = turn > 0.02;
    const weight = headTurn ? turn - from : this.glance;
    const a = headTurn && from === 0 && this.glance >= .5 ? 11 : from;
    const b = headTurn ? Math.min(10, from + 1) : 11;
    const drawn = this.body.show(base + a, !skeleton);
    this.transition.show(base + b, drawn && weight > .005);
    this.body.opacity.opacity = headTurn ? Math.round((1 - weight) * 255) : 255;
    this.transition.opacity.opacity = Math.round(weight * 255);
    const writing = this.phase === TeacherPhase.Write ? 1 - this.glance : 0;
    const breath = Math.sin(this.clock * (2 + writing * 3)) * (.003 + writing * .004);
    for (const [art, frame] of [[this.body, a], [this.transition, b]] as const) {
      art.n.setScale(this.turn > 0 && frame > 0 && frame < 11 ? -1 : 1, 1 + breath, 1);
      art.n.angle = this.gaze * -1.6 + writing * Math.sin(this.clock * 4) * .3;
    }
    this.rig.mock.n.active = !skeleton && !drawn;
    if (skeleton) {
      skeleton.node.angle = this.facing * this.gaze * -3;
      skeleton.timeScale =
        this.phase === TeacherPhase.Write ? Math.max(0.3, 1 - this.facing * 1.55) : 1;
    } else if (!drawn) this.rig.mock.teacher(this.type, this.clock, this.facing, this.gaze);
  }
  approach(x: number, y: number) {
    this.set(this.type, TeacherPhase.End);
    tween(this.rig.n)
      .to(0.55, { position: new Vec3(x + 35, y + 18, 0) })
      .start();
  }
}
