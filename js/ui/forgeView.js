// 대장간 화면: 장비 강화 + 제작 시트 + 강화 대상 선택.
import { ENHANCE_OUTCOME } from '../core/enhance.js';
import { BUSY } from '../game/controller.js';
import { forgeBackground, forgeTools } from '../config/assets.js';
import { anvilArt, forgeArt, hammerArt, itemArt } from './art.js';
import { wait } from './effects.js';
import { esc, formatCompact, formatNumber, formatPercent, formatStat } from './format.js';
import { openItemSheet } from './itemSheet.js';
import { closeSheet, confirmTap, openSheet, refreshSheet, showNotice } from './shell.js';
import { itemTile, rejectText } from './widgets.js';

const $ = (id) => document.getElementById(id);

function tierFor(level, max) {
  if (level >= max) return 5;
  return Math.min(4, Math.floor((level / max) * 5));
}

export class ForgeView {
  constructor({ controller, effects, toast }) {
    this.controller = controller;
    this.effects = effects;
    this.toast = toast;
    this.animating = false;
    this.protect = false;
    this._artKey = null;
    this.craftTier = 1;
    this.el = {
      weapon: $('weapon'),
      weaponWrap: $('weapon-wrap'),
      anvil: $('anvil'),
      hammer: $('hammer'),
      forgeBg: $('forge-bg'),
      grade: $('weapon-grade'),
      level: $('weapon-level'),
      name: $('weapon-name'),
      slot: $('weapon-slot'),
      mainName: $('main-stat-name'),
      attack: $('attack'),
      attackNext: $('attack-next'),
      rate: $('success-rate'),
      cost: $('cost'),
      failInfo: $('fail-info'),
      pity: $('pity'),
      pityFill: $('pity-fill'),
      pityText: $('pity-text'),
      protect: $('protect'),
      protectToggle: $('protect-toggle'),
      protectCount: $('protect-count'),
      btn: $('enhance-btn'),
      btnLabel: $('enhance-label'),
      btnSub: $('enhance-sub'),
    };
  }

  get ctx() {
    return { controller: this.controller, toast: this.toast };
  }

  mount() {
    const { el } = this;
    el.btn.addEventListener('click', () => this.onEnhance());
    el.protectToggle.addEventListener('change', () => {
      this.protect = el.protectToggle.checked;
      this.render();
    });
    const openInfo = () => {
      const v = this.controller.getForge();
      if (v) openItemSheet(this.ctx, v.uid);
    };
    $('forge-title').addEventListener('click', openInfo);
    $('forge-title').addEventListener('keydown', (e) => e.key === 'Enter' && openInfo());
    $('craft-open').addEventListener('click', () => this.openCraft());
    $('forge-pick').addEventListener('click', () => this.openPicker());
    this.controller.subscribe(() => this.render());
    this.render();
  }

  /** 배경(대장장이 등급)과 모루·망치(강화 중인 장비 단계) */
  renderScene(tier) {
    const { el } = this;
    const bg = forgeBackground(this.controller.getTopBar().smithGradeIndex);
    if (bg !== this._bg) {
      el.forgeBg.style.backgroundImage = `url("${bg}")`;
      el.forgeBg.classList.add('has-image');
      this._bg = bg;
    }
    const tools = forgeTools(tier ?? 1);
    if (tools.anvil !== this._anvil) {
      el.anvil.innerHTML = anvilArt(tools.anvil);
      el.hammer.innerHTML = hammerArt(tools.hammer);
      this._anvil = tools.anvil;
    }
  }

