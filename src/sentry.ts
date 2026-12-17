import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batch } from './environment';

const fabric = new T.MeshStandardMaterial({ color: 0x484441, roughness: 0.94 });
const armor = new T.MeshStandardMaterial({ color: 0x22262c, roughness: 0.59, metalness: 0.32 });
const black = new T.MeshStandardMaterial({ color: 0x101114, roughness: 0.75 });
import type { Role } from './tactics';
const trims = {
  scout: new T.MeshStandardMaterial({ color: 0xed8e17, roughness: 0.68 }),
  marksman: new T.MeshStandardMaterial({ color: 0x9ebac3, roughness: 0.49, metalness: 0.24 }),
  guard: new T.MeshStandardMaterial({ color: 0xbf3819, roughness: 0.78 }),
};
const lens = new T.MeshStandardMaterial({
  color: 0xff5913,
  emissive: 0xff4207,
  emissiveIntensity: 1.1,
  metalness: 0.35,
  roughness: 0.22,
});
function body(parent: T.Group) {
  function part(geometry: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
    const m = new T.Mesh(geometry, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const panel = (mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.012) =>
    part(new RoundedBoxGeometry(w, h, d, 1, r), mat, x, y, z);
  const oval = (mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
    part(new T.SphereGeometry(1, 14, 10).scale(w, h, d), mat, x, y, z);
  return { panel, oval };
}
const skin = new T.MeshStandardMaterial({ color: 0x788475, roughness: 0.93 });
const infection = new T.MeshStandardMaterial({ color: 0xe13618, emissive: 0xa01803 });
function build(role: Role, infected: boolean) {
  const red = infected ? infection : trims[role];
  const model = new T.Group(),
    head = new T.Group(),
    arms = new T.Group(),
    legs: T.Group[] = [];
  const { panel, oval } = body(model),
    a = body(arms),
    h = body(head);
  oval(fabric, 0, 0.876, 0, 0.214, 0.153, 0.147);
  oval(fabric, 0, 1.23, 0, 0.248, 0.339, 0.16);
  panel(black, 0, 1, 0, 0.43, 0.089, 0.32);
  panel(armor, 0, 1.245, -0.032, 0.442, 0.392, 0.312, 0.056);
  panel(red, 0, 1.352, -0.179, 0.347, 0.125, 0.045);
  panel(black, 0, 1.353, -0.203, 0.226, 0.068, 0.012);
  for (let j = 0; j < 5; j++) panel(fabric, (j - 2) * 0.081, 1.139, -0.176, 0.072, 0.16, 0.075);
  for (const side of [-1, 1]) {
    panel(armor, 0.22 * side, 0.96, 0, 0.113, 0.148, 0.21);
    panel(black, 0.15 * side, 1.413, 0.008, 0.074, 0.106, 0.297, 0.026);
    const leg = new T.Group();
    leg.position.set(side * 0.116, 0.855, 0);
    const l = body(leg);
    l.oval(fabric, 0, -0.191, 0, 0.109, 0.273, 0.129);
    l.panel(armor, 0.087 * side, -0.205, 0, 0.066, 0.186, 0.18);
    l.oval(black, 0, -0.45, 0, 0.091, 0.123, 0.112);
    l.panel(armor, 0, -0.442, -0.071, 0.156, 0.17, 0.093, 0.032);
    l.oval(fabric, 0, -0.608, 0, 0.085, 0.209, 0.098);
    l.panel(black, 0, -0.735, 0, 0.161, 0.192, 0.19, 0.041);
    l.panel(armor, 0, -0.801, -0.04, 0.175, 0.097, 0.29, 0.025);
    l.panel(black, 0, -0.844, -0.04, 0.174, 0.033, 0.292);
    batch(leg);
    legs.push(leg);
    a.oval(fabric, 0.267 * side, -0.071, -0.061, 0.103, 0.185, 0.118).rotation.x = 0.34;
    a.panel(red, 0.26 * side, -0.018, -0.047, 0.193, 0.168, 0.222, 0.048);
    a.panel(black, 0.264 * side, -0.086, -0.046, 0.192, 0.035, 0.227);
    if (infected) {
      const x = side * 0.255;
      a.oval(skin, x, -0.15, -0.32, 0.085, 0.079, 0.23).rotation.x = 0.18;
      a.oval(skin, x, -0.116, -0.55, 0.07, 0.052, 0.093);
      for (let j = 0; j < 4; j++)
        a.oval(skin, x + (j - 1.5) * 0.032, -0.137, -0.637, 0.014, 0.017, 0.057).rotation.x = -0.39;
      h.oval(lens, side * 0.064, 0, -0.147, 0.03, 0.021, 0.019);
      continue;
    }
    a.oval(armor, 0.211 * side, -0.16, -0.239, 0.093, 0.092, 0.192).rotation.y = side * 0.47;
    a.oval(black, 0.108 * side, -0.123, -0.373, 0.085, 0.086, 0.104);
    h.oval(armor, 0.147 * side, 0, 0.017, 0.045, 0.091, 0.066);
    h.panel(red, 0.171 * side, 0, 0.014, 0.027, 0.067, 0.061);
  }
  if (infected) {
    h.oval(skin, 0, 0, 0, 0.154, 0.195, 0.161);
    h.oval(black, 0, -0.093, -0.138, 0.064, 0.059, 0.028);
    h.oval(infection, 0, -0.113, -0.158, 0.039, 0.023, 0.011);
    for (let j = 0; j < 7; j++)
      h.oval(j % 2 ? infection : armor, 0.105, 0.07 + j * 0.012, -0.055 + j * 0.018, 0.029, 0.04, 0.03);
  } else {
    a.panel(black, 0.068, -0.073, -0.333, 0.092, 0.109, 0.568);
    a.panel(armor, 0.068, -0.023, -0.308, 0.068, 0.033, 0.392);
    a.panel(black, 0.068, 0.013, -0.293, 0.053, 0.066, 0.089);
    a.panel(armor, 0.068, -0.174, -0.371, 0.065, 0.19, 0.091).rotation.x = 0.18;
    a.panel(armor, 0.068, -0.061, -0.637, 0.052, 0.052, 0.251);
    a.panel(black, 0.068, -0.061, -0.735, 0.07, 0.07, 0.1);
    a.panel(red, 0.068, -0.06, -0.703, 0.075, 0.075, 0.017);
    h.oval(black, 0, -0.025, 0, 0.139, 0.187, 0.141);
    h.oval(armor, 0, 0.061, 0.004, 0.17, 0.144, 0.17);
    h.panel(armor, 0, 0.07, -0.077, 0.318, 0.1, 0.222, 0.038);
    h.panel(red, 0, 0.115, -0.115, 0.078, 0.077, 0.095);
    h.panel(black, 0, 0, -0.126, 0.288, 0.098, 0.103, 0.029);
    h.panel(lens, 0, 0.002, -0.165, 0.253, 0.048, 0.035, 0.017);
    h.panel(armor, 0, -0.089, -0.125, 0.129, 0.099, 0.074, 0.031);
    for (let k = 0; k < 3; k++) h.panel(black, 0, -0.07 - k * 0.021, -0.162, 0.077, 0.009, 0.012);
    if (role === 'marksman') {
      a.panel(armor, 0.068, 0.028, -0.388, 0.062, 0.07, 0.21);
      a.panel(lens, 0.068, 0.028, -0.495, 0.041, 0.041, 0.01);
      a.panel(black, 0.068, -0.061, -0.876, 0.046, 0.046, 0.21);
    } else if (role === 'scout') {
      panel(red, 0, 1.23, 0.135, 0.29, 0.14, 0.065);
      h.panel(red, 0, 0.068, -0.195, 0.196, 0.024, 0.038);
    }
  }
  batch(model);
  batch(arms);
  batch(head);
  arms.position.y = 1.395;
  head.position.y = 1.624;
  head.traverse((o) => (o.userData.zone = 'head'));
  for (const limb of [...legs, arms]) limb.traverse((o) => (o.userData.zone = 'limb'));
  model.add(head, arms, ...legs);
  return model;
}
const templates: Partial<Record<Role | 'infected', T.Group>> = {};
export function sentry(role: Role, infected = false) {
  const source = (templates[infected ? 'infected' : role] ??= build(role, infected));
  const mesh = source.clone();
  const [head, arms, ...legs] = mesh.children.slice(-4);
  return { mesh, head, arms, legs };
}
