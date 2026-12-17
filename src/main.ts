import * as THREE from 'three';
import { BOT, FIXED_STEP, type GamePhase } from './config';
import { World } from './world';
import { Input } from './input';
import { Player } from './player';
import { Arsenal, isHeadshotHeight, resolveShotDamage, shotSpread } from './combat';
import { Bot } from './bots';
import { deployment } from './tactics';
import { WeaponView } from './weapon-view';
import { GameAudio } from './audio';
import { HUD } from './hud';
import { bearingFromDelta } from './damage-indicators';
import { dressRange } from './environment';
import { Effects } from './effects';
import { Atmosphere } from './atmosphere';
import { Motion } from './motion';
import './style.css';

interface Tracer {
  line: THREE.Line;
  remaining: number;
}
export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 230);
  world: World;
  input: Input;
  atmosphere = new Atmosphere(this.scene);
  effects = new Effects(this.scene);
  motion = new Motion();
  private pendingShot = 0;
  player = new Player();
  arsenal = new Arsenal();
  weapon = new WeaponView();
  audio = new GameAudio();
  hud: HUD;
  bots: Bot[];
  phase: GamePhase = 'ready';
  kills = 0;
  deaths = 0;
  elapsed = 0;
  hitTime = 0;
  feedTime = 0;
  private tracers: Tracer[] = [];
  private raycaster = new THREE.Raycaster();
  private accumulator = 0;
  private lastFrame = performance.now();
  private fps = 60;
  private cameraHeight = 1.68;
  get aiming() {
    return this.input.rightDown && this.player.health.alive && !this.arsenal.reloading;
  }
  constructor(app: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.domElement.id = 'game-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', '第一人称射击训练场');
    app.append(this.renderer.domElement);
    this.world = new World(this.scene);
    dressRange(this.scene, this.weapon.scene, this.world);
    this.bots = deployment.map(({ spawn, role }, id) => new Bot(id, this.scene, this.world.spawns[spawn], role));
    this.input = new Input(this.renderer.domElement, () => this.aiming && this.arsenal.selected === 'sniper');
    this.hud = new HUD(app);
    this.hud.phase('ready');
    this.hud.onStart(() => void this.start());
    this.hud.onWeapon(
      this.arsenal,
      (id) => {
        this.arsenal.switchTo(id);
        if (this.phase === 'ready') this.arsenal.cooldown = 0;
      },
      (id, canvas, yaw, pitch) => this.weapon.preview(this.renderer, id, canvas, yaw, pitch)
    );
    this.hud.onSound(() => this.toggleSound());
    this.hud.onSensitivity(this.input.sensitivity, (value) => this.input.setSensitivity(value));
    this.input.onLockChange = (locked) => {
      this.phase = locked ? 'playing' : this.phase === 'ready' ? 'ready' : 'paused';
      if (!locked) this.audio.pause();
      this.pendingShot = 0;

      this.accumulator = 0;
      this.lastFrame = performance.now();
      this.hud.phase(this.phase);
    };
    document.addEventListener('pointerlockerror', () =>
      this.hud.error('鼠标锁定失败，请使用桌面浏览器并再次点击开始。')
    );
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.input.unlock();
      this.hud.error('图形上下文已丢失，请刷新页面重新载入。');
    });
    window.addEventListener('resize', () => this.resize());
    this.resize();
    // Upload textures and compile shaders behind the menu rather than on the first shot.
    THREE.DefaultLoadingManager.onLoad = () => {
      if (this.phase !== 'ready') return;
      this.cameraPose();
      this.renderer.autoClear = true;
      this.renderer.render(this.scene, this.camera);
      this.renderer.clearDepth();
      this.renderer.render(this.weapon.scene, this.weapon.camera);
    };
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }
  async start() {
    try {
      // Keep requestPointerLock directly inside the user's activation event.
      const lock = this.input.lock();
      void this.audio.init().catch(() => {});
      await lock;
    } catch {
      this.hud.error('无法锁定鼠标，请再次点击，或在独立的 Chrome / Edge 窗口打开。');
    }
  }
  private toggleSound() {
    this.audio.muted = !this.audio.muted;
    this.hud.muted(this.audio.muted);
  }
  private resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.weapon.resize(innerWidth, innerHeight);
  }
  private cameraPose() {
    const m = this.motion,
      effect = this.hud.motion.checked ? 1 - m.aim * 0.86 : 0;
    const bob = (0.016 + 0.009 * m.run) * m.travel * Math.cos(m.stride * 2);
    this.camera.position.copy(this.player.feet);
    this.camera.position.y += this.cameraHeight + (bob - m.impact) * effect;
    this.camera.rotation.set(this.input.pitch + m.climb, this.input.yaw, (m.lateral * -0.017 + m.roll) * effect, 'YXZ');
    this.camera.updateMatrixWorld(true);
  }
  private step(dt: number) {
    this.elapsed += dt;
    this.hitTime = Math.max(0, this.hitTime - dt);
    this.feedTime = Math.max(0, this.feedTime - dt);
    if (this.input.consume('KeyM')) this.toggleSound();
    const previous = this.arsenal.selected,
      loading = this.arsenal.reloading;
    if (this.player.health.alive) {
      if (this.input.consume('Digit1')) this.arsenal.switchTo('rifle');
      if (this.input.consume('Digit2')) this.arsenal.switchTo('pistol');
      if (this.input.consume('Digit3')) this.arsenal.switchTo('sniper');
      if (this.input.consume('Digit4')) this.arsenal.switchTo('shotgun');
      if (this.input.wheel) {
        this.arsenal.cycle(this.input.wheel);
        this.input.wheel = 0;
      }
      if (this.input.consume('KeyR')) this.arsenal.reload();
    }
    const rounds = this.arsenal.ammo[this.arsenal.selected];
    this.arsenal.update(dt);
    if (previous !== this.arsenal.selected) {
      this.audio.mechanism();
      this.pendingShot = 0;
    }
    if (!loading && this.arsenal.reloading) this.audio.reload();
    if (rounds < this.arsenal.ammo[this.arsenal.selected]) this.audio.mechanism();
    this.pendingShot = this.input.shotPressed ? 0.095 : Math.max(0, this.pendingShot - dt);
    const aiming = this.aiming;
    const trigger = this.pendingShot > 0 || (this.arsenal.config.automatic && this.input.mouseDown);
    this.player.update(dt, this.input, this.world, trigger || this.arsenal.cooldown > 0 || aiming);
    const p = this.player,
      v = p.velocity,
      m = this.motion;
    const side = v.x * Math.cos(this.input.yaw) - v.z * Math.sin(this.input.yaw);
    this.cameraHeight = THREE.MathUtils.damp(
      this.cameraHeight,
      !p.health.alive ? 0.42 : p.crouched ? 0.93 : 1.68,
      18,
      dt
    );
    m.update(dt, Math.hypot(v.x, v.z), side, v.y, p.grounded, p.sprinting, aiming);
    if ((m.step || m.landed) && p.health.alive) this.audio.footstep(p.sprinting, m.landed, p.crouched);
    this.cameraPose();
    this.effects.update(dt);
    if (p.health.alive && trigger && this.arsenal.fire()) {
      this.pendingShot = 0;
      this.shoot(aiming);
      if (this.arsenal.reloading) this.audio.reload();
    }
    this.input.shotPressed = false;
    if (!this.player.health.alive && this.player.respawnRemaining <= 0) {
      this.player.respawn(this.world.safestSpawn(this.bots.filter((b) => b.health.alive).map((b) => b.position)));
      this.motion.reset();
      this.arsenal.reset();
      this.hud.clearDamage();
      this.input.clear();
      this.input.pitch = 0;
      const p = this.player.feet;
      this.input.yaw = Math.atan2(p.x, p.z);
    }
    for (const bot of this.bots) bot.update(dt, this.world, this.player, this.bots, (a, b) => this.enemyShoot(a, b));
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.remaining -= dt;
      if (t.remaining <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    this.weapon.update(dt, this.arsenal, m, p.health.alive, this.input.yaw, this.input.pitch);
  }
  private shoot(aiming: boolean) {
    const weapon = this.arsenal.config;
    const pellets = weapon.pellets ?? 1;
    for (const bot of this.bots) bot.hear(this.player.feet, this.world, weapon.id === 'sniper' ? 54 : 38);
    const spread = shotSpread(weapon, { moving: this.player.moving, crouched: this.player.crouched, aiming });
    const muzzle = new THREE.Vector3(0.104 * (1 - this.motion.aim), -0.122, -1.1)
      .applyQuaternion(this.camera.quaternion)
      .add(this.camera.position);
    this.effects.eject(this.camera, this.player.feet.y);
    for (const bot of this.bots) bot.mesh.updateMatrixWorld(true);
    let hits = 0,
      headshots = 0,
      totalDamage = 0,
      nearest = Infinity;
    const killed = new Set<number>();
    for (let i = 0; i < pellets; i++) {
      const direction = new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1)
        .normalize()
        .applyQuaternion(this.camera.quaternion);
      this.raycaster.set(this.camera.position, direction);
      this.raycaster.far = weapon.range;
      const intersections = this.raycaster.intersectObjects(
        [...this.world.solids.children, ...this.bots.filter((b) => b.health.alive).map((b) => b.mesh)],
        true
      );
      const hit = intersections[0];
      const endpoint = hit ? hit.point : this.camera.position.clone().addScaledVector(direction, weapon.range);
      if (hit && typeof hit.object.userData.bot === 'number') {
        const bot = this.bots[hit.object.userData.bot];
        const distance = this.camera.position.distanceTo(hit.point);
        const shot = resolveShotDamage(weapon, distance, hit.object.userData.zone === 'head' ? 'head' : 'body');
        hits++;
        totalDamage += shot.damage;
        nearest = Math.min(nearest, distance);
        if (shot.headshot) headshots++;
        if (bot.hit(shot.damage)) killed.add(bot.id);
      }
      if (hit) this.effects.impact(hit, typeof hit.object.userData.bot === 'number');
      if (i < 3 && endpoint.distanceToSquared(this.camera.position) > 1.6) this.addTracer(muzzle, endpoint, 0xf9da94);
    }
    if (hits > 0) {
      this.hitTime = killed.size ? 0.62 : headshots > 0 ? 0.43 : 0.32;
      this.hud.hitmarker(totalDamage, headshots > 0, nearest, hits, killed.size > 0);
      this.audio.hit(headshots > 0);
      if (killed.size) {
        this.audio.tone(940, 0.19, 0.055, 'sine', 340, 0.055);
        this.kills += killed.size;
        this.feedTime = 3;
        const ids = [...killed].sort((a, b) => a - b).map((id) => `人机 ${String(id + 1).padStart(2, '0')}`);
        const label = `${weapon.label}${headshots > 0 ? ' 爆头' : ''} · ${Math.round(nearest)}m`;
        this.hud.feed(`你  ·  ${label}  →  ${ids.join(' / ')}`);
      }
    }
    this.weapon.fire();
    this.audio.shot(weapon.id);
    this.motion.fire(weapon.recoil);
  }
  private enemyShoot(origin: THREE.Vector3, target: THREE.Vector3) {
    const direction = target.clone().sub(origin).normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 80;
    const obstacle = this.raycaster.intersectObjects(this.world.solids.children, false)[0];
    let end = obstacle ? obstacle.point : origin.clone().addScaledVector(direction, 80);
    if (this.player.health.alive) {
      const rayPoint = new THREE.Vector3(),
        segmentPoint = new THREE.Vector3();
      const capsule = this.player.collider;
      const dist = this.raycaster.ray.distanceSqToSegment(capsule.start, capsule.end, rayPoint, segmentPoint);
      if (dist <= capsule.radius ** 2 && origin.distanceTo(rayPoint) <= origin.distanceTo(end)) {
        end = rayPoint;
        const headshot = isHeadshotHeight(rayPoint.y - this.player.feet.y, this.player.crouched);
        const damage = Math.round(BOT.damage * (headshot ? BOT.headshotMultiplier : 1));
        const feet = this.player.feet,
          before = this.player.health.value;
        const died = this.player.takeDamage(damage);
        if (this.player.health.value < before) {
          this.audio.hurt();
          const dx = origin.x - feet.x,
            dz = origin.z - feet.z;
          if (Math.hypot(dx, dz) > 0.01) this.hud.hitFrom(bearingFromDelta(dx, dz), damage);
        }
        if (died) {
          this.deaths++;
          this.input.clear();
          this.feedTime = 3;
          this.hud.feed(headshot ? '你被爆头 · 即将返回训练场' : '你已阵亡 · 即将返回训练场');
        }
      }
    }
    this.addTracer(origin, end, 0xe99168);
    this.effects.burst(
      origin
        .clone()
        .addScaledVector(direction, 0.8)
        .add(new THREE.Vector3(0, -0.19, 0)),
      0.74
    );
    const offset = origin.clone().sub(this.camera.position);
    const distance = offset.length();
    this.audio.enemy(offset.normalize().applyQuaternion(this.camera.quaternion.clone().invert()).x, distance);
  }
  private addTracer(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 })
    );
    this.scene.add(line);
    this.tracers.push({ line, remaining: 0.065 });
  }
  private frame(now: number) {
    if (this.phase !== 'playing') return;
    const rawDt = (now - this.lastFrame) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), 0.075);
    this.lastFrame = now;
    this.fps = THREE.MathUtils.lerp(this.fps, 1 / Math.max(rawDt, 0.001), 0.035);
    this.accumulator += dt;
    while (this.accumulator >= FIXED_STEP) {
      this.step(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
    }
    const aiming = this.aiming;
    const fov = aiming ? this.arsenal.config.aimFov : this.player.sprinting ? 82 : 75;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fov, 13, dt);
    this.camera.updateProjectionMatrix();
    this.cameraPose();
    this.atmosphere.update(this.elapsed);
    this.weapon.lightFrom(this.camera, this.world.solids.children, dt);
    this.hud.aiming(aiming, this.motion.aim > 0.78 && this.arsenal.selected === 'sniper');
    this.hud.update(
      this.player,
      this.arsenal,
      this.bots,
      this.kills,
      this.deaths,
      this.hitTime,
      this.feedTime,
      this.fps
    );
    this.hud.updateDamage(dt, this.input.yaw);
    this.hud.drawMap(this.world, this.player, this.bots, this.input.yaw, now / 1000, this.input.keys.has('Tab'));
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.weapon.scene, this.weapon.camera);
  }
}

try {
  const game = new Game(document.querySelector('#app')!);
  // Development-only inspection hook for deterministic physics and lifecycle checks.
  if (import.meta.env.DEV) Object.assign(window, { __RANGE__: game });
} catch (error) {
  console.error(error);
  document.querySelector('#app')!.innerHTML =
    '<div style="padding:60px;font-family:sans-serif;color:#e4ebcc"><h1>训练场加载失败</h1><p>请使用支持 WebGL 2 的桌面 Chrome / Edge，开启硬件加速后刷新页面。</p></div>';
}
