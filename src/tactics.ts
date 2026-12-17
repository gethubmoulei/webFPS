import { Vector3 as V } from 'three';
import type { World } from './world';
import type { NavNode } from './navigation';
import type { Bot } from './bots';
import type { BotMode } from './config';

export type Role = 'guard' | 'scout' | 'marksman';
export const deployment = [
  { spawn: 7, role: 'scout' },
  { spawn: 10, role: 'guard' },
  { spawn: 14, role: 'guard' },
  { spawn: 5, role: 'marksman' },
  { spawn: 6, role: 'guard' },
  { spawn: 8, role: 'marksman' },
  { spawn: 9, role: 'marksman' },
  { spawn: 11, role: 'scout' },
] as const;
export const point = (n: NavNode) => new V(n.x, n.y, n.z);

// Only consider positions reachable within a short move on the same navigation graph.
// A roof opposite the street may be nearby in 3D but 60 m away by foot.
function nearby(nodes: NavNode[], start: number, steps: number) {
  const queue = [start],
    cost = new Map([[start, 0]]);
  for (let i = 0; i < queue.length; i++) {
    const n = nodes[queue[i]],
      d = cost.get(n.id)!;
    if (d >= steps) continue;
    for (const id of n.neighbors)
      if (!cost.has(id)) {
        queue.push(id);
        cost.set(id, d + 1);
      }
  }
  return cost;
}
export function findPosition(world: World, bot: Bot, bots: Bot[], contact: V, intent: BotMode) {
  const start = world.nearestNode(bot.position);
  const eye = contact.clone().add(new V(0, 1.68, 0));
  const origin = bot.position.clone().sub(contact).setY(0);
  const range = origin.length();
  origin.normalize();
  const right = new V(-origin.z, 0, origin.x).multiplyScalar(bot.id % 2 ? 1 : -1);
  const mates = bots.filter((b) => b !== bot && b.health.alive);
  const lanes = mates.map((m) => m.position.clone().sub(contact).setY(0).normalize());
  const desired = bot.role === 'marksman' ? 28 : bot.role === 'scout' ? 11 : 16;
  const hiding = intent === 'cover',
    flank = intent === 'flank';
  const cells = nearby(world.nodes, start, flank ? 9 : hiding ? 6 : 4);
  let best = -Infinity,
    choice: number | undefined;
  for (const [id, steps] of cells) {
    const p = point(world.nodes[id]);
    if (mates.some((m) => m.position.distanceToSquared(p) < 3 || m.destination === id)) continue;
    const delta = p.clone().sub(contact).setY(0);
    const distance = delta.length();
    if (distance < 4) continue;
    const lateral = delta.dot(right);
    if (flank && Math.abs(lateral) < 4) continue;
    const standing = p.clone().add(new V(0, 1.625, 0));
    const visible = world.segmentClear(standing, eye);
    let value = -steps * 0.62;
    if (hiding) {
      if (visible || steps === 0) continue;
      const peek = world.nodes[id].neighbors.some((k) =>
        world.segmentClear(point(world.nodes[k]).add(new V(0, 1.5, 0)), eye)
      );
      value += (peek ? 4 : 0) + Math.min(4, distance - range);
    } else {
      if (!visible && !flank) continue;
      const protectedLegs = !world.segmentClear(p.clone().add(new V(0, 0.67, 0)), eye);
      value += (visible ? 5 : 0) + (protectedLegs ? 3 : 0) - Math.abs(distance - desired) * 0.35;
      value += Math.max(-3, p.y - bot.position.y) * (bot.role === 'marksman' ? 2 : 0.65);
      if (flank) {
        const alignment = Math.max(0, ...lanes.map((l) => l.dot(delta.clone().normalize())));
        value += Math.min(10, Math.abs(lateral)) * 0.95 + Math.sign(lateral) * 1.2 - alignment * 9;
      } else {
        value += Math.min(3, Math.abs(lateral)) * 0.87;
        if (id === start && bot.role !== 'marksman') value -= 1.7;
      }
    }
    if (value > best) {
      best = value;
      choice = id;
    }
  }
  return choice;
}
export function patrolGoal(world: World, bot: Bot, index: number) {
  // Marksmen cycle between actual accessible roofs. Other patrols cross a sector boundary.
  const route = bot.role === 'marksman' ? [5, 8, 6, 9] : [0, 4, 11, 12, 3, 7, 1, 13, 2, 10, 5, 14];
  const slot = (index + bot.id * 5) % route.length;
  return world.nearestNode(world.spawns[route[slot]]);
}
