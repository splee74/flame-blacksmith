// 강화 연출 (CSS 애니메이션 + JS 파티클).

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

export class Effects {
  constructor({ app, stage, fxLayer, hammer, weaponWrap, banner }) {
    Object.assign(this, { app, stage, fxLayer, hammer, weaponWrap, banner });
  }

  /** 망치 내려치기. 타격 시점(ms)에 resolve 되는 Promise 반환 */
  async hammerStrike() {
    restartClass(this.hammer, 'strike');
    setTimeout(() => this.hammer.classList.remove('strike'), 700);
    await wait(reduceMotion() ? 50 : 320);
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
