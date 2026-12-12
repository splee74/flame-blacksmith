// 화면 표시용 데이터 만들기 (상태 + 데이터 → 화면 모델). DOM 을 쓰지 않는다.

import { estimateWinRate } from '../core/combat.js';
import { craftCheck } from '../core/craft.js';
import {
  getEnhanceCost, getRateInfo, getRepairCost, getSmithExpToNext, getSmithGrade, inheritPreview, isPityGuaranteed, mainStatAt, pityProgress,
} from '../core/enhance.js';
import { bagCapacity, bagCount, bagUids, equippedUids, slotOfUid, sortItems } from '../core/equipment.js';
import { getZone, isIdleCapped, isZoneUnlocked, pendingHunt, zoneFight } from '../core/hunt.js';
import { baseStatsOf, enhanceCategory, getTemplate, rarityOf } from '../core/items.js';
import { forgeImage, itemImage, zoneImages } from '../config/assets.js';
import { seededRng } from '../core/random.js';
import { computeStats, compareStats, powerScore } from '../core/stats.js';

export function statLine(data, key, value) {
  const def = data.combat.stats[key];
  return { key, name: def?.name ?? key, value, unit: def?.unit ?? '', percent: def?.kind === 'percent' };
}

const HISTORY_TEXT = {
  craft: () => '제작',
  drop: () => '사냥에서 획득',
  starter: () => '처음 받은 장비',
  migrated: () => '이전 버전에서 옮겨 옴',
  test: () => '테스트 지급',
  best: (h) => `최고 강화 +${h.v} 달성`,
  damaged: (h) => `+${h.v} 강화 실패로 손상`,
  repair: () => '수리',
  inheritIn: (h) => `강화 계승으로 +${h.v}`,
  inheritOut: (h) => `+${h.v} 강화를 다른 장비에 계승`,
  convert: () => '변환석으로 옵션 변경',
  refine: (h) => `정련석으로 옵션 정련 (T${h.tier})`,
  equip: () => '장착',
};

export function itemView(state, data, uid) {
  const item = state.items[uid];
  if (!item) return null;
  const t = getTemplate(data, item);
  const cat = enhanceCategory(data, item);
  const rar = rarityOf(data, item);
  const base = baseStatsOf(data, item);
  const kind = t.weaponType ? data.items.weaponTypes[t.weaponType].name : t.offHandKind ? data.items.offHandKinds[t.offHandKind].name : data.items.types[t.type].name;
  const u = item.unique ? data.uniqueById[item.unique] : null;
  return {
    uid,
    templateId: t.id,
    name: t.name,
    family: t.family,
    art: t.art,
    image: itemImage(t.family, t.tier),
    forgeImage: forgeImage(t.family, t.tier),
    type: t.type,
    typeName: data.items.types[t.type].name,
    kind,
    twoHanded: Boolean(t.weaponType && data.items.weaponTypes[t.weaponType].occupiesOffHand),
    tier: t.tier,
    itemLevel: t.itemLevel,
    rarity: { id: rar.id, name: rar.name, color: rar.color, idx: data.rarityIndex[rar.id] },
    enhance: item.enhance,
    bestEnhance: item.bestEnhance,
    maxEnhance: cat.maxLevel,
    category: cat.name,
    locked: item.locked,
    damaged: item.damaged,
    equippedSlot: slotOfUid(state, uid),
    mainStat: statLine(data, t.mainStat, base[t.mainStat]),
    baseStats: Object.entries(base).map(([k, v]) => statLine(data, k, v)),
    options: item.options.map((o) => ({ ...statLine(data, o.stat, o.value), id: o.id, tier: o.tier })),
    unique: u ? { name: u.name, stats: Object.entries(u.stats).map(([k, v]) => statLine(data, k, v)) } : null,
    history: [...item.history].reverse().map((h) => ({ t: h.t, text: (HISTORY_TEXT[h.e] ?? (() => h.e))(h) })),
    description: t.description,
  };
}

export function topBarView(state, data) {
  return {
    gold: state.gold,
    gems: state.gems,
    smithLevel: state.smith.level,
    smithExp: state.smith.exp,
    smithExpToNext: getSmithExpToNext(state.smith.level, data.balance),
    smithGrade: getSmithGrade(state.smith.level, data.balance).name,
    smithGradeIndex: data.balance.smith.grades.indexOf(getSmithGrade(state.smith.level, data.balance)),
    devModified: state.meta.devModified,
  };
}

