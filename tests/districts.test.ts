import { beforeAll, it, describe, expect, vi } from 'vitest';
import { Scene, Vector3 as V } from 'three';
import { World } from '../src/world';
import { Player } from '../src/player';
import type { Input } from '../src/input';
import { findPath } from '../src/navigation';
import { deployment } from '../src/tactics';
import { Bot } from '../src/bots';
let world: World;
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) });
  world = new World(new Scene());
  vi.unstubAllGlobals();
});
function walk(p: Player, code: string, seconds: number) {
  const input = { keys: new Set([code]), yaw: 0, consume: () => false } as unknown as Input;
  for (let i = 0; i < seconds * 120; i++) p.update(1 / 120, input, world, false);
}
function at(x: number, z: number, y = 0) {
  const p = new Player();
  p.teleport(new V(x, y + 0.04, z));
  return p;
}
describe('多层街区', () => {
  it('所有重生点可站立且与中央场地互通', () => {
    for (const spawn of world.spawns) {
      expect(world.clearAt(spawn), spawn.toArray().join()).toBe(true);
      const node = world.nearestNode(spawn);
      expect(Math.abs(world.nodes[node].y - spawn.y)).toBeLessThan(0.05);
      expect(
        findPath(world.nodes, world.nearestNode(world.spawns[0]), node).length,
        spawn.toArray().join()
      ).toBeGreaterThan(0);
    }
  });
  it('同一坐标下的高层与地面分离，导航必须绕行斜坡', () => {
    for (const [x, z, h] of [
      [1, -39, 6],
      [-39, 1, 4],
      [39, 19, 8],
    ]) {
      const a = world.nearestNode(new V(x, 0, z)),
        b = world.nearestNode(new V(x, h, z));
      expect(world.nodes[a].y).toBe(0);
      expect(world.nodes[b].y).toBe(h);
      const path = findPath(world.nodes, a, b);
      expect(path.length).toBeGreaterThan(14);
      expect(path.some((i) => world.nodes[i].y > 0 && world.nodes[i].y < h)).toBe(true);
      expect(world.segmentClear(new V(x, 1, z), new V(x, h + 1, z))).toBe(false);
    }
  });
  it('西市街巷和屋顶可交叉通行', () => {
    const street = at(-38.5, 7);
    walk(street, 'KeyW', 2.9);
    expect(street.feet.z).toBeLessThan(-6);
    expect(street.feet.y).toBeCloseTo(0, 2);
    const roof = at(-45, 19);
    walk(roof, 'KeyW', 4.05);
    expect(roof.feet.y).toBeCloseTo(4, 1);
    walk(roof, 'KeyD', 2.5);
    expect(roof.feet.x).toBeGreaterThan(-34);
    expect(roof.feet.y).toBeCloseTo(4, 1);
  });
  it('北侧双坡、桥面横穿与桥下街道', () => {
    const p = at(-17, -16);
    walk(p, 'KeyW', 4.95);
    expect(p.feet.y).toBeCloseTo(6, 1);
    walk(p, 'KeyD', 6.85);
    expect(p.feet.x).toBeGreaterThan(16);
    expect(p.feet.y).toBeCloseTo(6, 1);
    walk(p, 'KeyS', 5.2);
    expect(p.feet.y).toBeCloseTo(0, 1);
    const under = at(1, -32);
    walk(under, 'KeyW', 2.85);
    expect(under.feet.z).toBeLessThan(-45);
    expect(under.feet.y).toBeCloseTo(0, 2);
  });
  it('东塔两条登顶路线与无护栏侧落差', () => {
    const p = at(31, 15);
    walk(p, 'KeyW', 3.5);
    expect(p.feet.y).toBeCloseTo(4, 1);
    walk(p, 'KeyD', 1.2);
    walk(p, 'KeyS', 4.65);
    expect(p.feet.y).toBeCloseTo(8, 1);
    walk(p, 'KeyA', 1.65);
    expect(p.feet.x).toBeLessThan(31);
    expect(p.feet.y).toBeCloseTo(0, 1);
    const east = at(47, -11);
    walk(east, 'KeyS', 6);
    expect(east.feet.y).toBeCloseTo(8, 1);
  });
  it('四间穿街店铺能横穿、柜台挡弹且人机可从正门走到后巷', () => {
    for (const [x, z] of [
      [-32, -32],
      [-45, -16],
      [-32, 16],
      [-45, 32],
    ]) {
      const p = at(x - 6, z);
      walk(p, 'KeyD', 2.55);
      expect(p.feet.x).toBeGreaterThan(x + 5.4);
      expect(world.segmentClear(new V(x - 6, 1.5, z), new V(x + 6, 1.5, z))).toBe(true);
      expect(world.segmentClear(new V(x - 6, 1, z + 2), new V(x + 6, 1, z + 2))).toBe(false);
      const a = world.nearestNode(new V(x - 6, 0, z)),
        b = world.nearestNode(new V(x + 6, 0, z));
      const path = findPath(world.nodes, a, b);
      expect(path.some((id) => Math.abs(world.nodes[id].x - x) < 2 && Math.abs(world.nodes[id].z - z) < 2)).toBe(true);
    }
  });
  it('南港可从原来围墙内进入，并在卡车后隐蔽', () => {
    const p = at(1, 25);
    walk(p, 'KeyS', 1.85);
    expect(p.feet.z).toBeGreaterThan(33);
    expect(world.segmentClear(new V(10, 1.6, 39), new V(19, 1.6, 39))).toBe(false);
  });
});

