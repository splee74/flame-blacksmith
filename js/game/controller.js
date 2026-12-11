// 게임 컨트롤러: 상태 보관, 강화 요청 직렬화(중복 방지), 저장 연동.
// DOM 에 의존하지 않으므로 Node 테스트에서 그대로 사용할 수 있다.

import {
  getAttack,
  getEnhanceCost,
  getRateInfo,
  getSmithExpToNext,
  getSmithGrade,
  getWeaponGrade,
} from '../core/enhance.js';
import { createDefaultState, sanitizeState } from '../core/state.js';

export const BUSY = 'busy';

export class GameController {
  constructor({ balance, rates, store, service, devEnabled = false }) {
    this.balance = balance;
    this.rates = rates;
    this.store = store;
    this.service = service;
    this.devEnabled = devEnabled;
    this.state = createDefaultState(balance);
    this.busy = false;
    this.lastSaveOk = true;
    this._listeners = new Set();
  }

  /** 저장 데이터 불러오기. 복구 정보를 반환한다. */
  init() {
    const loaded = this.store.load();
    if (loaded.state) this.state = loaded.state;
    else this.state = createDefaultState(this.balance);
    // 첫 실행이거나 복구된 경우 즉시 정상 저장본을 만든다.
    if (loaded.source !== 'main' || loaded.repaired.length > 0) this._persist();
    this._emit();
    return loaded;
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) fn(this.state);
  }

  _persist() {
    this.lastSaveOk = this.store.save(this.state);
    return this.lastSaveOk;
  }

  /** 화면 표시에 필요한 파생 값 */
  getView() {
    const { balance, rates, state } = this;
    const weaponDef = balance.weapons[state.weapon.id];
    const level = state.weapon.level;
    const isMax = level >= balance.maxEnhanceLevel;
    const cost = isMax ? 0 : getEnhanceCost(level, balance);
    const rate = isMax ? null : getRateInfo(level, rates);
    const override = this.service.successRateOverride;
    return {
      gold: state.gold,
      gems: state.gems,
      smithLevel: state.smith.level,
      smithExp: state.smith.exp,
      smithExpToNext: getSmithExpToNext(state.smith.level, balance),
      smithGrade: getSmithGrade(state.smith.level, balance).name,
      weaponId: state.weapon.id,
      weaponName: weaponDef.name,
      weaponGrade: getWeaponGrade(level, balance),
      level,
      maxLevel: balance.maxEnhanceLevel,
      isMax,
      attack: getAttack(weaponDef.baseAttack, level, balance),
      nextAttack: isMax ? null : getAttack(weaponDef.baseAttack, level + 1, balance),
      cost,
      canAfford: !isMax && state.gold >= cost,
      successRate: rate ? (typeof override === 'number' ? override : rate.success) : null,
      rateOverridden: typeof override === 'number',
      downgradeChance: rate ? rate.downgradeChance : 0,
      downgradeAmount: rate ? rate.downgradeAmount : 0,
      stats: state.stats,
      devModified: state.meta.devModified,
    };
  }

  /**
   * 강화 요청. 이전 요청이 끝나기 전 호출되면 즉시 거절된다.
   * 판정 결과가 확정된 뒤에만 상태를 교체하므로 재화 중복 차감이 일어나지 않는다.
   */
  async enhance() {
    if (this.busy) return { ok: false, reason: BUSY };
    this.busy = true;
    try {
      const result = await this.service.enhance(this.state);
      if (result.ok) {
        this.state = result.state;
        this._persist();
        this._emit();
      }
      return result;
    } finally {
      this.busy = false;
    }
  }

  // ───────── 개발자 기능 (devEnabled 일 때만 동작) ─────────

  _devGuard() {
    if (!this.devEnabled) throw new Error('개발자 기능이 비활성화되어 있습니다.');
    if (this.busy) return false;
    return true;
  }

  _devCommit(next) {
    const { state } = sanitizeState({ ...next, meta: { devModified: true } }, this.balance);
    this.state = state;
    this._persist();
    this._emit();
  }

  devAddGold(amount) {
    if (!this._devGuard()) return false;
    this._devCommit({ ...this.state, gold: Math.max(0, this.state.gold + Math.floor(amount)) });
    return true;
  }

  devSetLevel(level) {
    if (!this._devGuard()) return false;
    const lv = Math.min(this.balance.maxEnhanceLevel, Math.max(0, Math.floor(level)));
    this._devCommit({
      ...this.state,
      weapon: { ...this.state.weapon, level: lv },
      stats: { ...this.state.stats, highestLevel: Math.max(this.state.stats.highestLevel, lv) },
    });
    return true;
  }

  /** null 을 넘기면 확률표 값으로 복귀 */
  devSetSuccessRate(rate) {
    if (!this._devGuard()) return false;
    this.service.successRateOverride = rate === null ? null : Math.min(1, Math.max(0, rate));
    this._emit();
    return true;
  }

  devResetSave() {
    if (!this._devGuard()) return false;
    this.store.clear();
    this.service.successRateOverride = null;
    this.state = createDefaultState(this.balance);
    this._persist();
    this._emit();
    return true;
  }
}
