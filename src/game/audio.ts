import { dataToBuffer } from './assets';

const files = import.meta.glob('../assets/audio/*.mp3', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;

export type Track = 'menu' | 'battle' | 'boss';

class AudioSys {
  private ctx: AudioContext | null = null;
  private buffers: Record<string, AudioBuffer> = {};
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private current: { name: Track; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted: Track | null = null;
  private last: Record<string, number> = {};
  private starting = false;
  musicVol = 0.45;
  sfxVol = 0.8;

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    if (this.starting) return;
    this.starting = true;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.sfxGain.gain.value = this.sfxVol;
    this.musicGain.gain.value = this.musicVol;
    this.sfxGain.connect(comp);
    this.musicGain.connect(comp);
    for (const [path, url] of Object.entries(files)) {
      const name = path.split('/').pop()!.replace('.mp3', '');
      ctx.decodeAudioData(dataToBuffer(url)).then((b) => {
        this.buffers[name] = b;
        if (this.wanted && name === `music_${this.wanted}`) this.music(this.wanted);
      }).catch(() => {});
    }
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music;
    this.sfxVol = sfx;
    if (this.ctx) {
      this.musicGain.gain.value = music;
      this.sfxGain.gain.value = sfx;
    }
  }

  play(name: string, vol = 1, rate = 1, jitter = 0.08) {
    const ctx = this.ctx;
    const buf = this.buffers[name];
    if (!ctx || !buf) return;
    const now = ctx.currentTime;
    if (now - (this.last[name] ?? -1) < 0.045) return;
    this.last[name] = now;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * jitter * 2);
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxGain);
    src.start();
  }

  /** Small synthesized tone used for magic and pickups. */
  tone(freq: number, to: number, dur: number, type: OscillatorType = 'sine', vol = 0.15) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur);
  }

  music(name: Track) {
    this.wanted = name;
    const ctx = this.ctx;
    const buf = this.buffers[`music_${name}`];
    if (!ctx || !buf || this.current?.name === name) return;
    const t = ctx.currentTime;
    if (this.current) {
      const old = this.current;
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + 1.5);
      old.src.stop(t + 1.6);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + 1.5);
    src.connect(gain).connect(this.musicGain);
    src.start();
    this.current = { name, src, gain };
  }
}

export const audio = new AudioSys();
