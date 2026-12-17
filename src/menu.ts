import { deployment } from './tactics';
import { MOUSE_SENSITIVITY, WEAPONS, WEAPON_ORDER } from './config';

const paths = {
  play: 'M12 2v5m0 10v5M2 12h5m10 0h5 M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M11 12h2',
  weapon: 'M1 9h5l2 1h10v3h-6l1 4-2 1-2-5H8l-1 4H5l1-5H4l-3 2z M18 11.5h5M10 10V8h4v2M16 10V8',
  settings: 'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h5m4 0h9M7 4h4v4H7zM14 10h4v4h-4zM8 16h4v4H8z',
  volume: 'M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6 M19 6q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5',
  full: 'M3 9V3h6M15 3h6v6m0 6v6h-6m-6 0H3v-6',
  shrink: 'M9 3v6H3M15 3v6h6M9 21v-6H3m12 6v-6h6',
  map: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13zM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  bots: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2zM17 5q5 3 0 6m1 3q4 0 4 6',
  close: 'M5 5l14 14M19 5 5 19',
  next: 'M9 5l7 7-7 7',
  enter: 'M20 5v10H4m5-5-5 5 5 5',
};
export const icon = (name: keyof typeof paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

const title = `<svg viewBox="0 0 499 100" role="img" aria-label="RANGE 07">
  <defs>
    <filter id="wear" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".45 .75" numOctaves="3" seed="17"/>
      <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 10 0 -2.1"/>
    </filter>
    <mask id="paint"><rect width="100%" height="100%" fill="white" filter="url(#wear)"/></mask>
  </defs>
  <g fill="currentColor" mask="url(#paint)" fill-rule="evenodd">
    <path d="M0 0h54l12 12v37l-11 10 14 41H44L32 63h-8v37H0V54h8l-8-5zm24 20v23h18V20z"/>
    <path d="M71 100 90 0h36l19 100h-25l-3-19H98l-3 19zm30-39h13l-6-41z"/>
    <path d="M150 100V0h23l23 53V0h22v100h-23l-23-51v51z"/>
    <path d="M227 12 239 0h44l12 12v20h-24V21h-20v58h20V62h-11V43h35v45l-12 12h-44l-12-12z"/>
    <path d="M304 0h59v21h-35v18h30v21h-30v19h35v21h-59z"/>
    <path fill="#ff7026" d="M381 12 393 0h42l12 12v76l-12 12h-42l-12-12zm24 9v58h18V21zM453 0h46v21l-21 79h-25l22-79h-22z"/>
  </g></svg>`;

const bindings = [
  ['W A S D', '移动'],
  ['鼠标左键', '射击'],
  ['Shift', '奔跑'],
  ['鼠标右键', '瞄准'],
  ['Space', '跳跃'],
  ['R', '换弹'],
  ['C', '下蹲'],
  ['1 – 5 / 滚轮', '切换武器'],
  ['G', '破片手雷'],
  ['Q', '闪光弹'],
  ['E', '烟雾弹'],
  ['Esc', '暂停'],
  ['M', '音效'],
  ['Tab', '战术地图'],
];
export const menu = `
<section id="menu">
  <div class="embers">${Array.from({ length: 20 }, (_, i) => `<i style="left:${(i * 47) % 99}%;animation-delay:-${i * 1.27}s;animation-duration:${6 + (i % 5)}s"></i>`).join('')}</div>
  <header>
    <div class="insignia"><svg viewBox="0 0 50 44" fill="currentColor" aria-hidden="true"><path d="M1 3h48l-4 9H16l4 8h15l-4 8H16zM43 16 30 41H20l13-25z" fill-rule="evenodd"/></svg>战术训练系统</div>
    <div class="tools"><button id="sound" title="关闭音效 (M)" aria-label="关闭音效">${icon('volume')}</button><button id="fullscreen" title="进入全屏" aria-label="进入全屏">${icon('full')}</button></div>
  </header>
  <main>
    <h1>${title}</h1>
    <div class="subtitle"><i></i><span id="phase-label">战术训练场</span><b></b></div>
    <nav>
      <button id="start">${icon('play')}<strong id="start-label">开始训练</strong><kbd>ENTER ${icon('enter')}</kbd></button>
      <button id="alternate">${icon('bots')}<span id="alternate-label">感染生存</span><small>无尽波次</small></button>
      <button id="loadout">${icon('weapon')}武器库${icon('next')}</button>
      <button id="options">${icon('settings')}操作设置${icon('next')}</button>
    </nav>
    <p id="start-help" role="alert"></p>
  </main>
  <footer>
    <span>${icon('map')}荒漠城区</span><span>${icon('play')}<b id="mode-label">自由交战</b></span><span>${icon('bots')}<b id="mode-info">${deployment.length} 名人机</b></span>
    <small><i></i><b id="status">系统就绪</b> <em>V2.1</em></small>
  </footer>
  <dialog id="settings">
    <div class="heading">${icon('settings')}操作设置<button aria-label="关闭">${icon('close')}</button></div>
    <label for="mouse-sensitivity">鼠标灵敏度<output id="sensitivity-value"></output></label>
    <input id="mouse-sensitivity" type="range" min="${MOUSE_SENSITIVITY.min}" max="${MOUSE_SENSITIVITY.max}" step="${MOUSE_SENSITIVITY.step}">
    <label for="music">背景音乐<output id="music-value"></output></label>
    <input id="music" type="range" min="0" max="100" value="48">
    <small class="credits">音乐 · Scott Buckley（CC BY 4.0）<br>Legionnaire / The Encounter · www.scottbuckley.com.au<br>枪声 · Vincent Sevedge（CC BY 3.0） · <a href="./audio/CREDITS.txt" target="_blank" rel="noopener">音频来源与许可</a></small>
    <label for="motion">镜头晃动<input type="checkbox" id="motion" checked></label>
    <div class="bindings">${bindings.map(([key, action]) => `<div>${action}<kbd>${key}</kbd></div>`).join('')}</div>
  </dialog>
  <dialog id="armory">
    <div class="heading">${icon('weapon')}武器库<button aria-label="关闭">${icon('close')}</button></div>
    <div class="preview"><canvas id="preview" width="1024" height="360" aria-label="可拖动旋转的武器模型"></canvas>
      <strong id="model-name"></strong><small>拖动旋转</small></div>
    <p id="stats"></p>
    ${WEAPON_ORDER.map((id, i) => {
      const w = WEAPONS[id];
      return `<button class="choice" data-weapon="${id}"><kbd>0${i + 1}</kbd><span>${w.name}<small>${w.label}</small></span>
        <span>伤害 <b>${w.damage}${w.pellets ? ' × ' + w.pellets : ''}</b></span><span>弹匣 <b>${w.capacity}</b></span><em>装备</em></button>`;
    }).join('')}
  </dialog>
</section>`;
