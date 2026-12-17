import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, materials, type World, SIZE, HALF } from './world';
import { poles } from './districts';
import { furnishDistricts } from './fixtures';

const V = T.Vector3;
const steel = new T.MeshStandardMaterial({ color: 0x343a3c, roughness: 0.59, metalness: 0.38 });
const tin = new T.MeshStandardMaterial({ color: 0x757a78, roughness: 0.7, metalness: 0.23 });
const rust = new T.MeshStandardMaterial({ color: 0xbc4b21, roughness: 0.78 });
const light = new T.MeshBasicMaterial({ color: 0xffe1a6 });
const glass = new T.MeshStandardMaterial({ color: 0x1e2932, roughness: 0.36, metalness: 0.25 });

// Bake rigid parts per material, leaving the simple collision/raycast meshes intact.
export function batch(group: T.Group) {
  const bins = new Map<T.Material, T.BufferGeometry[]>();
  for (const obj of group.children.slice()) {
    if (!(obj instanceof T.Mesh) || obj.geometry.type === 'PlaneGeometry') continue;
    obj.updateMatrix();
    const g = obj.geometry.clone().applyMatrix4(obj.matrix);
    if (!bins.has(obj.material)) bins.set(obj.material, []);
    bins.get(obj.material)!.push(g.index ? g.toNonIndexed() : g);
    group.remove(obj);
  }
  bins.forEach((parts, mat) => {
    const mesh = new T.Mesh(mergeGeometries(parts), mat);
    mesh.receiveShadow = true;
    mesh.castShadow = mat !== light;
    group.add(mesh);
    parts.forEach((p) => p.dispose());
  });
}

function surfaceUV(obj: T.Object3D) {
  if (!(obj instanceof T.Mesh) || obj.geometry.type !== 'BoxGeometry') return;
  const { uv, position: p, normal: n } = obj.geometry.attributes;
  const scale = obj.material === materials.sand ? 5 : 3.5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + obj.position.x,
      y = p.getY(i) + obj.position.y,
      z = p.getZ(i) + obj.position.z;
    if (n.getY(i)) uv.setXY(i, x / scale, (-n.getY(i) * z) / scale);
    else uv.setXY(i, (n.getX(i) ? -n.getX(i) * z : n.getZ(i) * x) / scale, y / scale);
  }
}

function textures(scene: T.Scene, weapon: T.Scene) {
  const loader = new T.TextureLoader();
  function apply(mat: T.MeshStandardMaterial, id: string, color: number, amount: number) {
    const read = (kind: string) => {
      const map = loader.load('./range/' + id + '_' + kind + '_1k.jpg');
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.anisotropy = 8;
      return map;
    };
    mat.map = read('diff');
    mat.map.colorSpace = T.SRGBColorSpace;
    mat.normalMap = read('nor_gl');
    mat.normalScale.setScalar(amount);
    mat.color.setHex(color);
    mat.needsUpdate = true;
  }
  apply(materials.sand, 'sandy_gravel', 0xc9bbac, 0.68);
  apply(materials.wall, 'concrete_wall_004', 0xd4d0c3, 0.78);
  apply(materials.trim, 'concrete_floor_worn_02', 0x7c8280, 0.7);
  apply(materials.dark, 'rusty_metal_02', 0x718186, 0.34);
  materials.orange.color.setHex(0xe35b1e);
  for (const mat of [rust, steel, tin]) {
    mat.normalMap = materials.dark.normalMap;
    mat.normalScale.setScalar(0.25);
    mat.needsUpdate = true;
  }
  new HDRLoader().load('./range/qwantani_sunset_puresky_2k.hdr', (map) => {
    map.mapping = T.EquirectangularReflectionMapping;
    scene.environment = scene.background = weapon.environment = map;
    scene.backgroundRotation.set(-0.34, 2.8, 0);
    scene.environmentRotation.copy(scene.backgroundRotation);
    scene.backgroundIntensity = 0.37;
    scene.environmentIntensity = 0.33;
    weapon.environmentIntensity = 0.43;
  });
}

