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
  climb = 0;
  roll = 0;
  private velocity = 0;
  private inAir = 0;
  private foot = 0;
  reset() {
    Object.assign(this, new Motion());
  }
  fire(recoil: number) {
    this.kick = Math.min(1.6, this.kick + 0.88);
    this.velocity += recoil * (this.aim > 0.7 ? 39 : 55);
    this.roll = (Math.random() - 0.5) * recoil;
  }
  update(dt: number, speed: number, side: number, vy: number, grounded: boolean, sprint: boolean, aiming: boolean) {
    this.step = false;
    this.landed = grounded && this.inAir > 0.1;
    if (this.landed) this.impact = Math.min(0.12, this.inAir * 0.18);
    this.inAir = grounded ? 0 : this.inAir + dt;
    this.travel = damp(this.travel, grounded ? Math.min(1, speed / 5) : 0, 15, dt);
    this.run = damp(this.run, sprint ? 1 : 0, 12, dt);
    this.aim = damp(this.aim, aiming ? 1 : 0, 19, dt);
    this.lateral = damp(this.lateral, side / 8, 12, dt);
    this.vertical = damp(this.vertical, vy / 8, 10, dt);
    this.stride += grounded ? speed * dt * (1.96 - this.run * 0.3) : 0;
    const foot = Math.floor(this.stride / Math.PI);
    this.step = foot !== this.foot;
    this.foot = foot;
    this.impact *= Math.exp(-dt * 13);
    this.kick *= Math.exp(-dt * 21);
    this.roll *= Math.exp(-dt * 13);
    // Critically damped recovery. Only the camera offset decays, never player input.
    const k = 16,
      decay = Math.exp(-k * dt),
      u = this.velocity + k * this.climb;
    this.climb = (this.climb + u * dt) * decay;
    this.velocity = (this.velocity - k * u * dt) * decay;
  }
}
