import * as T from 'three';
import { box, materials, type World } from './world';

export const blocks = [
  // facade centre, depth down the street, floors to roof
  [-45, -32, 9],
  [-32, -32, 6.8],
  [-45, -16, 7.4],
  [-45, 0, 4],
  [-32, 0, 4],
  [-32, 16, 8.6],
  [-45, 32, 6.6],
  [-32, 32, 5.7],
  [-45, 46, 8],
];
export const tanks = [
  [33, -40, 8],
  [43, -40, 11],
  [44, -27, 7.5],
  [33, -18, 9],
  [48, 40, 9],
];
export const haulers = [
  [-19, 34],
  [14, 39],
  [31, 31],
  [-8, -29],
];
export const poles = [
  [-25, 18, 10],
  [-26, -22, 12],
  [13, -28, 13],
  [27, -19, 16],
  [27, 25, 15],
  [-12, 27, 10],
];
export const cranes = [
  [-9, 47],
  [27, 41],
];
export const passages = new Set([1, 2, 5, 6]);
export const shops = ['SPICE', 'COFFEE', 'REPAIR', 'ATLAS', 'MARKET', 'OASIS', 'GARAGE', 'BAZAAR', 'HOTEL'];
export const sectors = [
  { x: -38, z: -8, name: '西市街巷' },
  { x: 0, z: -44, name: '北侧连桥' },
  { x: 40, z: 27, name: '东部高塔' },
  { x: 38, z: -33, name: '油罐区' },
  { x: 1, z: 39, name: '南港货场' },
  { x: 0, z: 5, name: '中央靶场' },
];
export function sectorAt(x: number, z: number) {
  if (x < -26) return sectors[0];
  if (z < -30 && x < 26) return sectors[1];
  if (z > 28 && x < 39) return sectors[4];
  if (x > 26) return sectors[z < -12 ? 3 : 2];
  return sectors[5];
}

