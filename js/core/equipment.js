// 장착 / 가방 / 잠금 / 분해 - 순수 함수 (서버 이식 대상).
//
// state.items      : { [uid]: 장비 인스턴스 }  (장착 중인 장비도 여기 있다)
// state.equipment  : { [slotId]: uid | null }  (10개 슬롯)
// 가방 = items 중 장착되지 않은 장비. 가방 칸 수는 balance.inventory.bagSize.

import { getTemplate, itemName, rarityOf, withHistory } from './items.js';

export const EQUIP_REJECT = Object.freeze({
  NO_ITEM: 'no_item',
  WRONG_SLOT: 'wrong_slot',
  ALREADY_EQUIPPED_ELSEWHERE: 'already_equipped_elsewhere',
  OFFHAND_BLOCKED_TWO_HANDED: 'offhand_blocked_two_handed',
  OFFHAND_INCOMPATIBLE: 'offhand_incompatible',
  OFFHAND_NEEDS_MAINHAND: 'offhand_needs_mainhand',
  BAG_FULL: 'bag_full',
  EMPTY_SLOT: 'empty_slot',
  LOCKED: 'locked',
  EQUIPPED: 'equipped',
  NOTHING: 'nothing',
});

export function equippedUids(state) {
  return new Set(Object.values(state.equipment).filter(Boolean));
}

export function slotOfUid(state, uid) {
  for (const [slot, u] of Object.entries(state.equipment)) if (u === uid) return slot;
  return null;
}

export function bagUids(state) {
  const eq = equippedUids(state);
  return Object.keys(state.items).filter((uid) => !eq.has(uid));
}

export function bagCount(state) {
  return Object.keys(state.items).length - equippedUids(state).size;
}

export function bagCapacity(data) {
  return data.balance.inventory.bagSize;
}

export function bagFree(state, data) {
  return bagCapacity(data) - bagCount(state);
}

/** 이 장비를 넣을 수 있는 슬롯 목록 */
export function slotsForItem(data, item) {
  const t = getTemplate(data, item);
  if (!t) return [];
  return data.items.slots.filter((s) => s.accepts === t.type).map((s) => s.id);
}

function weaponTypeOf(data, state, slot = 'mainHand') {
  const uid = state.equipment[slot];
  if (!uid) return null;
  const t = getTemplate(data, state.items[uid]);
  return t?.weaponType ? data.items.weaponTypes[t.weaponType] : null;
}

/** 주무기가 보조장비 슬롯을 차지하는지 (양손 무기) */
export function isTwoHandedEquipped(data, state) {
  return Boolean(weaponTypeOf(data, state)?.occupiesOffHand);
}

/** 보조장비 종류가 지금 주무기와 함께 쓸 수 있는지 */
export function offHandCompatible(data, mainWeaponType, offHandKind) {
  if (!mainWeaponType) return Boolean(data.items.offHandKinds[offHandKind]?.withoutMainHand);
  return mainWeaponType.offHandAllowed.includes(offHandKind);
}

/** 기본 장착 슬롯 선택: 반지는 빈 칸 우선 */
function pickSlot(data, state, item) {
  const slots = slotsForItem(data, item);
  if (slots.length === 0) return null;
  return slots.find((s) => !state.equipment[s]) ?? slots[0];
}

/**
 * 장착. 같은 슬롯의 기존 장비는 가방으로 간다.
 * - 같은 uid 를 두 슬롯에 낄 수 없다 (반지 1/2 포함).
 * - 양손 무기를 끼면 보조장비가 가방으로 간다.
 * - 주무기와 맞지 않는 보조장비(예: 활 + 방패)는 가방으로 간다.
 * - 가방으로 가야 할 장비가 들어갈 칸이 없으면 교체를 막는다 (장비 소실 방지).
 */
