import * as T from 'three';
import type { World } from './world';

export const supplies = { frag: 2, flash: 2, smoke: 1 };
export type Kind = keyof typeof supplies;
const fuse = { frag: 1.85, flash: 1.18, smoke: 1.45 };
const stripe = { frag: 0xff9d27, flash: 0xafffff, smoke: 0xa2d871 };
const V = T.Vector3;
export function blastDamage(distance: number) {
  return Math.round(155 * T.MathUtils.clamp((8 - distance) / 5.8, 0, 1));
}
export function exposure(distance: number, facing: number) {
  return Math.max(0, 1 - distance / 16) * (0.19 + 0.81 * T.MathUtils.smoothstep(facing, -0.3, 0.72));
}
export const THROW_SECONDS = 0.84;
export const RELEASE = 0.51;
export function canister(kind: Kind) {
  const g = new T.Group();
  const shell = new T.MeshStandardMaterial({ color: kind === 'frag' ? 0x424933 : 0x41464a, metalness: 0.52 });
  const band = new T.MeshBasicMaterial({ color: stripe[kind] });
  const h = kind === 'frag' ? 0.105 : 0.17;
  for (const [r, len, y, m] of [
    [0.052, h, 0, shell],
    [0.054, 0.021, h * 0.24, band],
    [0.027, 0.04, h / 2 + 0.02, shell],
  ] as const) {
    const p = new T.Mesh(new T.CylinderGeometry(r, r, len, 14), m);
    p.position.y = y;
    g.add(p);
  }
  const lever = new T.Mesh(new T.BoxGeometry(0.019, h, 0.025), shell);
  lever.position.set(0.055, 0.028, 0);
  lever.rotation.z = 0.26;
  g.add(lever);
  const steel = new T.MeshStandardMaterial({ color: 0x85837b, metalness: 0.76, roughness: 0.28 });
  const ring = new T.Mesh(new T.TorusGeometry(0.026, 0.003, 8, 24), steel);
  ring.position.set(-0.033, h * 0.5 + 0.036, 0.017);
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const groove = new T.Mesh(new T.CylinderGeometry(0.053, 0.053, 0.005, 18), i === 0 ? steel : shell);
    groove.position.y = h * (-0.46 + i * 0.14);
    g.add(groove);
  }
  if (kind === 'flash') {
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5;
      const bar = new T.Mesh(new T.BoxGeometry(0.013, 0.13, 0.009), steel);
      bar.position.set(0.052 * Math.sin(a), -0.019, 0.052 * Math.cos(a));
      bar.rotation.y = a;
      g.add(bar);
    }
  }
  return g;
}
function mist() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.48, '#ffffffb0');
  grad.addColorStop(1, '#fff0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
interface Cloud {
  center: T.Vector3;
  age: number;
  radius: number;
  sprites: T.Sprite[];
  smoke: boolean;
}
export class Ordnance {
  stock = { ...supplies };
  private models = { frag: canister('frag'), flash: canister('flash'), smoke: canister('smoke') };
  private map = mist();
  private rounds: { kind: Kind; mesh: T.Group; v: T.Vector3; time: number }[] = [];
  private clouds: Cloud[] = [];
  private ray = new T.Raycaster();
  private line = new T.Line3();
  private nearest = new V();
  active?: Kind;
  private pending?: { kind: Kind; camera: T.Camera };
  get progress() {
    return this.active ? 1 - this.cooldown / THROW_SECONDS : 0;
  }
  cooldown = 0;
  blind = 0;
  constructor(private scene: T.Scene) {}
  restock() {
    this.stock = { ...supplies };
  }
  clear() {
    for (const r of this.rounds) this.scene.remove(r.mesh);
    for (const c of this.clouds) this.dispose(c);
    this.active = this.pending = undefined;
    this.rounds = [];
    this.clouds = [];
    this.blind = this.cooldown = 0;
    this.restock();
  }
  launch(kind: Kind, camera: T.Camera) {
    if (this.cooldown > 0 || !this.stock[kind]) return false;
    this.stock[kind]--;
    this.cooldown = THROW_SECONDS;
    this.active = kind;
    this.pending = { kind, camera };
    return true;
  }
  cancelThrow() {
    this.pending = this.active = undefined;
    this.cooldown = 0;
  }
  private release(kind: Kind, camera: T.Camera, world: World) {
    const mesh = this.models[kind].clone();
    mesh.position.copy(camera.position);
    const offset = new V(-0.066, 0.026, -0.29).applyQuaternion(camera.quaternion);
    this.ray.set(camera.position, offset.clone().normalize());
    this.ray.far = offset.length() + 0.06;
    if (!this.ray.intersectObjects(world.solids.children, false).length) mesh.position.add(offset);
    const v = camera.getWorldDirection(new V()).multiplyScalar(18);
    v.y += 3.6;
    this.scene.add(mesh);
    this.rounds.push({ mesh, v, kind, time: fuse[kind] });
  }
  private plume(pos: T.Vector3, smoke: boolean) {
    const sprites = Array.from({ length: smoke ? 32 : 12 }, (_, i) => {
      const m = new T.SpriteMaterial({
        map: this.map,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        color: smoke ? (i % 2 ? 0x929698 : 0xb7b6ae) : 0x937352,
      });
      m.rotation = i * 2.4;
      const sprite = new T.Sprite(m);
      this.scene.add(sprite);
      return sprite;
    });
    this.clouds.push({ center: pos.clone(), age: 0, radius: 0, sprites, smoke });
  }
  private dispose(c: Cloud) {
    for (const s of c.sprites) {
      this.scene.remove(s);
      s.material.dispose();
    }
  }
  blocked(a: T.Vector3, b: T.Vector3) {
    this.line.set(a, b);
    return this.clouds.some(
      (c) =>
        c.smoke &&
        c.radius > 0 &&
        this.line.closestPointToPoint(c.center, true, this.nearest).distanceToSquared(c.center) <
          c.radius * c.radius,
    );
  }
  update(dt: number, world: World, detonate: (k: Kind, p: T.Vector3) => void, bounce: () => void) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pending && this.progress >= RELEASE) {
      this.release(this.pending.kind, this.pending.camera, world);
      this.pending = undefined;
    }
    if (!this.cooldown) this.active = undefined;
    this.blind = Math.max(0, this.blind - dt);
    for (let i = this.rounds.length - 1; i >= 0; i--) {
      const r = this.rounds[i],
        { mesh, v, kind } = r,
        p = mesh.position;
      if (v.lengthSq() > 0) {
        v.y -= 16 * dt;
        const step = v.length() * dt;
        this.ray.ray.origin.copy(p);
        this.ray.ray.direction.copy(v).normalize();
        this.ray.far = step + 0.055;
        const hit = this.ray.intersectObjects(world.solids.children, false)[0];
        if (hit?.face) {
          const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          p.copy(hit.point).addScaledVector(n, 0.058);
          if (v.length() > 3) bounce();
          v.reflect(n).multiplyScalar(0.43);
          if (n.y > 0.65 && v.length() < 1.25) v.setScalar(0);
        } else p.addScaledVector(v, dt);
        mesh.rotation.x += dt * v.length();
      }
      r.time -= dt;
      if (r.time <= 0) {
        this.scene.remove(mesh);
        this.rounds.splice(i, 1);
        if (kind !== 'flash') this.plume(p, kind === 'smoke');
        detonate(kind, p);
      }
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i],
        life = c.smoke ? 10 : 1.4;
      c.age += dt;
      if (c.age >= life) {
        this.dispose(c);
        this.clouds.splice(i, 1);
        continue;
      }
      const size = (1 - Math.exp(-c.age * (c.smoke ? 3 : 8))) * Math.min(1, (life - c.age) / (life * 0.19));
      c.radius = size * 4.5;
      c.sprites.forEach((s, j) => {
        const a = j * 2.4 + c.age * 0.12,
          r = c.radius * Math.sqrt(j / c.sprites.length) * 0.8;
        s.position.copy(c.center).add(new V(Math.sin(a) * r, size * (0.3 + (j % 6) * 0.52), Math.cos(a) * r));
        s.scale.setScalar(c.radius * (1.04 + 0.18 * Math.sin(j)));
        s.material.opacity = size * (c.smoke ? 0.94 : 0.48);
        s.material.rotation += dt * 0.18;
      });
    }
  }
}
