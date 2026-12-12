// 게임 컨트롤러: 상태 보관, 요청 직렬화(중복 방지), 저장 연동.
// DOM 에 의존하지 않으므로 Node 테스트에서 그대로 사용할 수 있다.

import { ACTION } from '../core/actions.js';
import { getRepairCost } from '../core/enhance.js';
import { settleHunt } from '../core/hunt.js';
import { createDefaultState, sanitizeState } from '../core/state.js';
import { newRequestId } from '../services/gameService.js';
import * as V from './views.js';

export const BUSY = 'busy';
export { ACTION };

export class GameController {
  constructor({ data, store, service, devEnabled = false, now = () => Date.now() }) {
    this.now = now;
    this.data = data;
    this.store = store;
    this.service = service;
    this.devEnabled = devEnabled;
    this.state = createDefaultState(data);
    this.busy = false;
    this.lastSaveOk = true;
    /** 대장간에서 강화할 장비 (화면 상태, 저장하지 않음) */
    this.forgeUid = null;
    this._listeners = new Set();
  }

  /** 저장 데이터 불러오기. 복구 정보를 반환한다. */
  init() {
    const loaded = this.store.load();
    this.state = loaded.state ?? createDefaultState(this.data);
    let dirty = loaded.source !== 'main' || loaded.repaired.length > 0 || loaded.notes.length > 0;
    // 사냥을 처음 시작하는 경우 기준 시각을 지금으로 (과거 시간 보상 방지)
    if (!this.state.hunt.lastSettleAt) {
      this.state = { ...this.state, hunt: { ...this.state.hunt, lastSettleAt: this.now() } };
      dirty = true;
    }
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

  /**
   * 상태를 바꾸는 요청. 하나씩만 처리하며, 진행 중이면 즉시 BUSY 로 거절한다.
   * 판정 결과가 확정된 뒤에만 상태를 교체하므로 재화 중복 차감이 일어나지 않는다.
   */
  async act(type, payload = {}) {
    if (this.busy) return { ok: false, reason: BUSY };
    this.busy = true;
    try {
      const now = this.now();
      const result = await this.service.apply(this.state, { type, requestId: newRequestId(now), payload }, now);
      if (result.ok && result.state) this._commit(result.state);
      return result;
    } finally {
      this.busy = false;
    }
  }

  // ───────── 화면 모델 ─────────

  getTopBar() {
    return V.topBarView(this.state, this.data);
  }

  /** 대장간 강화 대상: 선택한 장비, 없으면 주무기 */
  forgeTarget() {
    if (this.forgeUid && this.state.items[this.forgeUid]) return this.forgeUid;
    return this.state.equipment.mainHand ?? Object.keys(this.state.items)[0] ?? null;
  }

  selectForge(uid) {
    if (!this.state.items[uid]) return false;
    this.forgeUid = uid;
    this._emit();
    return true;
  }

  getForge() {
    const uid = this.forgeTarget();
    return uid ? V.forgeView(this.state, this.data, uid, this.service.successRateOverride) : null;
  }

  getItem(uid) {
    return V.itemView(this.state, this.data, uid);
  }

  getRepairCost(uid) {
    const item = this.state.items[uid];
    return item ? getRepairCost(this.data, item) : null;
  }

  getEquipment() {
    return V.equipmentView(this.state, this.data);
  }

  getBag(opts) {
    return V.bagView(this.state, this.data, opts);
  }

  getCompare(uid) {
    return V.compareView(this.state, this.data, uid);
  }

  getInheritCandidates(uid) {
    return V.inheritCandidates(this.state, this.data, uid);
  }

  getMaterials() {
    return V.materialsView(this.state, this.data);
  }

  getPlannedStones() {
    return V.plannedStones(this.data);
  }

  getCraft() {
    return V.craftView(this.state, this.data);
  }

  getCodex() {
    return V.codexView(this.state, this.data);
  }

  getHunt(now = this.now()) {
    return V.huntView(this.state, this.data, now);
  }

  // ───────── 요청 (모두 act 를 거친다) ─────────

  enhance(uid, { protect = false } = {}) {
    return this.act(ACTION.ENHANCE, { uid, protect });
  }

  repair(uid, useGold = false) {
    return this.act(ACTION.REPAIR, { uid, useGold });
  }

  inherit(from, to) {
    return this.act(ACTION.INHERIT, { from, to });
  }

  craft(templateId) {
    return this.act(ACTION.CRAFT, { templateId });
  }

  convertOption(uid, optionIndex) {
    return this.act(ACTION.CONVERT, { uid, optionIndex });
  }

  refineOption(uid, optionIndex) {
    return this.act(ACTION.REFINE, { uid, optionIndex });
  }

  equip(uid, slot = null) {
    return this.act(ACTION.EQUIP, { uid, slot });
  }

  unequip(slot) {
    return this.act(ACTION.UNEQUIP, { slot });
  }

  setLock(uid, locked) {
    return this.act(ACTION.LOCK, { uid, locked });
  }

  dismantle(uids) {
    return this.act(ACTION.DISMANTLE, { uids });
  }

  autoDismantle(maxRarity) {
    return this.act(ACTION.AUTO_DISMANTLE, { maxRarity });
  }

  setAutoDismantle(maxRarity) {
    return this.act(ACTION.SET_AUTO_DISMANTLE, { maxRarity });
  }

  claimHunt() {
    return this.act(ACTION.CLAIM_HUNT);
  }

  moveZone(zoneId) {
    return this.act(ACTION.MOVE_ZONE, { zoneId });
  }

  challengeBoss(zoneId) {
    return this.act(ACTION.BOSS, { zoneId });
  }

  // ───────── 개발자 기능 (devEnabled 일 때만 동작) ─────────

  _devGuard() {
    if (!this.devEnabled) throw new Error('개발자 기능이 비활성화되어 있습니다.');
    return !this.busy;
  }

  _devCommit(next) {
    const settled = settleHunt(next, this.now(), this.data);
    const { state } = sanitizeState({ ...settled, meta: { ...settled.meta, devModified: true } }, this.data);
    this._commit(state);
  }

  devAddGold(amount) {
    if (!this._devGuard()) return false;
    this._devCommit({ ...this.state, gold: Math.max(0, this.state.gold + Math.floor(amount)) });
    return true;
  }

  devAddMaterials(amount = 100) {
    if (!this._devGuard()) return false;
    const materials = { ...this.state.materials };
    for (const id of Object.keys(this.data.items.materials)) materials[id] = (materials[id] ?? 0) + amount;
    this._devCommit({ ...this.state, materials });
    return true;
  }

  devUnlockAll() {
    if (!this._devGuard()) return false;
    this._devCommit({
      ...this.state,
      blueprints: [...this.data.templateOrder],
      hunt: { ...this.state.hunt, bossCleared: this.data.hunt.zones.slice(0, -1).map((z) => z.id) },
    });
    return true;
  }

  /** 대장간 대상 장비의 강화 단계 변경 */
  devSetLevel(level) {
    if (!this._devGuard()) return false;
    const uid = this.forgeTarget();
    const item = this.state.items[uid];
    if (!item) return false;
    const lv = Math.max(0, Math.floor(level));
    this._devCommit({
      ...this.state,
      items: { ...this.state.items, [uid]: { ...item, enhance: lv, bestEnhance: Math.max(item.bestEnhance, lv) } },
    });
    return true;
  }

  devSetSmithLevel(level) {
    if (!this._devGuard()) return false;
    const lv = Math.min(this.data.balance.smith.maxLevel, Math.max(1, Math.floor(level)));
    this._devCommit({ ...this.state, smith: { level: lv, exp: 0 } });
    return true;
  }

  /** 사냥 시간을 hours 만큼 흐른 것처럼 만든다 (방치 보상 테스트용) */
  devPassHuntTime(hours) {
    if (!this._devGuard()) return false;
    const ms = Math.max(0, hours) * 3600 * 1000;
    const hunt = this.state.hunt;
    const next = { ...this.state, hunt: { ...hunt, lastSettleAt: Math.max(1, hunt.lastSettleAt - ms), bossRetryAt: 0 } };
    const { state } = sanitizeState({ ...next, meta: { ...next.meta, devModified: true } }, this.data);
    this._commit(state);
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
    this.forgeUid = null;
    const fresh = createDefaultState(this.data);
    this.state = { ...fresh, hunt: { ...fresh.hunt, lastSettleAt: this.now() } };
    this._persist();
    this._emit();
    return true;
  }
}