// Contact darkening, ground variation, tire tracks and worn paint share one projected layer.
function ground(world: World, random: () => number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext('2d')!,
    scale = 2048 / SIZE;
  c.translate(1024, 1024);
  c.scale(scale, scale);
  for (let i = 0; i < 3500; i++) {
    const x = random() * SIZE - HALF,
      z = random() * SIZE - HALF,
      r = 0.3 + random() * 4;
    const g = c.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, random() < 0.45 ? '#ffd38517' : '#15161c29');
    g.addColorStop(1, '#372c2400');
    c.fillStyle = g;
    c.fillRect(x - r, z - r, r * 2, r * 2);
  }
  c.fillStyle = '#30333277';
  c.fillRect(-52, -51, 25, 102);
  c.fillRect(-26, 29, 66, 23);
  c.fillRect(26, -52, 26, 80);
  c.fillStyle = '#f4cd8566';
  for (let j = -49; j < 50; j += 3) {
    c.fillRect(-38.56, j, 0.12, 1.3);
    if (j > -26 && j < 37) c.fillRect(j, 28.6, 1.3, 0.12);
    if (j < 13) c.fillRect(26.75, j, 0.12, 1.3);
  }
  c.save();
  c.translate(-1, 18);
  c.rotate(0.17);
  c.fillStyle = '#241d1830';
  for (const x of [-1, 1])
    for (let d = -42; d < 16; d += 0.14) {
      c.fillRect(x, d, 0.32, 0.09);
      c.fillRect(x + 0.14, d, 0.08, 0.14);
    }
  c.restore();
  for (const obj of world.solids.children) {
    if (!(obj instanceof T.Mesh) || obj.position.y < 0 || obj.geometry.type !== 'BoxGeometry') continue;
    const { width: w, height: h, depth: d } = obj.geometry.parameters;
    if (obj.position.y > h / 2 + 0.2) continue;
    const x = obj.position.x - w / 2,
      z = obj.position.z - d / 2;
    for (const blur of [6, 27, 65]) {
      c.shadowColor = '#100e0c';
      c.shadowBlur = blur;
      c.fillStyle = '#100e0cce';
      c.fillRect(x, z, w, d);
    }
  }
  c.shadowBlur = 0;
  c.fillStyle = '#fff2c493';
  for (const x of [-3.7, 3.7]) for (let z = -26; z < 28; z += 2) c.fillRect(x, z, 0.1, 1.45);
  for (const [x, z, w, d] of [
    [16, 9, 11, 10],
    [-17, -10, 11, 10],
    [-15, 9, 9, 4],
    [19, -13, 4, 9],
    [5, 14, 6, 2],
    [-7, 8, 5.5, 6.6],
  ]) {
    c.strokeStyle = '#f694328c';
    c.lineWidth = 0.13;
    c.strokeRect(x - w / 2, z - d / 2, w, d);
  }
  c.fillStyle = '#fff9dbad';
  c.textAlign = 'center';
  c.font = '900 1.1px Arial';
  c.fillText('07', 0, 21.5);
  c.fillRect(-1.45, 21.72, 2.9, 0.1);
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    c.moveTo(-0.6, 19.9 - j * 0.52);
    c.lineTo(0, 19.6 - j * 0.52);
    c.lineTo(0.6, 19.9 - j * 0.52);
    c.strokeStyle = '#ffac43bc';
    c.lineWidth = 0.18;
    c.stroke();
  }
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#0005';
  for (let i = 0; i < 155000; i++)
    c.fillRect(random() * SIZE - HALF, random() * SIZE - HALF, random() * 0.12, random() * 0.08);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const plane = new T.Mesh(
    new T.PlaneGeometry(SIZE, SIZE),
    new T.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1 })
  );
  plane.position.y = 0.005;
  plane.rotation.x = -Math.PI / 2;
  plane.receiveShadow = true;
  world.details.add(plane);
}

function mountains(group: T.Group, random: () => number) {
  const shape = new T.PlaneGeometry(1, 1, 420, 36),
    p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) * Math.PI * 2,
      f = p.getY(i) + 0.5;
    const a = t + 0.008 * random(),
      d = 81 + f * 57;
    const h = 22 + 7 * Math.sin(t * 7) + 4 * Math.sin(13 * t) + 3 * Math.cos(t * 27) + random() * 4;
    p.setXYZ(i, Math.sin(a) * d, Math.pow(f, 0.88) * h * 1.26 - 4, Math.cos(a) * d);
  }
  shape.computeVertexNormals();
  const mat = materials.wall.clone();
  mat.color.setHex(0x988878);
  mat.side = T.DoubleSide;
  mat.flatShading = false;
  shape.attributes.uv.array.forEach((v, i) => (shape.attributes.uv.array[i] = v * (i % 2 ? 6 : 50)));
  group.add(new T.Mesh(shape, mat));
}

