import * as THREE from 'three';
import { Health } from './combat';
import type { BotMode } from './config';
import { findPath } from './navigation';
import { capsuleAt, type World } from './world';
import type { Player } from './player';

import { sentry } from './sentry';
import { findPosition, patrolGoal, point, type Role } from './tactics';
const FALL_DURATION = 0.65;
const CORPSE_LIFETIME = 3;
export class Bot {
  stunned = 0;
  obscured = false;
  health = new Health();
  private rig: ReturnType<typeof sentry>;
  mesh: THREE.Group;
  legs: THREE.Object3D[];
  private kick = 0;
  private deathTime = 0;
  mode: BotMode = 'patrol';
  position: THREE.Vector3;
  path: number[] = [];
  repath = 0;
  reaction = 0;
  shotCooldown = 0;
  respawnRemaining = 0;
  lastSeen: THREE.Vector3 | null = null;
  searchRemaining = 0;
  hasSight = false;
  destination?: number;
  private scan = 0;
  private reportDelay = 0;
  private coverTime = 0;
  private coverCooldown = 0;
  private flankTime = 0;
  private patrolIndex = 0;
  private blocked = 0;
  private pursuitTime = 0;
  private readonly momentum = new THREE.Vector3();
  private readonly recovery = new THREE.Vector3();
  private progressTime = 0;
  private searchIndex = 0;
  private lastVelocity = new THREE.Vector3();
  walkTime = 0;
  hitFlash = 0;
  constructor(
    readonly id: number,
    scene: THREE.Scene,
    spawn: THREE.Vector3,
    readonly role: Role = 'guard',
    readonly wave = 0,
  ) {
    this.rig = sentry(role, wave > 0);
    if (wave) this.health.value = Math.min(270, 75 + wave * 9);
    this.mesh = this.rig.mesh;
    this.legs = this.rig.legs;
    this.position = spawn.clone();
    this.mesh.rotation.set(0, Math.atan2(spawn.x, spawn.z), 0, 'YXZ');

    this.mesh.traverse((object) => {
      object.userData.bot = id;
    });
    this.mesh.position.copy(this.position);
    scene.add(this.mesh);
  }
  get eye() {
    return this.position.clone().add(new THREE.Vector3(0, 1.6, 0));
  }
  hit(damage: number) {
    if (!this.health.alive) return false;
    this.hitFlash = 0.12;
    const dead = this.health.damage(damage);
    if (!dead && this.coverCooldown <= 0) {
      this.coverTime = 2.5;
      this.coverCooldown = 5;
      this.repath = 0;
    }
    if (dead) {
      this.hasSight = false;
      this.destination = undefined;
      this.mode = 'dead';
      this.deathTime = 0;
      this.respawnRemaining = 4;
      this.path = [];
      this.kick = 0;
      this.mesh.rotation.z = 0;
      this.legs.forEach((leg) => (leg.rotation.x = 0));
    }
    return dead;
  }
  update(
    dt: number,
    world: World,
    player: Player,
    bots: Bot[],
    shoot: (origin: THREE.Vector3, target: THREE.Vector3) => void,
  ) {
    if (!this.health.alive) {
      this.respawnRemaining -= dt;
      this.deathTime += dt;
      const t = Math.min(this.deathTime / FALL_DURATION, 1);
      const fall = t * t * (3 - 2 * t);
      this.mesh.rotation.x = (fall * Math.PI) / 2;
      // 倒地后略微抬高模型，使身体贴地而不陷入地面。
      this.mesh.position.copy(this.position).y += Math.sin(this.mesh.rotation.x) * 0.266;
      this.rig.arms.rotation.x = -1.52 * fall;
      this.rig.head.rotation.x = 0;
      this.mesh.visible = this.deathTime < CORPSE_LIFETIME;
      if (!this.wave && this.respawnRemaining <= 0) {
        this.position.copy(
          world.safestSpawn([
            player.feet,
            ...bots.filter((b) => b !== this && b.health.alive).map((b) => b.position),
          ]),
        );
        this.health.reset();
        this.mesh.visible = true;
        this.mode = 'patrol';
        this.reaction = 0;
        this.lastSeen = null;
        this.repath = 0;
        this.deathTime = 0;
        this.coverTime =
          this.coverCooldown =
          this.searchRemaining =
          this.flankTime =
          this.blocked =
          this.shotCooldown =
          this.scan =
            0;
        this.reportDelay = this.searchIndex = this.hitFlash = 0;
        this.mesh.rotation.y = Math.atan2(this.position.x, this.position.z);
        this.mesh.rotation.x = 0;
        this.mesh.rotation.z = 0;
        this.rig.arms.rotation.x = 0;
        this.mesh.position.copy(this.position);
      }
      this.mesh.updateMatrixWorld(true);
      return;
    }
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.coverTime -= dt;
    this.coverCooldown -= dt;
    this.flankTime -= dt;
    this.searchRemaining -= dt;
    this.repath -= dt;
    this.scan -= dt;
    this.reportDelay -= dt;
    const feet = player.feet,
      distance = this.position.distanceTo(feet);
    if (this.stunned > 0) {
      this.stunned -= dt;
      this.hasSight = false;
      this.reaction = 0;
      this.rig.head.rotation.x = -0.53;
      this.rig.arms.rotation.x = -0.78;
      return;
    }
    if (this.wave) {
      this.hunt(dt, world, player, bots, distance, shoot);
      return;
    }
    if (this.obscured) this.hasSight = false;
    if (this.scan <= 0) {
      this.scan = 0.085 + 0.007 * this.id;
      this.perceive(world, player, bots, feet, distance);
    }
    const canSee = player.health.alive && this.hasSight;
    if (canSee) {
      this.reaction += dt;
      if (this.reaction >= 0.8 && this.shotCooldown === 0) this.tryFire(world, player, bots, distance, shoot);
    } else this.reaction = 0;
    if (this.repath <= 0) this.plan(world, bots);
    const moved = this.advance(dt, world, feet, bots);
    if (canSee && this.lastSeen) {
      this.turn(Math.atan2(this.position.x - this.lastSeen.x, this.position.z - this.lastSeen.z), dt);
    } else if (!moved && this.lastSeen) this.mesh.rotation.y += dt * 0.98;
    this.kick *= Math.exp(-dt * 15);
    this.walkTime += moved ? dt * (canSee ? 6 : 10) : 0;
    this.rig.arms.rotation.x = THREE.MathUtils.damp(
      this.rig.arms.rotation.x,
      (canSee ? Math.atan2(player.eye.y - this.eye.y, Math.max(2, distance)) : -0.41) + this.kick,
      15,
      dt,
    );
    this.mesh.rotation.z = this.hitFlash * 0.69;
    this.rig.head.rotation.x = 0.5 * this.rig.arms.rotation.x;
    this.rig.arms.position.y = 1.395 + (moved ? Math.sin(this.walkTime * 2) * 0.012 : 0);
    this.legs.forEach(
      (leg, index) => (leg.rotation.x = moved ? Math.sin(this.walkTime + index * Math.PI) * 0.35 : 0),
    );
    this.mesh.position.copy(this.position);
    this.mesh.updateMatrixWorld(true);
  }
  private hunt(
    dt: number,
    world: World,
    player: Player,
    bots: Bot[],
    distance: number,
    strike: (a: THREE.Vector3, b: THREE.Vector3) => void,
  ) {
    const feet = player.feet;
    this.pursuitTime += dt;
    const visible = distance < 11 && !this.obscured && world.segmentClear(this.eye, player.eye);
    this.hasSight = visible;
    const reach = distance < 1.85 && visible && this.shotCooldown === 0;
    this.mode = reach ? 'attack' : 'chase';
    const moved = !reach && this.pursue(dt, world, player, bots, feet, distance, visible);
    if (reach) this.momentum.setScalar(0);
    if (visible) this.turn(Math.atan2(this.position.x - feet.x, this.position.z - feet.z), dt);
    this.reaction = reach ? this.reaction + dt : 0;
    if (this.reaction > 0.35 && this.shotCooldown === 0 && player.health.alive) {
      strike(this.eye, player.eye);
      this.shotCooldown = 1.12 + (this.id % 5) * 0.077;
      this.kick = 1;
    }
    this.kick *= Math.exp(-dt * 7);
    this.walkTime += dt * (moved ? 3 + this.momentum.length() * 2 : 3);
    this.rig.head.rotation.z = 0.21 * Math.sin(this.walkTime * 0.43 + this.id);
    this.rig.head.rotation.x = -0.16;
    this.rig.arms.rotation.x =
      0.1 + Math.sin(this.walkTime) * 0.14 + 0.55 * Math.min(1, this.reaction * 3) - this.kick * 1.35;
    this.mesh.rotation.z =
      0.045 * Math.sin(this.walkTime) +
      this.hitFlash +
      0.025 *
        (this.momentum.x * Math.cos(this.mesh.rotation.y) - this.momentum.z * Math.sin(this.mesh.rotation.y));
    this.legs.forEach((l, i) => (l.rotation.x = moved ? 0.48 * Math.sin(this.walkTime + i * Math.PI) : 0));
    this.mesh.position.copy(this.position);
  }
  private pursue(
    dt: number,
    world: World,
    player: Player,
    bots: Bot[],
    feet: THREE.Vector3,
    d: number,
    visible: boolean,
  ) {
    const pos = this.position,
      phase = this.id * 2.4 + this.wave * 1.71;
    const side = (this.id + this.wave) % 2 ? 1 : -1;
    const style = this.id % 3;
    const pulse = Math.sin(this.pursuitTime * (2.1 + style * 0.48) + phase);
    // If local avoidance pins us against cover, rejoin a clear navigation edge.
    this.progressTime += dt;
    if (this.progressTime > 0.76) {
      if (this.recovery.distanceToSquared(pos) < 0.22 && d > 3) {
        this.path = [];
        this.repath = 0;
        this.blocked = 0.86;
      }
      this.recovery.copy(pos);
      this.progressTime = 0;
    }
    this.blocked = Math.max(0, this.blocked - dt);
    const direct = visible && Math.abs(feet.y - pos.y) < 0.65 && (d < 3 || this.blocked <= 0);
    const dir = feet.clone().sub(pos).setY(0).normalize();
    let speed = Math.min(5.4, 2.65 + this.wave * 0.21 + style * 0.35);
    if (direct) {
      // Runners intercept, flankers cut a wider arc. After a strike peel away to free the lane.
      const lead = (Math.min(0.52, Math.max(0, d - 2) * 0.09) * (style === 0 ? 0.2 : 1)) / Math.max(1, d);
      const arc = side * (style === 1 ? 1.05 : 0.39) * Math.min(1, Math.max(0, d - 2)) + pulse * 0.39;
      const retreat = this.shotCooldown > 0.66 && d < 3.1;
      const lateral = retreat ? side * 0.95 : arc;
      const forward = retreat ? -0.8 : 1;
      dir
        .set(
          dir.x * forward - dir.z * lateral + player.velocity.x * lead,
          0,
          dir.z * forward + dir.x * lateral + player.velocity.z * lead,
        )
        .normalize();
      speed *= retreat ? 0.73 : style === 2 && pulse > 0.38 ? 1.45 : 0.91 + pulse * 0.18;
      this.repath = 0;
      this.path.length = 0;
    } else {
      if (this.repath <= 0) {
        this.repath = 0.47 + (this.id % 6) * 0.051;
        const offset =
          d > 9 && Math.abs(feet.y - pos.y) < 0.65 && this.blocked <= 0 ? side * (style === 1 ? 4.1 : 1.45) : 0;
        const goal = world.nearestNode(feet.clone().add(new THREE.Vector3(-dir.z * offset, 0, dir.x * offset)));
        if (!this.path.length || this.destination !== goal) {
          this.route(world, bots, goal);
          if (!this.path.length && offset) this.route(world, bots, world.nearestNode(feet));
        }
      }
      let waypoint: THREE.Vector3 | undefined;
      while (this.path.length) {
        waypoint = point(world.nodes[this.path[0]]);
        // A grid vertex exactly on a ramp edge is valid for A*, but a capsule approaching
        // from the side needs to enter at the foot, with clearance for its radius.
        for (const r of world.surfaces) {
          if (r.y0 === r.y1 || Math.abs(waypoint.x - r.x) > r.w / 2) continue;
          const t = (waypoint.z - r.z0) / (r.z1 - r.z0);
          if (t < 0 || t > 1 || Math.abs(waypoint.y - r.y0 - (r.y1 - r.y0) * t) > 0.1) continue;
          waypoint.x = r.x + THREE.MathUtils.clamp(waypoint.x - r.x, 0.69 - r.w / 2, r.w / 2 - 0.69);
        }
        if (waypoint.distanceToSquared(pos) > 0.16) break;
        this.path.shift();
        waypoint = undefined;
      }
      if (waypoint) dir.copy(waypoint).sub(pos).setY(0).normalize();
      else this.repath = Math.min(this.repath, 0.13);
    }
    const neighbors = bots.filter((b) => b !== this && b.health.alive && pos.distanceToSquared(b.position) < 2.25);
    for (const b of neighbors) {
      const away = pos.clone().sub(b.position).setY(0);
      const gap = away.length();
      if (gap < 0.001) continue;
      away.divideScalar(gap);
      const push = Math.max(0, 1.24 - gap);
      const yieldSide = away.dot(dir) < -0.5 ? side * push * 1.55 : 0;
      dir.x += away.x * push * 1.6 - away.z * yieldSide;
      dir.z += away.z * push * 1.6 + away.x * yieldSide;
    }
    this.momentum.lerp(dir.normalize().multiplyScalar(speed), 1 - Math.exp(-dt * 13));
    const delta = this.momentum.clone().multiplyScalar(dt),
      next = pos.clone();
    // Slide along cover or sidestep a blocked teammate without crossing the collision hull.
    for (const angle of [0, 0.68, -0.68, 1.34, -1.34, 1.94, -1.94]) {
      const c = Math.cos(angle),
        s = Math.sin(angle) * side;
      next.set(pos.x + c * delta.x - s * delta.z, pos.y, pos.z + s * delta.x + c * delta.z);
      next.y = world.groundHeight(next.x, next.z, pos.y) + 0.025;
      if (Math.abs(next.y - pos.y) > 0.12 || next.distanceToSquared(feet) < 0.88) continue;
      if (
        neighbors.some(
          (b) => next.distanceToSquared(b.position) < Math.min(0.48, pos.distanceToSquared(b.position)),
        )
      )
        continue;
      if (!world.clearAt(next)) continue;
      if (!visible) this.turn(Math.atan2(pos.x - next.x, pos.z - next.z), dt);
      pos.copy(next);
      return true;
    }
    return false;
  }
  private turn(yaw: number, dt: number) {
    const delta = yaw - this.mesh.rotation.y;
    this.mesh.rotation.y += THREE.MathUtils.clamp(
      Math.atan2(Math.sin(delta), Math.cos(delta)),
      -dt * 6.2,
      dt * 6.2,
    );
  }
  hear(origin: THREE.Vector3, world: World, radius = 38) {
    if (!this.health.alive || this.hasSight || this.searchRemaining > 5.7) return;
    const d = this.position.distanceTo(origin);
    if (d > radius) return;
    const clear = world.segmentClear(this.eye, origin.clone().add(new THREE.Vector3(0, 1.4, 0)));
    if (!clear && d > radius * 0.68) return;
    // Sound gives a location to investigate, never permission to shoot.
    const approximate = origin.clone();
    approximate.x += Math.sin(this.id * 5 + origin.z) * 1.6;
    approximate.z += Math.cos(this.id * 3 + origin.x) * 1.6;
    this.remember(point(world.nodes[world.nearestNode(approximate)]), 5.9);
  }
  private remember(location: THREE.Vector3, life: number) {
    const fresh = !this.lastSeen || this.lastSeen.distanceToSquared(location) > 9;
    this.lastSeen = location.clone();
    this.searchRemaining = life;
    if (fresh) {
      this.repath = 0;
      this.searchIndex = 0;
    }
  }
  private perceive(world: World, player: Player, bots: Bot[], feet: THREE.Vector3, distance: number) {
    const prev = this.hasSight;
    const delta = feet.clone().sub(this.position);
    const facing = -(Math.sin(this.mesh.rotation.y) * delta.x + Math.cos(this.mesh.rotation.y) * delta.z);
    const range = this.role === 'marksman' ? 58 : 39;
    this.hasSight =
      player.health.alive &&
      !this.obscured &&
      distance <= range &&
      (distance < 6 || this.hitFlash > 0 || facing > Math.hypot(delta.x, delta.z) * (prev ? -0.14 : 0.28)) &&
      world.segmentClear(this.eye, player.eye);
    if (this.hasSight) {
      if (!prev) {
        this.repath = 0;
        this.reportDelay = 0.34;
      }
      this.remember(feet, 8);
      this.lastVelocity.copy(player.velocity);
      return;
    }
    if (prev && this.coverTime <= 0 && this.flankTime <= 0) this.repath = 0;
    if (player.health.alive && player.sprinting && distance < 13) this.hear(feet, world, 13);
    if (this.searchRemaining < 5.7) {
      const mate = bots.find(
        (b) =>
          b !== this &&
          b.hasSight &&
          b.reportDelay <= 0 &&
          b.lastSeen &&
          b.position.distanceToSquared(this.position) < 26 * 26,
      );
      if (mate?.lastSeen) this.remember(mate.lastSeen, 6.1);
    }
    if (this.searchRemaining <= 0 && this.lastSeen) {
      this.lastSeen = null;
      this.repath = 0;
      this.destination = undefined;
      this.path = [];
    }
  }
  private tryFire(
    world: World,
    player: Player,
    bots: Bot[],
    distance: number,
    shoot: (origin: THREE.Vector3, target: THREE.Vector3) => void,
  ) {
    const origin = this.eye;
    if (!world.segmentClear(origin, player.eye)) return;
    const aim = player.feet.add(new THREE.Vector3(0, player.crouched ? 0.65 : 1.15, 0));
    if (!world.segmentClear(origin, aim)) aim.copy(player.eye);
    const lead = Math.min(0.075, distance * 0.002);
    aim.x += this.lastVelocity.x * lead;
    aim.z += this.lastVelocity.z * lead;
    const scale = (this.role === 'marksman' ? 0.76 : 1) * (this.hitFlash > 0 ? 1.65 : 1);
    aim.x += (Math.random() - 0.5) * (0.64 + distance * 0.048) * scale;
    aim.z += (Math.random() - 0.5) * (0.64 + distance * 0.048) * scale;
    aim.y += (Math.random() - 0.5) * (0.48 + distance * 0.032) * scale;
    const line = new THREE.Ray(origin, aim.clone().sub(origin).normalize());
    if (
      !world.segmentClear(origin, aim) ||
      bots.some(
        (b) =>
          b !== this && b.health.alive && b.position.distanceTo(this.position) < distance && b.intersectsRay(line),
      )
    ) {
      this.shotCooldown = 0.13;
      return;
    }
    this.shotCooldown = 1 + Math.random() * 0.35;
    this.kick = 0.13;
    shoot(origin, aim);
  }
  private plan(world: World, bots: Bot[]) {
    this.repath = 0.67 + this.id * 0.046;
    const start = world.nearestNode(this.position);
    const contact = this.lastSeen;
    let goal: number | undefined;
    if (contact && this.coverTime > 0) {
      if (this.mode === 'cover' && this.destination !== undefined) return;
      goal = findPosition(world, this, bots, contact, 'cover');
      if (goal !== undefined) this.mode = 'cover';
      else this.coverTime = 0;
    }
    if (contact && goal === undefined) {
      const range = this.position.distanceTo(contact);
      const support = bots.some(
        (b) => b !== this && b.hasSight && b.position.distanceToSquared(this.position) < 26 * 26,
      );
      if (this.flankTime > 0 && this.path.length) return;
      if (this.role === 'scout' && support && range < 32 && this.flankTime <= -2) {
        goal = findPosition(world, this, bots, contact, 'flank');
        if (goal !== undefined) {
          this.mode = 'flank';
          this.flankTime = 3.4;
        }
      }
      if (goal === undefined && this.hasSight) {
        if (this.role === 'marksman' && this.position.y > 2.8 && range > 8) {
          this.mode = 'overwatch';
          goal = start;
        } else if (range > (this.role === 'marksman' ? 32 : 19)) {
          this.mode = 'chase';
          goal = world.nearestNode(contact);
        } else {
          this.mode = 'attack';
          goal = findPosition(world, this, bots, contact, 'attack') ?? start;
        }
      }
      if (goal === undefined) {
        this.mode = 'search';
        const target = world.nearestNode(contact);
        if (range > 2.8 && this.searchIndex === 0) goal = target;
        else {
          const options = world.nodes[target].neighbors;
          goal = options[(this.id + this.searchIndex++) % options.length] ?? target;
        }
      }
    }
    if (goal === undefined) {
      this.mode = 'patrol';
      if (this.path.length > 0) return;
      goal = patrolGoal(world, this, this.patrolIndex++);
    }
    if (this.destination === goal && this.path.length) return;
    this.route(world, bots, goal);
  }
  private route(world: World, bots: Bot[], goal: number) {
    const occupied = new Set(
      bots.filter((b) => b !== this && b.health.alive).map((b) => world.nearestNode(b.position)),
    );
    const start = world.nearestNode(this.position);
    const path = findPath(world.nodes, start, goal, occupied);
    this.destination = goal;
    if (path.length && point(world.nodes[start]).distanceTo(this.position) < 0.22) path.shift();
    this.path = path;
    if (this.mode === 'cover') this.coverTime = Math.max(this.coverTime, path.length * 0.49 + 0.75);
  }
  private advance(dt: number, world: World, feet: THREE.Vector3, bots: Bot[]) {
    if (!this.path.length) return false;
    const node = world.nodes[this.path[0]];
    const target = node;
    const delta = new THREE.Vector3(target.x - this.position.x, 0, target.z - this.position.z);
    const span = delta.length();
    if (span < 0.03) {
      this.path.shift();
      return false;
    }
    const speed =
      this.mode === 'attack' ? 1.95 : this.mode === 'patrol' ? 2.52 : this.mode === 'cover' ? 4.3 : 3.62;
    const next = this.position.clone().addScaledVector(delta, Math.min(1, (speed * dt) / span));
    next.y = world.groundHeight(next.x, next.z, this.position.y) + 0.025;
    const occupied = bots.some(
      (b) =>
        b !== this &&
        b.health.alive &&
        b.position.distanceToSquared(next) < 0.46 &&
        b.position.distanceToSquared(next) < b.position.distanceToSquared(this.position),
    );
    if (
      !occupied &&
      next.distanceToSquared(feet) > 0.85 &&
      Math.abs(next.y - this.position.y) < 0.12 &&
      world.clearAt(next)
    ) {
      this.position.copy(next);
      this.blocked = 0;
      if (!this.hasSight) this.turn(Math.atan2(-delta.x, -delta.z), dt);
      return true;
    }
    this.blocked += dt;
    if (this.blocked > 0.24 + this.id * 0.026) {
      this.blocked = 0;
      this.path = [];
      this.destination = undefined;
      this.coverTime = this.flankTime = 0;
      this.repath = 0;
      const local = world.nodes[world.nearestNode(this.position)];
      const yieldTo = local.neighbors.find(
        (i) =>
          i !== node?.id &&
          bots.every((b) => b === this || point(world.nodes[i]).distanceToSquared(b.position) > 1.6),
      );
      if (yieldTo !== undefined) {
        this.path = [local.id, yieldTo];
        this.repath = 0.92;
      }
    }
    return false;
  }
  intersectsRay(ray: THREE.Ray) {
    const body = capsuleAt(this.position);
    const pointOnRay = new THREE.Vector3(),
      pointOnSegment = new THREE.Vector3();
    return ray.distanceSqToSegment(body.start, body.end, pointOnRay, pointOnSegment) <= body.radius ** 2;
  }
}
