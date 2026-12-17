import * as T from 'three';
import { flare } from './weapon-view';

const V = T.Vector3;
const up = new V(0, 1, 0),
  forward = new V(0, 0, 1);
export class Effects {
  private marks = new T.InstancedMesh(
    new T.CircleGeometry(0.043, 10),
    new T.MeshBasicMaterial({
      color: 0x151311,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      transparent: true,
      opacity: 0.86,
    }),
    110,
  );
  private sparks = new T.InstancedMesh(
    new T.SphereGeometry(0.012, 5, 4),
    new T.MeshBasicMaterial({ color: 0xffc066, toneMapped: false }),
    160,
  );
  private shells = new T.InstancedMesh(
    new T.CylinderGeometry(0.009, 0.009, 0.045, 10),
    new T.MeshStandardMaterial({ color: 0xd79c45, metalness: 0.7, roughness: 0.31 }),
    22,
  );
  private pool = Array.from({ length: 160 }, () => ({ p: new V(), v: new V(), life: 0 }));
  private brass = Array.from({ length: 22 }, () => ({ p: new V(), v: new V(), life: 0, floor: 0 }));
  private flashes = Array.from({ length: 8 }, () => ({ sprite: flare(), life: 0 }));
  private dummy = new T.Object3D();
  private slot = 0;
  private spark = 0;
  private shell = 0;
  private flash = 0;
  constructor(scene: T.Scene) {
    for (const mesh of [this.marks, this.sparks, this.shells]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    for (const { sprite } of this.flashes) {
      sprite.visible = false;
      scene.add(sprite);
    }
  }
  explosion(point: T.Vector3) {
    this.burst(point, 9);
    for (let i = 0; i < 62; i++) {
      const s = this.pool[this.spark++ % this.pool.length];
      s.p.copy(point);
      s.v.randomDirection().multiplyScalar(3 + Math.random() * 13);
      s.v.y = Math.abs(s.v.y) + 1;
      s.life = 0.13 + Math.random() * 0.59;
    }
  }
  eject(cam: T.Camera, floor: number) {
    const b = this.brass[this.shell++ % this.brass.length];
    b.p.set(0.22, -0.12, -0.58).applyQuaternion(cam.quaternion).add(cam.position);
    b.v.set(1.7 + Math.random(), 1.3 + Math.random(), -0.4).applyQuaternion(cam.quaternion);
    b.life = 1.4;
    b.floor = floor;
  }
  burst(point: T.Vector3, size: number) {
    const f = this.flashes[this.flash++ % this.flashes.length];
    f.sprite.position.copy(point);
    f.life = 0.082;
    f.sprite.scale.setScalar(size);
    f.sprite.material.rotation = Math.random() * 6;
    f.sprite.visible = true;
  }
  impact(hit: T.Intersection, enemy: boolean) {
    if (!hit.face) return;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (!enemy) {
      const m = this.dummy;
      m.position.copy(hit.point).addScaledVector(n, 0.007);
      m.quaternion.setFromUnitVectors(forward, n);
      m.scale.setScalar(0.7 + Math.random() * 0.65);
      m.updateMatrix();
      this.marks.setMatrixAt(this.slot++ % 110, m.matrix);
      this.marks.count = Math.min(this.slot, 110);
      this.marks.instanceMatrix.needsUpdate = true;
    }
    this.burst(hit.point.clone().addScaledVector(n, 0.06), enemy ? 0.43 : 0.29);
    for (let i = 0; i < 9; i++) {
      const s = this.pool[this.spark++ % this.pool.length];
      s.p.copy(hit.point);
      s.v
        .randomDirection()
        .multiplyScalar(2 + Math.random() * 2)
        .addScaledVector(n, 2);
      s.life = 0.08 + Math.random() * 0.2;
    }
  }
  update(dt: number) {
    for (const f of this.flashes)
      if (f.life > 0) {
        f.life -= dt;
        f.sprite.visible = f.life > 0;
        f.sprite.material.opacity = Math.max(0, f.life / 0.082);
      }
    const m = this.dummy;
    this.sparks.count = this.shells.count = 0;
    for (const s of this.pool)
      if (s.life > 0) {
        s.life -= dt;
        s.v.y -= dt * 12;
        s.p.addScaledVector(s.v, dt);
        m.position.copy(s.p);
        m.quaternion.setFromUnitVectors(up, s.v.clone().normalize());
        m.scale.set(1, 4, 1).multiplyScalar(Math.min(1, Math.max(0, s.life * 9)));
        m.updateMatrix();
        this.sparks.setMatrixAt(this.sparks.count++, m.matrix);
      }
    for (const b of this.brass)
      if (b.life > 0) {
        b.life -= dt;
        b.v.y -= dt * 11;
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < b.floor + 0.015) {
          b.p.y = b.floor + 0.015;
          b.v.y *= -0.33;
          b.v.x *= 0.55;
        }
        m.position.copy(b.p);
        m.scale.setScalar(1);
        m.rotation.set(b.life * 23, b.life * 11, 1.3);
        m.updateMatrix();
        this.shells.setMatrixAt(this.shells.count++, m.matrix);
      }
    if (this.sparks.count) this.sparks.instanceMatrix.needsUpdate = true;
    if (this.shells.count) this.shells.instanceMatrix.needsUpdate = true;
  }
}
