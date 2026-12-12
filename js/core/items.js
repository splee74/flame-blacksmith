// 장비 인스턴스 - 순수 함수 (서버 이식 대상).
//
// 장비 정의(템플릿, data/items.json)와 소유 장비(인스턴스)를 분리한다.
// 인스턴스에는 '그 장비만의 값'만 저장한다. 기본 능력치는 템플릿 + 희귀도 + 강화 단계로
// 매번 계산하므로, 밸런스 파일을 고치면 기존 장비에도 반영된다.
//
// 장비 인스턴스
// {
//   uid, templateId, rarity, itemLevel,
//   enhance, bestEnhance,
//   options: [{ id, stat, tier, value }],   // 생성 시 굴린 값 (강화로 늘지 않음)
//   unique: null | uniqueId,
//   locked, damaged,
//   pity: { [강화단계]: 실패 횟수 },        // 단계별 천장 진행도 (하락해도 유지)
//   history: [{ t, e, ... }],               // 장비 역사 (최근 N개)
//   createdAt
// }

import { pickWeighted, randInt } from './random.js';

export function getTemplate(data, item) {
  return data.templates[item.templateId] ?? null;
}

export function typeCategory(data, type) {
  return data.items.types[type]?.category ?? null;
}

/** 장비의 강화 분류 설정 (enhance_rates.json categories) */
export function enhanceCategory(data, item) {
  const t = getTemplate(data, item);
  return t ? data.rates.categories[typeCategory(data, t.type)] : null;
}

export function rarityOf(data, item) {
  return data.items.rarities[data.rarityIndex[item.rarity] ?? 0];
}

export function tierInfo(data, tier) {
  return data.items.tiers[tier - 1];
}

const isPercent = (data, stat) => data.combat.stats[stat]?.kind === 'percent';

/**
 * 장비의 기본 능력치 (템플릿 × 단계 배율 × 희귀도 배율, 주능력치는 강화 단계 반영).
 * 퍼센트 능력치는 배율을 적용하지 않는다. 손상 상태면 기본 능력치에 손상 배율.
 */
export function baseStatsOf(data, item, enhanceLevel = item.enhance) {
  const t = getTemplate(data, item);
  if (!t) return {};
  const cat = data.rates.categories[typeCategory(data, t.type)];
  const tierMult = tierInfo(data, t.tier).statMult;
  const rarMult = rarityOf(data, item).statMult;
  const dmg = item.damaged ? data.rates.damagedStatMultiplier : 1;
  const out = {};
  for (const [stat, v] of Object.entries(t.baseStats)) {
    let value = isPercent(data, stat) ? v : v * tierMult * rarMult;
    if (stat === t.mainStat) value *= 1 + cat.statGrowthPerLevel * enhanceLevel;
    value *= dmg;
    out[stat] = isPercent(data, stat) ? Math.round(value * 10) / 10 : Math.floor(value);
  }
  return out;
}

/** 장비 하나가 주는 능력치 합계 (기본 + 부가 옵션 + 고유 능력) */
export function itemStats(data, item) {
  const out = { ...baseStatsOf(data, item) };
  for (const o of item.options) out[o.stat] = (out[o.stat] ?? 0) + o.value;
  const u = item.unique ? data.uniqueById[item.unique] : null;
  if (u) for (const [stat, v] of Object.entries(u.stats)) out[stat] = (out[stat] ?? 0) + v;
  return out;
}

/** 이 장비 유형에 붙을 수 있는 옵션 정의 */
export function optionPool(data, type) {
  return data.options.options.filter((o) => o.types.includes(type));
}

/** 아이템 레벨에서 나올 수 있는 옵션 등급과 가중치 */
export function allowedOptionTiers(data, itemLevel) {
  return data.options.tiers.filter((t) => itemLevel >= t.minItemLevel);
}

