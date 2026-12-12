// 사냥터 화면.
// 실제 보상은 시간 기반 계산(core/hunt.js)이고, 몬스터 HP 바·타격 숫자는
// 그 계산에 맞춘 시각 연출일 뿐이다. 드랍(재료·장비·도안)은 '받기' 때 결정된다.
import { BUSY } from '../game/controller.js';
import { bossArt, monsterArt } from './art.js';
import { imageBurst } from './effects.js';
import { esc, formatCompact, formatNumber, formatSeconds } from './format.js';
import { materialsText } from './itemSheet.js';
import { currentScreen, onScreenShow } from './shell.js';
import { rejectText } from './widgets.js';

const $ = (id) => document.getElementById(id);
const TICK_MS = 100;
const SLASHES = ['slash_basic', 'slash_combo', 'slash_heavy'];

export class HuntView {
  constructor({ controller, toast }) {
    this.controller = controller;
    this.toast = toast;
    this.timer = 0;
    this._zoneKey = null;
    this._prevPhase = 0;
    this._prevHit = -1;
    this._fighting = false;
    this.el = {
      zoneName: $('hunt-zone-name'),
      monsterName: $('hunt-monster-name'),
      monster: $('hunt-monster'),
      hp: $('hunt-hp'),
      fx: $('hunt-fx'),
      lose: $('hunt-lose'),
      power: $('hunt-power'),
      kill: $('hunt-kill'),
      gpm: $('hunt-gpm'),
      hurt: $('hunt-hurt'),
      pending: $('hunt-pending'),
      kills: $('hunt-kills'),
      idle: $('hunt-idle'),
      note: $('hunt-note'),
      claim: $('hunt-claim'),
      arena: $('hunt-arena'),
      boss: $('boss-card'),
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
    this.el.boss.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="boss"]');
      if (btn && !btn.disabled) this.fightBoss(btn.dataset.id);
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
    const v = this.controller.getHunt();
    const worth = v.zone ? v.zone.goldPerMinute * 10 : Infinity;
    this.el.dot.hidden = !(v.capped || (v.pendingGold > 0 && v.pendingGold >= worth));
  }

  render() {
    const v = this.controller.getHunt();
    const { el } = this;
    const z = v.zone;
    if (!z) return;
    if (z.id !== this._zoneKey) {
      el.monster.innerHTML = monsterArt(z.art, z.images.monster, z.images.monsterCard);
      el.arena.style.backgroundImage = z.images.background ? `url("${z.images.background}")` : '';
      el.arena.classList.toggle('has-image', !!z.images.background);
      this._zoneKey = z.id;
    }
    el.zoneName.textContent = z.name;
    el.monsterName.textContent = `${z.monster.name} Lv.${z.monster.level} · HP ${formatCompact(z.monster.hp)}`;
    el.power.textContent = formatCompact(v.power);
    el.kill.textContent = z.win ? formatSeconds(z.ttk) : '처치 불가';
    el.gpm.textContent = formatCompact(z.goldPerMinute);
    el.hurt.textContent = z.win ? `${Math.round((1 - z.hpLeftRatio) * 100)}%` : '-';
    el.lose.hidden = z.win;
    this.renderBoss(v);
    this.renderZones(v);
    this.tick();
  }

  renderBoss(v) {
    // 아직 처치하지 않은 가장 앞 보스 (현재 사냥터 우선)
    const z = [v.zone, ...v.zones].find((x) => x && x.unlocked && !x.cleared);
    const { el } = this;
    if (!z) {
      el.boss.innerHTML = '<p class="boss-done">모든 보스를 처치했습니다. 강화와 수집을 계속하세요!</p>';
      return;
    }
    const b = z.boss;
    const wr = z.bossWinRate ?? 0;
    const wait = Math.max(0, Math.ceil((v.retryAt - Date.now()) / 1000));
    const reward = [b.firstClear.gold ? `${formatCompact(b.firstClear.gold)} 골드` : '', ...b.firstClear.materials, ...b.firstClear.blueprints.map((n) => `${n} 도안`)]
      .filter(Boolean)
      .join(' · ');
    el.boss.innerHTML = `
      <div class="boss-main">
      <div class="boss-portrait${b.final ? ' final' : ''}">${bossArt(z.art, z.images.boss)}</div>
      <div class="boss-info">
      <div class="boss-head"><strong>${b.final ? '최종 보스 · ' : ''}${esc(b.name)}</strong><span>Lv.${b.level}${b.element ? ` · ${esc(b.element)}` : ''}</span></div>
      <div class="boss-stats"><span>HP <b>${formatCompact(b.hp)}</b></span><span>공격 <b>${formatCompact(b.attack)}</b></span><span>예상 승률 <b class="${wr >= 0.5 ? 'up' : 'need'}">${Math.round(wr * 100)}%</b></span></div>
      <p class="boss-reward">첫 처치: ${esc(reward)}${b.final ? '' : ' · 다음 사냥터 개방'}</p>
      </div>
      </div>
      <p class="muted">${esc(z.name)} 보스 · 제한 시간 안에 쓰러뜨려야 합니다. 전투 결과는 매번 달라집니다.</p>
      <button type="button" class="wcard-btn boss-btn" data-act="boss" data-id="${z.id}" data-wait="${wait}" ${wait > 0 || this._fighting ? 'disabled' : ''}>${wait > 0 ? `재도전 ${wait}초` : '보스 도전'}</button>`;
  }

