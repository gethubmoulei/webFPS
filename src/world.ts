import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';
import { PLAYER } from './config';
import type { NavNode } from './navigation';
import { buildDistricts } from './districts';

export const HALF = 54;
export const SIZE = HALF * 2;
type WalkSurface = { x: number; w: number; z0: number; z1: number; y0: number; y1: number };

export const materials = {
  sand: new THREE.MeshStandardMaterial({ color: 0xc2b49a, roughness: 0.95 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xd4c4a5, roughness: 0.9 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x46544c, roughness: 0.85 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x727665, roughness: 0.9 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xe6a151, roughness: 0.75 }),
  black: new THREE.MeshStandardMaterial({ color: 0x242d2b, roughness: 0.7 }),
};
export function box(parent: THREE.Object3D, size: number[], pos: number[], material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...(size as [number, number, number])), material);
  mesh.position.set(...(pos as [number, number, number]));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export function capsuleAt(feet: THREE.Vector3, height = PLAYER.height) {
  return new Capsule(
    feet.clone().add(new THREE.Vector3(0, PLAYER.radius, 0)),
    feet.clone().add(new THREE.Vector3(0, height - PLAYER.radius, 0)),
    PLAYER.radius
  );
}

export class World {
  solids = new THREE.Group();
  details = new THREE.Group();
  octree = new Octree();
  nodes: NavNode[] = [];
  readonly surfaces: WalkSurface[] = [];
  private curved: THREE.Object3D[] = [];
  private drums: THREE.Mesh[] = [];
  private blockers: THREE.Box3[] = [];
  spawns = [
    new THREE.Vector3(0, 0.03, 24),
    new THREE.Vector3(-24, 0.03, -24),
    new THREE.Vector3(24, 0.03, -24),
    new THREE.Vector3(-24, 0.03, 22),
    new THREE.Vector3(24, 0.03, 23),
    new THREE.Vector3(5, 3.03, -19),
    new THREE.Vector3(-45, 4.03, 1),
    new THREE.Vector3(-39, 0.03, -25),
    new THREE.Vector3(-17, 6.03, -39),
    new THREE.Vector3(41, 8.03, 19),
    new THREE.Vector3(35, 0.03, -27),
    new THREE.Vector3(23, 0.03, 47),
    new THREE.Vector3(-23, 0.03, 47),
    new THREE.Vector3(1, 0.03, -49),
    new THREE.Vector3(-1.1, 0.03, 8),
  ];
  private ray = new THREE.Raycaster();
  constructor(scene: THREE.Scene) {
    scene.add(this.solids, this.details);
    box(this.solids, [SIZE, 1, SIZE], [0, -0.5, 0], materials.sand);
    for (const x of [-HALF, HALF]) box(this.solids, [0.8, 4, SIZE], [x, 2, 0], materials.wall);
    for (const z of [-HALF, HALF]) box(this.solids, [SIZE, 4, 0.8], [0, 2, z], materials.wall);
    for (let n = -HALF + 3; n <= HALF - 3; n += 6) {
      for (const x of [-HALF + 0.5, HALF - 0.5]) box(this.details, [0.5, 4.4, 0.5], [x, 2.2, n], materials.trim);
      for (const z of [-HALF + 0.5, HALF - 0.5]) box(this.details, [0.5, 4.4, 0.5], [n, 2.2, z], materials.trim);
    }
    this.building(-17, -10, '01', 'OPERATIONS');
    this.building(16, 9, '02', 'SUPPLY DEPOT');
    this.deck(5, -19, 12, 8, 3);
    this.ramp(5, -15, -5, 4, 3);
    for (const x of [-0.8, 10.8]) box(this.solids, [0.35, 1, 8], [x, 3.5, -19], materials.trim);
    box(this.solids, [12, 1, 0.35], [5, 3.5, -22.8], materials.trim);
    this.sign('03', 1, 1.74, -14.97, 2.15, 1.7);
    this.container(-15, 9, 8, 3, 3.5);
    this.container(23, -13, 3.5, 3, 8);
    for (const [x, z, w, d] of [
      [-4, -4, 5, 1],
      [15, -2, 6, 1],
      [-21, 20, 4, 1],
      [5, 14, 5, 1],
      [-7, -21, 1, 6],
    ]) {
      box(this.solids, [w, 1.25, d], [x, 0.625, z], materials.wall);
      box(this.details, [w + 0.04, 0.12, d + 0.04], [x, 1.25, z], materials.trim);
    }
    for (const [x, z, s] of [
      [-3, 3, 1.8],
      [-6, 18, 1.55],
      [-7.45, 18.18, 1.25],
      [9, 21, 1.72],
      [11, -5, 1.6],
      [-24, 1, 2],
      [22, 19, 1.6],
      [-10, -1, 1.4],
      [0, -26, 1.5],
    ])
      this.crate(x, z, s);
    // 1.15 m clearance: standing players and bots cannot enter this passage.
    box(this.solids, [0.4, 1.5, 6], [-9.2, 0.75, 8], materials.dark);
    box(this.solids, [0.4, 1.5, 6], [-4.8, 0.75, 8], materials.dark);
    box(this.solids, [4.8, 0.35, 6], [-7, 1.325, 8], materials.dark);
    this.sign('LOW CLEARANCE', -7, 1.34, 11.02, 3.8, 0.3);

    this.sign('RANGE  07', 3, 7, -29.72, 14.2, 2.65);
    buildDistricts(this);
    for (const mesh of this.solids.children) {
      if (mesh instanceof THREE.Mesh && mesh.userData.radius) this.drums.push(mesh);
      if (!(mesh instanceof THREE.Mesh) || mesh.geometry.type !== 'BoxGeometry') {
        this.curved.push(mesh);
        continue;
      }
      mesh.geometry.computeBoundingBox();
      this.blockers.push(mesh.geometry.boundingBox.clone().translate(mesh.position));
    }
    this.solids.updateMatrixWorld(true);
    this.octree.fromGraphNode(this.solids);
    this.makeNavigation();
  }
  private building(x: number, z: number, number: string, name: string) {
    box(this.solids, [0.5, 4.2, 9], [x - 5, 2.1, z], materials.wall);
    box(this.solids, [0.5, 4.2, 9], [x + 5, 2.1, z], materials.wall);
    box(this.solids, [10, 4.2, 0.5], [x, 2.1, z - 4.5], materials.wall);
    for (const offset of [-3.3, 3.3]) box(this.solids, [3.4, 4.2, 0.5], [x + offset, 2.1, z + 4.5], materials.wall);
    box(this.solids, [3.2, 1.1, 0.5], [x, 3.65, z + 4.5], materials.wall);
    box(this.solids, [10.7, 0.3, 9.7], [x, 4.35, z], materials.trim);
    box(this.details, [10.1, 0.14, 0.04], [x, 2.7, z + 4.77], materials.orange);
    this.sign(number, x - 3.25, 1.8, z + 4.77, 2, 1.7);
    this.sign(name, x, 3.65, z + 4.77, 6, 0.65);
    this.crate(x - 3, z - 2, 1.4);
    box(this.details, [2, 0.06, 0.8], [x, 4.15, z], new THREE.MeshBasicMaterial({ color: 0xffefcb }));
  }
  crate(x: number, z: number, size: number) {
    box(this.solids, [size, size, size], [x, size / 2, z], materials.trim);
    for (const dx of [-size * 0.35, size * 0.35])
      box(this.details, [0.12, size + 0.03, size + 0.03], [x + dx, size / 2, z], materials.dark);
    box(this.details, [size + 0.02, 0.1, size + 0.02], [x, size * 0.75, z], materials.dark);
  }
  container(x: number, z: number, w: number, h: number, d: number) {
    box(this.solids, [w, h, d], [x, h / 2, z], materials.dark);
    for (let offset = -w / 2 + 0.25; offset < w / 2; offset += 0.5) {
      for (const side of [-1, 1])
        box(this.details, [0.08, h - 0.2, 0.08], [x + offset, h / 2, z + side * (d / 2 + 0.02)], materials.trim);
    }
    for (let offset = -d / 2 + 0.25; offset < d / 2; offset += 0.5) {
      for (const side of [-1, 1])
        box(this.details, [0.08, h - 0.2, 0.08], [x + side * (w / 2 + 0.02), h / 2, z + offset], materials.trim);
    }
    this.sign('R07 / STORAGE', x, 1.8, z + d / 2 + 0.07, Math.min(w - 0.3, 4), 0.5);
  }
  deck(x: number, z: number, w: number, d: number, y: number, thickness = y) {
    this.surfaces.push({ x, w, z0: z - d / 2, z1: z + d / 2, y0: y, y1: y });
    return box(this.solids, [w, thickness, d], [x, y - thickness / 2, z], materials.wall);
  }
  ramp(x: number, back: number, front: number, width: number, height: number, base = 0) {
    this.surfaces.push({ x, w: width, z0: front, z1: back, y0: base, y1: height });
    const rise = height - base;
    const l = x - width / 2,
      r = x + width / 2;
    const vertices = [l, 0, front, r, 0, front, r, rise, back, l, rise, back, l, 0, back, r, 0, back];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 2.6, 0, 2.6, 0, 1, 1, 1], 2));
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 1, 5, 2, 4, 3, 2, 4, 2, 5, 0, 4, 5, 0, 5, 1]);
    if (back > front) {
      const indices = geo.getIndex()!.array;
      for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i + 2]] = [indices[i + 2], indices[i]];
    }
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    const mesh = new THREE.Mesh(flat, materials.wall);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.y = base;
    this.solids.add(mesh);
  }
  sign(text: string, x: number, y: number, z: number, width: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.round((1024 * height) / width);
    const ctx = canvas.getContext('2d')!,
      h = canvas.height;
    ctx.fillStyle = text.length === 2 ? '#c74b12' : '#151c21';
    ctx.fillRect(0, 0, 1024, h);
    ctx.fillStyle = '#ef6c26';
    ctx.fillRect(0, 0, 26, h);
    if (text.includes('07')) {
      ctx.fillStyle = '#d95216';
      ctx.fillRect(755, 0, 270, h);
    }
    ctx.fillStyle = '#f6f0db';
    ctx.font = '900 ' + Math.floor(h * 0.81) + 'px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 512, h * 0.54, 902);
    ctx.fillStyle = '#11111130';
    for (let j = 0; j < 3500; j++)
      ctx.fillRect(Math.random() * 1024, Math.random() * h, Math.random() * 5, Math.random() * 3);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 1 })
    );
    sign.receiveShadow = true;
    sign.position.set(x, y, z);
    this.details.add(sign);
    return sign;
  }
  // Collect every floor at a coordinate. A catwalk can have a street directly underneath.
  private floors(x: number, z: number) {
    const floors = [0];
    for (const { x: cx, w, z0, z1, y0, y1 } of this.surfaces) {
      if (Math.abs(cx - x) > w / 2) continue;
      const t = (z - z0) / (z1 - z0);
      if (t < 0 || t > 1) continue;
      const y = y0 + (y1 - y0) * t;
      if (!floors.includes(y)) floors.push(y);
    }
    return floors;
  }
  groundHeight(x: number, z: number, reference?: number) {
    const floors = this.floors(x, z);
    if (reference === undefined) return Math.max(...floors);
    return floors.reduce((best, y) => (Math.abs(y - reference) < Math.abs(best - reference) ? y : best));
  }
  clearAt(pos: THREE.Vector3, height = PLAYER.height) {
    for (const t of this.drums)
      if (Math.hypot(t.position.x - pos.x, t.position.z - pos.z) < t.userData.radius && pos.y < 2 * t.position.y)
        return false;
    // Triangle contact alone misses a capsule entirely inside a solid block.
    for (const { min, max } of this.blockers) {
      if (pos.y + 0.025 >= max.y || pos.y + height <= min.y) continue;
      if (pos.x >= min.x && pos.x <= max.x && pos.z >= min.z && pos.z <= max.z) return false;
    }
    for (const { x, w, z0, z1, y0, y1 } of this.surfaces) {
      if (y0 === y1 || Math.abs(pos.x - x) > w / 2 || pos.y + height <= y0) continue;
      const t = (pos.z - z0) / (z1 - z0);
      if (t >= 0 && t <= 1 && pos.y + 0.025 < y0 + t * (y1 - y0)) return false;
    }
    const hit = this.octree.capsuleIntersect(capsuleAt(pos.clone().add(new THREE.Vector3(0, 0.025, 0)), height));
    return !hit || (hit.normal.y > 0.65 && hit.depth < 0.12);
  }
  segmentClear(a: THREE.Vector3, b: THREE.Vector3) {
    const delta = b.clone().sub(a);
    const length = delta.length();
    if (length < 0.01) return true;
    this.ray.set(a, delta.normalize());
    this.ray.far = length;
    // Broad phase for the many tactical sight checks. Only slopes and tanks need triangles.
    const point = new THREE.Vector3();
    for (const bounds of this.blockers) {
      if (this.ray.ray.intersectBox(bounds, point) && point.distanceToSquared(a) < length * length) return false;
    }
    return this.ray.intersectObjects(this.curved, false).length === 0;
  }
  nearestNode(pos: THREE.Vector3) {
    let best = 0,
      dist = Infinity;
    for (const node of this.nodes) {
      const d = (node.x - pos.x) ** 2 + (node.z - pos.z) ** 2 + (node.y - pos.y) ** 2 * 4;
      if (d < dist) {
        dist = d;
        best = node.id;
      }
    }
    return best;
  }
  private makeNavigation() {
    const cells = new Map<number, NavNode[]>();
    const key = (x: number, z: number) => x * SIZE + z;
    for (let x = -HALF + 3; x < HALF - 1; x += 2)
      for (let z = -HALF + 3; z < HALF - 1; z += 2) {
        const stack: NavNode[] = [];
        for (const y of this.floors(x, z)) {
          if (!this.clearAt(new THREE.Vector3(x, y, z))) continue;
          const node: NavNode = { id: this.nodes.length, x, y, z, neighbors: [] };
          stack.push(node);
          this.nodes.push(node);
        }
        cells.set(key(x, z), stack);
      }
    // Validate intermediate capsule positions, including the lip of a ramp.
    for (const n of this.nodes)
      for (const [dx, dz] of [
        [2, 0],
        [0, 2],
      ]) {
        for (const next of cells.get(key(n.x + dx, n.z + dz)) ?? []) {
          if (Math.abs(next.y - n.y) > 0.81) continue;
          let prev = n.y;
          for (let i = 1; i <= 5; i++) {
            const x = n.x + (dx * i) / 5,
              z = n.z + (dz * i) / 5;
            const y = this.groundHeight(x, z, n.y + ((next.y - n.y) * i) / 5);
            if (Math.abs(prev - y) > 0.18 || !this.clearAt(new THREE.Vector3(x, y, z))) break;
            prev = y;
            if (i === 5) {
              n.neighbors.push(next.id);
              next.neighbors.push(n.id);
            }
          }
        }
      }
  }
  safestSpawn(enemies: THREE.Vector3[]) {
    const eye = (p: THREE.Vector3) => p.clone().add(new THREE.Vector3(0, 1.6, 0));
    let best = this.spawns[0],
      score = -Infinity;
    for (const p of this.spawns) {
      const distance = Math.min(90, ...enemies.map((e) => e.distanceTo(p)));
      const exposed = enemies.filter((e) => p.distanceTo(e) < 46 && this.segmentClear(eye(e), eye(p))).length;
      const value = distance - 14 * exposed - (distance < 12 ? 80 : 0);
      if (value > score) {
        best = p;
        score = value;
      }
    }
    return best.clone();
  }
}
