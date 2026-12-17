import * as T from 'three';
import { throwingGlove, type buildWeapons } from './armory';
import { canister, RELEASE, type Kind } from './ordnance';
import type { Arsenal } from './combat';
import type { Motion } from './motion';

const ease = T.MathUtils.smoothstep;
export function windowed(t: number, a: number, b: number, c: number, d: number) {
  return ease(t, a, b) * (1 - ease(t, c, d));
}

const forward = new T.Vector3(0, 0, 1);
// Keep the cuff at the wrist and aim the sleeve at an elbow outside the camera frustum.
export function anchorSleeve(sleeve: T.Group, side: number) {
  const elbow = new T.Vector3(side * 0.36, -0.45, -0.09);
  const axis = sleeve.parent!.worldToLocal(elbow).sub(sleeve.position);
  sleeve.scale.z = Math.max(0.68, axis.length() / 425);
  sleeve.quaternion.setFromUnitVectors(forward, axis.normalize());
}
export class ThrowView {
  private glove = throwingGlove();
  private held = { frag: canister('frag'), flash: canister('flash'), smoke: canister('smoke') };
  time = 0;
  constructor(scene: T.Scene) {
    this.glove.wrist.visible = false;
    for (const grenade of Object.values(this.held)) {
      grenade.scale.setScalar(890);
      this.glove.wrist.add(grenade);
    }
    scene.add(this.glove.wrist);
  }
  pose(kind: Kind | undefined, t: number) {
    this.time = t;
    const { wrist, fingers } = this.glove;
    wrist.visible = !!kind;
    if (!kind) return;
    const raise = ease(t, 0, 0.22),
      wind = windowed(t, 0.16, 0.34, 0.34, 0.51);
    const cast = ease(t, 0.34, 0.55),
      lower = ease(t, 0.56, 0.88);
    wrist.position.set(
      -0.21 + 0.071 * raise - 0.046 * wind + 0.119 * cast - 0.22 * lower,
      -0.44 + 0.37 * raise + 0.096 * wind + 0.106 * cast - 0.56 * lower,
      -0.38 - 0.09 * raise + 0.097 * wind - 0.21 * cast + 0.26 * lower,
    );
    wrist.rotation.set(
      -0.27 + wind * 0.56 - cast * 0.27,
      0.35 - 0.44 * wind + 0.08 * cast,
      0.24 + 0.38 * wind + 0.71 * cast,
    );
    anchorSleeve(this.glove.sleeve, -1);
    fingers.forEach((finger, i) => {
      const open = ease(t,0.458+i*0.005,0.55+i*0.005);
      finger.rotation.y = -open*0.32;
      finger.rotation.z = open*(1.5-i)*0.18;
    });
    for (const key of Object.keys(this.held) as Kind[]) this.held[key].visible = key === kind && t < RELEASE;
  }
}

export function animateGun(guns: ReturnType<typeof buildWeapons>, a: Arsenal, m: Motion, throwTime: number) {
  const id = a.selected;
  const { hand, action, mag, loader, grip } = guns[id];
  const t = a.reloading ? 1 - a.reloadRemaining / a.config.reload : 0;
  const shell = id === 'shotgun',
    pistol = id === 'pistol',
    belt = id === 'lmg';
  const reload = windowed(t, 0, 0.19, 0.76, 1);
  const cycle = shell ? Math.sin(Math.min(1, a.cooldown * a.config.rate) * Math.PI) : 0;
  const bolt = id === 'sniper' ? windowed(1 - a.boltRemaining / 1.1, 0.12, 0.34, 0.52, 0.78) : 0;
  const pull = windowed(t, 0.72, 0.81, 0.83, 0.91);
  const remove = windowed(t, belt ? 0.28 : 0.17, 0.42, 0.48, belt ? 0.65 : 0.69);
  const seat = windowed(t, 0.6, 0.69, 0.7, 0.76);
  const reach = windowed(t, 0.035, 0.19, 0.705, 0.92);
  action.position.z = belt
    ? m.kick * 57 + pull * 97
    : pistol
      ? m.kick * 37 + pull * 36
      : id === 'rifle'
        ? m.kick * 17 + pull * 63
        : bolt * 94 + cycle * 79;
  const lift = id === 'sniper' ? windowed(1 - a.boltRemaining / 1.1, 0.06, 0.19, 0.7, 0.86) : 0;
  action.rotation.z = lift * 0.69;
  grip.position.set(86 * lift, 161 * lift, -76 * lift + bolt * 94);
  grip.rotation.z = lift * 0.24;
  mag.position.set(
    (-42 - 74 * ease(t, 0.4, 0.52)) * remove,
    -(belt ? 307 : pistol ? 166 : 246) * remove + seat * 6,
    (pistol ? 66 : 18) * remove,
  );
  mag.rotation.z = -0.19 * remove;
  mag.rotation.x = 0.11 * remove;
  if (belt) loader.rotation.x = -1.04 * windowed(t, 0.09, 0.23, 0.69, 0.81);
  if (shell) {
    loader.visible = a.reloading && t > 0.16 && t < 0.74;
    const push = ease(t, 0.26, 0.73);
    loader.position.set(-119 * (1 - push), -135 + 87 * push, -66 - 140 * push);
    loader.rotation.y = 0.56 * (1 - push);
    hand.position.set(
      (loader.position.x - 18) * reload,
      (loader.position.y + 14) * reload,
      cycle * 79 + (loader.position.z + 514) * reload,
    );
  } else {
    const latch = belt ? windowed(t, 0.63, 0.74, 0.77, 0.87) : 0;
    hand.position.set(
      -21 * reach + mag.position.x - 33 * pull,
      -(pistol ? 36 : 103) * reach + mag.position.y + 111 * latch + 43 * pull,
      (pistol ? 49 : 260) * reach + mag.position.z + 110 * pull,
    );
  }
  hand.visible = throwTime === 0 || throwTime > 0.84;
  const toss = windowed(throwTime, 0, 0.24, 0.61, 1);
  const tilt = belt ? 0.97 : pistol ? 0.48 : shell ? 0.69 : 0.79;
  return { reload, seat, bolt, pistol, belt, toss, tilt };
}
