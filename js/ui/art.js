// 임시 그래픽 (실제 이미지가 없을 때 사용하는 코드 생성 SVG).
// 이미지 안에 글자를 넣지 않는다. 이미지 교체는 js/config/assets.js 에서 한다.

import { assetSrc } from '../config/assets.js';

let uid = 0;
const nextId = (p) => `${p}${++uid}`;

function longswordSvg(gemColor) {
  const blade = nextId('blade');
  const guard = nextId('guard');
  const grip = nextId('grip');
  return `
<svg viewBox="0 0 120 360" xmlns="http://www.w3.org/2000/svg" class="art-weapon" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="${blade}" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#5d6670"/>
      <stop offset="0.45" stop-color="#cfd8df"/>
      <stop offset="0.55" stop-color="#f4f8fb"/>
      <stop offset="1" stop-color="#7d8892"/>
    </linearGradient>
    <linearGradient id="${guard}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#ffe9a8"/>
      <stop offset="0.5" stop-color="#d49a2a"/>
      <stop offset="1" stop-color="#7a4f10"/>
    </linearGradient>
    <linearGradient id="${grip}" x1="0" x2="1">
      <stop offset="0" stop-color="#2a160b"/>
      <stop offset="0.5" stop-color="#5a3219"/>
      <stop offset="1" stop-color="#2a160b"/>
    </linearGradient>
  </defs>
  <path d="M60 4 L70 34 L70 252 L50 252 L50 34 Z" fill="url(#${blade})" stroke="#2b3036" stroke-width="1.2"/>
  <path d="M60 4 L60 252" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1"/>
  <rect x="57.5" y="44" width="5" height="196" rx="2.5" fill="#6e7a85" opacity="0.55"/>
  <path d="M18 258 Q24 248 36 252 L84 252 Q96 248 102 258 Q96 268 84 264 L36 264 Q24 268 18 258 Z"
        fill="url(#${guard})" stroke="#4a2f08" stroke-width="1.2"/>
  <circle cx="60" cy="258" r="6" fill="${gemColor}" stroke="#4a2f08" stroke-width="1.2"/>
  <circle cx="58" cy="256" r="2" fill="#fff" opacity="0.7"/>
  <rect x="53" y="264" width="14" height="62" rx="3" fill="url(#${grip})" stroke="#1a0d05" stroke-width="1"/>
  <g stroke="#c08a3a" stroke-opacity="0.55" stroke-width="1.4">
    <path d="M53 272 L67 280"/><path d="M53 284 L67 292"/><path d="M53 296 L67 304"/><path d="M53 308 L67 316"/>
  </g>
  <circle cx="60" cy="338" r="12" fill="url(#${guard})" stroke="#4a2f08" stroke-width="1.2"/>
  <circle cx="60" cy="338" r="5.5" fill="${gemColor}" stroke="#4a2f08" stroke-width="1"/>
  <circle cx="58.5" cy="336.5" r="1.8" fill="#fff" opacity="0.7"/>
</svg>`;
}

const WEAPON_ART = {
  longsword: longswordSvg,
};

export function anvilSvg() {
  const g = nextId('anvil');
  const top = nextId('anvilTop');
  return `
<svg viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg" class="art-anvil" preserveAspectRatio="xMidYMax meet">
  <defs>
    <linearGradient id="${g}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#4a4d55"/>
      <stop offset="0.4" stop-color="#2a2c31"/>
      <stop offset="1" stop-color="#121316"/>
    </linearGradient>
    <linearGradient id="${top}" x1="0" x2="1">
      <stop offset="0" stop-color="#7a6a5a"/>
      <stop offset="0.5" stop-color="#d7b98a"/>
      <stop offset="1" stop-color="#6a5a4a"/>
    </linearGradient>
  </defs>
  <path d="M14 24 Q40 16 74 18 L206 18 L226 22 L226 42 L186 46 Q164 52 164 64 L164 80 L196 92 L196 112 L52 112 L52 92 L84 80 L84 64 Q84 52 66 48 Q36 42 14 32 Z"
        fill="url(#${g})" stroke="#0a0a0c" stroke-width="2"/>
  <path d="M18 24 Q42 17 74 19 L206 19 L224 23" stroke="url(#${top})" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M60 104 L188 104" stroke="#000" stroke-opacity="0.4" stroke-width="3"/>
</svg>`;
}

