import * as T from 'three';

// Tileable cloud noise sampled at several scales in a camera-centred dome.
function clouds(scene: T.Scene) {
  const bytes = new Uint8Array(256 * 256);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.random() * 256;
  const map = new T.DataTexture(bytes, 256, 256, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: { noiseMap: { value: map } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      varying vec3 direction;
      void main(){
        vec3 d=normalize(direction);
        vec2 uv=d.xz/(max(d.y,0.)+.08)*.024;
        float n=0., weight=.49;
        for(int i=0;i<7;i++){
          n+=weight*texture2D(noiseMap,uv).r;
          uv=mat2(1.62,1.27,-1.27,1.62)*uv;
          weight*=.53;
        }
        float sun=distance(d,normalize(vec3(-.55,.45,-.85)));
        float cloud=smoothstep(.32,.68,n);
        float depth=smoothstep(.01,.58,d.y);
        vec3 dark=mix(vec3(.67,.53,.43),vec3(.12,.18,.26),depth);
        vec3 lit=mix(vec3(1.,.82,.61),dark,cloud);
        float fade=smoothstep(.03,.36,sun)*smoothstep(.055,.32,d.y);
        gl_FragColor=vec4(lit,fade*(.15+.66*cloud));
        #include <colorspace_fragment>
      }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(1, 28, 16), material);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);
}
function hazeMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  for (let j = 0; j < 160; j++) {
    const x = 128 + (Math.random() - 0.5) * 153,
      y = 128 + (Math.random() - 0.5) * 145,
      r = Math.random() * 48;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, '#fff6');
    g.addColorStop(1, '#fff0');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new T.CanvasTexture(canvas);
}
function scrub(scene: T.Scene) {
  const pos: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 1630; i++) {
    const x = Math.random() * 106 - 53,
      z = Math.random() * 106 - 53;
    if (Math.abs(x) < 5 || (Math.abs(x) < 23 && Math.abs(z) < 23 && Math.random() < 0.79)) continue;
    const height = 0.1 + Math.random() ** 2 * 0.4;
    for (let blade = 0; blade < 28; blade++) {
      const a = Math.random() * 6.28,
        l = height * (0.26 + Math.random() * 0.89),
        h = l * (0.29 + Math.random() * 0.63);
      const dx = Math.cos(a),
        dz = Math.sin(a),
        w = l * 0.06;
      const bx = x + dx * l * 0.35,
        bz = z + dz * l * 0.35;
      const t = Math.random() * 0.45 + 0.46;
      pos.push(
        bx - w * dz,
        0,
        bz + w * dx,
        bx + w * dz,
        0,
        bz - w * dx,
        bx + dx * l * 0.43 + 0.05,
        h,
        bz + dz * l * 0.43
      );
      colors.push(0.077, 0.048, 0.022, 0.12, 0.08, 0.04, t * 0.61, t * 0.46, t * 0.17);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const grass = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  grass.receiveShadow = grass.castShadow = true;
  scene.add(grass);
}
function pennant(scene: T.Scene, x: number, y: number, z: number) {
  const pole = new T.Mesh(new T.CylinderGeometry(0.036, 0.046, 4, 10), new T.MeshStandardMaterial({ color: 0x242629 }));
  pole.position.set(x, y + 2, z);
  scene.add(pole);
  const cloth = new T.PlaneGeometry(2.6, 1.42, 18, 10);
  const flag = new T.Mesh(cloth, new T.MeshStandardMaterial({ side: T.DoubleSide, color: 0xce4818, roughness: 1 }));
  flag.position.set(x + 1.3, y + 3.2, z);
  flag.castShadow = true;
  scene.add(flag);
  const p = cloth.attributes.position,
    base = p.array.slice();
  return (time: number) => {
    for (let i = 0; i < p.count; i++) {
      const u = base[i * 3] + 1.3,
        v = base[i * 3 + 1];
      const ripple = Math.sin(u * 4.5 - time * 5 + v * 0.7) * 0.13 + Math.cos(u * 2.5 - time * 3) * 0.18;
      p.setXYZ(i, u - 1.3, v + u * (ripple * 0.22 - 0.115), ripple * u * 0.58);
    }
    p.needsUpdate = true;
    cloth.computeVertexNormals();
  };
}

export class Atmosphere {
  private wind: ((time: number) => void)[];
  private dust: T.Points;
  private haze: T.Sprite[] = [];
  constructor(scene: T.Scene) {
    clouds(scene);
    scrub(scene);
    this.wind = [pennant(scene, -12, 4.5, -6), pennant(scene, 11, 4.5, 12), pennant(scene, 8, 8.6, -30)];
    const g = new T.BufferGeometry();
    const pos = Array.from({ length: 720 }, () => [
      (Math.random() - 0.5) * 116,
      Math.random() * 9,
      (Math.random() - 0.5) * 116,
    ]).flat();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    this.dust = new T.Points(
      g,
      new T.PointsMaterial({
        color: 0xffdf9a,
        size: 0.026,
        transparent: true,
        opacity: 0.35,
        blending: T.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(this.dust);
    const map = hazeMap();
    for (let i = 0; i < 16; i++) {
      const s = new T.Sprite(
        new T.SpriteMaterial({ map, color: 0xffdcad, transparent: true, depthWrite: false, opacity: 0.13 })
      );
      s.scale.set(15 + Math.random() * 7, 2 + Math.random() * 4, 1);
      s.position.set(0, Math.random() * 1.25, Math.sin(i * 8.7) * 47);
      this.haze.push(s);
      scene.add(s);
    }
  }
  update(t: number) {
    this.wind.forEach((update) => update(t));
    this.dust.position.set(Math.sin(t * 0.26) * 4, 0.44 * Math.cos(t * 0.83), Math.sin(t * 0.32) * 1.7);
    this.haze.forEach((s, i) => {
      const x = ((t * 0.97 + i * 13) % 116) - 58;
      s.position.x = x;
      s.material.opacity = 0.091 * Math.min(1, (58 - Math.abs(x)) * 0.16);
    });
  }
}
