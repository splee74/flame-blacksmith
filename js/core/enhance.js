// 강화 / 수리 / 강화 계승 - 순수 함수 (DOM, localStorage, 전역 상태 사용 금지).
// 향후 Firebase Cloud Functions 에서 그대로 import 하여 서버 측 판정에 재사용한다.
//
// 장비 분류(주무기 / 보조장비·방어구 / 장신구)마다 enhance_rates.json 의 설정을 쓴다.
// - 강화 파괴(장비 삭제)는 없다. 실패하면 유지, 하락, 또는 손상.
// - 천장(pity): 장비마다 '단계별' 실패 횟수를 저장한다. 하락해도, 그 단계에서 그냥 성공해도
//   초기화되지 않는다. 쌓인 실패가 기준에 닿으면 그 단계 시도는 반드시 성공하고, 그때만 비운다.

import { addMaterials, hasMaterials } from './equipment.js';
import { baseStatsOf, enhanceCategory, getTemplate, withHistory } from './items.js';

export const ENHANCE_OUTCOME = Object.freeze({
  SUCCESS: 'success',
  FAIL: 'fail',
  DOWNGRADE: 'downgrade',
});

export const REJECT_REASON = Object.freeze({
  NO_ITEM: 'no_item',
  MAX_LEVEL: 'max_level',
  NOT_ENOUGH_GOLD: 'not_enough_gold',
  NOT_ENOUGH_STONES: 'not_enough_stones',
  NOT_ENOUGH_PROTECT: 'not_enough_protect',
  DAMAGED: 'damaged',
  NOT_DAMAGED: 'not_damaged',
  INVALID_STATE: 'invalid_state',
  // 계승
  SAME_ITEM: 'same_item',
  INCOMPATIBLE: 'incompatible',
  NOTHING_TO_INHERIT: 'nothing_to_inherit',
  TARGET_HIGHER: 'target_higher',
  LOCKED: 'locked',
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const BAND_KEYS = ['successFrom', 'successTo', 'downgradeChance', 'damageChance'];

/** 확률표 하나 검증 */
export function validateRateTable(table, maxLevel, name = '') {
  if (!table || !Array.isArray(table.bands) || table.bands.length === 0) {
    throw new Error(`enhance_rates ${name}: bands 가 비어 있습니다.`);
  }
  for (let level = 0; level < maxLevel; level++) {
    const n = table.bands.filter((b) => level >= b.from && level <= b.to).length;
    if (n !== 1) throw new Error(`enhance_rates ${name}: +${level} 단계에 해당하는 구간이 ${n}개입니다 (정확히 1개 필요).`);
  }
  for (const b of table.bands) {
    for (const key of BAND_KEYS) {
      const v = b[key] ?? 0;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
        throw new Error(`enhance_rates ${name}: ${b.from}~${b.to} 구간의 ${key} 값(${v})이 0~1 범위가 아닙니다.`);
      }
    }
    for (const key of ['downgradeAmount', 'pityFailures', 'stones']) {
      const v = b[key] ?? 0;
      if (!Number.isInteger(v) || v < 0) throw new Error(`enhance_rates ${name}: ${b.from}~${b.to} 구간의 ${key} 는 0 이상의 정수여야 합니다.`);
    }
  }
  for (const [lv, v] of Object.entries(table.overrides ?? {})) {
    if (typeof v !== 'number' || v < 0 || v > 1) throw new Error(`enhance_rates ${name}: overrides[${lv}] 값(${v}) 오류`);
  }
  return true;
}

export function validateRateTables(rates) {
  for (const key of ['mainHand', 'gear', 'accessory']) {
    const c = rates.categories?.[key];
    if (!c) throw new Error(`enhance_rates: categories.${key} 가 없습니다.`);
    if (!Number.isInteger(c.maxLevel) || c.maxLevel <= 0) throw new Error(`enhance_rates: ${key}.maxLevel 오류`);
    if (!(c.statGrowthPerLevel >= 0)) throw new Error(`enhance_rates: ${key}.statGrowthPerLevel 오류`);
    if (!(c.cost?.base > 0) || !(c.cost?.growthPerLevel >= 0)) throw new Error(`enhance_rates: ${key}.cost 오류`);
    validateRateTable(c, c.maxLevel, key);
  }
  if (!Array.isArray(rates.tierCostMultiplier) || rates.tierCostMultiplier.length === 0) {
    throw new Error('enhance_rates: tierCostMultiplier 오류');
  }
  return true;
}

/**
 * 현재 단계(level → level+1 시도)의 확률 정보.
 * @returns {{success, downgradeChance, downgradeAmount, damageChance, pityFailures, stones}}
 */
export function getRateInfo(level, table) {
  const band = table.bands.find((b) => level >= b.from && level <= b.to);
  if (!band) return { success: 0, downgradeChance: 0, downgradeAmount: 0, damageChance: 0, pityFailures: 0, stones: 0 };
  let success;
  const override = table.overrides?.[String(level)];
  if (typeof override === 'number') success = override;
  else if (band.to === band.from) success = band.successFrom;
  else success = band.successFrom + (band.successTo - band.successFrom) * ((level - band.from) / (band.to - band.from));
  success = Math.round(clamp01(success) * 1e6) / 1e6; // 부동소수 오차 정리
  return {
    success,
    downgradeChance: clamp01(band.downgradeChance),
    downgradeAmount: band.downgradeAmount,
    damageChance: clamp01(band.damageChance ?? 0),
    pityFailures: band.pityFailures ?? 0,
    stones: band.stones ?? 0,
  };
}

/** 강화 골드 비용 (분류 기본값 × 성장률^단계 × 장비 단계 배율) */
export function getEnhanceGoldCost(data, item, level = item.enhance) {
  const cat = enhanceCategory(data, item);
  const t = getTemplate(data, item);
  const tierMult = data.rates.tierCostMultiplier[Math.min(t.tier, data.rates.tierCostMultiplier.length) - 1];
  return Math.floor(cat.cost.base * tierMult * Math.pow(1 + cat.cost.growthPerLevel, level));
}

/** 강화 1회 비용 {gold, stones} */
export function getEnhanceCost(data, item, level = item.enhance) {
  const cat = enhanceCategory(data, item);
  return { gold: getEnhanceGoldCost(data, item, level), stones: getRateInfo(level, cat).stones };
}

export function pityProgress(item, level = item.enhance) {
  return item.pity?.[String(level)] ?? 0;
}

/** 이번 시도가 천장으로 확정 성공인지 */
export function isPityGuaranteed(item, info, level = item.enhance) {
  return info.pityFailures > 0 && pityProgress(item, level) >= info.pityFailures;
}

/** 수리 비용 */
export function getRepairCost(data, item) {
  return {
    stones: data.options.magicStones.restoreStone.cost,
    gold: getEnhanceGoldCost(data, item) * data.rates.repairGoldMultiplier,
  };
}

/** 강화 단계에 따른 주능력치 (화면 표시용) */
export function mainStatAt(data, item, level) {
  const t = getTemplate(data, item);
  return baseStatsOf(data, { ...item, damaged: false }, level)[t.mainStat];
}

// ───────── 대장장이 ─────────

export function getSmithGrade(smithLevel, balance) {
  let grade = balance.smith.grades[0];
  for (const g of balance.smith.grades) if (smithLevel >= g.minLevel) grade = g;
  return grade;
}

export function getSmithExpToNext(smithLevel, balance) {
  const s = balance.smith;
  return Math.floor(s.expToNextBase * Math.pow(1 + s.expToNextGrowth, smithLevel - 1));
}

/** 대장장이 경험치 추가 (불변 객체 반환) */
export function addSmithExp(smith, amount, balance) {
  let { level, exp } = smith;
  exp += amount;
  while (level < balance.smith.maxLevel) {
    const need = getSmithExpToNext(level, balance);
    if (exp < need) break;
    exp -= need;
    level += 1;
  }
  if (level >= balance.smith.maxLevel) exp = 0;
  return { level, exp };
}

// ───────── 강화 판정 ─────────

/**
 * 강화 1회 굴림 (상태 없음, 빠름). 시뮬레이터와 attemptEnhance 가 같이 쓴다.
 * @returns {{outcome, newLevel, damaged:boolean, pityUsed:boolean, protectedUsed:boolean}}
 */
export function rollEnhance(level, pityCount, info, rng, { successOverride = null, protect = false } = {}) {
  const pityUsed = info.pityFailures > 0 && pityCount >= info.pityFailures;
  const chance = typeof successOverride === 'number' ? clamp01(successOverride) : info.success;
  if (pityUsed || rng() < chance) {
    return { outcome: ENHANCE_OUTCOME.SUCCESS, newLevel: level + 1, damaged: false, pityUsed, protectedUsed: false };
  }
  const risky = (info.downgradeAmount > 0 && info.downgradeChance > 0) || info.damageChance > 0;
  if (protect && risky) {
    return { outcome: ENHANCE_OUTCOME.FAIL, newLevel: level, damaged: false, pityUsed: false, protectedUsed: true };
  }
  if (info.downgradeAmount > 0 && info.downgradeChance > 0 && rng() < info.downgradeChance) {
    return {
      outcome: ENHANCE_OUTCOME.DOWNGRADE,
      newLevel: Math.max(0, level - info.downgradeAmount),
      damaged: false,
      pityUsed: false,
      protectedUsed: false,
    };
  }
  const damaged = info.damageChance > 0 && rng() < info.damageChance;
  return { outcome: ENHANCE_OUTCOME.FAIL, newLevel: level, damaged, pityUsed: false, protectedUsed: false };
}

const isSafeNonNeg = (v) => Number.isSafeInteger(v) && v >= 0;

/**
 * 장비 강화 1회. 입력 state 는 바꾸지 않고 새 state 를 돌려준다.
 * @param {{protect?:boolean, successRateOverride?:number|null, now?:number}} opts
 */
export function attemptEnhance(state, data, uid, rng, opts = {}) {
  const item = state?.items?.[uid];
  if (!item) return { ok: false, reason: REJECT_REASON.NO_ITEM };
  const cat = enhanceCategory(data, item);
  if (!cat || !isSafeNonNeg(state.gold) || !Number.isInteger(item.enhance) || item.enhance < 0 || item.enhance > cat.maxLevel) {
    return { ok: false, reason: REJECT_REASON.INVALID_STATE };
  }
  const level = item.enhance;
  if (level >= cat.maxLevel) return { ok: false, reason: REJECT_REASON.MAX_LEVEL };
  if (item.damaged && data.rates.damagedBlocksEnhance) return { ok: false, reason: REJECT_REASON.DAMAGED };

  const info = getRateInfo(level, cat);
  const cost = getEnhanceCost(data, item, level);
  if (state.gold < cost.gold) return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_GOLD, cost };
  const mats = state.materials;
  if ((mats.enhanceStone ?? 0) < cost.stones) return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_STONES, cost };
  const risky = (info.downgradeAmount > 0 && info.downgradeChance > 0) || info.damageChance > 0;
  const protectCost = data.options.magicStones.protectStone.cost;
  const protect = Boolean(opts.protect) && risky && !isPityGuaranteed(item, info);
  if (protect && (mats.protectStone ?? 0) < protectCost) {
    return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_PROTECT, cost };
  }

  const r = rollEnhance(level, pityProgress(item, level), info, rng, {
    successOverride: opts.successRateOverride ?? null,
    protect,
  });
  const success = r.outcome === ENHANCE_OUTCOME.SUCCESS;

  // 천장 진행도: 천장으로 성공하면 그 단계를 비우고, 실패하면 그 단계에 +1 (천장이 있는 단계만)
  const pity = { ...item.pity };
  if (r.pityUsed) delete pity[String(level)];
  else if (!success && info.pityFailures > 0) pity[String(level)] = pityProgress(item, level) + 1;

  let next = { ...item, enhance: r.newLevel, bestEnhance: Math.max(item.bestEnhance, r.newLevel), pity };
  if (r.damaged) next = withHistory(data, { ...next, damaged: true }, { t: opts.now ?? 0, e: 'damaged', v: level });
  const milestone = cat.maxLevel >= 50 ? 10 : 5;
  if (r.newLevel > item.bestEnhance && r.newLevel % milestone === 0) {
    next = withHistory(data, next, { t: opts.now ?? 0, e: 'best', v: r.newLevel });
  }

  let materials = addMaterials(mats, { enhanceStone: cost.stones }, -1);
  if (r.protectedUsed || protect) materials = addMaterials(materials, { protectStone: protectCost }, -1);

  const s = data.balance.smith;
  const stats = state.stats;
  const t = getTemplate(data, item);
  const newState = {
    ...state,
    gold: state.gold - cost.gold,
    materials,
    items: { ...state.items, [uid]: next },
    smith: addSmithExp(state.smith, s.expPerAttempt + (success ? s.expPerSuccessBonus : 0), data.balance),
    codex: bumpCodex(state.codex, t.id, data.rarityIndex[item.rarity] ?? 0, r.newLevel),
    stats: {
      ...stats,
      attempts: stats.attempts + 1,
      successes: stats.successes + (success ? 1 : 0),
      failures: stats.failures + (success ? 0 : 1),
      downgrades: stats.downgrades + (r.outcome === ENHANCE_OUTCOME.DOWNGRADE ? 1 : 0),
      damages: stats.damages + (r.damaged ? 1 : 0),
      highestLevel: t.type === 'mainHand' ? Math.max(stats.highestLevel, r.newLevel) : stats.highestLevel,
    },
  };

  return {
    ok: true,
    outcome: r.outcome,
    uid,
    cost,
    successChance: info.success,
    pityUsed: r.pityUsed,
    protectUsed: protect,
    damaged: r.damaged,
    levelBefore: level,
    levelAfter: r.newLevel,
    state: newState,
  };
}