export function equipItem(state, data, uid, slotId = null) {
  const item = state.items[uid];
  if (!item) return { ok: false, reason: EQUIP_REJECT.NO_ITEM };
  const slot = slotId ?? pickSlot(data, state, item);
  if (!slot || !slotsForItem(data, item).includes(slot)) return { ok: false, reason: EQUIP_REJECT.WRONG_SLOT };

  const current = slotOfUid(state, uid);
  if (current === slot) return { ok: true, changed: false, state, slot, removed: [] };
  if (current) return { ok: false, reason: EQUIP_REJECT.ALREADY_EQUIPPED_ELSEWHERE, slot: current };

  const t = getTemplate(data, item);
  const equipment = { ...state.equipment };
  const removed = [];
  const displace = (s) => {
    if (equipment[s]) {
      removed.push(equipment[s]);
      equipment[s] = null;
    }
  };

  if (slot === 'offHand') {
    const main = weaponTypeOf(data, state);
    if (main?.occupiesOffHand) return { ok: false, reason: EQUIP_REJECT.OFFHAND_BLOCKED_TWO_HANDED };
    if (!offHandCompatible(data, main, t.offHandKind)) {
      return { ok: false, reason: main ? EQUIP_REJECT.OFFHAND_INCOMPATIBLE : EQUIP_REJECT.OFFHAND_NEEDS_MAINHAND };
    }
  }

  displace(slot);
  equipment[slot] = uid;

  if (slot === 'mainHand') {
    const wt = data.items.weaponTypes[t.weaponType];
    const offUid = equipment.offHand;
    if (offUid) {
      const offKind = getTemplate(data, state.items[offUid])?.offHandKind;
      if (wt.occupiesOffHand || !offHandCompatible(data, wt, offKind)) displace('offHand');
    }
  }

  // 가방 공간 확인: 장착할 장비가 가방에서 나가고(1칸 확보), removed 가 들어온다
  const free = bagFree(state, data) + 1;
  if (removed.length > free) return { ok: false, reason: EQUIP_REJECT.BAG_FULL, need: removed.length - free };

  return { ok: true, changed: true, slot, removed, state: { ...state, equipment } };
}

/** 슬롯 해제 (가방이 가득 차면 거절) */
export function unequipSlot(state, data, slotId) {
  const uid = state.equipment[slotId];
  if (!uid) return { ok: false, reason: EQUIP_REJECT.EMPTY_SLOT };
  if (bagFree(state, data) < 1) return { ok: false, reason: EQUIP_REJECT.BAG_FULL };
  let equipment = { ...state.equipment, [slotId]: null };
  // 주무기를 빼면, 주무기 없이 쓸 수 없는 보조장비(화살통)도 함께 빠져야 한다
  const removed = [uid];
  if (slotId === 'mainHand' && equipment.offHand) {
    const offKind = getTemplate(data, state.items[equipment.offHand])?.offHandKind;
    if (!offHandCompatible(data, null, offKind)) {
      if (bagFree(state, data) < 2) return { ok: false, reason: EQUIP_REJECT.BAG_FULL };
      removed.push(equipment.offHand);
      equipment = { ...equipment, offHand: null };
    }
  }
  return { ok: true, removed, state: { ...state, equipment } };
}

export function setLock(state, uid, locked) {
  const item = state.items[uid];
  if (!item) return { ok: false, reason: EQUIP_REJECT.NO_ITEM };
  if (item.locked === locked) return { ok: true, changed: false, state };
  return { ok: true, changed: true, state: { ...state, items: { ...state.items, [uid]: { ...item, locked } } } };
}

/** 분해 보상 계산 (장비 하나) */
export function dismantleYield(data, item) {
  const t = getTemplate(data, item);
  const ri = data.rarityIndex[item.rarity] ?? 0;
  const d = data.items.dismantle;
  const out = { essence: d.essenceByRarity[ri] * t.tier, [`mat_t${t.tier}`]: d.materialByRarity[ri] };
  const stones = Math.floor(item.enhance * d.enhanceStonePerLevel);
  if (stones > 0) out.enhanceStone = stones;
  return out;
}

export function addMaterials(materials, add, sign = 1) {
  const out = { ...materials };
  for (const [k, v] of Object.entries(add)) {
    out[k] = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, (out[k] ?? 0) + sign * v));
  }
  return out;
}

export function hasMaterials(materials, need) {
  return Object.entries(need).every(([k, v]) => (materials[k] ?? 0) >= v);
}

/**
 * 분해. 장착 중이거나 잠긴 장비가 하나라도 있으면 전체를 거절한다.
 * (자동 분해는 autoDismantle 을 쓴다: 보호 장비는 건너뛴다)
 */
