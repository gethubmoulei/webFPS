import type { Ordnance } from './ordnance';
import { deployment } from './tactics';
import type { Arsenal } from './combat';
import type { Player } from './player';
import type { Bot } from './bots';
import { HALF, SIZE, type World } from './world';
import { sectorAt, sectors } from './districts';
import { WEAPONS, type WeaponId, type GamePhase } from './config';
import { DamageIndicators, damageShape, screenAngle } from './damage-indicators';

import { icon, menu } from './menu';
export class HUD {
  root: HTMLDivElement;
  map: HTMLCanvasElement;
  private damageCanvas: HTMLCanvasElement;
  private damageCtx: CanvasRenderingContext2D;
  private damageIndicators = new DamageIndicators();
  private damageVisible = false;
  private el: Record<string, HTMLElement> = {};
  private cached: Record<string, string> = {};
  private lastMap = 0;
  constructor(app: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'interface';
    this.root.innerHTML = `${menu}
    <section id="combat">
      <div id="whiteout"></div><div id="wave"></div>
      <div id="scope"></div><div id="hurt"></div><canvas id="damage-ring"></canvas>
      <div class="radar" id="radar">
        <div class="map-title">荒漠城区 <span>108 × 108 M</span></div>
        <canvas id="minimap" width="720" height="720" aria-label="战术地图"></canvas>
        <div><b id="district"></b><small><b id="fps"></b> FPS</small></div>
        <div class="map-help"><span id="altitude"></span><small>Tab · 地图</small></div>
        <div class="map-key"><span>▲ 自己</span><span>● 敌人</span><span>■ 高台</span><span>↑ 上坡方向</span></div>
        </div>
      <div class="score">击杀 <b id="kills"></b> 阵亡 <b id="deaths"></b> 敌人 <b id="bots-alive"></b></div>
      <div id="kill-feed"></div>
      <div id="crosshair"><i></i><b></b></div><div id="hitmarker">×</div><div id="hit-info"></div>
      <div id="notice"></div>
      <div class="vitals">
        <div><span>✚</span> <strong id="health"></strong><small id="stance"></small><b id="protection"></b></div>
        <div class="track"><div id="health-fill"></div></div>
      </div>
      <div class="weapon">
        <div id="stock"></div><div class="slots"><span id="slot-rifle">1</span><span id="slot-pistol">2</span><span id="slot-sniper">3</span><span id="slot-shotgun">4</span><span id="slot-lmg">5</span></div>
        <div class="ammo"><div><b id="weapon-label"></b><br><span id="weapon-name"></span></div><strong id="ammo"></strong> / <b id="capacity"></b></div>
        <div id="reload-status"></div><div id="reload-fill"></div>
      </div>
      <div id="death-screen" hidden><span id="result">重新集结</span> <strong id="respawn-count"></strong> 秒后重新部署</div>
    </section>`;
    app.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[id]').forEach((e) => (this.el[e.id] = e));
    this.map = this.el.minimap as HTMLCanvasElement;
    this.damageCanvas = this.el['damage-ring'] as HTMLCanvasElement;
    this.damageCtx = this.damageCanvas.getContext('2d')!;
    for (const [trigger, id] of [
      ['options', 'settings'],
      ['loadout', 'armory'],
    ]) {
      const panel = this.el[id] as HTMLDialogElement;
      this.el[trigger].onclick = () => panel.showModal();
      const dismiss = () => {
        panel.close();
        this.el.start.focus();
      };
      panel.oncancel = (event) => {
        event.preventDefault();
        dismiss();
      };
      panel.querySelector('button')!.onclick = dismiss;
      panel.onclick = (e) => {
        const r = panel.getBoundingClientRect();
        if (
          e.target === panel &&
          (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        )
          dismiss();
      };
    }
    this.el.fullscreen.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        this.error('当前浏览器不支持全屏');
      }
    };
    document.addEventListener('fullscreenchange', () => {
      const active = !!document.fullscreenElement,
        button = this.el.fullscreen;
      button.innerHTML = icon(active ? 'shrink' : 'full');
      button.title = active ? '退出全屏' : '进入全屏';
      button.setAttribute('aria-label', button.title);
    });
    document.addEventListener('keydown', (e) => {
      if (this.el.menu.hidden || e.repeat) return;
      if (e.code === 'KeyM') this.el.sound.click();
      if (
        e.code === 'Enter' &&
        !this.root.querySelector('dialog[open]') &&
        !(e.target instanceof HTMLButtonElement)
      )
        this.el.start.click();
    });
    try {
      this.motion.checked = localStorage.getItem('range07.motion') !== 'off';
    } catch {}
    this.motion.onchange = () => {
      try {
        localStorage.setItem('range07.motion', this.motion.checked ? 'on' : 'off');
      } catch {}
    };
  }
  get motion() {
    return this.el.motion as HTMLInputElement;
  }
  onWeapon(
    arsenal: Arsenal,
    fn: (id: WeaponId) => void,
    render: (id: WeaponId, canvas: HTMLCanvasElement, yaw: number, pitch: number) => void,
  ) {
    const choices = this.el.armory.querySelectorAll<HTMLButtonElement>('.choice');
    const canvas = this.el.preview as HTMLCanvasElement;
    let id = arsenal.selected,
      yaw = 0.22,
      pitch = 0.1;
    const show = (weapon: WeaponId) => {
      if (id !== weapon) {
        yaw = 0.22;
        pitch = 0.1;
      }
      id = weapon;
      this.setText('model-name', WEAPONS[id].label);
      const w = WEAPONS[id];
      this.setText(
        'stats',
        [
          Math.round(60 * w.rate) + ' 发/分',
          w.reload + ' 秒装填',
          w.minDamageFactor === 1
            ? '全程无衰减'
            : w.falloffStart + '–' + w.falloffEnd + ' m 衰减至 ' + Math.round(w.damage * w.minDamageFactor),
        ].join('   ·   '),
      );
      render(id, canvas, yaw, pitch);
    };
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (e) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      yaw += e.movementX * 0.012;
      pitch = Math.max(-1.45, Math.min(1.45, pitch + e.movementY * 0.01));
      show(id);
    };
    choices.forEach((c) => (c.onmouseenter = c.onfocus = () => show(c.dataset.weapon as WeaponId)));
    this.el.loadout.addEventListener('click', () => {
      show(arsenal.selected);
      choices.forEach((c) => {
        const active = c.dataset.weapon === arsenal.selected;
        c.setAttribute('aria-pressed', String(active));
        c.querySelector('em')!.textContent = active ? '已装备' : '装备';
      });
    });
    choices.forEach(
      (c) =>
        (c.onclick = () => {
          fn(c.dataset.weapon as WeaponId);
          (this.el.armory as HTMLDialogElement).close();
          this.el.start.focus();
        }),
    );
  }
  onMode(fn: () => void, music: (v: number) => void) {
    this.el.alternate.onclick = fn;
    const slider = this.el.music as HTMLInputElement;
    try {
      slider.value = localStorage.getItem('range07.music') ?? '48';
    } catch {}
    const apply = () => {
      this.setText('music-value', slider.value + '%');
      music(Number(slider.value) / 100);
    };
    slider.oninput = () => {
      apply();
      try {
        localStorage.setItem('range07.music', slider.value);
      } catch {}
    };
    apply();
  }
  tactical(gear: Ordnance, wave: number, delay: number, kills: number) {
    const { frag, flash, smoke } = gear.stock;
    this.setText('stock', `G 手雷 ×${frag}    Q 闪光 ×${flash}    E 烟雾 ×${smoke}`);
    this.el.whiteout.style.opacity = String(Math.min(0.96, gear.blind * 1.12));
    this.setText(
      'wave',
      wave ? (delay ? `区域肃清  /  ${Math.ceil(delay)} 秒后补给` : `感染生存  /  第 ${wave} 波`) : '',
    );
    this.setText('result', wave ? `第 ${wave} 波 · 击杀 ${kills} · 从首波重开` : '重新集结');
  }
  onStart(fn: () => void) {
    this.el.start.addEventListener('click', fn);
  }
  onSound(fn: () => void) {
    this.el.sound.addEventListener('click', fn);
  }

  onSensitivity(value: number, fn: (value: number) => void) {
    const slider = this.el['mouse-sensitivity'] as HTMLInputElement;
    const display = () => {
      const text = `${Number(slider.value).toFixed(1)} 倍`;
      this.setText('sensitivity-value', text);
      slider.setAttribute('aria-valuetext', text);
    };
    slider.value = String(value);
    display();
    slider.addEventListener('input', () => {
      display();
      fn(Number(slider.value));
    });
  }
  setText(id: string, value: string) {
    if (this.cached[id] !== value) {
      this.el[id].textContent = value;
      this.cached[id] = value;
    }
  }
  hitmarker(damage: number, headshot: boolean, distance: number, pellets = 1, killed = false) {
    const count = pellets > 1 ? ` · ${pellets} 弹丸` : '';
    this.el['hit-info'].textContent =
      `${killed ? '击杀  ' : ''}${headshot ? '爆头 ' : ''}${damage}${count} · ${Math.round(distance)}m`;
    this.el.hitmarker.classList.toggle('headshot', headshot);
    this.el.hitmarker.classList.toggle('fatal', killed);
    this.el.hitmarker.animate([{ scale: 1.35 }, { scale: 1 }], { duration: 135, easing: 'ease-out' });
    this.el['hit-info'].classList.toggle('headshot', headshot);
  }
  aiming(aiming: boolean, scope: number) {
    this.root.classList.toggle('aiming', aiming);
    this.root.classList.toggle('scoped', scope > 0.6);
    if (scope > 0.6) {
      this.el.scope.style.opacity = String(Math.min(1, (scope - 0.6) / 0.18));
      this.el.scope.style.transform = 'translate(-50%, -50%) scale(' + (0.72 + scope * 0.28) + ')';
    }
  }
  hitFrom(bearing: number, damage: number) {
    this.damageIndicators.add(bearing, damage);
  }
  updateDamage(dt: number, yaw: number) {
    this.damageIndicators.update(dt);
    const active = this.damageIndicators.marks.length > 0;
    if (!active && !this.damageVisible) return;
    this.drawDamage(yaw);
    this.damageVisible = active;
  }
  clearDamage() {
    this.damageIndicators.clear();
    this.damageCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.damageCtx.clearRect(0, 0, this.damageCanvas.width, this.damageCanvas.height);
    this.damageVisible = false;
  }
  private drawDamage(yaw: number) {
    const width = innerWidth,
      height = innerHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.max(1, Math.round(width * dpr)),
      pixelHeight = Math.max(1, Math.round(height * dpr));
    if (this.damageCanvas.width !== pixelWidth || this.damageCanvas.height !== pixelHeight) {
      this.damageCanvas.width = pixelWidth;
      this.damageCanvas.height = pixelHeight;
    }
    const ctx = this.damageCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!this.damageIndicators.marks.length) return;
    const cx = width / 2,
      cy = height / 2;
    const base = Math.min(width, height) * 0.13;
    const inner = base * 0.9;
    ctx.shadowColor = '#ff2a1a';
    for (const mark of this.damageIndicators.marks) {
      const shape = damageShape(mark.severity);
      const fade = Math.min(1, mark.life / 0.45);
      const angle = screenAngle(mark.bearing, yaw) - Math.PI / 2;
      const outer = base * shape.outerScale;
      const gradient = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
      gradient.addColorStop(0, 'rgba(255,85,60,0)');
      gradient.addColorStop(0.55, `rgba(255,55,38,${shape.alpha * fade * 0.75})`);
      gradient.addColorStop(1, `rgba(255,30,22,${shape.alpha * fade})`);
      ctx.fillStyle = gradient;
      ctx.shadowBlur = (10 + 12 * mark.severity) * fade;
      ctx.beginPath();
      ctx.arc(cx, cy, inner, angle - shape.halfAngle, angle + shape.halfAngle);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  muted(value: boolean) {
    const button = this.el.sound;
    button.innerHTML = icon(value ? 'mute' : 'volume');
    button.setAttribute('aria-label', value ? '开启音效' : '关闭音效');
    button.title = button.getAttribute('aria-label') + ' (M)';
  }
  phase(phase: GamePhase, wave = 0) {
    this.setText('alternate-label', wave ? '自由交战' : '感染生存');
    this.el.alternate.querySelector('small')!.textContent = phase === 'paused' ? '新对局' : '无尽波次';
    this.setText('mode-label', wave ? '感染生存' : '自由交战');
    this.setText('mode-info', wave ? '第 ' + wave + ' 波' : deployment.length + ' 名人机');
    this.root.classList.toggle('playing', phase === 'playing');
    this.root.classList.toggle('paused', phase === 'paused');
    if (phase === 'paused') this.el.start.focus();
    this.el.menu.hidden = phase === 'playing';
    this.setText('phase-label', phase === 'paused' ? '训练暂停' : '战术训练场');
    this.setText('status', phase === 'paused' ? '已暂停' : '系统就绪');
    this.setText('start-help', '');
    this.setText('start-label', phase === 'paused' ? '继续训练' : '开始训练');
    (this.el.start as HTMLButtonElement).disabled = false;
    if (phase !== 'playing') {
      this.root.classList.remove('aiming', 'scoped');
      this.clearDamage();
    }
  }
  error(message: string) {
    this.setText('start-help', message);
    (this.el.start as HTMLButtonElement).disabled = false;
  }
  feed(text: string) {
    this.setText('kill-feed', text);
  }
  update(
    player: Player,
    arsenal: Arsenal,
    bots: Bot[],
    kills: number,
    deaths: number,
    hitTime: number,
    feedTime: number,
    fps: number,
  ) {
    this.setText('kills', String(kills).padStart(2, '0'));
    this.setText('deaths', String(deaths).padStart(2, '0'));
    this.setText('bots-alive', String(bots.filter((b) => b.health.alive).length));
    const health = Math.round(player.health.value);
    this.setText('health', String(health));
    this.el['health-fill'].style.width = `${player.health.value}%`;
    this.el['health-fill'].classList.toggle('low', health <= 30);
    this.el['health-fill'].classList.toggle('regen', player.regenerating);
    this.setText(
      'stance',
      !player.health.alive
        ? '阵亡'
        : player.crouched
          ? '下蹲'
          : !player.grounded
            ? '跳跃'
            : player.sprinting
              ? '奔跑'
              : '站立',
    );
    this.setText(
      'protection',
      player.protection > 0
        ? `保护 ${player.protection.toFixed(1)}s`
        : player.regenerating
          ? '恢复中'
          : !player.health.alive
            ? '生命体征消失'
            : health <= 30
              ? '生命垂危'
              : health < 100
                ? `恢复 ${Math.ceil(player.regenDelayRemaining)}s`
                : '状态正常',
    );
    this.root.classList.toggle('reflex', arsenal.selected === 'rifle' || arsenal.selected === 'lmg');
    const weapon = arsenal.config,
      ammo = arsenal.ammo[arsenal.selected],
      reloading = arsenal.reloading;
    this.setText('weapon-name', weapon.name);
    this.setText('weapon-label', weapon.label);
    this.setText('ammo', String(ammo).padStart(2, '0'));
    this.setText('capacity', String(weapon.capacity));
    this.setText(
      'reload-status',
      reloading
        ? weapon.reloadStyle === 'shell'
          ? `装填 ${ammo}/${weapon.capacity} · ${arsenal.reloadRemaining.toFixed(1)}s`
          : `换弹中 ${arsenal.reloadRemaining.toFixed(1)}s`
        : weapon.bolt && arsenal.boltRemaining > 0
          ? `拉栓中 ${arsenal.boltRemaining.toFixed(1)}s`
          : ammo === 0
            ? '按 R 装填弹药'
            : '备用弹药 ∞',
    );
    this.el['reload-fill'].style.width = reloading
      ? `${(1 - arsenal.reloadRemaining / weapon.reload) * 100}%`
      : '0%';
    this.el['slot-rifle'].classList.toggle('active-slot', arsenal.selected === 'rifle');
    this.el['slot-pistol'].classList.toggle('active-slot', arsenal.selected === 'pistol');
    this.el['slot-sniper'].classList.toggle('active-slot', arsenal.selected === 'sniper');
    this.el['slot-shotgun'].classList.toggle('active-slot', arsenal.selected === 'shotgun');
    this.el['slot-lmg'].classList.toggle('active-slot', arsenal.selected === 'lmg');
    this.el.hurt.style.opacity = String(player.damageFlash);
    this.el.hitmarker.style.opacity = String(Math.min(1, hitTime * 8));
    this.el['hit-info'].style.opacity = String(Math.min(1, hitTime * 6));
    this.el['kill-feed'].style.opacity = feedTime > 0 ? '1' : '0';
    this.el['death-screen'].hidden = player.health.alive;
    this.setText('respawn-count', String(Math.max(1, Math.ceil(player.respawnRemaining))));
    this.setText(
      'notice',
      !player.health.alive
        ? ''
        : reloading
          ? weapon.reloadStyle === 'shell'
            ? '正在逐发装填'
            : '正在装填弹药'
          : weapon.bolt && arsenal.boltRemaining > 0
            ? '拉栓中'
            : ammo === 0
              ? '弹匣已空 · 按 R 换弹'
              : '',
    );
    this.el.crosshair.style.setProperty(
      '--gap',
      (player.sprinting ? 15 : player.moving ? 10 : player.crouched ? 4 : 6) +
        arsenal.heat * 9 +
        Math.min(1, arsenal.cooldown * weapon.rate) * 8 +
        'px',
    );
    this.setText('fps', String(Math.round(fps)));
  }
  drawMap(world: World, player: Player, bots: Bot[], yaw: number, now: number, expanded = false) {
    const radar = this.el.radar;
    if (now - this.lastMap < 0.09 && radar.classList.contains('expanded') === expanded) return;
    radar.classList.toggle('expanded', expanded);
    this.lastMap = now;
    const pos = player.feet;
    this.setText('district', sectorAt(pos.x, pos.z).name);
    this.setText('altitude', 'H  +' + Math.max(0, pos.y).toFixed(1) + ' m');
    const ctx = this.map.getContext('2d')!,
      mid = this.map.width / 2;
    ctx.letterSpacing = '0px';
    ctx.fillStyle = '#11191d';
    ctx.fillRect(0, 0, mid * 2, mid * 2);
    ctx.save();
    ctx.translate(mid, mid);
    const scale = (mid * 2) / (SIZE + 6);
    ctx.scale(scale, scale);
    ctx.lineWidth = 0.12;
    ctx.strokeStyle = '#40505a';
    for (let i = -HALF; i <= HALF; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, -HALF);
      ctx.lineTo(i, HALF);
      ctx.moveTo(-HALF, i);
      ctx.lineTo(HALF, i);
      ctx.stroke();
    }
    for (const item of world.solids.children) {
      const mesh = item as import('three').Mesh;
      if (mesh.position.y < 0 || (mesh.geometry.type !== 'BoxGeometry' && !mesh.userData.radius)) continue;
      const { x, y, z } = mesh.position;
      if (mesh.userData.radius) {
        ctx.fillStyle = '#707d85';
        ctx.beginPath();
        ctx.arc(x, z, mesh.userData.radius, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const b = mesh.geometry.boundingBox!;
      if (y + b.min.y > 2.4) continue;
      ctx.fillStyle = y + b.max.y > 2 ? '#667581' : '#414f59';
      ctx.fillRect(x + b.min.x, z + b.min.z, b.max.x - b.min.x, b.max.z - b.min.z);
    }
    for (const { x, w, z0, z1, y0, y1 } of world.surfaces) {
      const flat = y0 === y1;
      ctx.fillStyle = flat ? '#318582cc' : '#93552d';
      ctx.fillRect(x - w / 2, z0, w, z1 - z0);
      ctx.strokeStyle = flat ? '#81cbc4' : '#ff9b5a';
      ctx.lineWidth = 0.23;
      ctx.strokeRect(x - w / 2, z0, w, z1 - z0);
      if (flat) {
        if (expanded && w > 7) {
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 2.05px Consolas';
          ctx.textAlign = 'center';
          ctx.fillText('+' + y1, x, (z0 + z1) / 2 + 0.5);
        }
      } else {
        const s = Math.sign(z1 - z0);
        ctx.strokeStyle = '#ffcd97';
        ctx.lineWidth = 0.45;
        for (let k = 1; k <= 3; k++) {
          const z = z0 + ((z1 - z0) * k) / 4;
          ctx.beginPath();
          ctx.moveTo(x - 1.2, z);
          ctx.lineTo(x, z + s * 1.3);
          ctx.lineTo(x + 1.2, z);
          ctx.stroke();
        }
      }
    }
    if (expanded) {
      ctx.font = 'bold 2.35px Microsoft YaHei';
      ctx.textAlign = 'center';
      for (const { x, z, name } of sectors) {
        ctx.fillStyle = '#0e151bea';
        ctx.fillRect(x - 6.2, z - 2.2, 12.4, 4.25);
        ctx.fillStyle = '#fff';
        ctx.fillText(name, x, z + 0.75);
      }
    }
    for (const bot of bots)
      if (bot.health.alive && !bot.obscured) {
        ctx.beginPath();
        ctx.arc(bot.position.x, bot.position.z, expanded ? 0.92 : 1.46, 0, Math.PI * 2);
        ctx.fillStyle = '#ff542d';
        ctx.fill();
        ctx.lineWidth = 0.24;
        ctx.strokeStyle = '#2c120b';
        ctx.stroke();
      }
    ctx.translate(pos.x, pos.z);
    ctx.rotate(-yaw);
    const r = expanded ? 1.2 : 1.95;
    ctx.scale(r, r);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -1.68);
    ctx.lineTo(-1.19, 1.2);
    ctx.lineTo(0, 0.76);
    ctx.lineTo(1.19, 1.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#08151c';
    ctx.lineWidth = 0.16;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#dbe4e5';
    ctx.font = 'bold 16px Consolas';
    ctx.textAlign = 'left';
    ctx.fillText('N ↑', 13, 17);
  }
}
