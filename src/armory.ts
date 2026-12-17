import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { WeaponId } from './config';
import { batch } from './environment';

// Local coordinates in millimetres. The receiver is the pivot, muzzle points down -Z.
export const muzzleZ = { rifle: -770, pistol: -273, sniper: -1030, shotgun: -825 };
export const sightHeight = { rifle: 110, pistol: 41, sniper: 110, shotgun: 64 };
const alloy = (color: number, metalness = 0.62, roughness = 0.46) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });
const carbon = alloy(0x232731),
  black = alloy(0x101217, 0.32),
  gun = alloy(0x42464b),
  tan = alloy(0x746452, 0.45);
const edge = alloy(0x86817b),
  copper = alloy(0xdb621c, 0.34),
  rubber = alloy(0x161819, 0.03, 0.78),
  cloth = alloy(0x424039, 0.05, 0.92);
const glass = alloy(0x23576a, 0.46, 0.12);
const glow = new T.MeshBasicMaterial({ color: 0xff5320 });
function wear() {
  const map = new T.TextureLoader().load('./range/rusty_metal_02_nor_gl_1k.jpg');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#b6aea4';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * 512,
      y = Math.random() * 512;
    c.fillStyle = ['#5a5a54', '#8d8c7a', '#d2c6b2', '#555558', '#c1b7a5'][i % 5];
    for (let j = 0; j < 12; j++)
      c.fillRect(x + Math.floor(Math.random() * 8) * 6, y + Math.floor(Math.random() * 7) * 5, 13, 10);
  }
  c.fillStyle = '#14151455';
  for (let i = 0; i < 512; i += 3) {
    c.fillRect(i, 0, 1, 512);
    c.fillRect(0, i, 512, 1);
  }
  cloth.map = new T.CanvasTexture(canvas);
  cloth.map.colorSpace = T.SRGBColorSpace;
  cloth.map.anisotropy = 8;
  cloth.color.setHex(0x78756b);
  const grit = canvas.cloneNode() as HTMLCanvasElement,
    ctx = grit.getContext('2d')!;
  ctx.fillStyle = '#aaa';
  ctx.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 47000; j++) {
    ctx.fillStyle = j % 2 ? '#fff6' : '#0004';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, j % 200 === 0 ? 24 : 2, 1);
  }
  const finish = new T.CanvasTexture(grit);
  finish.anisotropy = 8;
  for (const mat of [carbon, black, gun, tan, edge, copper, rubber, cloth]) {
    mat.normalMap = map;
    mat.normalScale.setScalar(mat.metalness < 0.1 ? 1.5 : 1.08);
    if (mat !== cloth) mat.map = finish;
    mat.roughnessMap = finish;
    mat.roughness = Math.min(1, mat.roughness * 1.5);
  }
}
function parts(parent: T.Group) {
  function add(mat: T.Material, g: T.BufferGeometry, x: number, y: number, z: number) {
    const m = new T.Mesh(g, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const block = (m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, r = 2) =>
    add(m, new RoundedBoxGeometry(w, h, d, 1, r), x, y, z);
  function tube(m: T.Material, x: number, y: number, z: number, r: number, len: number, axis = 'z', n = 32) {
    const obj = add(m, new T.CylinderGeometry(r, r, len, n), x, y, z);
    if (axis === 'z') obj.rotation.x = Math.PI / 2;
    if (axis === 'x') obj.rotation.z = Math.PI / 2;
    return obj;
  }
  const ball = (m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
    add(m, new T.SphereGeometry(1, 16, 12).scale(w, h, d), x, y, z);
  function screw(x: number, y: number, z: number, r = 4, axis = 'z') {
    tube(edge, x, y, z, r, 2, axis, 16);
    tube(black, x + (axis === 'x' ? Math.sign(x) : 0), y, z + (axis === 'z' ? 1 : 0), r * 0.64, 1.3, axis, 6);
  }
  return { add, block, tube, ball, screw };
}

function optic(model: T.Group) {
  const { block, tube, add, screw } = parts(model);
  block(black, 0, 53, -146, 79, 17, 136);
  block(gun, 0, 66, -145, 85, 20, 118, 5);
  block(carbon, 0, 75, -144, 84, 12, 88, 4);
  const outline = (w: number, h: number, r: number) => {
    const shape = new T.Shape();
    shape.moveTo(-w + r, -h);
    shape.lineTo(w - r, -h);
    shape.quadraticCurveTo(w, -h, w, -h + r);
    shape.lineTo(w, h - r);
    shape.quadraticCurveTo(w, h, w - r, h);
    shape.lineTo(-w + r, h);
    shape.quadraticCurveTo(-w, h, -w, h - r);
    shape.lineTo(-w, -h + r);
    shape.quadraticCurveTo(-w, -h, -w + r, -h);
    return shape;
  };
  for (const [z, w, h, d, mat] of [
    [-178, 48, 43, 64, gun],
    [-181, 45, 40, 69, black],
    [-178, 40, 35, 62, carbon],
  ] as const) {
    const hood = outline(w, h, 16);
    hood.holes.push(outline(w - 4, h - 4, 13));
    add(mat, new T.ExtrudeGeometry(hood, { depth: d, bevelSegments: 2, bevelSize: 1, bevelThickness: 1 }), 0, 110, z);
  }
  const lens = glass.clone();
  lens.transparent = true;
  lens.opacity = 0.13;
  lens.depthWrite = false;
  add(lens, new T.ShapeGeometry(outline(37, 32, 10)), 0, 110, -163);
  for (const s of [-1, 1]) {
    block(rubber, s * 19, 69, -84, 24, 14, 7, 3);
    block(edge, s * 19, 69, -80, 9, 2, 1);
    screw(s * 31, 54, -77, 3);
    block(black, s * 47, 64, -154, 14, 32, 55, 6);
    tube(carbon, s * 53, 70, -153, 17, 16, 'x');
    tube(gun, s * 61, 70, -153, 15, 4, 'x');
    screw(s * 64, 70, -153, 10, 'x');
    for (const z of [-124, -166]) screw(s * 49, 94, z, 4, 'x');
  }
  block(edge, 19, 69, -80, 2, 9, 1);
  const plate = document.createElement('canvas');
  plate.width = 512;
  plate.height = 86;
  const ctx = plate.getContext('2d')!;
  ctx.fillStyle = '#c9c8bc';
  ctx.textAlign = 'center';
  ctx.font = 'bold 67px monospace';
  ctx.fillText('R07 • HWS', 256, 65);
  const label = new T.CanvasTexture(plate);
  label.colorSpace = T.SRGBColorSpace;
  const mark = add(
    new T.MeshBasicMaterial({ map: label, transparent: true }),
    new T.PlaneGeometry(40, 7),
    -49.3,
    109,
    -146
  );
  mark.rotation.y = -Math.PI / 2;
  block(glow, 0, 70, -84, 4, 3, 4);
  block(copper, 0, 56, -77, 30, 2, 1);
}
function support(id: WeaponId) {
  const hand = new T.Group(),
    { ball, block, tube } = parts(hand);
  const z = id === 'pistol' ? -46 : id === 'shotgun' ? -504 : -458;
  const x = id === 'pistol' ? -44 : -56,
    y = id === 'pistol' ? -89 : -28;
  ball(rubber, x, y, z, 36, 48, 76);
  ball(cloth, x - 15, y - 10, z + 4, 28, 43, 64);
  const thumb = ball(rubber, x + 10, y + 39, z - 22, 19, 19, 65);
  thumb.rotation.x = 0.37;
  ball(cloth, x + 9, y + 45, z - 51, 19, 15, 29).rotation.x = 0.36;
  for (let i = 0; i < 4; i++) {
    ball(rubber, x + 50, y - 22, z + i * 24 - 43, 59, 17, 14).rotation.z = 0.28;
    block(carbon, x - 37, y - 8, z + i * 24 - 45, 17, 32, 19, 7).rotation.z = -0.27;
  }
  const sleeve = new T.Group();
  sleeve.position.set(x - 7, y - 13, z + 51);
  sleeve.rotation.order = 'YXZ';
  sleeve.rotation.set(0.42, -0.57, 0);
  hand.add(sleeve);
  const arm = parts(sleeve);
  arm.tube(rubber, 0, 0, 29, 49, 77);
  arm.tube(cloth, 0, 0, 277, 64, 375);
  for (let i = 0; i < 9; i++) {
    arm.ball(cloth, 0, 0, 115 + i * 31, 68 + i, 66 + i, 43).rotation.x = 0.32 * Math.sin(i * 3);
  }
  arm.tube(rubber, 0, 0, 156, 74, 29);
  arm.block(black, 0, 70, 156, 63, 15, 45, 5);
  arm.block(gun, 0, 78, 156, 51, 5, 36, 3);
  arm.block(rubber, 0, 82, 156, 45, 4, 31);
  for (let i = 0; i < 4; i++) arm.block(copper, -14 + i * 9, 85, 156, 5, 2, 17);
  arm.tube(black, 0, 0, 66, 64, 39);
  arm.tube(copper, 0, 0, 74, 65, 7);
  arm.block(carbon, -41, 39, 62, 53, 17, 58, 7).rotation.z = 0.75;
  ball(rubber, 0, -104, 50, 61, 55, 74);
  for (let j = 0; j < 4; j++) block(black, -25 + j * 18, -97, 111, 15, 57, 21, 7);
  batch(sleeve);
  batch(hand);
  return hand;
}

export function buildWeapons() {
  wear();
  return { rifle: build('rifle'), pistol: build('pistol'), sniper: build('sniper'), shotgun: build('shotgun') };
}
function build(id: WeaponId) {
  const model = new T.Group(),
    action = new T.Group(),
    mag = new T.Group(),
    hand = support(id);
  const { block, tube, ball, screw } = parts(model),
    moving = parts(action);
  const color = id === 'sniper' ? tan : id === 'shotgun' ? gun : carbon;
  const end = muzzleZ[id];
  block(black, 0, -85, -20, 58, 145, 84, 12).rotation.x = -0.27;
  block(black, 0, -100, -97, 22, 10, 110);
  block(black, 0, -74, -145, 21, 61, 11).rotation.x = 0.16;
  block(gun, 0, -72, -83, 13, 42, 10).rotation.x = -0.32;
  if (id === 'pistol') {
    block(gun, 0, -24, -105, 48, 37, 222, 6);
    moving.block(carbon, 0, 6, -130, 54, 49, 264, 7);
    moving.block(gun, 0, 26, -127, 39, 10, 243, 4);
    tube(black, 0, 6, -230, 16, 86);
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < 11; i++) moving.block(gun, s * 27, 5, -15 - i * 6, 3, 34, 3, 1).rotation.x = 0.28;
      moving.block(black, s * 17, 36, -16, 16, 15, 15);
      moving.block(edge, s * 14, 39, -7, 4, 5, 2);
    }
    moving.block(black, 0, 36, -236, 10, 14, 10);
    moving.block(glow, 0, 39, -230, 5, 7, 2);
    moving.block(black, 0, 7, 2, 31, 30, 3);
    moving.screw(0, 6, 4);
  } else {
    tube(black, 0, 3, -369, 18, 680);
    tube(gun, 0, 3, end / 2, 14, -end);
    tube(carbon, 0, 3, end + 51, 24, 103);
    for (let i = 0; i < 5; i++) tube(i === 4 ? copper : black, 0, 3, end + 10 + i * 20, 25, 6);
    block(color, 0, -6, -136, 69, 83, 302, 12);
    block(gun, 0, -35, -160, 70, 41, 232, 7);
    tube(black, 0, 0, 111, 28, 216);
    block(carbon, 0, -20, 188, 73, 89, 226, 18);
    block(rubber, 0, -44, 305, 75, 154, 35, 10);
    block(black, 0, 31, -127, 86, 14, 282, 5);
    block(black, 0, 36, -147, 49, 12, 310);
    const rail = id === 'shotgun' ? 14 : 33;
    if (id !== 'shotgun') {
      block(color, 0, -1, -442, 62, 74, 322, 10);
      block(black, 0, 35, -434, 44, 8, 325);
      for (const s of [-1, 1])
        for (let i = 0; i < 7; i++) {
          block(black, s * 31, 7, -314 - i * 42, 3, 13, 32, 4);
          block(black, s * 26, 29, -314 - i * 42, 5, 10, 30, 3).rotation.z = s * 0.74;
        }
    }
    for (let i = 0; i < rail; i++) block(i % 7 === 0 ? gun : carbon, 0, 42, -12 - i * 18, 54, 10, 11, 1.5);
    for (const s of [-1, 1]) {
      block(black, s * 36, -8, -135, 7, 30, 174, 5);
      block(gun, s * 39, -8, -143, 6, 21, 114, 4);
      block(copper, s * 35, 0, -268, 3, 67, 9);
      tube(carbon, s * 48, 24, -2, 10, 57, 'x');
      for (let j = 0; j < 6; j++) block(black, s * (47 + j * 5), 24, -2, 3, 22, 17);
      for (const z of [-30, -241, -216]) screw(s * 36, -18, z, 5, 'x');
      screw(s * 31, 24, 17);
    }
    if (id === 'rifle') optic(model);
    if (id === 'sniper') {
      tube(carbon, 0, 110, -230, 37, 402);
      for (const z of [-220, -110]) {
        block(gun, 0, 71, z, 59, 56, 37);
        tube(black, 0, 110, z, 44, 32);
      }
      for (let i = 0; i < 7; i++) tube(i === 3 ? tan : black, 0, 110, -33 - i * 8, 50, 7);
      tube(glass, 0, 110, -29, 42, 6);
      tube(gun, 0, 160, -182, 24, 36, 'y');
      tube(black, -49, 110, -181, 25, 30, 'x');
      moving.tube(gun, 61, 8, -45, 8, 87, 'x');
      moving.ball(black, 106, 8, -45, 21, 21, 21);
    }
    if (id === 'shotgun') {
      tube(carbon, 0, -38, -465, 21, 503);
      moving.block(tan, 0, -36, -510, 76, 65, 207, 18);
      for (let i = 0; i < 12; i++) moving.block(black, 0, -35, -423 - i * 16, 80, 68, 6, 2);
      block(carbon, 0, 34, end + 65, 10, 43, 25);
      block(glow, 0, 57, end + 65, 8, 8, 8);
      for (let i = 0; i < 5; i++) {
        tube(copper, -47, -4, -58 - i * 36, 15, 78, 'y');
        tube(edge, -47, 31, -58 - i * 36, 16, 12, 'y');
      }
    }
    const clip = parts(mag);
    clip.block(black, 0, -123, -197, 63, 175, 94, 6);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) clip.block(gun, s * 32, -121, -165 - i * 21, 3, 150, 9);
    clip.block(copper, 0, -179, -197, 66, 13, 99);
  }
  batch(model);
  batch(mag);
  batch(action);
  mag.visible = id === 'rifle' || id === 'sniper';
  model.add(action, hand, mag);
  return { model, action, hand, mag };
}