/** 도감 기록 갱신 (템플릿별 최고 희귀도 / 최고 강화) */
export function bumpCodex(codex, templateId, rarityIdx, enhance) {
  const prev = codex?.[templateId];
  if (prev && prev.bestRarity >= rarityIdx && prev.bestEnhance >= enhance) return codex;
  return {
    ...codex,
    [templateId]: {
      bestRarity: Math.max(prev?.bestRarity ?? 0, rarityIdx),
      bestEnhance: Math.max(prev?.bestEnhance ?? 0, enhance),
    },
  };
}

/** 손상 수리: 복원석 1개 (또는 useGold 면 골드) */
export function repairItem(state, data, uid, { useGold = false, now = 0 } = {}) {
  const item = state.items?.[uid];
  if (!item) return { ok: false, reason: REJECT_REASON.NO_ITEM };
  if (!item.damaged) return { ok: false, reason: REJECT_REASON.NOT_DAMAGED };
  const cost = getRepairCost(data, item);
  let gold = state.gold;
  let materials = state.materials;
  if (useGold) {
    if (gold < cost.gold) return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_GOLD, cost };
    gold -= cost.gold;
  } else {
    if (!hasMaterials(materials, { restoreStone: cost.stones })) return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_STONES, cost };
    materials = addMaterials(materials, { restoreStone: cost.stones }, -1);
  }
  const fixed = withHistory(data, { ...item, damaged: false }, { t: now, e: 'repair' });
  return { ok: true, cost, useGold, state: { ...state, gold, materials, items: { ...state.items, [uid]: fixed } } };
}