  renderZones(v) {
    this.el.zoneList.innerHTML = v.zones
      .map((z) => {
        let side;
        if (z.current) side = '<span class="wcard-tag equipped-tag">사냥 중</span>';
        else if (z.unlocked) side = `<button type="button" class="wcard-btn" data-act="move" data-id="${z.id}">이동</button>`;
        else side = '<span class="wcard-tag locked-tag">잠김</span>';
        const info = !z.unlocked
          ? '<span class="need">이전 사냥터의 보스를 처치하면 열립니다</span>'
          : z.win
            ? `<span>분당 <b>${formatCompact(z.goldPerMinute)}</b>G · 처치 ${formatSeconds(z.ttk)}</span>`
            : '<span class="need">지금 능력치로는 이길 수 없습니다</span>';
        return `
      <article class="wcard zone ${z.current ? 'equipped' : ''} ${z.unlocked ? '' : 'locked'}" data-id="${z.id}">
        <div class="zone-art${z.unlocked ? '' : ' silhouette'}">${monsterArt(z.art, z.images.monster, z.images.monsterCard)}</div>
        <div class="wcard-body">
          <div class="wcard-title"><strong>${esc(z.name)}</strong>${z.cleared ? '<span class="wcard-grade" style="--grade-color:#8fe07a">보스 처치</span>' : ''}</div>
          <div class="wcard-stats"><span>${esc(z.monster.name)} Lv.${z.monster.level}</span><span>처치당 <b>${formatCompact(z.goldPerKill)}</b>G</span></div>
          <div class="wcard-stats">${info}</div>
          <div class="wcard-stats drops">드랍: ${z.drops.map(esc).join(', ')}</div>
        </div>
        <div class="wcard-side">${side}</div>
      </article>`;
      })
      .join('');
  }

