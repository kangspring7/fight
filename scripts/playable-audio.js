// One persisted mixer for both the interactive room and the five-second recording.
const demoTurnAt = 2.8;
const demoWarningAt = demoTurnAt - 1;
class ClassroomAudio {
  constructor(sources) {
    this.sources = sources;
    this.buffers = new Map();
    this.loops = new Map();
    this.ones = new Set();
    this.muted = false;
    this.enabled = false;
  }
  async unlock() {
    this.enabled = true;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context && !this.context) {
      this.context = new Context();
      this.master = this.context.createGain();
      this.output = this.context.createGain();
      this.master.connect(this.output);
      this.output.connect(this.context.destination);
      this.output.gain.value = this.muted ? 0 : 0.76;
      if (this.context.createMediaStreamDestination) {
        this.capture = this.context.createMediaStreamDestination();
        this.master.connect(this.capture);
      }
    }
    if (this.context?.state === 'suspended') await this.context.resume();
  }
  buffer(key) {
    if (!this.buffers.has(key)) {
      const bytes = Uint8Array.from(atob(this.sources[key].split(',')[1]), (c) => c.charCodeAt(0));
      const promise = this.context.decodeAudioData(bytes.buffer).catch((error) => {
        this.buffers.delete(key);
        throw error;
      });
      this.buffers.set(key, promise);
    }
    return this.buffers.get(key);
  }
  start(key, volume, loop) {
    if (!this.enabled || !this.sources[key]) return null;
    const handle = {
      cancelled: false,
      stop: () => {
        handle.cancelled = true;
        handle.end?.();
        this.ones.delete(handle);
      },
    };
    if (!loop) this.ones.add(handle);
    if (this.context) {
      const play = async () => {
        const buffer = await this.buffer(key);
        if (handle.cancelled) return;
        const src = this.context.createBufferSource(),
          level = this.context.createGain();
        src.buffer = buffer;
        src.loop = loop;
        level.gain.value = volume;
        src.connect(level);
        level.connect(this.master);
        handle.end = () => {
          try {
            src.stop();
          } catch {}
        };
        src.onended = () => {
          src.disconnect();
          level.disconnect();
          this.ones.delete(handle);
        };
        src.start();
      };
      void play().catch(() => {
        this.ones.delete(handle);
      });
    } else {
      const el = new Audio(this.sources[key]);
      el.loop = loop;
      el.volume = volume;
      el.muted = this.muted;
      handle.el = el;
      handle.end = () => {
        el.pause();
        el.removeAttribute('src');
        el.load();
      };
      el.onended = () => this.ones.delete(handle);
      void el.play().catch(() => this.ones.delete(handle));
    }
    return handle;
  }
  one(key, volume = 0.6) {
    this.start(key, volume, false);
  }
  loop(channel, key, volume = 0.23) {
    const previous = this.loops.get(channel);
    if (previous?.key === key) return;
    previous?.handle.stop();
    this.loops.delete(channel);
    if (key) {
      const handle = this.start(key, volume, true);
      if (handle) this.loops.set(channel, { key, handle });
    }
  }
  stop() {
    for (const { handle } of this.loops.values()) handle.stop();
    this.loops.clear();
    for (const handle of this.ones) handle.stop();
  }
  mute(value) {
    this.muted = value;
    if (this.output) this.output.gain.value = value ? 0 : 0.76;
    for (const handle of [...this.ones, ...[...this.loops.values()].map((o) => o.handle)])
      if (handle.el) handle.el.muted = value;
  }
  demo(t) {
    const previous = this.demoTime ?? -1;
    if (previous > t) this.demoTime = -1;
    const from = this.demoTime ?? -1;
    this.loop('weather', 'sunny', 0.2);
    this.loop('board', t < demoWarningAt ? 'board' : null, 0.32);
    for (const [at, key] of [
      [0.21, 'slurp'],
      [0.68, 'crunch'],
      [1.1, 'spicy'],
      [1.42, 'tofu'],
      [1.94, 'slurp'],
      [demoWarningAt, 'warn'],
      [demoTurnAt, 'scan'],
      [2.89, 'cover'],
      [3.5, 'quiz'],
    ]) {
      if (from < at && t >= at) this.one(key);
    }
    this.demoTime = t;
  }
}