/** 대장간: 강화 대상 장비 */
export function forgeView(state, data, uid, successRateOverride = null) {
  const v = itemView(state, data, uid);
  if (!v) return null;
  const item = state.items[uid];
  const cat = enhanceCategory(data, item);
  const isMax = item.enhance >= cat.maxLevel;
  const info = isMax ? null : getRateInfo(item.enhance, cat);
  const cost = isMax ? { gold: 0, stones: 0 } : getEnhanceCost(data, item);
  const stones = state.materials.enhanceStone ?? 0;
  const risky = info && ((info.downgradeAmount > 0 && info.downgradeChance > 0) || info.damageChance > 0);
  return {
    ...v,
    isMax,
    successRate: info ? (typeof successRateOverride === 'number' ? successRateOverride : info.success) : null,
    rateOverridden: typeof successRateOverride === 'number',
    downgradeChance: info?.downgradeChance ?? 0,
    downgradeAmount: info?.downgradeAmount ?? 0,
    damageChance: info?.damageChance ?? 0,
    risky: Boolean(risky),
    pity: info && info.pityFailures > 0 ? { current: pityProgress(item), need: info.pityFailures, guaranteed: isPityGuaranteed(item, info) } : null,
    cost,
    stonesOwned: stones,
    protectOwned: state.materials.protectStone ?? 0,
    restoreOwned: state.materials.restoreStone ?? 0,
    canAfford: !isMax && state.gold >= cost.gold && stones >= cost.stones,
    goldShort: !isMax && state.gold < cost.gold,
    stonesShort: !isMax && stones < cost.stones,
    nextMain: isMax ? null : mainStatAt(data, item, item.enhance + 1),
    curMain: mainStatAt(data, item, item.enhance),
    repair: item.damaged ? getRepairCost(data, item) : null,
    blocked: item.damaged && data.rates.damagedBlocksEnhance,
  };
}

/** 장비창: 10슬롯 + 능력치 */
export function equipmentView(state, data) {
  const stats = computeStats(state, data);
  const mainT = state.equipment.mainHand ? getTemplate(data, state.items[state.equipment.mainHand]) : null;
  const twoHanded = Boolean(mainT?.weaponType && data.items.weaponTypes[mainT.weaponType].occupiesOffHand);
  return {
    slots: data.items.slots.map((s) => ({
      id: s.id,
      name: s.name,
      item: state.equipment[s.id] ? itemView(state, data, state.equipment[s.id]) : null,
      blockedByTwoHanded: s.id === 'offHand' && twoHanded,
    })),
    stats,
    power: powerScore(stats),
  };
}

/** 가방 목록 */
export function bagView(state, data, { sort = 'rarity', filter = 'all' } = {}) {
  const uids = bagUids(state);
  const items = uids.map((u) => state.items[u]).filter((it) => filter === 'all' || getTemplate(data, it).type === filter);
  return {
    count: bagCount(state),
    capacity: bagCapacity(data),
    items: sortItems(data, items, sort).map((u) => itemView(state, data, u)),
    autoDismantleBelow: state.settings.autoDismantleBelow,
  };
}

/** 같은 슬롯에 장착된 장비와 비교 */
export function compareView(state, data, uid) {
  const item = state.items[uid];
  if (!item) return null;
  const t = getTemplate(data, item);
  const slots = data.items.slots.filter((s) => s.accepts === t.type).map((s) => s.id);
  if (equippedUids(state).has(uid)) return null;
  const slot = slots.find((s) => !state.equipment[s]) ?? slots[0];
  const before = computeStats(state, data);
  const equipment = { ...state.equipment, [slot]: uid };
  const after = computeStats(state, data, equipment);
  return { slot, current: state.equipment[slot] ? itemView(state, data, state.equipment[slot]) : null, diff: compareStats(before, after) };
}

/** 계승 후보 (같은 유형, 계승 가능 여부 포함) */
export function inheritCandidates(state, data, srcUid) {
  const src = state.items[srcUid];
  if (!src) return [];
  const t = getTemplate(data, src);
  return Object.values(state.items)
    .filter((it) => it.uid !== srcUid && getTemplate(data, it).type === t.type)
    .map((it) => ({ ...itemView(state, data, it.uid), preview: inheritPreview(state, data, srcUid, it.uid) }));
}

export function materialsView(state, data) {
  return Object.entries(data.items.materials).map(([id, m]) => ({
    id,
    name: m.name,
    color: m.color,
    description: m.description ?? '',
    count: state.materials[id] ?? 0,
  }));
}

export function plannedStones(data) {
  return Object.entries(data.options.magicStones)
    .filter(([, s]) => !s.implemented)
    .map(([id, s]) => ({ id, name: s.name, description: s.description }));
}

