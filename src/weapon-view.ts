import * as T from 'three';
import { ThrowView, animateGun, anchorSleeve } from './handling';
import { buildWeapons, muzzleZ, sightHeight } from './armory';
import { damp, type Motion } from './motion';
import type { Arsenal } from './combat';
import type { WeaponId } from './config';

export function flare() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.13, '#fffad9');
  g.addColorStop(0.32, '#ffac38cd');
  g.addColorStop(0.55, '#ff62203c');
  g.addColorStop(1, '#ff430000');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  for (let j = 0; j < 9; j++) {
    c.translate(64, 64);
    c.rotate(0.7);
    c.translate(-64, -64);
    c.fillStyle = '#ffe9a36b';
    c.beginPath();
    c.moveTo(59, 64);
    c.lineTo(64, Math.random() * 42);
    c.lineTo(69, 64);
    c.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.Sprite(
    new T.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  );
}

export class WeaponView {
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(56, 1, 0.018, 5);
  root = new T.Group();
  guns = buildWeapons();
  flash = flare();
  private sun = new T.DirectionalLight(0xffdcab, 4.6);
  private toLight = new T.Vector3(-42, 32, -48).normalize();
  private shadowProbe = new T.Raycaster(new T.Vector3(), this.toLight, 0, 70);
  light = new T.PointLight(0xff9836, 0, 1.6);
  throwing = new ThrowView(this.scene);
  private flashTime = 0;
  private time = 0;
  private swayX = 0;
  private swayY = 0;
  private yaw = 0;
  private pitch = 0;
  private draw = 1;
  private last: WeaponId = 'rifle';
  constructor() {
    this.scene.add(new T.HemisphereLight(0xe3edff, 0x978470, 1.08));

    const fill = new T.DirectionalLight(0xc8dffe, 1.9);
    fill.position.set(3, 2, 1);
    this.scene.add(this.root, this.sun, fill);
    this.root.scale.setScalar(0.001);
    for (const { model } of Object.values(this.guns)) this.root.add(model);
    this.root.add(this.flash, this.light);
    this.flash.visible = false;
  }
  private display = new T.Scene();
  private subject = new T.Group();
  private showing?: WeaponId;
  preview(renderer: T.WebGLRenderer, id: WeaponId, canvas: HTMLCanvasElement, yaw: number, pitch: number) {
    if (!this.showing) {
      const key = new T.DirectionalLight(0xffdfb8, 5);
      key.position.set(1, 3, 1);
      const rim = new T.DirectionalLight(0x98bfff, 6);
      rim.position.set(-1, 2, -2);
      this.display.add(key, rim, new T.HemisphereLight(0xffffff, 0x8090ad, 2), this.subject);
      this.display.background = new T.Color(0x343b43);
      this.subject.rotation.order = 'XYZ';
    }
    if (this.showing !== id) {
      this.subject.clear();
      const { model, hand, action, mag, grip, loader } = this.guns[id];
      const copy = model.clone();
      copy.visible = true;
      copy.children[model.children.indexOf(hand)].visible = false;
      copy.children[model.children.indexOf(action)].position.set(0, 0, 0);
      copy.children[model.children.indexOf(action)].rotation.set(0, 0, 0);
      copy.children[model.children.indexOf(grip)].visible = false;
      const clip = copy.children[model.children.indexOf(mag)];
      clip.position.set(0, 0, 0);
      clip.rotation.set(0, 0, 0);
      const feed = copy.children[model.children.indexOf(loader)];
      feed.visible = id === 'lmg';
      feed.rotation.set(0, 0, 0);
      copy.position.set(0, id === 'pistol' ? 60 : 30, -(muzzleZ[id] + (id === 'pistol' ? 50 : 320)) / 2);
      this.subject.add(copy);
      this.showing = id;
    }
    this.display.environment = this.scene.environment;
    this.subject.rotation.set(pitch, Math.PI / 2 + yaw, 0);
    const h = id === 'pistol' ? 154 : id === 'sniper' || id === 'lmg' ? 265 : 233,
      w = (h * canvas.width) / canvas.height;
    const camera = new T.OrthographicCamera(-w, w, h, -h, 1, 4000);
    camera.position.z = 2000;
    const old = renderer.getViewport(new T.Vector4()),
      auto = renderer.autoClear;
    const width = Math.min(old.z, (old.w * w) / h, 1024),
      height = (width * h) / w;
    renderer.autoClear = true;
    renderer.setViewport(0, 0, width, height);
    renderer.render(this.display, camera);
    const ratio = renderer.getPixelRatio();
    canvas
      .getContext('2d')!
      .drawImage(
        renderer.domElement,
        0,
        renderer.domElement.height - height * ratio,
        width * ratio,
        height * ratio,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    renderer.setViewport(old);
    renderer.autoClear = auto;
  }
  lightFrom(camera: T.Camera, solids: T.Object3D[], dt: number) {
    this.shadowProbe.ray.origin.copy(camera.position);
    const shade = this.shadowProbe.intersectObjects(solids, false).length > 0;
    this.sun.intensity = damp(this.sun.intensity, shade ? 0.32 : 4.6, 17, dt);
    const local = camera.quaternion.clone().invert();
    this.sun.position.copy(this.toLight).applyQuaternion(local);
    this.scene.environmentRotation.setFromQuaternion(local);
  }
  fire() {
    this.flashTime = 0.054;
    this.flash.material.rotation = Math.random() * 6;
    this.flash.scale.setScalar(330 + Math.random() * 130);
  }
  update(dt: number, a: Arsenal, m: Motion, alive: boolean, yaw: number, pitch: number) {
    this.time += dt;
    this.flashTime = Math.max(0, this.flashTime - dt);
    const id = a.selected;
    if (this.last !== id) {
      this.last = id;
      this.draw = 1;
      this.flashTime = 0;
    }
    this.draw = damp(this.draw, 0, 16, dt);
    this.swayX = damp(this.swayX + T.MathUtils.clamp(yaw - this.yaw, -0.09, 0.09), 0, 12, dt);
    this.swayY = damp(this.swayY + T.MathUtils.clamp(pitch - this.pitch, -0.09, 0.09), 0, 12, dt);
    this.yaw = yaw;
    this.pitch = pitch;
    const { model } = this.guns[id];
    for (const gun of Object.values(this.guns)) gun.model.visible = gun.model === model;
    const ads = m.aim,
      hip = 1 - ads;
    this.root.visible = alive && !(id === 'sniper' && ads > 0.78);
    this.flash.visible = this.flashTime > 0;
    this.flash.material.opacity = Math.min(1, this.flashTime * 35);
    this.flash.position.set(0, 4, muzzleZ[id] - 43);
    this.light.position.set(0, 95, muzzleZ[id] + 95);
    this.light.intensity = this.flashTime * 25;
    const { reload, seat, bolt, pistol, belt, toss, tilt } = animateGun(this.guns, a, m, this.throwing.time);
    const walk = Math.sin(m.stride) * m.travel,
      bob = Math.cos(m.stride * 2) * m.travel;
    const align = 4 * ads * hip;
    const x = pistol ? 0.142 : id === 'lmg' ? 0.218 : 0.199,
      y = pistol ? 0.158 : 0.212;
    this.root.position.set(
      hip * (x + 0.014 * walk + 0.06 * this.swayX - 0.018 * m.lateral - 0.075 * m.run) +
        reload * 0.013 +
        toss * 0.123 -
        0.009 * align,
      -hip * y -
        (ads * sightHeight[id]) / 1000 +
        hip *
          (0.009 * bob +
            0.002 * Math.sin(this.time * 2) -
            0.045 * this.swayY -
            0.024 * m.vertical -
            0.043 * m.run) -
        (0.014 * seat - 0.112 * reload) -
        0.19 * toss -
        0.28 * this.draw -
        0.42 * m.impact +
        m.kick * 0.008,
      (pistol ? -0.419 : id === 'lmg' ? -0.457 : -0.396) +
        ads * 0.058 +
        m.kick * (pistol ? 0.032 : 0.048) -
        0.043 * m.run -
        0.098 * reload,
    );
    this.root.rotation.set(
      hip * (0.073 - 0.08 * this.swayY - 0.073 * m.vertical) +
        m.kick * (pistol ? 0.143 : belt ? 0.055 : 0.079) * (1 - ads * 0.54) -
        0.45 * toss -
        0.55 * this.draw +
        0.13 * reload -
        0.034 * seat -
        0.14 * m.run,
      hip * (0.123 + 0.012 * walk - 0.145 * this.swayX + 0.49 * m.run) + 0.32 * reload + m.drift * 0.55,
      hip * (-0.056 - 0.086 * m.lateral + 0.018 * walk - 0.49 * m.run) -
        tilt * reload +
        0.12 * bolt +
        m.roll -
        0.065 * align -
        toss * 0.46,
    );
    anchorSleeve(this.guns[id].rear, 1);
    anchorSleeve(this.guns[id].sleeve, -1);
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
