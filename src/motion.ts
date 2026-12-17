import { MathUtils } from 'three';

export const damp = (v: number, target: number, speed: number, dt: number) => MathUtils.damp(v, target, speed, dt);
export class Motion {
  stride = 0;
  travel = 0;
  run = 0;
  lateral = 0;
  vertical = 0;
  impact = 0;
  step = false;
  landed = false;
  aim = 0;
  kick = 0;
  drift = 0;
  climb = 0;
  roll = 0;
  private velocity = 0;
  private aimProgress = 0;
  private burst = 0;
  private sinceFire = 0;
  private recovery = 16;
  private inAir = 0;
  private foot = 0;
  lower() {
    this.aimProgress = this.aim = 0;
    this.burst = 0;
  }
  reset() {
    Object.assign(this, new Motion());
  }
  fire(recoil: number, heat = 0, handling = 19) {
    if (this.sinceFire > 0.28) this.burst = 0;
    this.sinceFire = 0;
    const spread = 1 - this.aim * 0.35;
    // Keep a repeatable lateral signature, with a small amount of variation per impulse.
    const side = Math.sin(++this.burst * 1.37 + handling) * 0.38 + 0.12 + (Math.random() - 0.5) * 0.17;
    this.drift += recoil * spread * side * (0.38 + heat);
    this.kick = Math.min(1.5, this.kick + (0.61 + Math.min(0.49, 17 * recoil)) * spread);
    this.velocity += recoil * (55 - 16 * this.aim);
    this.roll = side * recoil * 1.1;
    this.recovery = 14.1 + handling * 0.1;
  }
  update(
    dt: number,
    speed: number,
    side: number,
    vy: number,
    grounded: boolean,
    sprint: boolean,
    aiming: boolean,
    handling = 19,
  ) {
    this.step = false;
    this.landed = grounded && this.inAir > 0.1;
    if (this.landed) this.impact = Math.min(0.12, this.inAir * 0.18);
    this.inAir = grounded ? 0 : this.inAir + dt;
    this.travel = damp(this.travel, grounded ? Math.min(1, speed / 5) : 0, 15, dt);
    this.run = damp(this.run, sprint ? 1 : 0, 12, dt);
    this.sinceFire += dt;
    this.aimProgress = MathUtils.clamp(this.aimProgress + dt * handling * (aiming ? 0.294 : -0.39), 0, 1);
    this.aim = MathUtils.smoothstep(this.aimProgress, 0, 1);
    this.lateral = damp(this.lateral, side / 8, 12, dt);
    this.vertical = damp(this.vertical, vy / 8, 10, dt);
    this.stride += grounded ? speed * dt * (1.96 - this.run * 0.3) : 0;
    const foot = Math.floor(this.stride / Math.PI);
    this.step = foot !== this.foot;
    this.foot = foot;
    this.impact *= Math.exp(-dt * 13);
    this.kick *= Math.exp(-dt * 21);
    this.drift *= Math.exp(-dt * 6);
    this.roll *= Math.exp(-dt * 13);
    // Critically damped recovery. Only the camera offset decays, never player input.
    const k = this.recovery,
      decay = Math.exp(-k * dt),
      u = this.velocity + k * this.climb;
    this.climb = (this.climb + u * dt) * decay;
    this.velocity = (this.velocity - k * u * dt) * decay;
  }
}
