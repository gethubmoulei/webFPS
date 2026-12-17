import type { Kind } from './ordnance';
import type { WeaponId } from './config';

const SHOT_SOUND: Record<
  WeaponId,
  { freq: number; end: number; duration: number; volume: number; noise: number }
> = {
  lmg: { freq: 94, end: 32, duration: 0.136, volume: 0.098, noise: 0.18 },
  rifle: { freq: 115, end: 35, duration: 0.1, volume: 0.075, noise: 0.13 },
  pistol: { freq: 160, end: 35, duration: 0.1, volume: 0.075, noise: 0.13 },
  sniper: { freq: 72, end: 28, duration: 0.18, volume: 0.11, noise: 0.19 },
  shotgun: { freq: 88, end: 30, duration: 0.14, volume: 0.1, noise: 0.21 },
};

export class GameAudio {
  context: AudioContext | null = null;
  private bus?: GainNode;
  private noise?: AudioBuffer;
  private music?: GainNode;
  private fx?: GainNode;
  private filter?: BiquadFilterNode;
  private cutoff = 0;
  private track?: HTMLAudioElement;
  private scoreGain?: GainNode;
  private bank?: AudioBuffer;
  private lastTake = new Map<WeaponId, number>();
  private readonly recording = fetch('./audio/range.wav')
    .then((r) => (r.ok ? r.arrayBuffer() : undefined))
    .catch(() => undefined);
  private tension = 0;
  private volume = 0.48;
  private silent = false;
  get muted() {
    return this.silent;
  }
  set muted(v: boolean) {
    this.silent = v;
    if (this.bus) this.bus.gain.value = v ? 0 : 1;
  }
  async init(survival = false) {
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      const compressor = ctx.createDynamicsCompressor();
      this.bus = ctx.createGain();
      this.fx = ctx.createGain();
      this.music = ctx.createGain();
      this.music.gain.value = this.volume;
      this.filter = ctx.createBiquadFilter();
      this.filter.frequency.value = 20000;
      this.music.connect(this.filter);
      this.track = new Audio();
      this.track.loop = true;
      this.scoreGain = ctx.createGain();
      this.scoreGain.gain.value = 0.34;
      ctx.createMediaElementSource(this.track).connect(this.scoreGain).connect(this.music);
      void this.recording
        .then(async (data) => {
          if (data) this.bank = await ctx.decodeAudioData(data);
        })
        .catch(() => console.warn('枪声样本解码失败，使用备用音效'));
      this.fx.connect(this.filter);
      this.filter.connect(this.bus);
      // Short stereo impulse with separated early reflections.
      const room = ctx.createConvolver(),
        wet = ctx.createGain();
      const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.28), ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const samples = impulse.getChannelData(ch);
        for (let i = 0; i < samples.length; i++) {
          const t = i / ctx.sampleRate;
          if (t > 0.036) samples[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.7) * 0.16;
        }
        for (const delay of [0.027, 0.052, 0.097])
          samples[Math.floor((delay + ch * 0.007) * ctx.sampleRate)] = 0.95;
      }
      room.buffer = impulse;
      wet.gain.value = 0.23;
      this.fx.connect(room).connect(wet).connect(this.filter);
      compressor.threshold.value = -16;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.005;
      this.bus.connect(compressor);
      compressor.connect(ctx.destination);
      this.muted = this.silent;
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const file = survival ? 'encounter.mp3' : 'legion.mp3';
    if (!this.track!.src.endsWith(file)) {
      this.track!.src = './audio/' + file;
      // Skip the quiet opening on initial deployment. Resume at the current cue after pause.
      this.track!.currentTime = survival ? 34 : 1;
    }
    await Promise.all([this.context.resume(), this.track!.play()]);
  }
  pause() {
    this.track?.pause();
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
    gain.connect(this.fx!);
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
    voice.connect(filter).connect(gain).connect(pan).connect(this.fx!);
    voice.start(t, Math.random() * 0.4, len);
  }
  setMusic(value: number) {
    this.volume = value;
    if (this.music && this.context) {
      this.music.gain.cancelScheduledValues(this.context.currentTime);
      this.music.gain.setTargetAtTime(value, this.context.currentTime, 0.06);
    }
  }
  score(dt: number, pressure: number, blind: number) {
    if (!this.context) return;
    const now = this.context.currentTime;
    this.tension += (pressure - this.tension) * (1 - Math.exp(-dt * 2));
    const mix = 0.34 + this.tension * 0.32;
    if (Math.abs(this.scoreGain!.gain.value - mix) > 0.015) this.scoreGain!.gain.value = mix;
    const target = blind > 0.1 ? 850 : 19000;
    if (this.cutoff !== target) {
      this.cutoff = target;
      this.filter!.frequency.setTargetAtTime(target, now, 0.09);
    }
  }
  // 48 kHz mono atlas. Each take occupies exactly 1.2 seconds, including its outdoor tail.
  private recordedShot(id: WeaponId, side = 0, distance = 0) {
    const ctx = this.context;
    if (!ctx || !this.bank || this.muted) return false;
    const [first, count, rate, level] = {
      pistol: [0, 3, 1.08, 0.76],
      rifle: [3, 3, 1.02, 0.84],
      lmg: [6, 3, 0.85, 0.92],
      sniper: [9, 4, 0.87, 1.03],
      shotgun: [13, 1, 0.88, 0.96],
    }[id];
    const index =
      first + (((this.lastTake.get(id) ?? -1) + 1 + Math.floor(Math.random() * Math.max(1, count - 1))) % count);
    this.lastTake.set(id, index - first);
    const src = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    src.buffer = this.bank;
    src.playbackRate.value = rate * (0.973 + Math.random() * 0.054);
    const t = ctx.currentTime + distance / 343;
    const volume = level / (1 + distance * 0.17);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(
      volume * 0.001,
      t + (id === 'sniper' ? 1.48 : id === 'shotgun' ? 0.82 : 0.64),
    );
    pan.pan.value = side;
    if (distance) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = 14500 / (1 + distance * 0.11);
      src.connect(filter).connect(gain);
    } else src.connect(gain);
    gain.connect(pan).connect(this.fx!);
    src.start(t, index * 1.2, 1.2);
    return true;
  }
  impact(side: number, distance: number, metal: boolean) {
    const delay = Math.min(0.24, distance / 340);
    const gain = 0.19 / (1 + distance * 0.08);
    this.burst(metal ? 8300 : 2900, 0.17, gain, delay, side);
    this.burst(790, 0.26, gain, delay + 0.01, side);
    if (metal) this.tone(1970 + Math.random() * 320, 0.27, gain * 0.31, 'sine', 1200, delay);
  }
  passing(side: number) {
    this.burst(8200, 0.065, 0.16, 0, side);
    this.burst(3100, 0.14, 0.12, 0.025, side);
    this.tone(930, 0.094, 0.036, 'triangle', 180);
  }
  detonate(kind: Kind, distance: number, side: number) {
    const v = 1 / (1 + distance * 0.11);
    if (kind === 'smoke') {
      for (let j = 0; j < 5; j++) this.burst(4900, 1.56, v * 0.11, j * 0.44, side);
      return;
    }
    this.burst(9200, 0.28, v * 0.66, 0, side);
    this.burst(970, 1.41, v * 1.4, 0.02, side);
    this.tone(kind === 'frag' ? 112 : 310, 1.05, v * 0.49, 'sine', 26);
    if (kind === 'frag')
      for (let j = 0; j < 8; j++)
        this.burst(4400, 0.12, 0.14 * v, 0.12 + Math.random() * 0.65, Math.random() * 2 - 1);
  }
  throw() {
    this.burst(830, 0.23, 0.17, 0, -0.67);
    this.burst(2600, 0.16, 0.064, 0.045, -0.25);
  }
  growl(side: number, distance: number) {
    const v = 0.38 / (1 + distance * 0.21);
    for (let i = 0; i < 9; i++) this.burst(380 + i * 46, 0.22, v * (1 - i / 13), i * 0.052, side);
    this.tone(106 + Math.random() * 35, 0.65, v * 0.34, 'sawtooth', 46);
  }
  shot(weapon: WeaponId) {
    const s = SHOT_SOUND[weapon],
      pitch = 0.96 + Math.random() * 0.08;
    if (this.context && this.music) {
      const g = this.music.gain,
        t = this.context.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this.volume * 0.43, t, 0.018);
      g.setTargetAtTime(this.volume, t + 0.11, 0.29);
    }
    if (weapon === 'lmg') {
      this.burst(4100, 0.099, 0.16, 0.048, -0.52);
      this.tone(490 * pitch, 0.078, 0.055, 'triangle', 178, 0.059);
    }
    if (this.recordedShot(weapon)) {
      if (weapon === 'lmg') this.recordedShot('rifle', -0.19, 3);
      if (weapon === 'shotgun') this.recordedShot('sniper', 0.13, 4);
      this.burst(7600, 0.064, 0.068, 0.054, 0.25);
      if (weapon === 'sniper' || weapon === 'shotgun') this.mechanism(weapon === 'sniper' ? 0.33 : 0.17);
      return;
    }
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
    if (this.recordedShot('rifle', side, distance)) return;
    const level = 0.55 / (1 + distance * 0.2);
    this.burst(5200 / (1 + distance * 0.021), 0.16, level, 0, side);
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
    this.burst(1600, 0.087, 0.24);
    this.burst(6700, 0.034, 0.11, 0.015);
    this.tone(headshot ? 1480 : 1100, headshot ? 0.09 : 0.07, 0.04, 'sine', headshot ? 920 : 700);
  }

  hurt() {
    this.tone(160, 0.18, 0.12, 'sine', 45);
    this.tone(320, 0.07, 0.035, 'triangle', 80);
  }
  reload() {
    this.burst(1460, 0.31, 0.11);
    this.mechanism(0.09);
  }
}
