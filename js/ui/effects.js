// 강화 연출 (CSS 애니메이션 + JS 파티클 + 이펙트 이미지).

import { effectImage } from '../config/assets.js';

const reduceMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function restartClass(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // reflow 로 애니메이션 재시작
  el.classList.add(cls);
}

function spawn(layer, cls, styles, life) {
  const el = document.createElement('div');
  el.className = cls;
  for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v);
  layer.appendChild(el);
  setTimeout(() => el.remove(), life);
  return el;
}

/**
 * 이펙트 이미지 한 번 터뜨리기. layer 기준 좌표 x, y 가 이미지 가운데.
 * size: px, dur: ms, rotate: deg, flip: 좌우 반전
 */
export function imageBurst(layer, key, { x, y, size = 160, dur = 700, rotate = 0, flip = false, cls = '' } = {}) {
  const src = effectImage(key);
  if (!src || !layer) return null;
  if (reduceMotion()) dur = Math.min(dur, 300);
  const el = document.createElement('img');
  el.src = src;
  el.alt = '';
  el.draggable = false;
  el.className = `fx-img ${cls}`.trim();
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  el.style.setProperty('--rot', `${rotate}deg`);
  el.style.setProperty('--flip', flip ? '-1' : '1');
  el.style.setProperty('--dur', `${dur}ms`);
  layer.appendChild(el);
  setTimeout(() => el.remove(), dur + 50);
  return el;
}

export class Effects {
  constructor({ app, stage, fxLayer, hammer, weaponWrap, banner }) {
    Object.assign(this, { app, stage, fxLayer, hammer, weaponWrap, banner });
  }

  /** 망치 내려치기. 타격 시점(ms)에 resolve 되는 Promise 반환 */
  async hammerStrike() {
    // 천천히 들어 올렸다가 빠르게 내려친다 (css/effects.css hammerStrike: 860ms 중 약 500ms 에 타격)
    restartClass(this.hammer, 'strike');
    clearTimeout(this.strikeTimer);
    this.strikeTimer = setTimeout(() => this.hammer.classList.remove('strike'), 860);
    await wait(reduceMotion() ? 50 : 500);
  }

  impactPoint() {
    // 무기 아래쪽(모루와 닿는 부분) 근처
    const s = this.stage.getBoundingClientRect();
    const w = this.weaponWrap.getBoundingClientRect();
    return { x: w.left + w.width / 2 - s.left, y: w.top + w.height * 0.62 - s.top };
  }

  sparks({ count = 26, colors = ['#fff3b0', '#ffd25a', '#ff9a2a'], power = 1 } = {}) {
    if (reduceMotion()) count = Math.min(count, 6);
    const { x, y } = this.impactPoint();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = (40 + Math.random() * 110) * power;
      const size = 3 + Math.random() * 4;
      spawn(
        this.fxLayer,
        'spark',
        {
          left: `${x}px`,
          top: `${y}px`,
          '--dx': `${Math.cos(angle) * dist}px`,
          '--dy': `${Math.sin(angle) * dist - 30}px`,
          '--size': `${size}px`,
          '--color': colors[i % colors.length],
          '--dur': `${500 + Math.random() * 500}ms`,
        },
        1100,
      );
    }
  }

  /** 강화 성공 이미지: 무기 가운데에 황금 소용돌이, 10단위 달성이면 바닥에 빛 폭발 추가 */
  successBurst(milestone = false) {
    const s = this.stage.getBoundingClientRect();
    const w = this.weaponWrap.getBoundingClientRect();
    const size = Math.min(s.width * 0.95, w.height * 0.9, 420);
    imageBurst(this.fxLayer, 'enhance_success', {
      x: w.left + w.width / 2 - s.left, y: w.top + w.height * 0.45 - s.top, size, dur: 1100, cls: 'fx-success',
    });
    if (milestone) {
      const { x, y } = this.impactPoint();
      imageBurst(this.fxLayer, 'holy_explosion', { x, y, size: size * 0.9, dur: 1000, cls: 'fx-pop' });
    }
  }

  /**
   * 강화 실패: 어두운 폭발 + 금속 파편 + 무기가 움찔. heavy(하락·손상)면 불꽃 폭발과 강한 진동을 더한다.
   */
  failBurst(heavy = false) {
    const s = this.stage.getBoundingClientRect();
    const { x, y } = this.impactPoint();
    const size = Math.min(s.width * (heavy ? 0.8 : 0.62), heavy ? 340 : 270);
    imageBurst(this.fxLayer, 'dark_explosion', { x, y: y - size * 0.18, size, dur: 950, cls: 'fx-fail' });
    if (heavy) imageBurst(this.fxLayer, 'fire_explosion', { x, y: y - size * 0.22, size: size * 0.85, dur: 850, cls: 'fx-fail-hot' });
    this.shards(heavy ? 16 : 9);
    restartClass(this.weaponWrap, heavy ? 'fail-hit-heavy' : 'fail-hit');
    setTimeout(() => this.weaponWrap.classList.remove('fail-hit', 'fail-hit-heavy'), 900);
  }

  /** 금속 파편: 튀어 올랐다가 떨어진다 */
  shards(count = 10) {
    if (reduceMotion()) count = Math.min(count, 4);
    const { x, y } = this.impactPoint();
    for (let i = 0; i < count; i++) {
      const dir = (Math.random() - 0.5) * 2;
      spawn(
        this.fxLayer,
        'shard',
        {
          left: `${x + dir * 14}px`,
          top: `${y}px`,
          '--dx': `${dir * (50 + Math.random() * 90)}px`,
          '--up': `${-(40 + Math.random() * 70)}px`,
          '--rot': `${(Math.random() - 0.5) * 720}deg`,
          '--w': `${4 + Math.random() * 6}px`,
          '--h': `${3 + Math.random() * 4}px`,
          '--dur': `${700 + Math.random() * 400}ms`,
        },
        1200,
      );
    }
  }

  goldenFlame() {
    const { x, y } = this.impactPoint();
    for (let i = 0; i < 9; i++) {
      spawn(
        this.fxLayer,
        'flame',
        {
          left: `${x + (Math.random() - 0.5) * 90}px`,
          top: `${y + 10}px`,
          '--delay': `${i * 40}ms`,
          '--scale': `${0.7 + Math.random() * 0.8}`,
        },
        1400,
      );
    }
    restartClass(this.stage, 'flash-gold');
  }

  smoke() {
    const { x, y } = this.impactPoint();
    for (let i = 0; i < 8; i++) {
      spawn(
        this.fxLayer,
        'smoke',
        {
          left: `${x + (Math.random() - 0.5) * 70}px`,
          top: `${y}px`,
          '--dx': `${(Math.random() - 0.5) * 80}px`,
          '--delay': `${i * 60}ms`,
          '--scale': `${0.8 + Math.random() * 0.9}`,
        },
        2000,
      );
    }
    restartClass(this.stage, 'flash-red');
  }

  shake(strong = false) {
    if (reduceMotion()) return;
    restartClass(this.app, strong ? 'shake-strong' : 'shake');
  }

  floatText(text, kind) {
    const { x, y } = this.impactPoint();
    const el = spawn(this.fxLayer, `float-text ${kind}`, { left: `${x}px`, top: `${y - 40}px` }, 1600);
    el.textContent = text;
  }

  showBanner(text, kind) {
    const b = this.banner;
    b.textContent = text;
    b.className = `result-banner ${kind}`;
    restartClass(b, 'show');
  }

  nudge(el) {
    restartClass(el, 'nudge');
  }
}