function botAt(id: number, x: number, z: number, y = 0, role: Bot['role'] = 'guard') {
  const b = new Bot(id, new Scene(), new V(x, y + 0.025, z), role);
  b.mesh.rotation.y = 0;
  return b;
}
function tick(team: Bot[], p: Player, seconds: number) {
  const shots = vi.fn();
  for (let i = 0; i < seconds * 120; i++) for (const b of team) b.update(1 / 120, world, p, team, shots);
  return shots.mock.calls.length;
}
describe('感知、战术决策和多层移动', () => {
  it('视锥外没有透视，身后的枪声会触发调查而非直接开火', () => {
    const b = botAt(0, 1, 9),
      p = at(1, 24);
    tick([b], p, 0.02);
    expect(b.hasSight).toBe(false);
    expect(b.lastSeen).toBeNull();
    b.hear(p.feet, world);
    expect(tick([b], p, 0.07)).toBe(0);
    expect(b.mode).toBe('search');
    expect(b.path.length).toBeGreaterThan(0);
    expect(b.lastSeen!.distanceTo(p.feet)).toBeLessThan(4);
  });
  it('遮挡与远距离限制听觉，失去目标后只搜寻旧位置', () => {
    const b = botAt(0, 0, 20),
      p = at(0, 9);
    b.hear(new V(-45, 4, -1), world);
    expect(b.lastSeen).toBeNull();
    tick([b], p, 0.15);
    expect(b.hasSight).toBe(true);
    const last = b.lastSeen!.clone();
    p.teleport(new V(-17, 0.03, -11));
    expect(tick([b], p, 1.5)).toBe(0);
    expect(b.hasSight).toBe(false);
    expect(b.mode).toBe('search');
    expect(b.lastSeen!.equals(last)).toBe(true);
    p.teleport(new V(47, 0.03, -49));
    tick([b], p, 7);
    expect(b.lastSeen).toBeNull();
    expect(b.mode).toBe('patrol');
  });
  it('近处队友收到通报，远处队友收不到，墙后无法攻击', () => {
    const spotter = botAt(0, 0, 20),
      indoor = botAt(2, 16, 9),
      remote = botAt(3, -45, -25),
      p = at(0, 9);
    expect(tick([spotter, indoor, remote], p, 0.68)).toBe(0);
    expect(spotter.hasSight).toBe(true);
    expect(indoor.hasSight).toBe(false);
    expect(indoor.lastSeen?.distanceTo(p.feet)).toBeLessThan(0.1);
    expect(indoor.mode).toBe('search');
    expect(remote.lastSeen).toBeNull();
  });
  it('受伤后转移到阻挡视线的掩体', () => {
    const b = botAt(0, 1, 19),
      p = at(1, 4);
    tick([b], p, 0.25);
    b.hit(40);
    tick([b], p, 0.025);
    expect(b.mode).toBe('cover');
    expect(b.path.length).toBeGreaterThan(0);
    const n = world.nodes[b.destination!];
    expect(world.segmentClear(new V(n.x, n.y + 1.56, n.z), p.eye)).toBe(false);
    tick([b], p, 3.35);
    expect(b.hasSight).toBe(false);
  });
  it('侦察兵在友军视野支持下侧移包抄', () => {
    const scout = botAt(1, 1, 21, 0, 'scout'),
      guard = botAt(0, -1, 21),
      p = at(0, 7);
    tick([guard, scout], p, 3.4);
    expect(scout.mode).toBe('flank');
    expect(scout.destination).not.toBe(guard.destination);
    expect(Math.abs(world.nodes[scout.destination!].x)).toBeGreaterThan(4);
  });
  it('射手在高台保持射界，并在同伴进入弹道时停火', () => {
    const b = botAt(0, 5, -19, 3, 'marksman'),
      p = at(5, -2);
    b.mesh.rotation.y = Math.PI;
    expect(tick([b], p, 1.5)).toBeGreaterThan(0);
    expect(b.mode).toBe('overwatch');
    expect(b.position.y).toBeGreaterThan(3);
    const ally = botAt(2, b.position.x, b.position.z + 1, 3);
    b.shotCooldown = 0;
    const shots = vi.fn();
    for (let j = 0; j < 32; j++) b.update(1 / 120, world, p, [b, ally], shots);
    expect(shots).not.toHaveBeenCalled();
  });
  it('巡逻沿实际坡道抵达北桥，不会从桥下瞬移到桥上', () => {
    const b = botAt(1, -17, -16, 0, 'marksman'),
      p = at(51, 51);
    let peak = 0,
      step = 0;
    for (let i = 0; i < 15 * 60; i++) {
      const before = b.position.y;
      b.update(1 / 60, world, p, [b], () => {});
      step = Math.max(step, Math.abs(b.position.y - before));
      peak = Math.max(peak, b.position.y);
    }
    expect(step).toBeLessThan(0.05);
    expect(peak).toBeGreaterThan(6);
  });
});
it('完整八人部署跨区巡逻，沿途不穿墙、不瞬移、不在出生点卡住', () => {
  const team = deployment.map(({ spawn, role }, id) => new Bot(id, new Scene(), world.spawns[spawn], role));
  const p = at(0, 24);
  p.health.damage(100);
  const travel = team.map(() => 0),
    maxStep = team.map(() => 0),
    stuck = team.map(() => 0),
    stop = team.map(() => 0);
  const shots = vi.fn();
  for (let frame = 0; frame < 1800; frame++) {
    for (const b of team) {
      const before = b.position.clone();
      b.update(1 / 60, world, p, team, shots);
      const d = before.distanceTo(b.position);
      travel[b.id] += d;
      maxStep[b.id] = Math.max(maxStep[b.id], d);
      stop[b.id] = d < 0.0001 ? stop[b.id] + 1 : 0;
      stuck[b.id] = Math.max(stuck[b.id], stop[b.id]);
      if (frame % 60 === 0) expect(world.clearAt(b.position)).toBe(true);
    }
  }

  expect(shots).not.toHaveBeenCalled();
  expect(Math.max(...maxStep)).toBeLessThan(0.06);
  expect(Math.min(...travel)).toBeGreaterThan(40);
  expect(Math.max(...stuck)).toBeLessThan(300);
});
