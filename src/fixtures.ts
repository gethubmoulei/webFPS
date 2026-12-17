import * as T from 'three';
import { passages, blocks, cranes, haulers, tanks } from './districts';
import { box, materials, type World } from './world';

type Palette = Record<'steel' | 'tin' | 'rust' | 'glass' | 'light', T.Material>;
export function furnishDistricts(world: World, { steel, tin, rust, glass, light }: Palette) {
  const g = world.details,
    V = T.Vector3;
  const dark = materials.black,
    gold = materials.orange;
  const teal = new T.MeshStandardMaterial({ color: 0x20636a, roughness: 0.81 });
  const linen = new T.MeshStandardMaterial({ color: 0xd6bd91, roughness: 1 });
  const red = new T.MeshStandardMaterial({ color: 0xb6391f, roughness: 0.86 });
  function part(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    return box(g, [w, h, d], [x, y, z], mat);
  }
  function pipe(mat: T.Material, a: T.Vector3, b: T.Vector3, r: number, segments = 10) {
    const m = new T.Mesh(new T.CylinderGeometry(r, r, a.distanceTo(b), segments), mat);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize());
    g.add(m);
    return m;
  }
  // Recessed shops, awnings and balconies face into the alleys. Keep the first 2.4 m clear.
  blocks.forEach(([x, z, h], i) => {
    const s = x === -45 ? 1 : -1,
      edge = x + s * 4.75;
    const paint = [teal, red, rust, teal, gold][i % 5];
    const open = passages.has(i);
    const wall = world.solids.children.find(
      (m) => m.position.x === x && m.position.z === z && m.position.y === (open ? (h + 3.42) / 2 : h / 2)
    );
    if (wall instanceof T.Mesh) {
      const mat = materials.wall.clone();
      mat.color.setHex([0xd5ab81, 0xd3cbb8, 0xba8665, 0xccad81, 0xbab8a3][i % 5]);
      wall.material = mat;
    }
    if (open) {
      part(tin, x, 3.39, z, 9.56, 0.08, 5.08);
      for (const side of [-1, 1]) {
        part(paint, x, 0.42, z + side * 4.26, 9.54, 0.84, 3.51);
        part(steel, x + side * 4.79, 3.44, z, 0.19, 0.32, 5.19);
        part(steel, x + side * 2.6, 3.26, z, 0.34, 0.13, 3.24);
        part(light, x + side * 2.6, 3.17, z, 0.23, 0.08, 3.05);
        part(paint, x + side * 1.96, 1.22, z + side * 1.96, 2.44, 0.08, 1.16);
        for (const y of [1.4, 2.2, 2.97]) {
          part(steel, x, y, z + side * 2.42, 8.97, 0.09, 0.22);
          for (let k = 0; k < 11; k++) {
            const cx = x - 4 + k * 0.8,
              cz = z + side * 2.39;
            const height = 0.32 + 0.27 * Math.abs(Math.sin(k * 4 + y));
            part(
              [tin, paint, linen, steel][(k + i + Math.floor(y)) % 4],
              cx,
              y - 0.72 + height * 0.5,
              cz,
              0.63,
              height,
              0.3
            );
            part(steel, cx, y - 0.77 + height, cz, 0.65, 0.046, 0.32);
            part(linen, cx, y - 0.56, cz - side * 0.16, 0.22, 0.11, 0.02);
          }
        }
      }
    } else part(paint, x, 0.42, z, 9.54, 0.84, 12.04);
    part(tin, x, h - 0.13, z, 9.82, 0.24, 12.34);
    for (const side of [-1, 1]) {
      const front = z + side * 6.045;
      part(steel, x + 1.2, 1.45, front, 3.84, 2.9, 0.09);
      for (let j = 0; j < 16; j++) part(tin, x + 1.2, 0.12 + j * 0.169, front + side * 0.052, 3.64, 0.116, 0.044);
      part(paint, x + 1.2, 2.94, front + side * 0.15, 4.12, 0.19, 0.59);
      if (!open) {
        part(glass, edge + s * 0.05, 1.55, z + side * 2.45, 0.11, 2.54, 3.54);
        for (const shift of [-1.67, 0, 1.67])
          part(steel, edge + s * 0.12, 1.5, z + side * 2.45 + shift, 0.12, 2.64, 0.094);
        part(paint, edge + s * 0.14, 0.43, z + side * 2.45, 0.16, 0.8, 3.6);
      }
      pipe(steel, new V(edge + s * 0.11, 0.08, z + side * 5.63), new V(edge + s * 0.11, h, z + side * 5.63), 0.078);
      part(steel, edge + s * 0.1, 2.94, z + side * 3.87, 0.16, 0.23, 0.57);
      part(light, edge + s * 0.2, 2.93, z + side * 3.87, 0.06, 0.09, 0.48);
    }
    for (let k = 0; k < 18; k++) {
      const mat = k % 2 ? paint : linen;
      part(mat, edge + s * 0.61, open ? 3.34 : 2.73, z - 4.25 + k * 0.5, 1.37, 0.055, 0.5).rotation.z = -s * 0.23;
      part(mat, edge + s * 1.27, open ? 3.12 : 2.51, z - 4.25 + k * 0.5, 0.055, 0.19, 0.5);
    }
    if (h === 4) return;
    for (let y = 4.74; y < h - 0.59; y += 2.6) {
      for (const dz of [-3.6, 0, 3.6]) {
        part(steel, edge + s * 0.065, y, z + dz, 0.14, 1.63, 1.65);
        part(glass, edge + s * 0.15, y, z + dz, 0.046, 1.46, 1.49);
        part(tin, edge + s * 0.19, y, z + dz, 0.05, 1.54, 0.058);
        for (const dir of [-1, 1]) {
          part(paint, edge + s * 0.08, y, z + dz + dir * 1.1, 0.15, 1.6, 0.49);
          part(glass, x + dz * 0.83, y, z + dir * 6.04, 1.61, 1.4, 0.08);
          part(linen, x + dz * 0.83, y - 0.75, z + dir * 6.1, 1.81, 0.11, 0.29);
        }
      }
      for (const dz of [-3.6, 0, 3.6]) {
        part(steel, x - s * 4.8, y, z + dz, 0.16, 1.57, 1.91);
        part(glass, x - s * 4.9, y, z + dz, 0.08, 1.35, 1.75);
        part(linen, x - s * 4.94, y - 0.78, z + dz, 0.39, 0.1, 2.08);
        part(paint, x - s * 4.96, y, z + dz, 0.07, 1.4, 0.06);
      }
      part(tin, edge + s * 0.38, y - 0.91, z, 0.84, 0.13, 6.5);
      for (let k = 0; k <= 16; k++) part(dark, edge + s * 0.79, y - 0.45, z - 3.2 + k * 0.4, 0.044, 0.87, 0.045);
      part(dark, edge + s * 0.79, y, z, 0.058, 0.064, 6.51);
    }
    part(tin, x, h + 0.39, z, 2, 0.8, 1.6);
    part(steel, x, h + 0.82, z, 2.1, 0.13, 1.72);
    pipe(steel, new V(x + 2, h, z + 1), new V(x + 2, h + 2.65, z + 1), 0.045);
    for (let j = 0; j < 3; j++) part(dark, x + 2, h + 2.44 - j * 0.22, z + 1, 1.27, 0.028, 0.034);
  });
  for (const z of [-35, -30, -21, 12, 18, 29, 35]) {
    for (let k = 0; k < 12; k++) {
      const x = -40.25 + (k * 3.5) / 12,
        y = 4.7 - 0.48 * Math.sin((k * Math.PI) / 12);
      part(dark, x + 0.14, y, z, 0.33, 0.023, 0.023).rotation.z = -0.39 * Math.cos((k * Math.PI) / 12);
      if (k % 2) part([red, linen, teal][k % 3], x, y - 0.19, z, 0.23, 0.37, 0.025).rotation.x = 0.26;
    }
  }
  // Navigation arrows and painted steel edges follow the actual slope.
  for (const { x, w, z0, z1, y0, y1 } of world.surfaces) {
    if (y0 === y1) continue;
    const run = z1 - z0,
      rise = y1 - y0,
      angle = -Math.atan(rise / run);
    const count = Math.round(Math.abs(run) / 0.9);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      for (const s of [-1, 1])
        part(gold, x + s * (w * 0.5 - 0.22), y0 + t * rise + 0.016, z0 + t * run, 0.17, 0.024, 0.76).rotation.x = angle;
      if (j % 5 === 2)
        for (const s of [-1, 1]) {
          const m = part(linen, x + s * 0.34, y0 + t * rise + 0.03, z0 + t * run, 0.81, 0.023, 0.125);
          m.rotation.set(angle, s * Math.sign(run) * 0.52, 0, 'XYZ');
        }
    }
  }
  for (const [x, z, y, w, d] of [
    [0, -39, 6, 20, 4.4],
    [-38.5, 0, 4, 3.5, 4],
    [38, 20, 8, 6, 12],
  ]) {
    for (const s of [-1, 1]) {
      part(rust, x, y - 0.24, z + (s * d) / 2, w, 0.34, 0.15);
      part(steel, x, y - 0.43, z + (s * d) / 2, w, 0.08, 0.25);
    }
    for (const s of [-1, 1])
      for (let j = 0; j < w; j++) {
        part(gold, x - w / 2 + j + 0.45, y + 0.013, z + s * (d / 2 - 0.13), 0.66, 0.025, 0.15);
      }
    for (let k = 0; k < w; k += 2) {
      part(steel, x - w / 2 + k, y - 0.55, z, 0.16, 0.22, d);
      part(light, x - w / 2 + k, y - 0.68, z, 0.14, 0.05, 1.4);
    }
  }
  for (const [x, z, h, w, d] of [
    [17, -39, 6, 14, 12],
    [-17, -39, 6, 14, 12],
    [46, 20, 8, 10, 12],
    [34, -4, 4, 10, 12],
  ]) {
    for (const s of [-1, 1]) {
      part(steel, x, h - 0.35, z + (s * d) / 2, w, 0.26, 0.12);
      part(rust, x + (s * w) / 2, h - 0.42, z, 0.12, 0.42, d);
      for (let j = -4; j <= 4; j += 2) {
        part(steel, x + s * (w / 2 + 0.04), h * 0.49, z + j, 0.12, h - 0.8, 0.19);
        part(tin, x + s * (w / 2 + 0.05), h * 0.54, z + j + 1, 0.11, 1.4, 1.6);
        for (let k = 0; k < 6; k++)
          part(dark, x + s * (w / 2 + 0.11), h * 0.54 - 0.48 + k * 0.19, z + j + 1, 0.04, 0.09, 1.43);
      }
    }
  }
  // Cap exposed concrete with steel and safety paint to make cover legible from above.
  for (const m of world.solids.children) {
    if (!(m instanceof T.Mesh) || m.material !== materials.trim || m.geometry.type !== 'BoxGeometry') continue;
    const { width: w, height: h, depth: d } = m.geometry.parameters;
    if (h !== 1.13 && h !== 1.72 && h !== 1.65 && h !== 1.78) continue;
    const { x, y, z } = m.position;
    part(steel, x, y + h * 0.5, z, w + 0.055, 0.077, d + 0.055);
    part(gold, x, y + h * 0.5 - 0.125, z, w + 0.025, 0.087, d + 0.025);
  }
  // Tank farms: bands, ring railings, valves, pipes and access ladders.
  for (const [x, z, h] of tanks) {
    for (const y of [0.25, h * 0.5, h - 0.28]) {
      const mat = y === h * 0.5 ? rust : steel;
      const band = new T.Mesh(new T.CylinderGeometry(3.4, 3.4, mat === rust ? 1.14 : 0.21, 32, 1, true), mat);
      band.position.set(x, y, z);
      g.add(band);
    }
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI) / 10;
      const point = (t: number, y: number) => new V(x + 3.2 * Math.sin(t), y, z + 3.2 * Math.cos(t));
      pipe(steel, point(a, h), point(a, h + 0.93), 0.036);
      pipe(steel, point(a, h + 0.93), point(a + Math.PI / 10, h + 0.93), 0.042);
    }
    for (const s of [-1, 1]) part(gold, x + s * 0.34, h / 2, z + 3.49, 0.056, h + 0.9, 0.064);
    for (let j = 0.2; j < h; j += 0.38) part(steel, x, j, z + 3.49, 0.69, 0.05, 0.06);
    pipe(tin, new V(x, h, z), new V(x, h + 0.43, z), 0.74, 24);
  }
  for (const z of [-39, -40, -41]) pipe(rust, new V(33, 6.35, z), new V(43, 6.35, z), 0.23);
  for (const [x, z] of haulers) {
    part(teal, x, 1.33, z + 4.41, 2.58, 1.95, 2.17);
    part(steel, x, 2.38, z + 4.39, 2.72, 0.18, 2.34);
    part(glass, x, 1.82, z + 4.43, 2.62, 0.78, 2.15);
    part(steel, x, 0.39, z + 5.61, 2.68, 0.27, 0.29);
    part(steel, x, 1.8, z + 5.54, 0.063, 0.97, 0.1);
    part(steel, x, 1.35, z + 5.56, 2.69, 0.07, 0.09);
    part(linen, x, 0.39, z + 5.77, 0.63, 0.19, 0.025);
    part(steel, x, 2.14, z + 5.66, 2.76, 0.12, 0.45).rotation.x = 0.21;
    for (let k = 0; k < 5; k++) part(dark, x, 0.64 + k * 0.12, z + 5.54, 1.6, 0.075, 0.1);
    for (const s of [-1, 1]) {
      part(steel, x + s * 1.28, 1.4, z + 4.92, 0.12, 1.8, 0.11);
      part(steel, x + s * 1.28, 1.54, z + 3.92, 0.11, 1.61, 0.1);
      part(tin, x + s * 1.33, 1.22, z + 4.14, 0.08, 0.052, 0.33);
      part(gold, x + s * 1.12, 0.67, z + 5.54, 0.27, 0.11, 0.18);
      part(steel, x + s * 1.48, 0.97, z + 4.59, 0.3, 0.17, 1.47);
      part(steel, x + s * 1.27, 2.05, z + 5.1, 0.45, 0.054, 0.08);
      part(light, x + s * 1.06, 0.91, z + 5.53, 0.36, 0.31, 0.12);
      part(steel, x + s * 1.45, 1.85, z + 5.12, 0.16, 0.48, 0.28);
      part(tin, x + s * 0.66, 1.52, z - 3.33, 1.26, 2.35, 0.09);
      part(steel, x + s * 0.31, 1.53, z - 3.42, 0.07, 2.26, 0.08);
      for (let k = 0; k < 16; k++) part(tin, x + s * 1.33, 1.78, z - 3.06 + k * 0.41, 0.09, 1.82, 0.09);
      for (const offset of [-2.38, -1.03, 4.59]) {
        const axle = (mat: T.Material, r: number, length: number) =>
          pipe(mat, new V(x + s * 1.17, 0.54, z + offset), new V(x + s * length, 0.54, z + offset), r, 20);
        axle(dark, 0.55, 1.52);
        axle(tin, 0.3, 1.56);
        axle(steel, 0.17, 1.59);
        for (let k = 0; k < 6; k++)
          part(
            dark,
            x + s * 1.57,
            0.54 + 0.231 * Math.sin((k * Math.PI) / 3),
            z + offset + 0.231 * Math.cos((k * Math.PI) / 3),
            0.041,
            0.052,
            0.052
          );
      }
    }
  }
  for (const [x, z] of cranes) {
    part(rust, x, 10.6, z, 17, 1.2, 2.67);
    part(steel, x, 11.38, z, 17.5, 0.29, 2.93);
    part(steel, x, 9.79, z, 15, 0.32, 1.88);
    for (const s of [-1, 1]) {
      pipe(gold, new V(x + 6 * s, 6.7, z), new V(x + 3 * s, 10, z), 0.22);
      for (let j = 0; j < 4; j++) part(steel, x + 6 * s, 0.33 + j * 0.44, z, 0.78, 0.23, 2.33);
      pipe(dark, new V(x + s, 10, z), new V(x + s, 7.15, z), 0.045);
    }
    part(gold, x, 7.15, z, 3, 0.47, 0.69);
    part(steel, x, 6.74, z, 0.3, 0.81, 0.39);
    part(teal, x + 4.5, 9.05, z, 2, 1.8, 2.68);
    part(glass, x + 4.5, 9.11, z, 2.05, 0.79, 2.73);
    world.sign('SOUTH  /  FREIGHT', x, 10.64, z - 1.36, 8, 0.89).rotation.y = Math.PI;
  }
}
