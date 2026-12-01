import { MiniPlatform } from './PlatformAdapter';

export type Voice = readonly [
  start: number,
  end: number,
  seconds: number,
  wave: OscillatorType | 'noise',
];

// A host without WebAudio can still play short PCM WAVs through its own audio player.
function pcm(voice: Voice, double: boolean) {
  const [lo, hi, length, wave] = voice;
  const hz = 12000,
    frames = Math.ceil(hz * (length + (double ? 0.17 : 0)));
  const data = new ArrayBuffer(44 + frames * 2),
    out = new DataView(data);
  function text(offset: number, s: string) {
    for (let i = 0; i < s.length; i++) out.setUint8(offset + i, s.charCodeAt(i));
  }
  text(0, 'RIFF');
  out.setUint32(4, 36 + frames * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, hz, true);
  out.setUint32(28, hz * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, frames * 2, true);
  let phase = 0,
    other = 0,
    noise = 0;
  function sample(t: number, angle: number) {
    if (t < 0 || t > length) return 0;
    const r = t / length;
    let y = Math.sin(angle);
    if (wave === 'noise') {
      noise +=
        (Math.random() * 2 - 1 - noise) * Math.min(0.96, ((lo + (hi - lo) * r) * Math.PI * 2) / hz);
      y = noise;
    } else if (wave === 'square') y = Math.sign(y);
    else if (wave === 'triangle') y = (Math.asin(y) * 2) / Math.PI;
    else if (wave === 'sawtooth') y = 2 * ((angle / (2 * Math.PI)) % 1) - 1;
    return y * Math.min(1, t / 0.012) * Math.exp(-4 * r);
  }
  for (let i = 0; i < frames; i++) {
    const t = i / hz;
    phase += (2 * Math.PI * lo * Math.pow(hi / lo, Math.min(1, t / length))) / hz;
    const second = t - 0.17;
    if (second >= 0)
      other += (2 * Math.PI * lo * 1.45 * Math.pow(hi / lo, Math.min(1, second / length))) / hz;
    const value = sample(t, phase) + (double ? sample(second, other) : 0);
    out.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, value * 0.55)) * 32767), true);
  }
  return data;
}
export class MiniAudio {
  private paths = new Map<string, string>();
  private active = new Set<{ destroy(): void }>();
  play(host: MiniPlatform | undefined, key: string, voice: Voice, volume: number) {
    const fs = host?.getFileSystemManager?.();
    if (!fs || !host?.env?.USER_DATA_PATH || !host.createInnerAudioContext) return false;
    let player: ReturnType<NonNullable<MiniPlatform['createInnerAudioContext']>> | undefined;
    try {
      let path = this.paths.get(key);
      if (!path) {
        path = host.env.USER_DATA_PATH + '/classroom-v1-' + key + '.wav';
        fs.writeFileSync(path, pcm(voice, key === 'timi' || key === 'sunny'));
        this.paths.set(key, path);
      }
      if (this.active.size >= 16) {
        const oldest = this.active.values().next().value;
        if (oldest) {
          this.active.delete(oldest);
          oldest.destroy();
        }
      }
      player = host.createInnerAudioContext();
      const p = player;
      const release = () => {
        if (this.active.delete(p)) p.destroy();
      };
      this.active.add(p);
      p.onEnded(release);
      p.onError(release);
      p.src = path;
      p.volume = volume;
      p.play();
      return true;
    } catch {
      if (player) {
        this.active.delete(player);
        player.destroy();
      }
      return false;
    }
  }
  destroy() {
    for (const player of this.active) player.destroy();
    this.active.clear();
  }
}
