import { describe, it, expect, vi } from 'vitest';
import { Scene, Vector3, PerspectiveCamera, Group } from 'three';
import { Arsenal, damageFalloff, resolveShotDamage } from '../src/combat';
import { WEAPONS, FIXED_STEP } from '../src/config';
import { blastDamage, exposure, Ordnance } from '../src/ordnance';
import { World } from '../src/world';
import { Player } from '../src/player';
import { Bot } from '../src/bots';

describe('轻机枪', () => {
  it('持续射击逐步扩大散布，停火恢复，弹箱耗尽后自动换弹', () => {
    const a = new Arsenal();
    a.switchTo('lmg');
    a.update(1);
    for (let i = 0; i < 80; i++) {
      expect(a.fire()).toBe(true);
      if (i < 79) for (let j = 0; j < 12; j++) a.update(FIXED_STEP);
    }
    expect(a.heat).toBeGreaterThan(0.9);
    expect(a.reloading).toBe(true);
    expect(a.ammo.lmg).toBe(0);
    a.update(3.8);
    expect(a.fire()).toBe(false);
    a.update(0.06);
    expect(a.heat).toBe(0);
    expect(a.ammo.lmg).toBe(80);
  });
  it('近距离命中部位倍率与远距伤害下限', () => {
    const w = WEAPONS.lmg;
    expect(resolveShotDamage(w, 27, 'head').damage).toBe(50);
    expect(resolveShotDamage(w, 27, 'chest').damage).toBe(35);
    expect(resolveShotDamage(w, 27, 'limb').damage).toBe(23);
    expect(resolveShotDamage(w, 120).damage).toBe(19);
    for (let d = 27; d < 78; d++) expect(damageFalloff(w, d + 1)).toBeLessThan(damageFalloff(w, d));
  });
});
describe('战术装备', () => {
  it('烟幕阻断穿越烟团的视线，消散后清理，投掷受冷却与库存限制', () => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop() {} }),
          fillRect() {},
        }),
      }),
    });
    const scene = new Scene(),
      gear = new Ordnance(scene);
    vi.unstubAllGlobals();
    const camera = new PerspectiveCamera(),
      center = new Vector3();
    const world = { solids: new Group() } as World;
    const tick = (frames: number) => {
      for (let i = 0; i < frames; i++)
        gear.update(
          FIXED_STEP,
          world,
          (_, p) => center.copy(p),
          () => {},
        );
    };
    expect(gear.launch('smoke', camera)).toBe(true);
    expect(gear.launch('frag', camera)).toBe(false);
    tick(49);
    expect(scene.children).toHaveLength(0);
    camera.rotation.y = Math.PI / 2;
    tick(5);
    expect(scene.children).toHaveLength(1);
    tick(246);
    expect(center.x).toBeLessThan(-20);
    expect(gear.launch('smoke', camera)).toBe(false);
    expect(gear.blocked(camera.position, center)).toBe(true);
    expect(gear.blocked(camera.position, new Vector3(0, 0, 5))).toBe(false);
    tick(1200);
    expect(gear.blocked(camera.position, center)).toBe(false);
    expect(scene.children).toHaveLength(0);
    gear.restock();
    expect(gear.launch('smoke', camera)).toBe(true);
    gear.clear();
    expect(scene.children).toHaveLength(0);
  });
  it('破片近距离致命，边缘递减，八米以外无伤害', () => {
    expect(blastDamage(2)).toBeGreaterThan(100);
    expect(blastDamage(6)).toBeLessThan(60);
    expect(blastDamage(8)).toBe(0);
    expect(blastDamage(80)).toBe(0);
  });
  it('背对闪光可以减轻影响', () => {
    expect(exposure(2, -1)).toBeLessThan(exposure(2, 1) * 0.25);
    expect(exposure(16, 1)).toBe(0);
  });
});
describe('感染生存', () => {
  it('满编队伍能从同一方向分流包围，不在前排背后停住', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) });
    const scene = new Scene(),
      world = new World(scene),
      player = new Player();
    vi.unstubAllGlobals();
    const feet = player.feet;
    const nodes = world.nodes
      .filter((n) => n.y < 0.2 && n.z > feet.z + 5 && n.neighbors.length >= 3)
      .sort((a, b) => Math.hypot(a.x, a.z - 34) - Math.hypot(b.x, b.z - 34));
    const bots = nodes
      .slice(0, 18)
      .map((n, i) => new Bot(i, scene, new Vector3(n.x, n.y + 0.025, n.z), 'guard', 8));
    const attackers = new Set<number>();
    const travel = bots.map(() => 0);
    const prev = new Vector3();
    for (let frame = 0; frame < 1200; frame++)
      for (const b of bots) {
        prev.copy(b.position);
        b.update(FIXED_STEP, world, player, bots, () => attackers.add(b.id));
        if (frame >= 840) travel[b.id] += prev.distanceTo(b.position);
      }
    const sectors = new Set(
      bots.map((b) => Math.floor((Math.atan2(b.position.x - feet.x, b.position.z - feet.z) * 4) / Math.PI)),
    );
    expect(bots).toHaveLength(18);
    expect(attackers.size).toBeGreaterThanOrEqual(9);
    expect(sectors.size).toBeGreaterThanOrEqual(6);
    expect(travel.filter((d) => d < 0.45)).toHaveLength(0);
    for (const b of bots) expect(world.clearAt(b.position)).toBe(true);
  }, 15000);
  it('追击高台时沿坡道跨层，不会在高台下持续顶墙', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) });
    const scene = new Scene(),
      world = new World(scene),
      player = new Player();
    vi.unstubAllGlobals();
    player.teleport(world.spawns[5]);
    const bots = [1, 2, 14].map((spawn, id) => new Bot(id, scene, world.spawns[spawn], 'guard', 5));
    const reached = new Set<number>();
    for (let frame = 0; frame < 2400; frame++)
      for (const bot of bots) {
        const y = bot.position.y;
        bot.update(FIXED_STEP, world, player, bots, () => reached.add(bot.id));
        if (Math.abs(bot.position.y - y) > 0.12) throw Error('跨层跳跃');
      }
    expect(reached.size).toBe(3);
  });
  it('感染者近战需要前摇，烟雾和眩晕中止攻击，死亡后不能自行重生', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) });
    const scene = new Scene(),
      world = new World(scene),
      player = new Player();
    vi.unstubAllGlobals();
    const bot = new Bot(0, scene, player.feet.add(new Vector3(0, 0, -1.3)), 'guard', 1);
    let hits = 0;
    const tick = (frames: number) => {
      for (let i = 0; i < frames; i++) bot.update(FIXED_STEP, world, player, [bot], () => hits++);
    };
    bot.obscured = true;
    tick(120);
    bot.obscured = false;
    bot.stunned = 1;
    tick(120);
    tick(30);
    expect(hits).toBe(0);
    tick(20);
    expect(hits).toBe(1);
    bot.hit(1000);
    tick(600);
    expect(bot.mesh.visible).toBe(false);
    expect(bot.health.alive).toBe(false);
  });
});