/** 제작 목록: 단계별 템플릿과 제작 가능 여부 */
export function craftView(state, data) {
  return data.templateOrder.map((id) => {
    const t = data.templates[id];
    const check = craftCheck(state, data, id);
    return {
      id,
      name: t.name,
      art: t.art,
      image: itemImage(t.family, t.tier),
      family: t.family,
      type: t.type,
      typeName: data.items.types[t.type].name,
      tier: t.tier,
      itemLevel: t.itemLevel,
      main: statLine(data, t.mainStat, Math.floor(data.combat.stats[t.mainStat].kind === 'flat' ? t.baseStats[t.mainStat] * data.items.tiers[t.tier - 1].statMult : t.baseStats[t.mainStat])),
      cost: t.craft,
      hasBlueprint: state.blueprints.includes(id),
      ok: check.ok,
      reason: check.reason ?? null,
      materials: Object.entries(t.craft.materials).map(([m, n]) => ({ id: m, name: data.items.materials[m].name, need: n, have: state.materials[m] ?? 0 })),
    };
  });
}

export function codexView(state, data) {
  const list = data.templateOrder.map((id) => {
    const t = data.templates[id];
    const c = state.codex[id];
    const rar = c ? data.items.rarities[c.bestRarity] : null;
    return {
      id,
      name: t.name,
      art: t.art,
      image: itemImage(t.family, t.tier),
      family: t.family,
      type: t.type,
      typeName: data.items.types[t.type].name,
      tier: t.tier,
      found: Boolean(c),
      bestRarity: rar ? { name: rar.name, color: rar.color } : null,
      bestEnhance: c?.bestEnhance ?? 0,
      hasBlueprint: state.blueprints.includes(id),
      description: t.description,
    };
  });
  return { list, found: list.filter((x) => x.found).length, total: list.length };
}

const winCache = new Map();
/** 보스 승률 추정 (능력치가 같으면 캐시) */
function bossWinRate(stats, zone, data) {
  const key = `${zone.id}|${JSON.stringify([stats.hitDamage, stats.attacksPerSecond, stats.critChance, stats.critDamage, stats.maxHp, stats.defense, stats.dodge, stats.block, stats.lifesteal, stats.elemental, stats.resist, stats.hands.map((h) => h.hitDamage)])}`;
  if (!winCache.has(key)) {
    if (winCache.size > 200) winCache.clear();
    winCache.set(key, estimateWinRate(stats, zone.boss, data, seededRng(12345), 150));
  }
  return winCache.get(key);
}

export function huntView(state, data, now) {
  const stats = computeStats(state, data);
  const zone = getZone(data, state.hunt.zoneId);
  const p = pendingHunt(state, now, data, stats);
  const zoneModel = (z) => {
    const f = zoneFight(state, data, z, stats);
    const unlocked = isZoneUnlocked(state, data, z.id);
    const cleared = state.hunt.bossCleared.includes(z.id);
    return {
      id: z.id,
      name: z.name,
      tier: z.tier,
      art: z.art,
      images: zoneImages(z.id),
      monster: z.monster,
      boss: {
        name: z.boss.name,
        hp: z.boss.hp,
        attack: z.boss.attack,
        level: z.boss.level,
        final: Boolean(z.boss.final),
        element: z.boss.element ? data.combat.elements[z.boss.element]?.name ?? null : null,
        firstClear: {
          gold: z.boss.firstClear?.gold ?? 0,
          materials: Object.entries(z.boss.firstClear?.materials ?? {}).map(([m, n]) => `${data.items.materials[m]?.name ?? m} ${n}`),
          blueprints: (z.boss.firstClear?.blueprints ?? []).map((b) => data.templates[b]?.name ?? b),
        },
      },
      goldPerKill: z.goldPerKill,
      unlocked,
      cleared,
      current: z.id === state.hunt.zoneId,
      win: f.win,
      ttk: f.ttk,
      dps: f.dps,
      monsterDps: f.monsterDps,
      hpLeftRatio: f.hpLeftRatio,
      killsPerMinute: f.killsPerSecond * 60,
      goldPerMinute: Math.floor(f.goldPerSecond * 60),
      bossWinRate: unlocked && !cleared ? bossWinRate(stats, z, data) : null,
      drops: [
        ...z.drops.materials.map((m) => data.items.materials[m.id].name),
        `${z.drops.equipment.tier}단계 장비`,
        ...(z.drops.blueprint?.chance > 0 ? [`${z.drops.blueprint.tier}단계 도안`] : []),
      ],
    };
  };
  return {
    stats,
    power: powerScore(stats),
    zone: zone ? zoneModel(zone) : null,
    zones: data.hunt.zones.map(zoneModel),
    pendingGold: p.gold,
    pendingKills: Math.floor(p.kills),
    capped: isIdleCapped(state, now, data),
    maxIdleHours: data.hunt.maxIdleHours,
    lastSettleAt: state.hunt.lastSettleAt,
    retryAt: state.hunt.bossRetryAt,
    totals: { gold: state.stats.huntGold, kills: state.stats.kills },
  };
}
