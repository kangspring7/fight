import {
  Intent,
  PrivatePlayerState,
  PublicPlayer,
  PublicRoomState,
  TeacherPhase,
} from '../../shared/protocol';
import { pick, Random } from '../../shared/contentBank';
export class BotController {
  private next = 0;
  choose(
    now: number,
    state: PublicRoomState,
    player: PublicPlayer,
    secret: PrivatePlayerState,
    random: Random,
  ): Intent | undefined {
    if (now < this.next || player.status !== 'ACTIVE') return;
    this.next = now + 0.3 + random() * 0.7;
    if (state.phoneId === player.id && random() < 0.1) {
      const targets = state.players.filter((p) => p.id !== player.id && p.status === 'ACTIVE');
      if (targets.length) return { kind: 'throw', target: pick(targets, random).id };
    }
    if (state.remaining <= 10 && player.suspicion >= 80 && random() < 0.4) return { kind: 'shout' };
    if (
      player.faceRedness > 55 &&
      secret.emergencyWater &&
      state.teacherPhase === TeacherPhase.Write
    )
      return { kind: 'water' };
    if (player.suspicion > 55 && !secret.cooldowns.hand && random() < 0.2) return { kind: 'hand' };
    if (state.focusId === player.id && !secret.cooldowns.peek && random() < 0.16) {
      const targets = state.players.filter((p) => p.id !== player.id && p.status === 'ACTIVE');
      if (targets.length) return { kind: 'stare', target: pick(targets, random).id };
    }
    if (state.teacherPhase !== TeacherPhase.Write && random() < 0.85) return { kind: 'read' };
    if (random() < 0.06) return { kind: 'peek', side: random() < 0.5 ? 'left' : 'right' };
    return { kind: random() < 0.84 ? 'eat' : 'read' };
  }
}
