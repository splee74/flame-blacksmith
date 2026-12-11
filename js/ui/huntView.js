// 사냥터 화면.
// 실제 보상은 시간 기반 계산(core/hunt.js)이고, 몬스터 HP 바·타격 숫자는
// 그 계산에 맞춘 시각 연출일 뿐이다.
import { HUNT_REJECT } from '../core/hunt.js';
import { BUSY } from '../game/controller.js';
import { monsterSvg } from './art.js';
import { formatCompact, formatNumber } from './format.js';
import { currentScreen, onScreenShow } from './shell.js';

const $ = (id) => document.getElementById(id);
const TICK_MS = 100;

function formatSeconds(sec) {
  if (!Number.isFinite(sec)) return '-';
  if (sec < 10) return `${Math.round(sec * 10) / 10}초`;
  if (sec < 60) return `${Math.round(sec)}초`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m}분 ${s}초` : `${m}분`;
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export class HuntView {
  constructor({ controller, toast }) {
    this.controller = controller;
    this.toast = toast;
    this.timer = 0;
    this._zoneKey = null;
    this._prevPhase = 0;
    this._prevHit = -1;
    this.el = {
      zoneName: $('hunt-zone-name'),
      monsterName: $('hunt-monster-name'),
      monster: $('hunt-monster'),
      hp: $('hunt-hp'),
      fx: $('hunt-fx'),
      weapon: $('hunt-weapon'),
      attack: $('hunt-attack'),
      kill: $('hunt-kill'),
      gpm: $('hunt-gpm'),
      total: $('hunt-total'),
      pending: $('hunt-pending'),
      idle: $('hunt-idle'),
      note: $('hunt-note'),
      claim: $('hunt-claim'),
      zoneList: $('zone-list'),
      dot: $('hunt-dot'),
    };
  }

  mount() {
    onScreenShow('hunt', () => {
      this.render();
      this.start();
    });
    this.el.claim.addEventListener('click', () => this.claim());
    this.el.zoneList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="move"]');
      if (btn) this.move(btn.dataset.id);
    });
    this.controller.subscribe(() => {
      if (this.visible()) this.render();
      this.updateDot();
    });
    // 다른 화면에 있을 때도 보상 알림 점을 갱신
    setInterval(() => this.updateDot(), 5000);
    this.updateDot();
  }

  visible() {
    return currentScreen() === 'hunt';
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (!this.visible() || document.hidden) {
        clearInterval(this.timer);
        this.timer = 0;
        return;
      }
      this.tick();
    }, TICK_MS);
    this.tick();
  }

  /** 보상이 10분치 이상 쌓였거나 가득 차면 하단 메뉴에 점 표시 */
  updateDot() {
    const v = this.controller.getHuntView();
    const worth = v.zone ? v.zone.goldPerMinute * 10 : Infinity;
    this.el.dot.hidden = !(v.capped || (v.pending > 0 && v.pending >= worth));
  }

  render() {
    const v = this.controller.getHuntView();
    const { el } = this;
    if (!v.zone) return;
    const key = `${v.zone.id}`;
    if (key !== this._zoneKey) {
      el.monster.innerHTML = monsterSvg(v.zone.art);
      this._zoneKey = key;
    }
    el.zoneName.textContent = v.zone.name;
    el.monsterName.textContent = `${v.zone.monster} · HP ${formatCompact(v.zone.monsterHp)}`;
    el.weapon.textContent = `(${v.weaponName})`;
    el.attack.textContent = formatNumber(v.attack);
    el.kill.textContent = formatSeconds(v.zone.killSeconds);
    el.gpm.textContent = formatNumber(v.zone.goldPerMinute);
    el.total.textContent = formatCompact(v.totalHuntGold);

    el.zoneList.innerHTML = v.zones
      .map((z) => {
        let side;
        if (z.current) side = '<span class="wcard-tag equipped-tag">사냥 중</span>';
        else if (z.unlocked) side = `<button type="button" class="wcard-btn" data-act="move" data-id="${z.id}">이동</button>`;
        else side = `<span class="wcard-tag locked-tag">공격력<br/>${formatCompact(z.requiredAttack)}</span>`;
        return `
      <article class="wcard zone ${z.current ? 'equipped' : ''} ${z.unlocked ? '' : 'locked'}" data-id="${z.id}">
        <div class="zone-art${z.unlocked ? '' : ' silhouette'}">${monsterSvg(z.art)}</div>
        <div class="wcard-body">
          <div class="wcard-title"><strong>${esc(z.name)}</strong></div>
          <div class="wcard-stats"><span>${esc(z.monster)} HP <b>${formatCompact(z.monsterHp)}</b></span><span>처치당 <b>${formatCompact(z.goldPerKill)}</b>G</span></div>
          <div class="wcard-stats">${
            z.unlocked
              ? `<span>내 공격력 기준 분당 <b>${formatCompact(z.goldPerMinute)}</b>G</span>`
              : `<span class="need">필요 공격력 ${formatNumber(z.requiredAttack)} (현재 ${formatNumber(v.attack)})</span>`
          }</div>
        </div>
        <div class="wcard-side">${side}</div>
      </article>`;
      })
      .join('');
    this.tick();
  }

  tick() {
    const now = Date.now();
    const v = this.controller.getHuntView(now);
    const { el } = this;
    if (!v.zone) return;

    el.pending.textContent = formatNumber(v.pending);
    const idleRatio = v.lastSettleAt ? Math.min(1, (now - v.lastSettleAt) / (v.maxIdleHours * 3600 * 1000)) : 0;
    el.idle.style.width = `${idleRatio * 100}%`;
    el.idle.classList.toggle('full', v.capped);
    el.note.textContent = v.capped
      ? `보상이 가득 찼습니다 (최대 ${v.maxIdleHours}시간). 받아야 다시 쌓입니다.`
      : `앱을 꺼도 사냥은 계속됩니다. 최대 ${v.maxIdleHours}시간까지 쌓입니다.`;
    el.claim.disabled = v.pending <= 0 || this.controller.busy;

    // 시각 연출: 처치 주기에 맞춰 HP 감소, 1초마다 타격 숫자, 처치 시 골드 숫자
    const elapsed = (now - v.lastSettleAt) / 1000;
    const killSec = v.zone.killSeconds;
    if (!Number.isFinite(killSec)) return;
    const phase = elapsed % killSec;
    el.hp.style.width = `${(1 - phase / killSec) * 100}%`;
    if (phase < this._prevPhase) this.killFx(v.zone.goldPerKill);
    this._prevPhase = phase;
    const hit = Math.floor(elapsed);
    if (hit !== this._prevHit) {
      if (this._prevHit !== -1) this.hitFx(Math.min(v.attack, v.zone.monsterHp));
      this._prevHit = hit;
    }
  }

  spawnFx(text, cls) {
    const d = document.createElement('div');
    d.className = `hunt-float ${cls}`;
    d.textContent = text;
    d.style.left = `${40 + Math.random() * 20}%`;
    this.el.fx.appendChild(d);
    setTimeout(() => d.remove(), 1200);
  }

  hitFx(damage) {
    this.spawnFx(formatCompact(damage), 'dmg');
    const m = this.el.monster;
    m.classList.remove('hit');
    void m.offsetWidth;
    m.classList.add('hit');
  }

  killFx(gold) {
    this.spawnFx(`+${formatCompact(gold)} G`, 'gold');
  }

  async claim() {
    const result = await this.controller.claimHunt();
    if (result.ok) {
      this.toast(`사냥 보상 ${formatNumber(result.amount)} 골드를 받았습니다.`);
      this.spawnFx(`+${formatCompact(result.amount)} G`, 'gold big');
    } else if (result.reason === BUSY) {
      this.toast('잠시 후 다시 시도해 주세요.');
    } else if (result.reason === HUNT_REJECT.NOTHING_TO_CLAIM) {
      this.toast('아직 쌓인 보상이 없습니다.');
    }
  }

  async move(zoneId) {
    const result = await this.controller.moveZone(zoneId);
    if (result.ok) {
      this._prevPhase = 0;
      this.toast(`${this.controller.getHuntView().zone.name}(으)로 이동했습니다. 이전 보상은 그대로 남아 있습니다.`);
    } else if (result.reason === HUNT_REJECT.LOCKED) {
      this.toast(`공격력 ${formatNumber(result.requiredAttack)} 이상 필요합니다.`);
    } else if (result.reason === BUSY) {
      this.toast('잠시 후 다시 시도해 주세요.');
    }
  }
}
