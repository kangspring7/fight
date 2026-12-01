import { AudioClip, AudioSource, Node } from 'cc';
import { MiniAudio, Voice } from './MiniAudio';
import { TeacherPhase } from '../protocol';
import { media } from './Media';
import { host, PlatformAdapter } from './PlatformAdapter';

export const sounds = [
  'sunny',
  'rainy',
  'foggy',
  'lecture',
  'slurp',
  'crunch',
  'spicy',
  'water_open',
  'soda_open',
  'burp',
  'tofu',
  'bubble',
  'timi',
  'shout',
  'warn',
  'correct',
  'wrong',
  'board',
  'scan',
  'quiz',
  'bell',
  'cover',
  'gaze',
] as const;
export type Sound = (typeof sounds)[number];
export type Ambience = 'sunny' | 'rainy' | 'foggy';
const voices: Record<Sound, Voice> = {
  board: [1800, 950, 0.18, 'noise'],
  scan: [140, 78, 0.45, 'triangle'],
  quiz: [520, 710, 0.21, 'triangle'],
  bell: [960, 680, 0.72, 'sine'],
  cover: [1500, 430, 0.17, 'noise'],
  gaze: [450, 650, 0.14, 'sine'],
  sunny: [1500, 2200, 0.16, 'sine'],
  rainy: [1600, 890, 0.9, 'noise'],
  foggy: [180, 350, 0.95, 'noise'],
  lecture: [180, 105, 0.13, 'triangle'],
  slurp: [240, 950, 0.34, 'sawtooth'],
  crunch: [3800, 1300, 0.13, 'noise'],
  spicy: [1800, 550, 0.09, 'noise'],
  water_open: [1500, 280, 0.07, 'square'],
  soda_open: [4100, 500, 0.26, 'noise'],
  burp: [160, 48, 0.36, 'sawtooth'],
  tofu: [360, 140, 0.11, 'triangle'],
  bubble: [1050, 100, 0.1, 'sine'],
  timi: [520, 660, 0.18, 'triangle'],
  shout: [230, 600, 0.4, 'sawtooth'],
  warn: [560, 1150, 0.23, 'square'],
  correct: [490, 950, 0.28, 'sine'],
  wrong: [240, 85, 0.26, 'triangle'],
};

const nativeFallback: Partial<Record<Sound, Sound>> = {
  board: 'crunch',
  scan: 'warn',
  quiz: 'lecture',
  bell: 'correct',
  cover: 'spicy',
  gaze: 'water_open',
};