export function hammerSvg() {
  const head = nextId('hHead');
  const wood = nextId('hWood');
  return `
<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" class="art-hammer">
  <defs>
    <linearGradient id="${head}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#8b8f98"/><stop offset="0.5" stop-color="#4b4e56"/><stop offset="1" stop-color="#1e2024"/>
    </linearGradient>
    <linearGradient id="${wood}" x1="0" x2="1">
      <stop offset="0" stop-color="#4a2a14"/><stop offset="0.5" stop-color="#8a5a32"/><stop offset="1" stop-color="#4a2a14"/>
    </linearGradient>
  </defs>
  <rect x="54" y="36" width="12" height="100" rx="5" fill="url(#${wood})" stroke="#24130a" stroke-width="1.5"/>
  <rect x="20" y="8" width="80" height="34" rx="6" fill="url(#${head})" stroke="#0d0e10" stroke-width="2"/>
  <rect x="20" y="8" width="12" height="34" rx="3" fill="#a9adb5" opacity="0.5"/>
</svg>`;
}

const NAV_PATHS = {
  forge: 'M3 8h13c0 3 2 4 5 4v1h-6v3l3 3H6l3-3v-3C6 13 4 11 3 8z',
  hunt: 'M5 3l9 9M19 3l-9 9M4 15l5 5M20 15l-5 5M7 18l-3 3M17 18l3 3',
  bag: 'M6 8h12l1 12H5L6 8zM9 8V6a3 3 0 0 1 6 0v2',
  codex: 'M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4zM5 18a2 2 0 0 1 2-2h11M9 8h5',
  rank: 'M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z',
};

export function navIconSvg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${NAV_PATHS[name] ?? ''}"/></svg>`;
}

function goldIconSvg() {
  return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#d9a531" stroke="#6b4808" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff0b5" stroke-opacity="0.7" stroke-width="1.3"/><circle cx="9" cy="8.5" r="1.6" fill="#fff6cf" opacity="0.8"/></svg>`;
}

function gemIconSvg() {
  return `<svg viewBox="0 0 24 24"><path d="M6 4h12l4 6-10 11L2 10z" fill="#3fc7e6" stroke="#0c4a5a" stroke-width="1.3" stroke-linejoin="round"/><path d="M2 10h20M8 4l4 17 4-17" stroke="#c9f6ff" stroke-opacity="0.65" stroke-width="1" fill="none"/></svg>`;
}

export function emblemSvg() {
  return `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#2a1b10" stroke="#c9963b" stroke-width="2"/><path d="M12 25 L24 13" stroke="#e7c27a" stroke-width="3" stroke-linecap="round"/><rect x="20" y="8" width="12" height="7" rx="1.5" transform="rotate(45 26 11.5)" fill="#e7c27a"/><path d="M11 29h18" stroke="#ff8a2a" stroke-width="2" stroke-linecap="round"/></svg>`;
}

const ICON_ART = { gold: goldIconSvg, gem: gemIconSvg };

function imgTag(src, cls) {
  const safe = String(src).replace(/"/g, '&quot;');
  return `<img src="${safe}" alt="" class="${cls}" draggable="false" />`;
}

/** 무기 그래픽: 에셋 경로가 있으면 이미지, 없으면 임시 SVG */
export function weaponArt(weaponId, gemColor) {
  const src = assetSrc('weapons', weaponId);
  if (src) return imgTag(src, 'art-weapon');
  const fn = WEAPON_ART[weaponId] ?? longswordSvg;
  return fn(gemColor);
}

export function anvilArt() {
  const src = assetSrc('props', 'anvil');
  return src ? imgTag(src, 'art-anvil') : anvilSvg();
}

export function iconArt(key) {
  const src = assetSrc('icons', key);
  if (src) return imgTag(src, 'art-icon');
  return ICON_ART[key]?.() ?? '';
}

export function backgroundSrc() {
  return assetSrc('backgrounds', 'forge');
}
