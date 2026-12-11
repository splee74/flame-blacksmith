// 가방 / 도감 / 무기 제작 시트.
import { CRAFT_REJECT, WEAPON_STATUS } from '../core/inventory.js';
import { BUSY } from '../game/controller.js';
import { weaponArt } from './art.js';
import { formatCompact, formatNumber } from './format.js';
import { currentScreen, navigate, onScreenShow } from './shell.js';

const $ = (id) => document.getElementById(id);
const CONFIRM_MS = 3000;

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function cardArt(w) {
  // 잠긴 무기는 실루엣, 미보유는 기본 색
  const color = w.owned ? w.grade.color : '#6a5a4a';
  return `<div class="wcard-art${w.status === WEAPON_STATUS.LOCKED ? ' silhouette' : ''}">${weaponArt(w.id, color)}</div>`;
}

function gradeBadge(w) {
  return `<span class="wcard-grade" style="--grade-color:${w.grade.color}">${esc(w.grade.name)}</span>`;
}

function craftButton(w) {
  return `<button type="button" class="wcard-btn craft${w.canAfford ? '' : ' short'}" data-act="craft" data-id="${w.id}">
      <span>제작</span><small>${formatCompact(w.craftCost)} 골드</small></button>`;
}

export class CollectionView {
  constructor({ controller, toast, effects }) {
    this.controller = controller;
    this.toast = toast;
    this.effects = effects;
    this._confirmTimer = 0;
    this.el = {
      bagList: $('bag-list'),
      bagCount: $('bag-count'),
      codexList: $('codex-list'),
      codexCount: $('codex-count'),
      codexProgress: $('codex-progress'),
      sheet: $('craft-sheet'),
      craftList: $('craft-list'),
    };
  }

  mount() {
    const { el } = this;
    onScreenShow('bag', () => this.renderBag());
    onScreenShow('codex', () => this.renderCodex());
    $('craft-open').addEventListener('click', () => this.openSheet());
    $('craft-close').addEventListener('click', () => this.closeSheet());
    el.sheet.addEventListener('click', (e) => {
      if (e.target === el.sheet) this.closeSheet();
    });
    for (const list of [el.bagList, el.codexList, el.craftList]) {
      list.addEventListener('click', (e) => this.onListClick(e));
    }
    this.controller.subscribe(() => this.refreshVisible());
  }

  refreshVisible() {
    if (!this.el.sheet.hidden) this.renderCraft();
    const screen = currentScreen();
    if (screen === 'bag') this.renderBag();
    if (screen === 'codex') this.renderCodex();
  }

  openSheet() {
    this.renderCraft();
    this.el.sheet.hidden = false;
  }

  closeSheet() {
    this.el.sheet.hidden = true;
  }

  // ───────── 렌더링 ─────────

  renderBag() {
    const list = this.controller.getCollection().filter((w) => w.owned);
    const view = this.controller.getView();
    this.el.bagCount.textContent = `보유 ${list.length} / ${view.totalWeapons}`;
    this.el.bagList.innerHTML = list
      .map(
        (w) => `
      <article class="wcard owned${w.equipped ? ' equipped' : ''}" data-id="${w.id}" ${w.equipped ? '' : 'data-act="equip"'}>
        ${cardArt(w)}
        <div class="wcard-body">
          <div class="wcard-title">${gradeBadge(w)}<strong>+${w.level} ${esc(w.name)}</strong></div>
          <div class="wcard-stats"><span>공격력 <b>${formatNumber(w.attack)}</b></span><span>최고 +${w.bestLevel}</span></div>
        </div>
        <div class="wcard-side">${
          w.equipped
            ? '<span class="wcard-tag equipped-tag">장착 중</span>'
            : `<button type="button" class="wcard-btn" data-act="equip" data-id="${w.id}">장착</button>`
        }</div>
      </article>`,
      )
      .join('');
  }

  renderCodex() {
    const list = this.controller.getCollection();
    const owned = list.filter((w) => w.owned).length;
    this.el.codexCount.textContent = `수집 ${owned} / ${list.length}`;
    this.el.codexProgress.style.width = `${(owned / list.length) * 100}%`;
    this.el.codexList.innerHTML = list
      .map((w) => {
        let side;
        if (w.owned) side = '<span class="wcard-tag owned-tag">보유</span>';
        else if (w.status === WEAPON_STATUS.CRAFTABLE) side = craftButton(w);
        else side = `<span class="wcard-tag locked-tag">대장장이<br/>Lv.${w.unlockSmithLevel}</span>`;
        const desc = w.owned ? esc(w.description) : '제작하면 이야기가 공개됩니다.';
        return `
      <article class="wcard codex ${w.status}" data-id="${w.id}">
        ${cardArt(w)}
        <div class="wcard-body">
          <div class="wcard-title">${w.owned ? gradeBadge(w) : ''}<strong>${esc(w.name)}</strong></div>
          <div class="wcard-stats">
            <span>기본 <b>${formatNumber(w.baseAttack)}</b></span>
            <span>${w.owned ? `최고 기록 <b>+${w.bestLevel}</b>` : `+100 시 ${formatCompact(w.maxAttack)}`}</span>
          </div>
          <p class="wcard-desc">${desc}</p>
        </div>
        <div class="wcard-side">${side}</div>
      </article>`;
      })
      .join('');
  }