  render() {
    const v = this.controller.getForge();
    const { el } = this;
    this.renderScene(v?.tier);
    if (!v) {
      el.name.textContent = '장비 없음';
      el.btn.disabled = true;
      return;
    }

    const artKey = `${v.art}|${v.rarity.color}|${v.image}`;
    if (artKey !== this._artKey) {
      // 세로 이미지가 없고 아이콘 이미지만 있으면(활 등) 코드 그래픽 대신 아이콘 이미지를 쓴다
      const tall = v.forgeImage || !v.image ? forgeArt(v.art, v.rarity.color, v.forgeImage) : null;
      el.weapon.innerHTML = tall ?? `<div class="forge-icon">${itemArt(v.art, v.rarity.color, v.image)}</div>`;
      el.weaponWrap.classList.toggle('square', !tall);
      this._artKey = artKey;
    }
    el.weaponWrap.style.setProperty('--glow', (v.enhance / v.maxEnhance).toFixed(3));
    el.weaponWrap.style.setProperty('--glow-color', v.rarity.color);
    el.weaponWrap.dataset.tier = String(tierFor(v.enhance, v.maxEnhance));
    el.weaponWrap.classList.toggle('damaged', v.damaged);

    el.grade.textContent = v.rarity.name;
    el.grade.style.setProperty('--grade-color', v.rarity.color);
    el.level.textContent = `+${v.enhance}`;
    el.name.textContent = v.name;
    el.slot.textContent = `${v.equippedSlot ? this.controller.data.slotById[v.equippedSlot].name : '가방'} · 최대 +${v.maxEnhance}`;
    el.mainName.textContent = v.mainStat.name + (v.damaged ? ' (손상)' : '');
    el.attack.textContent = formatStat({ ...v.mainStat, value: v.curMain });
    el.attackNext.textContent = v.isMax ? '' : ` → ${formatStat({ ...v.mainStat, value: v.nextMain })}`;

    if (v.isMax) {
      el.rate.textContent = '—';
      el.cost.textContent = '—';
      el.failInfo.textContent = '—';
      el.rate.classList.remove('dev-override');
      el.cost.classList.remove('insufficient');
      el.failInfo.classList.remove('danger');
    } else {
      el.rate.textContent = v.pity?.guaranteed ? '100% (천장)' : formatPercent(v.successRate) + (v.rateOverridden ? ' (DEV)' : '');
      el.rate.classList.toggle('dev-override', v.rateOverridden);
      el.cost.innerHTML = `${formatCompact(v.cost.gold)}${v.cost.stones ? `<br/><small class="${v.stonesShort ? 'short' : ''}">강화석 ${v.cost.stones}</small>` : ''}`;
      el.cost.classList.toggle('insufficient', v.goldShort);
      const fail = [];
      if (v.downgradeChance > 0) fail.push(`하락 ${formatPercent(v.downgradeChance)}`);
      if (v.damageChance > 0) fail.push(`<small>손상 ${formatPercent(v.damageChance)}</small>`);
      el.failInfo.innerHTML = fail.length ? fail.join('<br/>') : '유지';
      el.failInfo.classList.toggle('danger', fail.length > 0);
    }

    // 천장 (실패가 쌓이면 확정 성공)
    el.pity.hidden = !v.pity || v.isMax;
    if (v.pity) {
      el.pityFill.style.width = `${Math.min(100, (v.pity.current / v.pity.need) * 100)}%`;
      el.pityText.textContent = v.pity.guaranteed ? '다음 강화 확정 성공' : `${v.pity.current} / ${v.pity.need}`;
      el.pity.classList.toggle('ready', v.pity.guaranteed);
    }

    // 보호석: 하락·손상 위험이 있을 때만
    const canProtect = v.risky && !v.isMax && !v.pity?.guaranteed;
    el.protect.hidden = !canProtect;
    if (this.protect && v.protectOwned <= 0) this.protect = false;
    el.protectToggle.checked = this.protect;
    el.protectToggle.disabled = v.protectOwned <= 0;
    el.protectCount.textContent = `(보유 ${formatNumber(v.protectOwned)})`;
    el.protect.title = '보호석을 쓰면 실패해도 단계 하락·손상이 일어나지 않습니다.';

    // 버튼
    const needRepair = v.blocked;
    el.btn.classList.toggle('insufficient', !v.isMax && !needRepair && !v.canAfford);
    el.btn.classList.toggle('maxed', v.isMax);
    el.btn.disabled = this.animating || v.isMax;
    if (v.isMax) {
      el.btnLabel.textContent = '최대 강화 달성';
      el.btnSub.textContent = `+${v.maxEnhance}`;
    } else if (needRepair) {
      el.btnLabel.textContent = '수리 필요';
      el.btnSub.textContent = '손상된 장비는 수리해야 강화할 수 있습니다';
    } else {
      el.btnLabel.textContent = this.animating ? '강화 중…' : '강화하기';
      el.btnSub.textContent = v.goldShort
        ? '골드 부족'
        : v.stonesShort
          ? `강화석 부족 (보유 ${formatNumber(v.stonesOwned)})`
          : `${formatNumber(v.cost.gold)} 골드${v.cost.stones ? ` · 강화석 ${v.cost.stones}` : ''}`;
    }
  }

