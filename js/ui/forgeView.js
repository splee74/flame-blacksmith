// 대장간(강화) 화면.
import { ENHANCE_OUTCOME, REJECT_REASON } from '../core/enhance.js';
import { BUSY } from '../game/controller.js';
import { anvilArt, backgroundSrc, hammerSvg, weaponArt } from './art.js';
import { wait } from './effects.js';
import { formatNumber, formatPercent } from './format.js';
import { navigate } from './shell.js';

const $ = (id) => document.getElementById(id);

function tierFor(level, max) {
  if (level >= max) return 5;
  return Math.min(4, Math.floor(level / 20));
}

export class ForgeView {
  constructor({ controller, effects, toast }) {
    this.controller = controller;
    this.effects = effects;
    this.toast = toast;
    this.animating = false;
    this._weaponKey = null;
    this.el = {
      weapon: $('weapon'),
      weaponWrap: $('weapon-wrap'),
      anvil: $('anvil'),
      hammer: $('hammer'),
      forgeBg: $('forge-bg'),
      grade: $('weapon-grade'),
      level: $('weapon-level'),
      name: $('weapon-name'),
      attack: $('attack'),
      attackNext: $('attack-next'),
      rate: $('success-rate'),
      cost: $('cost'),
      failInfo: $('fail-info'),
      btn: $('enhance-btn'),
      btnLabel: $('enhance-label'),
      btnSub: $('enhance-sub'),
    };
  }

  mount() {
    const { el } = this;
    el.anvil.innerHTML = anvilArt();
    el.hammer.innerHTML = hammerSvg();
    const bg = backgroundSrc();
    if (bg) {
      el.forgeBg.style.backgroundImage = `url("${bg}")`;
      el.forgeBg.classList.add('has-image');
    }
    el.btn.addEventListener('click', () => this.onEnhance());
    document.querySelector('.weapon-title').addEventListener('click', () => navigate('bag'));
    this.controller.subscribe(() => this.render());
    this.render();
  }

  render() {
    const v = this.controller.getView();
    const { el } = this;

    const weaponKey = `${v.weaponId}|${v.weaponGrade.color}`;
    if (weaponKey !== this._weaponKey) {
      el.weapon.innerHTML = weaponArt(v.weaponId, v.weaponGrade.color);
      this._weaponKey = weaponKey;
    }

    // 강화 단계에 따른 광채
    const glow = v.level / v.maxLevel;
    el.weaponWrap.style.setProperty('--glow', glow.toFixed(3));
    el.weaponWrap.style.setProperty('--glow-color', v.weaponGrade.color);
    el.weaponWrap.dataset.tier = String(tierFor(v.level, v.maxLevel));

    el.grade.textContent = v.weaponGrade.name;
    el.grade.style.setProperty('--grade-color', v.weaponGrade.color);
    el.level.textContent = `+${v.level}`;
    el.name.textContent = v.weaponName;
    el.attack.textContent = formatNumber(v.attack);
    el.attackNext.textContent = v.isMax ? '' : ` → ${formatNumber(v.nextAttack)}`;

    if (v.isMax) {
      el.rate.textContent = '—';
      el.cost.textContent = '—';
      el.failInfo.textContent = '—';
      el.rate.classList.remove('dev-override');
      el.cost.classList.remove('insufficient');
      el.failInfo.classList.remove('danger');
    } else {
      el.rate.textContent = formatPercent(v.successRate) + (v.rateOverridden ? ' (DEV)' : '');
      el.rate.classList.toggle('dev-override', v.rateOverridden);
      el.cost.textContent = formatNumber(v.cost);
      el.cost.classList.toggle('insufficient', !v.canAfford);
      el.failInfo.textContent =
        v.downgradeChance > 0 ? `${formatPercent(v.downgradeChance)} · -${v.downgradeAmount}` : '없음';
      el.failInfo.classList.toggle('danger', v.downgradeChance > 0);
    }

    // 버튼 상태
    el.btn.classList.toggle('insufficient', !v.isMax && !v.canAfford);
    el.btn.classList.toggle('maxed', v.isMax);
    el.btn.disabled = this.animating || v.isMax;
    if (v.isMax) {
      el.btnLabel.textContent = '최대 강화 달성';
      el.btnSub.textContent = `+${v.maxLevel}`;
    } else {
      el.btnLabel.textContent = this.animating ? '강화 중…' : '강화하기';
      el.btnSub.textContent = v.canAfford ? `${formatNumber(v.cost)} 골드` : '골드 부족';
    }
  }

  async onEnhance() {
    if (this.animating) return; // UI 잠금 (컨트롤러에도 별도 잠금이 있음)
    const before = this.controller.getView();
    if (before.isMax) return;
    if (!before.canAfford) {
      this.toast('골드가 부족합니다.');
      this.effects.nudge(this.el.btn);
      return;
    }

    this.animating = true;
    this.render();
    try {
      await this.effects.hammerStrike();
      const result = await this.controller.enhance();
      if (!result.ok) {
        if (result.reason === BUSY) return;
        if (result.reason === REJECT_REASON.NOT_ENOUGH_GOLD) this.toast('골드가 부족합니다.');
        else if (result.reason === REJECT_REASON.MAX_LEVEL) this.toast('이미 최대 강화 단계입니다.');
        else this.toast('강화할 수 없는 상태입니다.');
        return;
      }
      this.playResult(result, before);
      if (!this.controller.lastSaveOk) this.toast('저장에 실패했습니다. 저장 공간을 확인해 주세요.');
      await wait(450);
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
    const after = this.controller.getView();
    if (result.outcome === ENHANCE_OUTCOME.SUCCESS) {
      const milestone = result.levelAfter % 10 === 0;
      fx.sparks({ count: milestone ? 44 : 28, power: milestone ? 1.4 : 1 });
      fx.goldenFlame();
      fx.shake(milestone);
      fx.floatText(`공격력 +${formatNumber(after.attack - before.attack)}`, 'up');
      fx.showBanner(`강화 성공! +${result.levelAfter}`, 'success');
    } else if (result.outcome === ENHANCE_OUTCOME.DOWNGRADE) {
      fx.smoke();
      fx.sparks({ count: 8, colors: ['#ff4a3a', '#7a1a10'], power: 0.6 });
      fx.shake(true);
      fx.floatText(`-${result.levelBefore - result.levelAfter}단계`, 'down');
      fx.showBanner(`강화 실패 · +${result.levelBefore} → +${result.levelAfter}`, 'downgrade');
    } else {
      fx.smoke();
      fx.sparks({ count: 6, colors: ['#ff6a4a', '#5a1a10'], power: 0.5 });
      fx.floatText('실패', 'fail');
      fx.showBanner('강화 실패', 'fail');
    }
  }
}