export function dismantleItems(state, data, uids) {
  const unique = [...new Set(uids)];
  if (unique.length === 0) return { ok: false, reason: EQUIP_REJECT.NOTHING };
  const eq = equippedUids(state);
  for (const uid of unique) {
    const item = state.items[uid];
    if (!item) return { ok: false, reason: EQUIP_REJECT.NO_ITEM, uid };
    if (eq.has(uid)) return { ok: false, reason: EQUIP_REJECT.EQUIPPED, uid };
    if (item.locked) return { ok: false, reason: EQUIP_REJECT.LOCKED, uid };
  }
  const items = { ...state.items };
  let materials = state.materials;
  const gained = {};
  for (const uid of unique) {
    const y = dismantleYield(data, items[uid]);
    materials = addMaterials(materials, y);
    for (const [k, v] of Object.entries(y)) gained[k] = (gained[k] ?? 0) + v;
    delete items[uid];
  }
  return {
    ok: true,
    count: unique.length,
    gained,
    state: { ...state, items, materials, stats: { ...state.stats, dismantled: state.stats.dismantled + unique.length } },
  };
}

/** 희귀도 maxRarityIdx 이하의 가방 장비를 분해 (잠금·장착 장비 제외) */
export function autoDismantle(state, data, maxRarityIdx) {
  const eq = equippedUids(state);
  const targets = Object.values(state.items)
    .filter((it) => !eq.has(it.uid) && !it.locked && (data.rarityIndex[it.rarity] ?? 0) <= maxRarityIdx)
    .map((it) => it.uid);
  if (targets.length === 0) return { ok: false, reason: EQUIP_REJECT.NOTHING };
  return dismantleItems(state, data, targets);
}

/**
 * 새 장비를 가방에 넣는다. 칸이 모자라면 넘친 장비는 바로 분해해 재료로 바꾼다.
 * (기존 장비는 절대 사라지지 않는다)
 */
export function addItemsToBag(state, data, newItems) {
  let free = bagFree(state, data);
  const items = { ...state.items };
  let materials = state.materials;
  const added = [];
  const overflow = [];
  for (const item of newItems) {
    if (free > 0) {
      items[item.uid] = item;
      added.push(item.uid);
      free--;
    } else {
      materials = addMaterials(materials, dismantleYield(data, item));
      overflow.push(item);
    }
  }
  return { state: { ...state, items, materials }, added, overflow };
}

export const SORT_KEYS = Object.freeze(['rarity', 'tier', 'enhance', 'type', 'recent']);

/** 가방 정렬 (uid 배열 반환). 동률이면 최근 획득 순. */
export function sortItems(data, items, key = 'rarity') {
  const typeOrder = Object.keys(data.items.types);
  const ri = (it) => data.rarityIndex[it.rarity] ?? 0;
  const tier = (it) => getTemplate(data, it)?.tier ?? 0;
  const type = (it) => typeOrder.indexOf(getTemplate(data, it)?.type);
  const recent = (b, a) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || uidNum(b.uid) - uidNum(a.uid);
  const cmp = {
    rarity: (a, b) => ri(b) - ri(a) || tier(b) - tier(a) || b.enhance - a.enhance,
    tier: (a, b) => tier(b) - tier(a) || ri(b) - ri(a) || b.enhance - a.enhance,
    enhance: (a, b) => b.enhance - a.enhance || ri(b) - ri(a) || tier(b) - tier(a),
    type: (a, b) => type(a) - type(b) || tier(b) - tier(a) || ri(b) - ri(a),
    recent: () => 0,
  }[key] ?? (() => 0);
  return [...items].sort((a, b) => cmp(a, b) || recent(a, b)).map((it) => it.uid);
}

function uidNum(uid) {
  return Number(String(uid).slice(1)) || 0;
}

/** 장비 역사에 기록 */
export function recordHistory(state, data, uid, entry) {
  const item = state.items[uid];
  if (!item) return state;
  return { ...state, items: { ...state.items, [uid]: withHistory(data, item, entry) } };
}

export function describeItem(data, item) {
  return `${rarityOf(data, item).name} +${item.enhance} ${itemName(data, item)}`;
}