export class AudioManager {
  private effects: AudioSource;
  private ambient: AudioSource;
  private board: AudioSource;
  private phase?: TeacherPhase;
  private paused = false;
  private quizId?: string;
  private chalkRemaining = 0;
  private clips = new Map<Sound, AudioClip>();
  private context?: AudioContext;
  private miniAudio = new MiniAudio();
  private weather?: Ambience;
  private remaining = 0;
  private destroyed = false;
  constructor(parent: Node) {
    const channels = ['动作音效', '天气环境', '板书声轨'].map((name) => {
      const channel = new Node(name);
      parent.addChild(channel);
      return channel.addComponent(AudioSource);
    });
    [this.effects, this.ambient, this.board] = channels;
    for (const key of sounds)
      void media('audio/' + key, AudioClip).then((clip) => {
        if (!clip || this.destroyed) return;
        this.clips.set(key, clip);
        if (key === this.weather) this.startLoop(this.ambient, clip, 0.28);
        if (key === 'board' && this.phase === TeacherPhase.Write && !this.paused)
          this.startLoop(this.board, clip, 0.38);
      });
  }
  unlock() {
    try {
      const Context = host.AudioContext ?? host.webkitAudioContext;
      this.context ??=
        PlatformAdapter.mini()?.createWebAudioContext?.() ?? (Context && new Context());
      void this.context?.resume().catch(() => undefined);
    } catch {
      /* The native and mini-game players can synthesize audio without WebAudio. */
    }
  }
  private synth(key: Sound, gain: number) {
    // Earlier native bridges implement the original palette. Imported effects have priority.
    const nativeKey = nativeFallback[key] ?? key;
    if (PlatformAdapter.playNativeTone(nativeKey)) return;
    const ac = this.context;
    if (!ac) {
      this.miniAudio.play(PlatformAdapter.mini(), key, voices[key], Math.min(1, gain * 5));
      return;
    }
    const [start, end, duration, wave] = voices[key];
    const playVoice = (offset: number, multiplier: number) => {
      const t = ac.currentTime + offset;
      const envelope = ac.createGain();
      envelope.gain.setValueAtTime(0.0001, t);
      envelope.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      envelope.connect(ac.destination);
      let source: AudioBufferSourceNode | OscillatorNode;
      let filter: BiquadFilterNode | undefined;
      if (wave === 'noise') {
        const noise = ac.createBufferSource();
        const data = ac.createBuffer(1, Math.ceil(ac.sampleRate * duration), ac.sampleRate);
        const samples = data.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        noise.buffer = data;
        filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(start, t);
        filter.frequency.exponentialRampToValueAtTime(end, t + duration);
        noise.connect(filter);
        filter.connect(envelope);
        source = noise;
      } else {
        const tone = ac.createOscillator();
        tone.type = wave;
        tone.frequency.setValueAtTime(start * multiplier, t);
        tone.frequency.exponentialRampToValueAtTime(end * multiplier, t + duration);
        tone.connect(envelope);
        source = tone;
      }
      source.onended = () => {
        source.disconnect();
        filter?.disconnect();
        envelope.disconnect();
      };
      source.start(t);
      source.stop(t + duration);
    };
    playVoice(0, 1);
    if (key === 'timi' || key === 'sunny') playVoice(0.17, 1.45);
  }
  playOneShot(key: Sound) {
    const clip = this.clips.get(key);
    if (clip) this.effects.playOneShot(clip, key === 'lecture' ? 0.32 : 0.8);
    else this.synth(key, key === 'lecture' ? 0.032 : 0.09);
  }
  private startLoop(source: AudioSource, clip: AudioClip, volume: number) {
    source.clip = clip;
    source.loop = true;
    source.volume = volume;
    source.play();
  }
  setPhase(phase?: TeacherPhase, paused = false) {
    if (phase === this.phase && this.paused === paused) return;
    const previous = this.phase;
    this.phase = phase;
    this.paused = paused;
    this.board.stop();
    this.chalkRemaining = 0;
    if (phase === TeacherPhase.Write && !paused) {
      const clip = this.clips.get('board');
      if (clip) this.startLoop(this.board, clip, 0.38);
    }
    if (
      (phase === TeacherPhase.Turn || phase === TeacherPhase.Scan) &&
      previous !== TeacherPhase.Turn &&
      previous !== TeacherPhase.Scan
    )
      this.playOneShot('scan');
    if (phase === TeacherPhase.End) this.playOneShot('bell');
  }
  setQuiz(id?: string) {
    if (id && id !== this.quizId) this.playOneShot('quiz');
    this.quizId = id;
  }
  setWeather(key?: Ambience) {
    if (key === this.weather) return;
    this.ambient.stop();
    this.weather = key;
    this.remaining = 0;
    const clip = key && this.clips.get(key);
    if (clip) this.startLoop(this.ambient, clip, 0.28);
  }
  update(dt: number) {
    if (this.phase === TeacherPhase.Write && !this.paused && !this.clips.has('board')) {
      this.chalkRemaining -= dt;
      if (this.chalkRemaining <= 0) {
        this.synth('board', 0.022);
        this.chalkRemaining = 2.2;
      }
    }
    if (!this.weather || this.clips.has(this.weather)) return;
    this.remaining -= dt;
    if (this.remaining <= 0) {
      this.synth(this.weather, 0.022);
      this.remaining = this.weather === 'sunny' ? 2.4 : 0.75;
    }
  }
  destroy() {
    this.destroyed = true;
    this.ambient.stop();
    this.board.stop();
    this.miniAudio.destroy();
    void this.context?.close().catch(() => undefined);
  }
}