// ───────── 강화 계승 ─────────

/** 계승 가능 여부와 결과 단계 미리보기 */
export function inheritPreview(state, data, srcUid, dstUid) {
  const src = state.items?.[srcUid];
  const dst = state.items?.[dstUid];
  if (!src || !dst) return { ok: false, reason: REJECT_REASON.NO_ITEM };
  if (srcUid === dstUid) return { ok: false, reason: REJECT_REASON.SAME_ITEM };
  const ts = getTemplate(data, src);
  const td = getTemplate(data, dst);
  const cs = enhanceCategory(data, src);
  const cd = enhanceCategory(data, dst);
  // 같은 강화 한도 + 같은 장비 유형(주무기↔주무기, 반지↔반지 …)
  if (!ts || !td || ts.type !== td.type || cs.maxLevel !== cd.maxLevel) {
    return { ok: false, reason: REJECT_REASON.INCOMPATIBLE };
  }
  if (src.locked) return { ok: false, reason: REJECT_REASON.LOCKED };
  if (src.damaged || dst.damaged) return { ok: false, reason: REJECT_REASON.DAMAGED };
  const level = Math.min(cd.maxLevel, Math.floor(src.enhance * data.items.inherit.ratio));
  if (level <= 0) return { ok: false, reason: REJECT_REASON.NOTHING_TO_INHERIT };
  if (dst.enhance >= level) return { ok: false, reason: REJECT_REASON.TARGET_HIGHER, level };
  const gold = level * data.items.inherit.goldPerLevel;
  return { ok: true, level, gold };
}