export function dressRange(scene: T.Scene, weapon: T.Scene, world: World) {
  let seed = 907;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  textures(scene, weapon);
  scene.background = new T.Color(0xeecda0);
  scene.fog = new T.FogExp2(0xe9c8a4, 0.0118);
  scene.add(new T.HemisphereLight(0xdbe5ff, 0xb39475, 0.82));
  const sun = new T.DirectionalLight(0xffdfb2, 4.3);
  sun.position.set(-63, 48, -72);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  Object.assign(sun.shadow.camera, { left: -78, right: 78, top: 48, bottom: -48, near: 1, far: 205 });
  sun.shadow.normalBias = 0.022;
  sun.shadow.bias = -0.00009;
  scene.add(sun);
  ground(world, random);
  const g = world.details;
  function beam(a: T.Vector3, b: T.Vector3, r = 0.06, mat: T.Material = steel) {
    const m = new T.Mesh(new T.CylinderGeometry(r, r, a.distanceTo(b), 8), mat);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize());
    g.add(m);
  }
  function wire(a: T.Vector3, b: T.Vector3, sag: number, r = 0.022) {
    let prev = a;
    for (let i = 1; i <= 16; i++) {
      const p = a.clone().lerp(b, i / 16);
      p.y -= Math.sin((i * Math.PI) / 16) * sag;
      beam(prev, p, r);
      prev = p;
    }
  }
  function tower(x: number, z: number, y: number) {
    for (const dx of [-1.8, 1.8])
      for (const dz of [-1.8, 1.8]) {
        box(g, [0.23, y, 0.23], [x + dx, y / 2, z + dz], steel);
        for (let j = 0; j < y - 2; j += 3) {
          beam(new V(x + dx, j, z + dz), new V(x - dx, j + 3, z + dz), 0.065);
          beam(new V(x + dx, j, z + dz), new V(x + dx, j + 3, z - dz), 0.065);
        }
        beam(new V(x + dx, y, z + dz), new V(x + dx, y + 3, z + dz), 0.105);
        for (let i = 0; i <= 6; i++) box(g, [0.04, 1, 0.04], [x + dx * 1.52, y + 0.52, z + (dz * i) / 4], steel);
        for (const v of [0.55, 1]) {
          box(g, [5.6, 0.05, 0.05], [x, y + v, z + dz * 1.52], steel);
          box(g, [0.05, 0.05, 5.6], [x + dx * 1.52, y + v, z], steel);
        }
      }
    box(g, [5.65, 0.29, 5.65], [x, y, z], steel);
    box(g, [3.8, 1.3, 3.8], [x, y + 0.75, z], materials.wall);
    box(g, [3.55, 1.4, 3.55], [x, y + 2, z], glass);
    box(g, [4, 0.19, 4], [x, y + 1.3, z], rust);
    box(g, [5.4, 0.3, 5.4], [x, y + 2.86, z], steel);
    beam(new V(x + 1, y, z), new V(x + 1, y + 6, z), 0.052);
    box(g, [0.15, 0.22, 0.15], [x + 1, y + 6, z], light);
  }
  tower(-8, -59, 9);
  tower(59, 2, 8);
  tower(-59, 20, 9);
  tower(12, 59, 6);
  poles.forEach(([x, z, h], i) => {
    const [nx, nz, nh] = poles[(i + 1) % poles.length];
    box(g, [0.32, 0.75, 0.32], [x, 0.375, z], steel);
    box(g, [2.65, 0.18, 0.19], [x, h - 1, z], steel);
    for (const b of [-1, 0, 1]) {
      wire(new V(x + b, h - 1, z), new V(nx + b, nh - 1, nz), 1.35 + b * 0.21);
      box(g, [0.58, 0.68, 0.3], [x + b * 0.64, h, z], steel);
      box(g, [0.51, 0.54, 0.33], [x + b * 0.64, h, z], light);
    }
  });
  for (const s of [-1, 1]) {
    for (let n = -HALF; n <= HALF; n += 3) {
      for (const y of [4.1, 4.6, 4.9, 5.2]) {
        const w = y === 4.1 ? 0.22 : 0.024;
        box(g, [3, w, w], [n, y, s * HALF], steel);
        box(g, [w, w, 3], [s * HALF, y, n], steel);
      }
      box(g, [0.07, 1.25, 0.07], [n, 4.63, s * HALF], steel);
      box(g, [0.07, 1.25, 0.07], [s * HALF, 4.63, n], steel);
    }
    for (let n = -60; n < 66; n += 10) {
      const h = random() * 8 + 2;
      box(g, [10, h, 10], [n, h / 2, s * 68], materials.trim);
      box(g, [10, h * 0.87, 10], [s * 68, h * 0.435, n], materials.wall);
    }
  }
  for (const [x, z] of [
    [-17, -10],
    [16, 9],
  ]) {
    box(g, [10.9, 0.18, 9.95], [x, 4.5, z], steel);
    box(g, [4.6, 0.16, 1.45], [x, 3.18, z + 5.36], steel);
    box(g, [4.6, 0.1, 0.07], [x, 3.15, z + 6.1], rust);
    for (const s of [-1, 1]) {
      box(g, [0.13, 3.1, 0.18], [x + 1.68 * s, 1.55, z + 4.78], steel);
      for (const dx of [-5.23, 5.23]) box(g, [0.2, 4.4, 0.2], [x + dx, 2.2, z + 4.47 * s], steel);
      box(g, [0.12, 1.5, 8.92], [x + s * 5.25, 0.75, z], materials.trim);
      box(g, [0.14, 0.19, 8.92], [x + s * 5.25, 1.5, z], rust);
      box(g, [2.3, 1.15, 1.6], [x + s * 3, 5, z - 1], tin);
      for (let j = 0; j < 10; j++) box(g, [2.1, 0.06, 0.04], [x + s * 3, 4.6 + j * 0.09, z - 0.19], steel);
      for (let j = 0; j < 4; j++) {
        const px = x + s * 5.26,
          pz = z - 3 + j * 2;
        box(g, [0.09, 1.28, 1.85], [px, 3.12, pz], steel);
        box(g, [0.1, 1.14, 1.69], [px, 3.12, pz], glass);
        box(g, [0.13, 1.2, 0.05], [px, 3.12, pz], steel);
      }
    }
    for (const dx of [0, 0.36]) {
      beam(new V(x + 3.8 + dx, 0, z + 4.9), new V(x + 3.8 + dx, 5, z + 4.9), 0.085);
      beam(new V(x + 3.8 + dx, 5, z + 4.9), new V(x + 3.8 + dx, 5, z), 0.085);
    }
    wire(new V(x - 5, 4.6, z + 4.7), new V(x + 5, 4.6, z + 4.7), 0.46);
    box(g, [2.2, 0.08, 0.14], [x, 3.05, z + 5.6], light);
  }
  for (const obj of world.solids.children) {
    if (!(obj instanceof T.Mesh) || obj.geometry.type !== 'BoxGeometry') continue;
    const { width: w, height: h, depth: d } = obj.geometry.parameters;
    const { x, z } = obj.position;
    if (h === 1.25) {
      for (const s of [-1, 1])
        for (let j = -w / 2 + 0.25; j < w / 2; j += 0.44)
          box(g, [0.25, 0.21, 0.022], [x + j, 1.01, z + s * (d / 2 + 0.012)], materials.orange).rotation.z = -0.42;
      box(g, [w + 0.03, 0.26, d + 0.03], [x, 0.14, z], materials.trim);
    }
    if (obj.material === materials.dark && h === 3) {
      const base = obj.position.y - 1.5;
      const painted = base > 0 ? steel : rust;
      obj.material = painted;
      if (base > 0) {
        for (const s of [-1, 1]) {
          for (let j = -w / 2 + 0.24; j < w / 2; j += 0.43)
            box(g, [0.09, 2.7, 0.08], [x + j, base + 1.5, z + (s * d) / 2], tin);
          for (let j = -d / 2 + 0.24; j < d / 2; j += 0.43)
            box(g, [0.08, 2.7, 0.09], [x + (s * w) / 2, base + 1.5, z + j], tin);
        }
      }
      for (const y of [0.09, h - 0.09]) box(g, [w + 0.12, 0.16, d + 0.12], [x, y + base, z], rust);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) box(g, [0.18, h, 0.18], [x + (w * sx) / 2, 1.5 + base, z + (d * sz) / 2], steel);
    }
    if (w === h && h === d) {
      for (const y of [0.07, h - 0.07]) box(g, [w + 0.04, 0.12, d + 0.04], [x, y, z], steel);
      for (const s of [-1, 1]) {
        box(g, [w * 0.24, h * 0.15, 0.03], [x, h * 0.46, z + (s * d) / 2], tin);
        box(g, [w * 0.18, h * 0.035, 0.04], [x, h * 0.48, z + (s * d) / 2], steel);
      }
    }
  }
  for (const x of [-3.7, 9.7]) {
    for (let j = 0; j < 3; j++) {
      box(g, [0.64, 0.25, 0.84], [x, 8.72 + j * 0.29, -30], steel);
      box(g, [0.58, 0.2, 0.88], [x, 8.72 + j * 0.29, -30], light);
    }
  }
  // Weathered communications towers with braced cross members and stay cables.
  for (const [x, z, h] of [
    [19, -57, 24],
    [-57, -22, 21],
    [57, 33, 27],
  ]) {
    for (const k of [-1, 1]) {
      for (const l of [-1, 1]) {
        beam(new V(x + k, 0, z + l), new V(x + k, h, z + l), 0.085);
        for (let j = 0; j < h; j += 3) {
          const mat = j % 6 ? steel : rust;
          beam(new V(x + k, j, z + l), new V(x - k, j + 3, z + l), 0.048, mat);
          beam(new V(x + k, j, z + l), new V(x + k, j + 3, z - l), 0.048, mat);
          beam(new V(x + k, j, z + l), new V(x - k, j, z + l), 0.065);
        }
      }
      box(g, [0.48, 3, 0.38], [x + k * 1.25, h - 2, z], tin);
      wire(new V(x + k, h - 3, z), new V(x + k * 12, 0, z + 3), 0.36);
    }
    beam(new V(x, h - 3, z), new V(x, h + 5, z), 0.067);
    box(g, [0.16, 0.29, 0.16], [x, h + 5, z], new T.MeshBasicMaterial({ color: 0xff4820 }));
  }
  for (const [x, z] of [
    [-17, -10],
    [16, 9],
  ]) {
    for (let j = -5; j <= 5; j += 2) {
      box(g, [0.06, 1, 0.06], [x + j, 5, z + 4.55], steel);
      box(g, [0.06, 1, 0.06], [x + j, 5, z - 4.55], steel);
    }
    for (const y of [5, 5.47]) for (const k of [-1, 1]) box(g, [10.2, 0.05, 0.05], [x, y, z + k * 4.55], steel);

    // A ladder on the back face.
    for (const s of [-1, 1]) box(g, [0.05, 5.2, 0.06], [x + s * 0.36, 2.6, z - 4.84], steel);
    for (let i = 0; i < 16; i++) box(g, [0.75, 0.04, 0.05], [x, i * 0.31 + 0.22, z - 4.84], steel);
  }
  furnishDistricts(world, { steel, tin, rust, glass, light });
  const shaded = new Map<T.Material, T.Material>();
  for (const obj of world.solids.children) {
    if (!(obj instanceof T.Mesh) || obj.geometry.type !== 'BoxGeometry' || obj.material === materials.sand) continue;
    const { position } = obj.geometry.attributes;
    const color = [];
    for (let i = 0; i < position.count; i++) {
      const altitude = position.getY(i) + obj.position.y;
      const shade = altitude < 0.1 ? 0.36 : altitude > 3.9 ? 0.86 : 1;
      color.push(shade, shade, shade);
    }
    obj.geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
    if (!shaded.has(obj.material)) shaded.set(obj.material, obj.material.clone());
    obj.material = shaded.get(obj.material);
    obj.material.vertexColors = true;
  }
  world.solids.children.forEach(surfaceUV);
  g.children.forEach(surfaceUV);
  // Keep the source meshes for hits and collision. Draw one merged copy per material.
  const visible = new T.Group();
  for (const item of world.solids.children) visible.add(item.clone());
  world.solids.visible = false;
  batch(visible);
  scene.add(visible);
  batch(g);
  mountains(g, random);
  // Gravel along walls and around cover.
  const gravel = new T.InstancedMesh(new T.DodecahedronGeometry(1), materials.trim, 4400);
  const m = new T.Object3D();
  for (let i = 0; i < gravel.count; i++) {
    const r = random() ** 3 * 0.058 + 0.009;
    m.position.set((random() - 0.5) * (SIZE - 1), 0.003, (random() - 0.5) * (SIZE - 1));
    m.rotation.set(0.15, random() * 6, 0.2);
    m.scale.set(r, 0.48 * r, r * 0.68);
    m.updateMatrix();
    gravel.setMatrixAt(i, m.matrix);
    gravel.setColorAt(i, new T.Color().setScalar(random() + 0.45));
  }
  gravel.receiveShadow = true;
  g.add(gravel);
}
