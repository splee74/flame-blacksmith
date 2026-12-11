// 게임 컨트롤러: 상태 보관, 요청 직렬화(중복 방지), 저장 연동.
// DOM 에 의존하지 않으므로 Node 테스트에서 그대로 사용할 수 있다.

import {
  getAttack,
  getEnhanceCost,
  getRateInfo,
  getSmithExpToNext,
  getSmithGrade,
  getWeaponGrade,
} from '../core/enhance.js';
import {
  getEquippedAttack,
  getZone,
  goldPerSecond,
  isIdleCapped,
  isZoneUnlocked,
  killSeconds,
  pendingGold,
  settleHunt,
} from '../core/hunt.js';
import { equipWeapon, getWeaponStatus, WEAPON_STATUS, weaponIds } from '../core/inventory.js';
import { createDefaultState, sanitizeState } from '../core/state.js';

export const BUSY = 'busy';

export class GameController {
  constructor({ balance, rates, store, service, devEnabled = false, now = () => Date.now() }) {
    this.now = now;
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
    this.state = loaded.state ?? createDefaultState(this.balance);
    let dirty = loaded.source !== 'main' || loaded.repaired.length > 0 || loaded.notes.length > 0;
    // 사냥을 처음 시작하는 경우 기준 시각을 지금으로 (과거 시간 보상 방지)
    if (!this.state.hunt.lastSettleAt) {
      this.state = { ...this.state, hunt: { ...this.state.hunt, lastSettleAt: this.now() } };
      dirty = true;
    }
    // 첫 실행, 복구, 보정, 마이그레이션된 경우 즉시 최신 형식으로 저장한다.
    if (dirty) this._persist();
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

  _commit(next) {
    this.state = next;
    this._persist();
    this._emit();
  }

  /** 요청을 하나씩만 처리한다. 진행 중이면 즉시 BUSY 로 거절. */
  async _exclusive(fn) {
    if (this.busy) return { ok: false, reason: BUSY };
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }

  /** 대장간 화면 표시용 (장착 무기 기준) */
  getView() {
    const { balance, rates, state } = this;
    const weaponDef = balance.weapons[state.equipped];
    const owned = state.weapons[state.equipped];
    const level = owned.level;
    const isMax = level >= balance.maxEnhanceLevel;
    const cost = isMax ? 0 : getEnhanceCost(level, balance, weaponDef);
    const rate = isMax ? null : getRateInfo(level, rates);
    const override = this.service.successRateOverride;
    return {
      gold: state.gold,
      gems: state.gems,
      smithLevel: state.smith.level,
      smithExp: state.smith.exp,
      smithExpToNext: getSmithExpToNext(state.smith.level, balance),
      smithGrade: getSmithGrade(state.smith.level, balance).name,
      weaponId: state.equipped,
      weaponName: weaponDef.name,
      weaponGrade: getWeaponGrade(level, balance),
      level,
      bestLevel: owned.bestLevel,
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
      ownedCount: Object.keys(state.weapons).length,
      totalWeapons: weaponIds(balance).length,
    };
  }

  /** 공격력이나 사냥터가 바뀌기 전에 지금까지의 사냥 보상을 정산한 상태 */
  _settled() {
    return settleHunt(this.state, this.now(), { balance: this.balance });
  }

  /** 사냥터 화면용 (now 를 넣으면 그 시각 기준 실시간 값) */
  getHuntView(now = this.now()) {
    const { balance, state } = this;
    const hunt = balance.hunt;
    const attack = getEquippedAttack(state, balance);
    const zone = getZone(hunt, state.hunt.zoneId);
    const zoneView = (z) => ({
      id: z.id,
      name: z.name,
      monster: z.monster,
      art: z.art,
      monsterHp: z.monsterHp,
      goldPerKill: z.goldPerKill,
      requiredAttack: z.requiredAttack,
      unlocked: isZoneUnlocked(attack, z),
      current: z.id === state.hunt.zoneId,
      killSeconds: killSeconds(attack, z, hunt),
      goldPerMinute: Math.floor(goldPerSecond(attack, z, hunt) * 60),
    });
    return {
      attack,
      weaponName: balance.weapons[state.equipped].name,
      zone: zone ? zoneView(zone) : null,
      zones: hunt.zones.map(zoneView),
      pending: pendingGold(state, now, { balance }),
      capped: isIdleCapped(state, now, hunt),
      maxIdleHours: hunt.maxIdleHours,
      lastSettleAt: state.hunt.lastSettleAt,
      totalHuntGold: state.stats.huntGold,
    };
  }

  /** 가방 / 도감 / 제작 화면용: 모든 무기의 현재 상태 */
  getCollection() {
    const { balance, state } = this;
    return weaponIds(balance).map((id) => {
      const def = balance.weapons[id];
      const owned = state.weapons[id];
      const status = getWeaponStatus(state, id, balance);
      const level = owned?.level ?? 0;
      return {
        id,
        name: def.name,
        description: def.description ?? '',
        baseAttack: def.baseAttack,
        status,
        owned: status === WEAPON_STATUS.OWNED,
        equipped: state.equipped === id,
        level,
        bestLevel: owned?.bestLevel ?? 0,
        attack: getAttack(def.baseAttack, level, balance),
        maxAttack: getAttack(def.baseAttack, balance.maxEnhanceLevel, balance),
        grade: getWeaponGrade(level, balance),
        craftCost: def.craftCost,
        canAfford: state.gold >= def.craftCost,
        unlockSmithLevel: def.unlockSmithLevel,
        enhanceCostMultiplier: def.enhanceCostMultiplier ?? 1,
      };
    });
  }

  /**
   * 강화 요청. 이전 요청이 끝나기 전 호출되면 즉시 거절된다.
   * 판정 결과가 확정된 뒤에만 상태를 교체하므로 재화 중복 차감이 일어나지 않는다.
   */
  enhance() {
    return this._exclusive(async () => {
      const result = await this.service.enhance(this._settled());
      if (result.ok) this._commit(result.state);
      return result;
    });
  }

  /** 무기 제작 (성공 시 자동 장착) */
  craft(weaponId) {
    return this._exclusive(async () => {
      const result = await this.service.craft(this._settled(), weaponId);
      if (result.ok) this._commit(result.state);
      return result;
    });
  }

  /** 장착 변경 (재화와 무관하므로 로컬 처리) */
  equip(weaponId) {
    if (this.busy) return { ok: false, reason: BUSY };
    const result = equipWeapon(this._settled(), weaponId);
    if (result.ok && result.changed) this._commit(result.state);
    return result;
  }

  /** 사냥 보상 받기 */
  claimHunt() {
    return this._exclusive(async () => {
      const result = await this.service.claimHunt(this.state, this.now());
      if (result.ok) this._commit(result.state);
      return result;
    });
  }

  /** 사냥터 이동 */
  moveZone(zoneId) {
    return this._exclusive(async () => {
      const result = await this.service.moveZone(this.state, zoneId, this.now());
      if (result.ok) this._commit(result.state);
      return result;
    });
  }

  // ───────── 개발자 기능 (devEnabled 일 때만 동작) ─────────

  _devGuard() {
    if (!this.devEnabled) throw new Error('개발자 기능이 비활성화되어 있습니다.');
    if (this.busy) return false;
    return true;
  }

  _devCommit(next) {
    const { state } = sanitizeState({ ...next, meta: { devModified: true } }, this.balance);
    // (dev 기능은 호출 전에 _settled() 로 정산한 상태를 넘긴다)
    this._commit(state);
  }

  devAddGold(amount) {
    if (!this._devGuard()) return false;
    this._devCommit({ ...this.state, gold: Math.max(0, this.state.gold + Math.floor(amount)) });
    return true;
  }

  /** 장착 무기의 강화 단계 변경 */
  devSetLevel(level) {
    if (!this._devGuard()) return false;
    const lv = Math.min(this.balance.maxEnhanceLevel, Math.max(0, Math.floor(level)));
    const base = this._settled();
    const id = base.equipped;
    const owned = base.weapons[id];
    this._devCommit({
      ...base,
      weapons: { ...base.weapons, [id]: { level: lv, bestLevel: Math.max(owned.bestLevel, lv) } },
    });
    return true;
  }

  devSetSmithLevel(level) {
    if (!this._devGuard()) return false;
    const lv = Math.min(this.balance.smith.maxLevel, Math.max(1, Math.floor(level)));
    this._devCommit({ ...this.state, smith: { level: lv, exp: 0 } });
    return true;
  }

  /** 사냥 시간을 hours 만큼 흐른 것처럼 만든다 (방치 보상 테스트용) */
  devPassHuntTime(hours) {
    if (!this._devGuard()) return false;
    const ms = Math.max(0, hours) * 3600 * 1000;
    const hunt = this.state.hunt;
    this._devCommit({ ...this.state, hunt: { ...hunt, lastSettleAt: Math.max(1, hunt.lastSettleAt - ms) } });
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
    const fresh = createDefaultState(this.balance);
    this.state = { ...fresh, hunt: { ...fresh.hunt, lastSettleAt: this.now() } };
    this._persist();
    this._emit();
    return true;
  }
}
