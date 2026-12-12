// 가방(장비/재료) + 도감 화면.
import { itemArt, materialArt } from './art.js';
import { esc, formatNumber } from './format.js';
import { materialsText, openItemSheet } from './itemSheet.js';
import { confirmTap, currentScreen, onScreenShow } from './shell.js';
import { itemTile, rejectText } from './widgets.js';

const $ = (id) => document.getElementById(id);

export class BagView {
  constructor({ controller, toast }) {
    this.controller = controller;
    this.toast = toast;
    this.tab = 'gear';
    this.sort = 'rarity';
    this.filter = 'all';
  }

  mount() {
    const data = this.controller.data;
    $('bag-filter').innerHTML =
      '<option value="all">전체</option>' +
      Object.entries(data.items.types)
        .map(([id, t]) => `<option value="${id}">${esc(t.name)}</option>`)
        .join('');
    $('bag-auto').innerHTML =
      '<option value="-1">끄기</option>' +
      data.items.rarities
        .slice(0, 4)
        .map((r, i) => `<option value="${i}">${esc(r.name)} 이하</option>`)
        .join('');

    onScreenShow('bag', () => this.render());
    onScreenShow('codex', () => this.renderCodex());
    this.controller.subscribe(() => {
      if (currentScreen() === 'bag') this.render();
      if (currentScreen() === 'codex') this.renderCodex();
    });

    $('bag-tabs').addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (!t) return;
      this.tab = t.dataset.tab;
      this.render();
    });
    $('bag-sort').addEventListener('change', (e) => {
      this.sort = e.target.value;
      this.render();
    });
    $('bag-filter').addEventListener('change', (e) => {
      this.filter = e.target.value;
      this.render();
    });
    $('bag-auto').addEventListener('change', async (e) => {
      const v = Number(e.target.value);
      const r = await this.controller.setAutoDismantle(v);
      if (r.ok) this.toast(v < 0 ? '자동 분해를 껐습니다.' : `사냥에서 얻는 ${data.items.rarities[v].name} 이하 장비를 자동으로 분해합니다.`);
    });
    $('bag-dismantle-now').addEventListener('click', async (e) => {
      const v = Number($('bag-auto').value);
      if (v < 0) return this.toast('먼저 분해할 희귀도를 고르세요.');
      if (!confirmTap('bag-auto-now', e.currentTarget)) return;
      const r = await this.controller.autoDismantle(v);
      if (r.ok) this.toast(`${r.count}개 분해: ${materialsText(data, r.gained)}`, 2600);
      else this.toast(rejectText(r.reason));
    });
    $('bag-grid').addEventListener('click', (e) => {
      const t = e.target.closest('[data-uid]');
      if (t) openItemSheet({ controller: this.controller, toast: this.toast }, t.dataset.uid);
    });
  }

  render() {
    for (const t of $('bag-tabs').querySelectorAll('.tab')) t.classList.toggle('active', t.dataset.tab === this.tab);
    $('bag-gear').hidden = this.tab !== 'gear';
    $('bag-mats').hidden = this.tab !== 'mats';
    const v = this.controller.getBag({ sort: this.sort, filter: this.filter });
    $('bag-count').textContent = `${v.count} / ${v.capacity}`;
    $('bag-count').classList.toggle('full', v.count >= v.capacity);
    $('bag-auto').value = String(v.autoDismantleBelow);

    if (this.tab === 'gear') {
      $('bag-grid').innerHTML = v.items.length
        ? v.items.map((it) => itemTile(it)).join('')
        : `<p class="list-empty">${this.filter === 'all' ? '가방이 비어 있습니다.' : '이 종류의 장비가 없습니다.'}</p>`;
    } else {
      $('mat-list').innerHTML = this.controller
        .getMaterials()
        .map(
          (m) => `<div class="mat"><span class="mat-art">${materialArt(m.id, m.color)}</span>
          <span class="mat-name">${esc(m.name)}<small>${esc(m.description)}</small></span><b>${formatNumber(m.count)}</b></div>`,
        )
        .join('');
      $('mat-planned').innerHTML = this.controller
        .getPlannedStones()
        .map((s) => `<div class="mat soon"><span class="mat-name">${esc(s.name)}<small>${esc(s.description)}</small></span><b>준비 중</b></div>`)
        .join('');
    }
  }

  renderCodex() {
    const v = this.controller.getCodex();
    $('codex-count').textContent = `${v.found} / ${v.total}`;
    $('codex-progress').style.width = `${(v.found / v.total) * 100}%`;
    const tiers = [...new Set(v.list.map((x) => x.tier))];
    $('codex-list').innerHTML = tiers
      .map((tier) => {
        const items = v.list.filter((x) => x.tier === tier);
        return `<h3 class="sub-head">${tier}단계 <small>${items.filter((x) => x.found).length}/${items.length}</small></h3>
        <div class="tile-grid codex">${items
          .map((x) => {
            const color = x.bestRarity?.color ?? '#3a2a1c';
            return `<div class="tile static codex-tile ${x.found ? '' : 'unknown'}" style="--r:${color}" title="${esc(x.found ? `${x.name} · 최고 ${x.bestRarity.name} +${x.bestEnhance}` : '미발견')}">
              <span class="tile-art ${x.found ? '' : 'silhouette'}">${itemArt(x.art, color, x.image)}</span>
              ${x.found && x.bestEnhance > 0 ? `<span class="tile-lv">+${x.bestEnhance}</span>` : ''}
              ${x.hasBlueprint ? '<span class="tile-mark bp" title="도안 보유">도</span>' : ''}
              <span class="codex-name">${x.found ? esc(x.name) : '???'}</span>
            </div>`;
          })
          .join('')}</div>`;
      })
      .join('');
  }
}