  renderCraft() {
    const list = this.controller.getCollection().filter((w) => !w.owned);
    if (list.length === 0) {
      this.el.craftList.innerHTML = '<p class="list-empty">모든 무기를 제작했습니다.</p>';
      return;
    }
    const smithLevel = this.controller.getView().smithLevel;
    this.el.craftList.innerHTML = list
      .map((w) => {
        const locked = w.status === WEAPON_STATUS.LOCKED;
        const side = locked
          ? `<span class="wcard-tag locked-tag">Lv.${w.unlockSmithLevel}<br/>필요</span>`
          : craftButton(w);
        return `
      <article class="wcard ${w.status}" data-id="${w.id}">
        ${cardArt(w)}
        <div class="wcard-body">
          <div class="wcard-title"><strong>${esc(w.name)}</strong></div>
          <div class="wcard-stats">
            <span>기본 공격력 <b>${formatNumber(w.baseAttack)}</b></span>
            <span>강화 비용 ×${w.enhanceCostMultiplier}</span>
          </div>
          <div class="wcard-stats">${
            locked
              ? `<span class="need">대장장이 Lv.${w.unlockSmithLevel} 필요 (현재 Lv.${smithLevel})</span>`
              : `<span class="${w.canAfford ? '' : 'need'}">제작비 ${formatNumber(w.craftCost)} 골드</span>`
          }</div>
        </div>
        <div class="wcard-side">${side}</div>
      </article>`;
      })
      .join('');
  }

  // ───────── 동작 ─────────

  onListClick(e) {
    const target = e.target.closest('[data-act]');
    if (!target) return;
    const id = target.dataset.id ?? target.closest('[data-id]')?.dataset.id;
    if (target.dataset.act === 'equip') this.equip(id);
    if (target.dataset.act === 'craft') this.craft(id, target);
  }

  equip(id) {
    const result = this.controller.equip(id);
    if (result.reason === BUSY) return this.toast('강화가 끝난 뒤에 바꿀 수 있습니다.');
    if (!result.ok) return this.toast('장착할 수 없는 무기입니다.');
    if (result.changed) this.toast(`${this.controller.getView().weaponName} 장착`);
  }

  async craft(id, button) {
    const w = this.controller.getCollection().find((x) => x.id === id);
    if (!w) return;
    if (!w.canAfford) {
      this.toast(`골드가 ${formatNumber(w.craftCost - this.controller.getView().gold)} 부족합니다.`);
      return;
    }
    // 실수 방지: 두 번 눌러야 제작
    if (button.dataset.confirm !== '1') {
      this.resetConfirm();
      button.dataset.confirm = '1';
      button.classList.add('confirm');
      button.innerHTML = '<span>한 번 더</span><small>눌러서 제작</small>';
      this._confirmTimer = setTimeout(() => this.refreshVisible(), CONFIRM_MS);
      return;
    }
    this.resetConfirm();
    const result = await this.controller.craft(id);
    if (!result.ok) {
      const msg = {
        [BUSY]: '강화가 끝난 뒤에 제작할 수 있습니다.',
        [CRAFT_REJECT.NOT_ENOUGH_GOLD]: '골드가 부족합니다.',
        [CRAFT_REJECT.LOCKED]: `대장장이 Lv.${result.requiredLevel} 부터 제작할 수 있습니다.`,
        [CRAFT_REJECT.ALREADY_OWNED]: '이미 보유한 무기입니다.',
      }[result.reason];
      this.toast(msg ?? '제작할 수 없습니다.');
      return;
    }
    this.closeSheet();
    navigate('forge');
    // 화면 전환 후 레이아웃이 잡힌 다음 연출
    requestAnimationFrame(() => {
      this.effects.goldenFlame();
      this.effects.sparks({ count: 36, power: 1.3 });
      this.effects.shake(true);
      this.effects.showBanner(`${w.name} 제작 완료!`, 'success');
    });
  }

  resetConfirm() {
    clearTimeout(this._confirmTimer);
  }
}