/** 옵션 한 줄 굴리기 */
export function rollOption(def, tier, rng) {
  const [min, max] = def.values[String(tier.tier ?? tier)];
  let value;
  if (Number.isInteger(min) && Number.isInteger(max)) value = randInt(rng, min, max);
  else value = Math.round((min + rng() * (max - min)) * 10) / 10;
  return value;
}

function scaleOption(data, def, value, tier) {
  // flat 옵션은 장비 단계 배율을 곱한다
  if (isPercent(data, def.stat)) return value;
  return Math.floor(value * tierInfo(data, tier).statMult);
}

function pickTier(data, itemLevel, rng) {
  const tiers = allowedOptionTiers(data, itemLevel);
  const idx = pickWeighted(rng, tiers.map((t) => t.weight));
  return tiers[Math.max(0, idx)];
}

/** 새 옵션 하나 (exclude 에 있는 옵션 id 는 제외). 없으면 null */
export function newOption(data, template, rng, excludeIds = []) {
  const pool = optionPool(data, template.type).filter((o) => !excludeIds.includes(o.id));
  if (pool.length === 0) return null;
  const def = pool[Math.floor(rng() * pool.length)];
  const tier = pickTier(data, template.itemLevel, rng);
  const raw = rollOption(def, tier, rng);
  return { id: def.id, stat: def.stat, tier: tier.tier, value: scaleOption(data, def, raw, template.tier) };
}

/** 옵션 수치를 같은 등급 안에서 다시 굴린다 (정련) */
export function rerollOptionValue(data, template, option, tier, rng) {
  const def = data.optionById[option.id];
  const raw = rollOption(def, tier, rng);
  return { ...option, tier, value: scaleOption(data, def, raw, template.tier) };
}

/** 부가 옵션 생성: 희귀도의 개수만큼, 같은 옵션이 두 번 붙지 않게 */
export function rollOptions(data, template, rarityIdx, rng) {
  const count = data.items.rarities[rarityIdx].optionCount;
  const out = [];
  for (let i = 0; i < count; i++) {
    const o = newOption(data, template, rng, out.map((x) => x.id));
    if (!o) break; // 옵션 풀이 부족하면 가능한 만큼만
    out.push(o);
  }
  return out;
}

export function rollUnique(data, template, rarityIdx, rng) {
  if (!data.items.rarities[rarityIdx].unique) return null;
  const pool = data.options.uniques.filter((u) => u.types.includes(template.type));
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)].id;
}

/** 역사 기록 추가 (최근 N개만 유지) */
export function withHistory(data, item, entry) {
  const limit = data.items.historyLimit ?? 12;
  const history = [...(item.history ?? []), entry];
  return { ...item, history: history.length > limit ? history.slice(history.length - limit) : history };
}

/**
 * 장비 인스턴스 생성.
 * @param {{templateId:string, rarityIdx:number, uid:string, now:number, source:string}} spec
 */
export function createItem(data, spec, rng) {
  const t = data.templates[spec.templateId];
  if (!t) throw new Error(`unknown template ${spec.templateId}`);
  const rarityIdx = Math.min(data.items.rarities.length - 1, Math.max(0, spec.rarityIdx));
  return {
    uid: spec.uid,
    templateId: t.id,
    rarity: data.items.rarities[rarityIdx].id,
    itemLevel: t.itemLevel,
    enhance: 0,
    bestEnhance: 0,
    options: rollOptions(data, t, rarityIdx, rng),
    unique: rollUnique(data, t, rarityIdx, rng),
    locked: false,
    damaged: false,
    pity: {},
    history: [{ t: spec.now, e: spec.source ?? 'craft' }],
    createdAt: spec.now,
  };
}

/** 상태에서 새 uid 발급 (서버에서도 같은 방식: 계정별 증가 번호) */
export function issueUid(state) {
  const n = state.nextUid;
  return { uid: `e${n}`, state: { ...state, nextUid: n + 1 } };
}

/** 표시용 장비 이름 */
export function itemName(data, item) {
  return getTemplate(data, item)?.name ?? '알 수 없는 장비';
}
