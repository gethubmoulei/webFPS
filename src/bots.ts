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
  private searchIndex = 0;
  private lastVelocity = new THREE.Vector3();
  walkTime = 0;
  hitFlash = 0;
  constructor(
    readonly id: number,
    scene: THREE.Scene,
    spawn: THREE.Vector3,
    readonly role: Role = 'guard'
  ) {
    this.rig = sentry(role);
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
    shoot: (origin: THREE.Vector3, target: THREE.Vector3) => void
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
      if (this.respawnRemaining <= 0) {
        this.position.copy(
          world.safestSpawn([player.feet, ...bots.filter((b) => b !== this && b.health.alive).map((b) => b.position)])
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
      dt
    );
    this.mesh.rotation.z = this.hitFlash * 0.69;
    this.rig.head.rotation.x = 0.5 * this.rig.arms.rotation.x;
    this.rig.arms.position.y = 1.395 + (moved ? Math.sin(this.walkTime * 2) * 0.012 : 0);
    this.legs.forEach((leg, index) => (leg.rotation.x = moved ? Math.sin(this.walkTime + index * Math.PI) * 0.35 : 0));
    this.mesh.position.copy(this.position);
    this.mesh.updateMatrixWorld(true);
  }
  private turn(yaw: number, dt: number) {
    const delta = yaw - this.mesh.rotation.y;
    this.mesh.rotation.y += THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -dt * 6.2, dt * 6.2);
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
          b.position.distanceToSquared(this.position) < 26 * 26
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
    shoot: (origin: THREE.Vector3, target: THREE.Vector3) => void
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
        (b) => b !== this && b.health.alive && b.position.distanceTo(this.position) < distance && b.intersectsRay(line)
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
        (b) => b !== this && b.hasSight && b.position.distanceToSquared(this.position) < 26 * 26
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
      bots.filter((b) => b !== this && b.health.alive).map((b) => world.nearestNode(b.position))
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
    const delta = new THREE.Vector3(node.x - this.position.x, 0, node.z - this.position.z);
    const span = delta.length();
    if (span < 0.03) {
      this.path.shift();
      return false;
    }
    const speed = this.mode === 'attack' ? 1.95 : this.mode === 'patrol' ? 2.52 : this.mode === 'cover' ? 4.3 : 3.62;
    const next = this.position.clone().addScaledVector(delta, Math.min(1, (speed * dt) / span));
    next.y = world.groundHeight(next.x, next.z, this.position.y) + 0.025;
    const occupied = bots.some(
      (b) =>
        b !== this &&
        b.health.alive &&
        b.position.distanceToSquared(next) < 0.46 &&
        b.position.distanceToSquared(next) < b.position.distanceToSquared(this.position)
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
          i !== node.id && bots.every((b) => b === this || point(world.nodes[i]).distanceToSquared(b.position) > 1.6)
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
