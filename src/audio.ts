import type { WeaponId } from './config';

const SHOT_SOUND: Record<WeaponId, { freq: number; end: number; duration: number; volume: number; noise: number }> = {
  rifle: { freq: 115, end: 35, duration: 0.1, volume: 0.075, noise: 0.13 },
  pistol: { freq: 160, end: 35, duration: 0.1, volume: 0.075, noise: 0.13 },
  sniper: { freq: 72, end: 28, duration: 0.18, volume: 0.11, noise: 0.19 },
  shotgun: { freq: 88, end: 30, duration: 0.14, volume: 0.1, noise: 0.21 },
};

export class GameAudio {
  context: AudioContext | null = null;
  private bus?: GainNode;
  private noise?: AudioBuffer;
  private silent = false;
  get muted() {
    return this.silent;
  }
  set muted(v: boolean) {
    this.silent = v;
    if (this.bus) this.bus.gain.value = v ? 0 : 1;
  }
  async init() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      const compressor = ctx.createDynamicsCompressor();
      this.bus = ctx.createGain();
      this.bus.connect(compressor);
      compressor.connect(ctx.destination);
      this.muted = this.silent;
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    await this.context.resume();
  }
  pause() {
    void this.context?.suspend().catch(() => {});
  }
  tone(freq: number, duration: number, volume: number, type: OscillatorType = 'triangle', end = freq, delay = 0) {
    if (!this.context || this.muted) return;
    const ctx = this.context,
      osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.bus!);
    osc.start(t);
    osc.stop(t + duration);
  }
  private burst(hz: number, len: number, level: number, delay = 0, side = 0) {
    if (!this.context || this.muted || !this.noise) return;
    const ctx = this.context,
      t = ctx.currentTime + delay;
    const voice = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    voice.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.value = hz;
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    pan.pan.value = Math.min(1, Math.max(-1, side));
    voice.connect(filter).connect(gain).connect(pan).connect(this.bus!);
    voice.start(t, Math.random() * 0.4, len);
  }
  shot(weapon: WeaponId) {
    const s = SHOT_SOUND[weapon],
      pitch = 0.96 + Math.random() * 0.08;
    this.tone(s.freq * pitch, s.duration * 1.8, s.volume * 1.85, 'sine', s.end);
    this.burst(9200, 0.083, s.noise * 1.25);
    this.burst(1650, s.duration * 3.6, s.noise * 2);
    this.burst(780, s.duration * 6, 0.12, 0.067, -0.44);
    this.burst(1020, s.duration * 5, 0.074, 0.125, 0.56);
    this.burst(7400, 0.072, 0.054, 0.074, 0.23);
    this.tone(4190, 0.14, 0.009, 'sine', 3150, 0.31);
    if (weapon === 'sniper' || weapon === 'shotgun') this.mechanism(weapon === 'sniper' ? 0.33 : 0.17);
  }
  enemy(side: number, distance: number) {
    const level = 0.55 / (1 + distance * 0.2);
    this.burst(3800, 0.16, level, 0, side);
    this.burst(680, 0.63, level, 0.03, side);
  }
  footstep(running: boolean, landed: boolean, crouched: boolean) {
    const vol = landed ? 0.17 : crouched ? 0.023 : running ? 0.082 : 0.052;
    this.burst(440, 0.21, vol * 2);
    this.burst(3800, 0.14, vol * 0.36, 0.022);
    this.tone(98 + Math.random() * 19, 0.15, vol * 0.62, 'sine', 42);
  }
  mechanism(delay = 0) {
    this.burst(5600, 0.08, 0.12, delay);
    this.burst(2900, 0.15, 0.092, delay + 0.083);
    this.tone(760, 0.06, 0.032, 'triangle', 293, delay + 0.084);
  }
  hit(headshot = false) {
    this.tone(headshot ? 1480 : 1100, headshot ? 0.09 : 0.07, 0.04, 'sine', headshot ? 920 : 700);
  }

  hurt() {
    this.tone(160, 0.18, 0.12, 'sine', 45);
    this.tone(320, 0.07, 0.035, 'triangle', 80);
  }
  reload() {
    this.mechanism();
  }
}