/**
 * 강화 계승: 원본 단계의 90%(내림)를 대상에 옮기고 원본은 +0.
 * 천장 진행도는 옮기지 않는다 (각 장비에 그대로 남는다 → 복제 불가).
 */
export function inheritEnhance(state, data, srcUid, dstUid, { now = 0 } = {}) {
  const p = inheritPreview(state, data, srcUid, dstUid);
  if (!p.ok) return p;
  if (!isSafeNonNeg(state.gold) || state.gold < p.gold) return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_GOLD, cost: p.gold };
  const src = state.items[srcUid];
  const dst = state.items[dstUid];
  const newSrc = withHistory(data, { ...src, enhance: 0 }, { t: now, e: 'inheritOut', v: src.enhance, to: dstUid });
  const newDst = withHistory(
    data,
    { ...dst, enhance: p.level, bestEnhance: Math.max(dst.bestEnhance, p.level) },
    { t: now, e: 'inheritIn', v: p.level, from: srcUid },
  );
  const t = getTemplate(data, dst);
  return {
    ok: true,
    level: p.level,
    from: src.enhance,
    gold: p.gold,
    state: {
      ...state,
      gold: state.gold - p.gold,
      items: { ...state.items, [srcUid]: newSrc, [dstUid]: newDst },
      codex: bumpCodex(state.codex, t.id, data.rarityIndex[dst.rarity] ?? 0, p.level),
      stats: {
        ...state.stats,
        highestLevel: t.type === 'mainHand' ? Math.max(state.stats.highestLevel, p.level) : state.stats.highestLevel,
      },
    },
  };
}
