// 장비창: 가운데 인물 + 둘레 10칸 + 능력치 판넬.
import { smithFigure } from '../config/assets.js';
import { itemArt } from './art.js';
import { esc, formatNumber } from './format.js';
import { openItemSheet } from './itemSheet.js';
import { closeSheet, currentScreen, onScreenShow, openSheet } from './shell.js';
import { itemTile, rejectText, statsPanel } from './widgets.js';

const $ = (id) => document.getElementById(id);

export class EquipView {
  constructor({ controller, toast }) {
    this.controller = controller;
    this.toast = toast;
  }

  get ctx() {
    return { controller: this.controller, toast: this.toast };
  }

  mount() {
    onScreenShow('equip', () => this.render());
    this.controller.subscribe(() => {
      if (currentScreen() === 'equip') this.render();
    });
    $('paperdoll').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-slot]');
      if (!btn) return;
      const slot = btn.dataset.slot;
      const uid = this.controller.state.equipment[slot];
      if (uid) openItemSheet(this.ctx, uid);
      else this.openSlotPicker(slot);
    });
  }

  render() {
    const fig = smithFigure(this.controller.getTopBar().smithGradeIndex);
    if (fig !== this._fig) {
      $('paperdoll-figure').innerHTML = `<img src="${fig}" alt="" class="art-character" draggable="false" />`;
      this._fig = fig;
    }
    const v = this.controller.getEquipment();
    const doll = $('paperdoll');
    for (const old of doll.querySelectorAll('.slot')) old.remove();
    const html = v.slots
      .map((s) => {
        const it = s.item;
        const inner = it
          ? `<span class="tile-art">${itemArt(it.art, it.rarity.color, it.image)}</span>${it.enhance > 0 ? `<span class="tile-lv">+${it.enhance}</span>` : ''}${it.damaged ? '<span class="tile-mark dmg">!</span>' : ''}`
          : `<span class="slot-empty">${s.blockedByTwoHanded ? '양손 무기' : '비어 있음'}</span>`;
        return `<button type="button" class="slot tile ${it ? '' : 'empty'} ${s.blockedByTwoHanded ? 'blocked' : ''}" data-slot="${s.id}" style="grid-area:${s.id};--r:${it ? it.rarity.color : '#3a2a1c'}" aria-label="${esc(s.name)}${it ? ` ${esc(it.name)} +${it.enhance}` : ' 비어 있음'}">
          ${inner}<span class="slot-name">${esc(s.name)}</span></button>`;
      })
      .join('');
    doll.insertAdjacentHTML('beforeend', html);
    $('equip-power').textContent = formatNumber(v.power);
    $('equip-stats').innerHTML = statsPanel(v.stats, this.controller.data);
  }

  /** 빈 칸: 그 칸에 낄 수 있는 가방 장비 목록 */
  openSlotPicker(slot) {
    const c = this.controller;
    const data = c.data;
    const slotDef = data.slotById[slot];
    openSheet({
      title: `${slotDef.name} 장착`,
      render: () => {
        if (c.state.equipment[slot]) return null; // 다른 곳에서 장착됨
        const list = c.getBag({ sort: 'rarity' }).items.filter((it) => it.type === slotDef.accepts);
        if (!list.length) return '<p class="list-empty">가방에 이 칸에 낄 수 있는 장비가 없습니다.<br/>대장간에서 제작하거나 사냥에서 얻으세요.</p>';
        return `<div class="weapon-list">${list
          .map((it) => {
            const cmp = c.getCompare(it.uid);
            const power = cmp?.diff.power ?? 0;
            return `<article class="wcard">${itemTile(it, { act: 'info' })}
              <div class="wcard-body"><div class="wcard-title"><strong>${esc(it.name)}</strong></div>
              <div class="wcard-stats"><span>${esc(it.rarity.name)} · ${it.tier}단계</span><span class="${power >= 0 ? 'up' : 'need'}">전투력 ${power >= 0 ? '+' : ''}${formatNumber(power)}</span></div></div>
              <div class="wcard-side"><button type="button" class="wcard-btn" data-act="equip" data-uid="${esc(it.uid)}">장착</button></div></article>`;
          })
          .join('')}</div>`;
      },
      onClick: async (btn) => {
        if (btn.dataset.act === 'info') return openItemSheet(this.ctx, btn.dataset.uid);
        if (btn.dataset.act !== 'equip') return;
        const r = await c.equip(btn.dataset.uid, slot);
        if (r.ok) {
          this.toast(`${slotDef.name}에 장착했습니다.`);
          closeSheet();
        } else this.toast(rejectText(r.reason));
      },
    });
  }
}