export function buildDistricts(world: World) {
  const solid = (x: number, z: number, w: number, d: number, h: number, y = 0, mat = materials.wall) =>
    box(world.solids, [w, h, d], [x, y + h / 2, z], mat);
  const cover = (x: number, z: number, w: number, d: number, y = 0, h = 1.13) =>
    solid(x, z, w, d, h, y, materials.trim);
  // West: a 3.5 m lane with alternating cross streets and two routes onto the roofs.
  blocks.forEach(([x, z, h], i) => {
    if (h === 4) world.deck(x, z, 9.5, 12, h);
    else if (passages.has(i)) {
      // Two shop bays flank a cut-through. Offset counters break the line of sight from the street.
      solid(x, z, 9.5, 12, h - 3.42, 3.42);
      for (const side of [-1, 1]) {
        solid(x, z + side * 4.26, 9.5, 3.48, 3.42);
        solid(x + side * 1.96, z + side * 1.96, 2.4, 1.12, 1.21, 0, materials.trim);
      }
    } else solid(x, z, 9.5, 12, h);
    const dir = x === -45 ? 1 : -1;
    const label = world.sign(shops[i], x + dir * 4.96, passages.has(i) ? 3.88 : 3.18, z, 4.8, 0.78);
    label.rotation.y = (dir * Math.PI) / 2;
    if (passages.has(i)) world.sign('PASSAGE', x - dir * 4.83, 3.83, z, 4.95, 0.75).rotation.y = (-dir * Math.PI) / 2;
    if (h > 5) world.sign('0' + (i + 1), x - 2.85, 2.04, z + 6.035, 2, 1.65);
  });
  world.deck(-38.5, 0, 3.5, 4, 4, 0.34);
  world.ramp(-45, 6, 18, 4, 4);
  world.ramp(-32, -6, -18, 4, 4);
  cover(-47.4, -4, 3, 0.7, 4);
  cover(-30, 4, 3, 0.7, 4);
  cover(-43, 2.8, 0.65, 3, 4, 1.65);
  cover(-29, -2, 0.65, 3, 4);
  for (const [x, z] of [
    [-40, -12],
    [-37.4, 10],
    [-40, 28],
    [-37.5, -35],
    [-29, 24],
    [-49, 20],
    [-24, 13],
  ])
    world.crate(x, z, 1.35);
  for (const [x, z] of [
    [-39, -23],
    [-38, 24],
  ])
    solid(x, z, 1.28, 1.12, 1.76, 0, materials.trim);
  // North: elevated firing line and the street directly below.
  for (const side of [-1, 1]) {
    const x = side * 17;
    world.deck(x, -39, 14, 12, 6);
    world.ramp(x, -33, -17, 4, 6);
    cover(x + side * 4, -34, 4, 0.7, 6);
    cover(x - side * 3, -43, 4, 0.8, 6, 1.72);
    cover(x + side * 5.5, -40, 0.75, 5, 6);
    cover(x - side * 4, -34, 3, 0.65, 6);
    world.sign('N  /  06', x - side * 4.7, 3.6, -32.94, 4.7, 1);
    solid(side * 8, -39, 0.65, 4, 5.57, 0, materials.trim);
    cover(side * 5, -37.12, 3, 0.58, 6);
    cover(side * 4, -44, 4, 0.75);
    world.crate(side * 6, -48, 1.8);
    world.crate(side * 12, -25, 1.65);
  }
  world.deck(0, -39, 20, 4.4, 6, 0.43);
  cover(0, -40.82, 4, 0.6, 6);
  // East: switchback via the 4 m landing and a second, long approach to the 8 m roof.
  world.deck(34, -4, 10, 12, 4);
  world.ramp(31, 2, 14, 4, 4);
  world.ramp(37, 14, 2, 4, 8, 4);
  world.deck(46, 20, 10, 12, 8);
  world.deck(38, 20, 6, 12, 8, 0.45);
  world.ramp(47, 14, -10, 4, 8);
  solid(36, 25, 0.7, 0.7, 7.55, 0, materials.trim);
  solid(36, 15, 0.7, 0.7, 7.55, 0, materials.trim);
  cover(30, -5, 0.7, 5, 4);
  cover(37, -7, 3, 0.8, 4, 1.7);
  cover(35.55, 17, 0.6, 3.6, 8);
  cover(38, 25, 4, 0.7, 8);
  cover(45, 22, 1, 4, 8, 1.78);
  cover(43, 14.6, 3, 0.6, 8);
  cover(50, 20, 0.6, 7, 8);
  world.sign('E  /  08', 45, 5, 26.03, 7, 1.7);
  world.sign('04', 34, 2, -10.04, 2, 1.6).rotation.y = Math.PI;
  world.crate(43, 7, 1.8);
  world.crate(29, 19, 1.55);
  for (const [x, z, h] of tanks) {
    const tank = new T.Mesh(new T.CylinderGeometry(3.35, 3.35, h, 28), materials.wall);
    tank.position.set(x, h / 2, z);
    tank.castShadow = tank.receiveShadow = true;
    tank.userData.radius = 3.35;
    const uv = tank.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, (uv.getY(i) * h) / 4);
    world.solids.add(tank);
  }
  for (const [x, z, w, d] of [
    [27, -28, 4, 0.9],
    [40, -17, 5, 1],
    [49, -17, 1, 6],
    [37, -31, 1, 4],
    [40, 34, 5, 1],
  ])
    cover(x, z, w, d);
  world.container(33, -49, 9, 3, 3.5);
  world.container(46, -49, 9, 3, 3.5);
  // South: container lanes, stacked freight, trucks and gantry crane legs.
  for (const [x, z, w, d] of [
    [-31, 45, 3.5, 11],
    [-21, 42, 10, 3.5],
    [-10, 34, 3.5, 10],
    [-4, 44, 3.5, 10],
    [5, 34, 3.5, 10],
    [8, 47, 11, 3.5],
    [20, 31, 11, 3.5],
    [32, 47, 3.5, 10],
    [41, 42, 3.5, 9],
  ]) {
    world.container(x, z, w, 3, d);
    if (z === 42 || x === 5 || z === 31) solid(x, z, w, d, 3, 3, materials.dark);
  }
  for (const [x, z] of haulers) {
    solid(x, z, 2.64, 6.6, 2.76, 0, materials.dark);
    solid(x, z + 4.36, 2.52, 2.12, 2.25, 0, materials.trim);
  }
  for (const [x, z] of cranes) for (const s of [-1, 1]) solid(x + 6 * s, z, 0.72, 2.3, 10, 0, materials.orange);
  for (const [x, z] of [
    [-14, 27],
    [8, 41],
    [21, 43],
    [-36, 49],
    [19, 37],
    [25, 48],
    [39, -22],
    [29, -33],
    [-2, -34],
  ])
    world.crate(x, z, 1.55);
  for (const [x, z, w, d] of [
    [-19, 50, 6, 1],
    [0, 36, 4, 1],
    [31, 41, 1, 4],
    [-29, -46, 6, 1],
    [-32, -24, 3, 1],
    [-2, -48, 1, 4],
  ])
    cover(x, z, w, d);
  for (const [x, z, h] of poles) solid(x, z, 0.22, 0.22, h, 0, materials.black);
  // Supports at the old perimeter now stand inside the playing area.
  solid(3, -30, 14.5, 0.5, 2.9, 5.55, materials.black);
  for (const x of [-3.7, 9.7]) solid(x, -30, 0.39, 0.44, 9, 0, materials.black);
}