  async onEnhance() {
    if (this.animating) return; // UI 잠금 (컨트롤러에도 별도 잠금이 있음)
    const before = this.controller.getForge();
    if (!before || before.isMax) return;
    if (before.blocked) {
      openItemSheet(this.ctx, before.uid);
      return;
    }
    if (!before.canAfford) {
      this.toast(before.goldShort ? '골드가 부족합니다.' : '강화석이 부족합니다. 사냥에서 얻을 수 있습니다.');
      this.effects.nudge(this.el.btn);
      return;
    }

    this.animating = true;
    this.render();
    try {
      await this.effects.hammerStrike();
      const protect = this.protect && before.risky;
      const result = await this.controller.enhance(before.uid, { protect });
      if (!result.ok) {
        if (result.reason !== BUSY) this.toast(rejectText(result.reason));
        return;
      }
      this.playResult(result, before);
      if (!this.controller.lastSaveOk) this.toast('저장에 실패했습니다. 저장 공간을 확인해 주세요.');
      await wait(450);
      if (result.damaged) {
        // 손상: 안내창을 띄워 연속 강화를 막는다 (창을 닫을 때까지 강화 버튼 잠금)
        await wait(350);
        const choice = await showNotice({
          title: '장비 손상',
          html: `<b>${esc(before.name)}</b>이(가) 손상되었습니다.<br />복원석으로 수리해야 다시 강화할 수 있습니다.`,
          confirm: '수리하기',
          cancel: '확인',
        });
        if (choice === 'confirm') openItemSheet(this.ctx, before.uid);
      }
    } catch (err) {
      this.toast('강화 처리 중 문제가 발생했습니다.');
      throw err;
    } finally {
      this.animating = false;
      this.render();
    }
  }

  playResult(result, before) {
    const fx = this.effects;
    const after = this.controller.getForge();
    if (result.outcome === ENHANCE_OUTCOME.SUCCESS) {
      const milestone = result.levelAfter % 10 === 0;
      fx.sparks({ count: milestone ? 44 : 28, power: milestone ? 1.4 : 1 });
      fx.goldenFlame();
      fx.successBurst(milestone);
      fx.shake(milestone);
      const gain = (after?.curMain ?? before.curMain) - before.curMain;
      fx.floatText(`${before.mainStat.name} +${formatStat({ ...before.mainStat, value: gain })}`, 'up');
      fx.showBanner(`${result.pityUsed ? '천장! ' : ''}강화 성공! +${result.levelAfter}`, 'success');
    } else if (result.outcome === ENHANCE_OUTCOME.DOWNGRADE) {
      fx.failBurst(true);
      fx.smoke();
      fx.sparks({ count: 8, colors: ['#ff4a3a', '#7a1a10'], power: 0.6 });
      fx.shake(true);
      fx.floatText(`-${result.levelBefore - result.levelAfter}단계`, 'down');
      fx.showBanner(`강화 실패 · +${result.levelBefore} → +${result.levelAfter}`, 'downgrade');
    } else {
      fx.failBurst(result.damaged);
      fx.smoke();
      fx.sparks({ count: 6, colors: ['#ff6a4a', '#5a1a10'], power: 0.5 });
      if (result.damaged) fx.shake(true);
      fx.floatText(result.damaged ? '손상' : '실패', 'fail');
      const text = result.damaged ? '강화 실패 · 장비 손상' : result.protectUsed ? '강화 실패 · 보호석이 지켰습니다' : '강화 실패';
      fx.showBanner(text, result.damaged ? 'downgrade' : 'fail');
    }
  }

  /** 강화할 장비 고르기 (장착 장비 먼저) */
  openPicker() {
    const c = this.controller;
    openSheet({
      title: '강화할 장비 선택',
      render: () => {
        const eq = c.getEquipment().slots.filter((s) => s.item).map((s) => s.item);
        const bag = c.getBag({ sort: 'enhance' }).items;
        const cur = c.forgeTarget();
        const tiles = (list) => list.map((v) => itemTile(v, { act: 'pick', cls: v.uid === cur ? 'selected' : '' })).join('');
        return `<h3 class="sub-head">장착 중</h3><div class="tile-grid">${tiles(eq) || '<p class="muted">없음</p>'}</div>
          <h3 class="sub-head">가방</h3><div class="tile-grid">${tiles(bag) || '<p class="muted">가방이 비어 있습니다</p>'}</div>`;
      },
      onClick: (btn) => {
        if (btn.dataset.act !== 'pick') return;
        c.selectForge(btn.dataset.uid);
        closeSheet();
      },
    });
  }