  tick() {
    const now = Date.now();
    const v = this.controller.getHunt(now);
    const { el } = this;
    const z = v.zone;
    if (!z) return;

    el.pending.textContent = formatNumber(v.pendingGold);
    el.kills.textContent = formatNumber(v.pendingKills);
    const idleRatio = v.lastSettleAt ? Math.min(1, (now - v.lastSettleAt) / (v.maxIdleHours * 3600 * 1000)) : 0;
    el.idle.style.width = `${v.capped ? 100 : idleRatio * 100}%`;
    el.idle.classList.toggle('full', v.capped);
    el.note.textContent = v.capped
      ? `보상이 가득 찼습니다 (최대 ${v.maxIdleHours}시간). 받아야 다시 쌓입니다.`
      : `앱을 꺼도 사냥은 계속됩니다. 최대 ${v.maxIdleHours}시간까지 쌓입니다.`;
    el.claim.disabled = (v.pendingGold <= 0 && v.pendingKills <= 0) || this.controller.busy;

    // 보스 재도전 대기 표시 갱신
    const bossBtn = el.boss.querySelector('[data-act="boss"]');
    if (bossBtn) {
      const wait = Math.max(0, Math.ceil((v.retryAt - now) / 1000));
      if (String(wait) !== bossBtn.dataset.wait) {
        bossBtn.dataset.wait = String(wait);
        bossBtn.disabled = wait > 0 || this._fighting;
        bossBtn.textContent = wait > 0 ? `재도전 ${wait}초` : '보스 도전';
      }
    }

    // 시각 연출: 처치 주기에 맞춰 HP 감소, 1초마다 타격 숫자, 처치 시 골드 숫자
    if (!z.win || !Number.isFinite(z.ttk)) {
      el.hp.style.width = '100%';
      return;
    }
    const elapsed = (now - (v.lastSettleAt || now)) / 1000;
    const cycle = z.ttk + this.controller.data.hunt.zones.find((x) => x.id === z.id).respawnSeconds;
    const phase = elapsed % cycle;
    el.hp.style.width = `${Math.max(0, 1 - phase / z.ttk) * 100}%`;
    if (phase < this._prevPhase) {
      this.spawnFx(`+${formatCompact(z.goldPerKill)} G`, 'gold');
      this.burstOnMonster('critical_hit', 1.1, 650);
    }
    this._prevPhase = phase;
    const hit = Math.floor(elapsed);
    if (hit !== this._prevHit) {
      if (this._prevHit !== -1 && phase < z.ttk) this.hitFx(Math.min(z.dps, z.monster.hp));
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

  /** 몬스터 가운데에 이펙트 이미지 (scale: 몬스터 크기 대비) */
  burstOnMonster(key, scale = 1, dur = 450, opts = {}) {
    const a = this.el.fx.getBoundingClientRect();
    const m = this.el.monster.getBoundingClientRect();
    if (!a.width || !m.width) return; // 화면에 안 보일 때
    imageBurst(this.el.fx, key, {
      x: m.left + m.width / 2 - a.left, y: m.top + m.height * 0.5 - a.top, size: m.width * scale, dur, ...opts,
    });
  }

  hitFx(damage) {
    this.spawnFx(formatCompact(Math.floor(damage)), 'dmg');
    const slash = SLASHES[Math.floor(Math.random() * SLASHES.length)];
    this.burstOnMonster(slash, 1.05, 420, { rotate: Math.round((Math.random() - 0.5) * 50), flip: Math.random() < 0.5, cls: 'fx-slash' });
    const m = this.el.monster;
    m.classList.remove('hit');
    void m.offsetWidth;
    m.classList.add('hit');
  }

  async claim() {
    const r = await this.controller.claimHunt();
    if (r.ok) {
      const data = this.controller.data;
      const parts = [`${formatNumber(r.gold)} 골드`];
      const mats = materialsText(data, r.materials);
      if (mats) parts.push(mats);
      if (r.items?.length) parts.push(`장비 ${r.items.length}개`);
      if (r.autoDismantled) parts.push(`자동 분해 ${r.autoDismantled}개`);
      if (r.overflow) parts.push(`가방이 가득 차 ${r.overflow}개 분해`);
      if (r.blueprints?.length) parts.push(`도안: ${r.blueprints.map((b) => data.templates[b]?.name ?? b).join(', ')}`);
      this.toast(`사냥 보상 · ${parts.join(' · ')}`, 3600);
      this.spawnFx(`+${formatCompact(r.gold)} G`, 'gold big');
    } else if (r.reason !== BUSY) this.toast(rejectText(r.reason));
  }

  async move(zoneId) {
    const r = await this.controller.moveZone(zoneId);
    if (r.ok) {
      this._prevPhase = 0;
      this.toast(`${this.controller.getHunt().zone.name}(으)로 이동했습니다. 쌓인 보상은 그대로 남아 있습니다.`);
    } else if (r.reason !== BUSY) this.toast(rejectText(r.reason));
  }

  async fightBoss(zoneId) {
    if (this._fighting) return;
    this._fighting = true;
    try {
      const r = await this.controller.challengeBoss(zoneId);
      if (!r.ok) {
        if (r.reason !== BUSY) this.toast(rejectText(r.reason));
        return;
      }
      const t = formatSeconds(r.battle.time);
      if (r.win) {
        const data = this.controller.data;
        const bp = r.reward.blueprints.map((b) => data.templates[b]?.name ?? b);
        this.toast(
          `${r.final ? '최종 보스 처치!! ' : '보스 처치! '}(${t}) +${formatCompact(r.reward.gold)} 골드${bp.length ? ` · 도안 ${bp.join(', ')}` : ''}`,
          4000,
        );
      } else {
        const why = r.battle.reason === 'timeout' ? '제한 시간 초과' : '쓰러졌습니다';
        this.toast(`보스 도전 실패 (${why}, ${t}). 장비를 강화하고 다시 도전하세요.`, 3200);
      }
    } finally {
      this._fighting = false;
      this.render();
    }
  }
}
