// 임시 그래픽 (실제 이미지가 없을 때 사용하는 코드 생성 SVG).
// 이미지 안에 글자를 넣지 않는다. 이미지 교체는 js/config/assets.js 에서 한다.

import { assetSrc } from '../config/assets.js';

let uid = 0;
const nextId = (p) => `${p}${++uid}`;

// ── 무기 공통 부품 (viewBox 0 0 120 360, 칼끝이 위, 손잡이/자루 끝이 아래) ──

const GOLD = ['#ffe9a8', '#d49a2a', '#7a4f10'];
const STEEL = ['#5d6670', '#cfd8df', '#f4f8fb', '#7d8892'];

function vGrad(id, stops) {
  const n = stops.length - 1;
  return `<linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1">${stops
    .map((c, i) => `<stop offset="${i / n}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
}
function hGrad(id, stops) {
  const n = stops.length - 1;
  return `<linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">${stops
    .map((c, i) => `<stop offset="${i / n}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
}

function gem(cx, cy, r, color) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="#3a2406" stroke-width="1.1"/>
  <circle cx="${cx - r * 0.3}" cy="${cy - r * 0.3}" r="${r * 0.32}" fill="#fff" opacity="0.7"/>`;
}

/** 손잡이 + 폼멜 (y 264 ~ 350) */
function hilt(gripId, guardId, gemColor, { gripTop = 264, len = 62 } = {}) {
  const wraps = [];
  for (let y = gripTop + 8; y < gripTop + len - 6; y += 12) wraps.push(`<path d="M53 ${y} L67 ${y + 8}"/>`);
  return `
  <rect x="53" y="${gripTop}" width="14" height="${len}" rx="3" fill="url(#${gripId})" stroke="#1a0d05" stroke-width="1"/>
  <g stroke="#c08a3a" stroke-opacity="0.55" stroke-width="1.4">${wraps.join('')}</g>
  <circle cx="60" cy="${gripTop + len + 12}" r="12" fill="url(#${guardId})" stroke="#4a2f08" stroke-width="1.2"/>
  ${gem(60, gripTop + len + 12, 5.5, gemColor)}`;
}

function svgWrap(defs, body) {
  return `<svg viewBox="0 0 120 360" xmlns="http://www.w3.org/2000/svg" class="art-weapon" preserveAspectRatio="xMidYMid meet"><defs>${defs}</defs>${body}</svg>`;
}

/** 곧은 양날검 계열 (장검 / 대검 / 룬 블레이드) */
function straightSword(gemColor, o) {
  const blade = nextId('blade');
  const guard = nextId('guard');
  const grip = nextId('grip');
  const hw = o.bladeWidth / 2;
  const tipLen = o.tipLen ?? 30;
  const gw = o.guardHalf ?? 42;
  const defs = hGrad(blade, o.bladeStops ?? STEEL) + vGrad(guard, o.guardStops ?? GOLD) + hGrad(grip, o.gripStops ?? ['#2a160b', '#5a3219', '#2a160b']);
  const runes = (o.runes ?? [])
    .map(
      (y) =>
        `<path d="M60 ${y - 7} L64 ${y} L60 ${y + 7} L56 ${y} Z" fill="${o.runeColor}" opacity="0.95"/><path d="M57 ${y + 12} L63 ${y + 12}" stroke="${o.runeColor}" stroke-width="1.6" opacity="0.8"/>`,
    )
    .join('');
  const body = `
  <path d="M60 4 L${60 + hw} ${4 + tipLen} L${60 + hw} 252 L${60 - hw} 252 L${60 - hw} ${4 + tipLen} Z" fill="url(#${blade})" stroke="#2b3036" stroke-width="1.2"/>
  <path d="M60 4 L60 252" stroke="#ffffff" stroke-opacity="${o.ridgeOpacity ?? 0.55}" stroke-width="1"/>
  <rect x="${60 - hw * 0.25}" y="${14 + tipLen}" width="${hw * 0.5}" height="${236 - tipLen - 10}" rx="2" fill="${o.fullerColor ?? '#6e7a85'}" opacity="0.5"/>
  ${runes}
  <path d="M${60 - gw} 258 Q${66 - gw} 248 ${78 - gw} 252 L${42 + gw} 252 Q${54 + gw} 248 ${60 + gw} 258 Q${54 + gw} 268 ${42 + gw} 264 L${78 - gw} 264 Q${66 - gw} 268 ${60 - gw} 258 Z"
        fill="url(#${guard})" stroke="#4a2f08" stroke-width="1.2"/>
  ${gem(60, 258, 6, gemColor)}
  ${hilt(grip, guard, gemColor)}`;
  return svgWrap(defs, body);
}

function longswordSvg(gemColor) {
  return straightSword(gemColor, { bladeWidth: 20 });
}

function greatswordSvg(gemColor) {
  return straightSword(gemColor, {
    bladeWidth: 34,
    tipLen: 40,
    guardHalf: 52,
    bladeStops: ['#4a525c', '#b8c2cb', '#eef3f7', '#6a747e'],
    guardStops: ['#d8dde2', '#7c858e', '#3a4048'],
    fullerColor: '#59636d',
  });
}

function runebladeSvg(gemColor) {
  return straightSword(gemColor, {
    bladeWidth: 22,
    tipLen: 26,
    bladeStops: ['#1d2a48', '#5d7fbf', '#c9dcff', '#2e3f6a'],
    guardStops: ['#bfe9ff', '#3f7fb8', '#173456'],
    gripStops: ['#0e1a2e', '#24406a', '#0e1a2e'],
    fullerColor: '#0e1a33',
    ridgeOpacity: 0.35,
    runes: [70, 112, 154, 196],
    runeColor: '#7af0ff',
  });
}

function dragonfangSvg(gemColor) {
  const blade = nextId('blade');
  const guard = nextId('guard');
  const grip = nextId('grip');
  const defs =
    hGrad(blade, ['#8a6a4a', '#efe2c4', '#fffaf0', '#b89a72']) +
    vGrad(guard, ['#ff8a6a', '#a8201a', '#3a0806']) +
    hGrad(grip, ['#1e0806', '#4a1410', '#1e0806']);
  const body = `
  <path d="M70 4 C88 70 80 170 72 252 L48 252 C54 180 60 90 70 4 Z" fill="url(#${blade})" stroke="#3a2a1a" stroke-width="1.3"/>
  <path d="M70 4 C76 80 68 170 62 252" stroke="#fff" stroke-opacity="0.45" stroke-width="1" fill="none"/>
  <path d="M14 262 L30 250 L46 256 L60 244 L74 256 L90 250 L106 262 L90 266 L74 262 L60 270 L46 262 L30 266 Z"
        fill="url(#${guard})" stroke="#2a0604" stroke-width="1.3"/>
  ${gem(60, 257, 6.5, gemColor)}
  ${hilt(grip, guard, gemColor, { gripTop: 268, len: 58 })}`;
  return svgWrap(defs, body);
}

function battleaxeSvg(gemColor) {
  const head = nextId('axe');
  const wood = nextId('wood');
  const guard = nextId('guard');
  const grip = nextId('grip');
  const defs =
    hGrad(head, ['#4a525c', '#d6dee5', '#8a949e']) +
    hGrad(wood, ['#3a2010', '#7a4a26', '#3a2010']) +
    vGrad(guard, GOLD) +
    hGrad(grip, ['#2a160b', '#5a3219', '#2a160b']);
  const body = `
  <rect x="55" y="20" width="10" height="250" rx="4" fill="url(#${wood})" stroke="#1e1006" stroke-width="1.2"/>
  <path d="M58 44 L22 22 C2 56 2 116 22 150 L58 128 Z" fill="url(#${head})" stroke="#262a30" stroke-width="1.5"/>
  <path d="M22 24 C6 58 6 114 22 148" stroke="#fff" stroke-opacity="0.6" stroke-width="2" fill="none"/>
  <path d="M62 56 L100 76 L62 112 Z" fill="url(#${head})" stroke="#262a30" stroke-width="1.5"/>
  <rect x="51" y="38" width="18" height="96" rx="3" fill="url(#${guard})" stroke="#4a2f08" stroke-width="1.2"/>
  ${gem(60, 86, 6, gemColor)}
  <path d="M60 4 L66 22 L54 22 Z" fill="url(#${head})" stroke="#262a30" stroke-width="1"/>
  ${hilt(grip, guard, gemColor)}`;
  return svgWrap(defs, body);
}

function spearSvg(gemColor) {
  const tip = nextId('tip');
  const shaft = nextId('shaft');
  const guard = nextId('guard');
  const defs =
    hGrad(tip, STEEL) + hGrad(shaft, ['#3a2010', '#8a5a32', '#3a2010']) + vGrad(guard, GOLD);
  const body = `
  <rect x="56" y="92" width="8" height="250" rx="3" fill="url(#${shaft})" stroke="#1e1006" stroke-width="1"/>
  <path d="M60 4 C76 32 78 66 60 94 C42 66 44 32 60 4 Z" fill="url(#${tip})" stroke="#2b3036" stroke-width="1.3"/>
  <path d="M60 8 L60 90" stroke="#fff" stroke-opacity="0.55" stroke-width="1"/>
  <path d="M54 104 C40 120 42 150 46 176 M58 106 C50 126 52 150 54 182 M62 106 C70 126 68 150 66 182 M66 104 C80 120 78 150 74 176"
        stroke="#b0201a" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <rect x="50" y="90" width="20" height="16" rx="3" fill="url(#${guard})" stroke="#4a2f08" stroke-width="1.2"/>
  ${gem(60, 98, 5, gemColor)}
  <g stroke="#c08a3a" stroke-opacity="0.6" stroke-width="1.4"><path d="M56 272 L64 278"/><path d="M56 284 L64 290"/><path d="M56 296 L64 302"/></g>
  <path d="M54 340 L66 340 L63 356 L57 356 Z" fill="url(#${guard})" stroke="#4a2f08" stroke-width="1"/>`;
  return svgWrap(defs, body);
}

const WEAPON_ART = {
  longsword: longswordSvg,
  battleaxe: battleaxeSvg,
  spear: spearSvg,
  greatsword: greatswordSvg,
  runeblade: runebladeSvg,
  dragonfang: dragonfangSvg,
};

// ── 사냥터 몬스터 (임시 그래픽, viewBox 0 0 200 200, 글자 없음) ──

function eyes(x1, x2, y, color, r = 7) {
  return `<circle cx="${x1}" cy="${y}" r="${r}" fill="${color}"/><circle cx="${x2}" cy="${y}" r="${r}" fill="${color}"/>
  <circle cx="${x1 + 1.5}" cy="${y - 1.5}" r="${r * 0.35}" fill="#fff" opacity="0.8"/><circle cx="${x2 + 1.5}" cy="${y - 1.5}" r="${r * 0.35}" fill="#fff" opacity="0.8"/>`;
}

const MONSTER_SHAPES = {
  goblin: (b, a, g) => `
    <path d="M40 70 L8 46 L52 86 Z M160 70 L192 46 L148 86 Z" fill="${b}" stroke="#1a1008" stroke-width="3"/>
    <ellipse cx="100" cy="128" rx="54" ry="58" fill="url(#${g})" stroke="#1a1008" stroke-width="3"/>
    <ellipse cx="100" cy="92" rx="50" ry="40" fill="url(#${g})" stroke="#1a1008" stroke-width="3"/>
    ${eyes(80, 120, 88, a, 8)}
    <path d="M78 112 Q100 124 122 112" stroke="#1a1008" stroke-width="4" fill="none"/>
    <path d="M86 114 l4 8 l4 -7 M106 115 l4 7 l4 -8" fill="#f4ead0"/>`,
  beast: (b, a, g) => `
    <path d="M50 60 L62 20 L82 56 Z M150 60 L138 20 L118 56 Z" fill="${b}" stroke="#14141a" stroke-width="3"/>
    <ellipse cx="100" cy="140" rx="70" ry="44" fill="url(#${g})" stroke="#14141a" stroke-width="3"/>
    <path d="M44 84 Q100 30 156 84 L130 126 Q100 150 70 126 Z" fill="url(#${g})" stroke="#14141a" stroke-width="3"/>
    ${eyes(80, 120, 84, a, 6)}
    <path d="M86 116 L100 128 L114 116" stroke="#14141a" stroke-width="3" fill="none"/>
    <path d="M90 120 l3 10 l3 -8 M104 122 l3 8 l3 -10" fill="#fff"/>`,
  brute: (b, a, g) => `
    <rect x="34" y="70" width="132" height="116" rx="34" fill="url(#${g})" stroke="#140c06" stroke-width="3"/>
    <rect x="56" y="30" width="88" height="74" rx="24" fill="url(#${g})" stroke="#140c06" stroke-width="3"/>
    <path d="M60 52 L140 52" stroke="#140c06" stroke-width="5" stroke-linecap="round"/>
    ${eyes(82, 118, 66, a, 6)}
    <path d="M72 96 L80 76 L86 96 Z M114 96 L120 76 L128 96 Z" fill="#f4ead0" stroke="#140c06" stroke-width="2"/>
    <path d="M52 120 L148 120" stroke="#000" stroke-opacity="0.25" stroke-width="6"/>`,
  skull: (b, a, g) => `
    <path d="M44 190 L60 130 L140 130 L156 190 Z" fill="#3a3a44" stroke="#101014" stroke-width="3"/>
    <path d="M100 18 C150 18 172 54 164 96 C160 116 148 122 140 128 L136 150 L64 150 L60 128 C52 122 40 116 36 96 C28 54 50 18 100 18 Z"
          fill="url(#${g})" stroke="#1a1a1e" stroke-width="3"/>
    <ellipse cx="76" cy="88" rx="17" ry="19" fill="#141418"/><ellipse cx="124" cy="88" rx="17" ry="19" fill="#141418"/>
    <circle cx="76" cy="90" r="7" fill="${a}"/><circle cx="124" cy="90" r="7" fill="${a}"/>
    <path d="M100 104 L92 122 L108 122 Z" fill="#141418"/>
    <path d="M74 136 L74 150 M88 136 L88 150 M100 136 L100 150 M112 136 L112 150 M126 136 L126 150" stroke="#1a1a1e" stroke-width="3"/>`,
};

export function monsterSvg(art = {}) {
  const g = nextId('mon');
  const body = art.body ?? '#6a5a4a';
  const accent = art.accent ?? '#ffd34a';
  const shape = MONSTER_SHAPES[art.shape] ?? MONSTER_SHAPES.goblin;
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="art-monster">
  <defs><radialGradient id="${g}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.25" stop-color="${body}"/><stop offset="1" stop-color="#0c0806"/></radialGradient></defs>
  <ellipse cx="100" cy="192" rx="70" ry="8" fill="#000" opacity="0.45"/>
  ${shape(body, accent, g)}
</svg>`;
}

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
  hammer: 'M13 3l7 7-3 3-7-7zM11.5 8.5L3 17l3 3 8.5-8.5',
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