  /** 제작 시트: 단계 탭 + 도안 목록 */
  openCraft() {
    const c = this.controller;
    const data = c.data;
    openSheet({
      title: '장비 제작',
      render: () => {
        const all = c.getCraft();
        const smith = c.state.smith.level;
        const tabs = data.items.tiers
          .map((t, i) => {
            const n = i + 1;
            const owned = all.filter((x) => x.tier === n && x.hasBlueprint).length;
            return `<button type="button" class="tab ${n === this.craftTier ? 'active' : ''}" data-act="tier" data-tier="${n}">${n}단계${owned ? `<small>도안 ${owned}</small>` : ''}</button>`;
          })
          .join('');
        const tierInfo = data.items.tiers[this.craftTier - 1];
        const rows = all
          .filter((x) => x.tier === this.craftTier)
          .sort((a, b) => Number(b.hasBlueprint) - Number(a.hasBlueprint))
          .map((x) => {
            const mats = x.materials
              .map((m) => `<span class="${m.have < m.need ? 'need' : ''}">${esc(m.name)} ${formatCompact(m.have)}/${formatNumber(m.need)}</span>`)
              .join('');
            let side;
            if (!x.hasBlueprint) side = '<span class="wcard-tag locked-tag">도안<br/>없음</span>';
            else side = `<button type="button" class="wcard-btn ${x.ok ? '' : 'short'}" data-act="craft" data-id="${x.id}">제작<small>${formatCompact(x.cost.gold)}</small></button>`;
            return `<article class="wcard ${x.hasBlueprint ? '' : 'locked'}">
              <div class="tile static" style="--r:#8a7a60"><span class="tile-art ${x.hasBlueprint ? '' : 'silhouette'}">${itemArt(x.art, '#c9b48a', x.image)}</span></div>
              <div class="wcard-body">
                <div class="wcard-title"><strong>${esc(x.name)}</strong><span class="wcard-grade" style="--grade-color:#c9b48a">${esc(x.typeName)}</span></div>
                <div class="wcard-stats"><span>${esc(x.main.name)} <b>${formatStat(x.main)}</b></span><span>Lv.${x.itemLevel}</span></div>
                <div class="wcard-stats">${mats}</div>
              </div>
              <div class="wcard-side">${side}</div>
            </article>`;
          })
          .join('');
        const smithNote =
          smith < tierInfo.smithLevel
            ? `<p class="warn-box">대장장이 Lv.${tierInfo.smithLevel} 이상이 필요합니다 (현재 Lv.${smith}). 강화를 시도할 때마다 경험치를 얻습니다.</p>`
            : '';
        return `<div class="tabs scroll">${tabs}</div>
          <p class="list-hint">도안·재료·골드가 있으면 제작은 항상 성공합니다. 희귀도와 부가 옵션은 무작위이며, 만든 장비는 가방에 들어갑니다. 도안은 보스 첫 처치와 사냥에서 얻습니다.</p>
          ${smithNote}<div class="weapon-list">${rows}</div>`;
      },
      onClick: async (btn) => {
        if (btn.dataset.act === 'tier') {
          this.craftTier = Number(btn.dataset.tier);
          return refreshSheet();
        }
        if (btn.dataset.act !== 'craft') return;
        const x = c.getCraft().find((t) => t.id === btn.dataset.id);
        if (!x) return;
        if (!x.ok) return this.toast(rejectText(x.reason));
        if (!confirmTap(`craft:${x.id}`, btn)) return;
        const r = await c.craft(x.id);
        if (!r.ok) return this.toast(rejectText(r.reason));
        const item = c.getItem(r.item.uid);
        this.toast(`${item.rarity.name} ${item.name} 제작! 가방에 넣었습니다.`, 2600);
        openItemSheet(this.ctx, r.item.uid);
      },
    });
  }
}
