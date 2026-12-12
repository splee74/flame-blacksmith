// 장비 제작 / 마법석(변환석, 정련석) - 순수 함수 (서버 이식 대상).
//
// 제작 조건(도안, 골드, 재료, 대장장이 레벨)을 모두 만족하면 제작은 100% 성공한다.
// 희귀도와 부가 옵션은 제작 시점에 굴린다.

import { addSmithExp, bumpCodex } from './enhance.js';
import { addMaterials, bagFree, hasMaterials } from './equipment.js';
import { allowedOptionTiers, createItem, getTemplate, issueUid, newOption, rerollOptionValue, withHistory } from './items.js';
import { pickWeighted } from './random.js';

export const CRAFT_REJECT = Object.freeze({
  UNKNOWN_TEMPLATE: 'unknown_template',
  NO_BLUEPRINT: 'no_blueprint',
  SMITH_LEVEL: 'smith_level',
  NOT_ENOUGH_GOLD: 'not_enough_gold',
  NOT_ENOUGH_MATERIALS: 'not_enough_materials',
  BAG_FULL: 'bag_full',
  INVALID_STATE: 'invalid_state',
  // 마법석
  NO_ITEM: 'no_item',
  NO_OPTION: 'no_option',
  NOT_ENOUGH_STONES: 'not_enough_stones',
  NO_ALTERNATIVE: 'no_alternative',
  NOT_IMPLEMENTED: 'not_implemented',
});

/** 제작 조건 확인 (UI 표시와 판정이 같은 함수를 쓴다) */
export function craftCheck(state, data, templateId) {
  const t = data.templates[templateId];
  if (!t) return { ok: false, reason: CRAFT_REJECT.UNKNOWN_TEMPLATE };
  const c = t.craft;
  if (!state.blueprints.includes(templateId)) return { ok: false, reason: CRAFT_REJECT.NO_BLUEPRINT, template: t };
  if (state.smith.level < c.smithLevel) return { ok: false, reason: CRAFT_REJECT.SMITH_LEVEL, required: c.smithLevel, template: t };
  if (!Number.isSafeInteger(state.gold) || state.gold < c.gold) return { ok: false, reason: CRAFT_REJECT.NOT_ENOUGH_GOLD, cost: c, template: t };
  if (!hasMaterials(state.materials, c.materials)) return { ok: false, reason: CRAFT_REJECT.NOT_ENOUGH_MATERIALS, cost: c, template: t };
  if (bagFree(state, data) < 1) return { ok: false, reason: CRAFT_REJECT.BAG_FULL, template: t };
  return { ok: true, cost: c, template: t };
}

/** 제작: 새 장비는 가방으로 들어간다 */
export function craftItem(state, data, templateId, rng, { now = 0 } = {}) {
  const check = craftCheck(state, data, templateId);
  if (!check.ok) return check;
  const c = check.cost;
  const rarityIdx = Math.max(0, pickWeighted(rng, data.items.craftRarityWeights));
  const issued = issueUid(state);
  const item = createItem(data, { templateId, rarityIdx, uid: issued.uid, now, source: 'craft' }, rng);
  const s = issued.state;
  return {
    ok: true,
    item,
    cost: c,
    state: {
      ...s,
      gold: s.gold - c.gold,
      materials: addMaterials(s.materials, c.materials, -1),
      items: { ...s.items, [item.uid]: item },
      smith: addSmithExp(s.smith, data.items.craftSmithExp, data.balance),
      codex: bumpCodex(s.codex, templateId, rarityIdx, 0),
      stats: { ...s.stats, crafted: s.stats.crafted + 1 },
    },
  };
}

function stoneCheck(state, data, uid, stoneId, optionIndex) {
  const cfg = data.options.magicStones[stoneId];
  if (!cfg?.implemented) return { ok: false, reason: CRAFT_REJECT.NOT_IMPLEMENTED };
  const item = state.items?.[uid];
  if (!item) return { ok: false, reason: CRAFT_REJECT.NO_ITEM };
  if (!Number.isInteger(optionIndex) || !item.options[optionIndex]) return { ok: false, reason: CRAFT_REJECT.NO_OPTION };
  if ((state.materials[stoneId] ?? 0) < cfg.cost) return { ok: false, reason: CRAFT_REJECT.NOT_ENOUGH_STONES };
  return { ok: true, cfg, item, template: getTemplate(data, item) };
}

function applyStone(state, data, uid, stoneId, cfg, newItem, entry) {
  const item = withHistory(data, newItem, entry);
  return {
    ...state,
    materials: addMaterials(state.materials, { [stoneId]: cfg.cost }, -1),
    items: { ...state.items, [uid]: item },
  };
}

/** 변환석: 옵션 하나를 '다른 종류'의 옵션으로 바꾼다 (이미 붙은 옵션과 겹치지 않음) */
export function convertOption(state, data, uid, optionIndex, rng, { now = 0 } = {}) {
  const c = stoneCheck(state, data, uid, 'conversionStone', optionIndex);
  if (!c.ok) return c;
  const exclude = c.item.options.map((o) => o.id); // 자기 자신 포함 → 반드시 다른 옵션
  const opt = newOption(data, c.template, rng, exclude);
  if (!opt) return { ok: false, reason: CRAFT_REJECT.NO_ALTERNATIVE };
  const options = c.item.options.map((o, i) => (i === optionIndex ? opt : o));
  const before = c.item.options[optionIndex];
  return {
    ok: true,
    before,
    after: opt,
    state: applyStone(state, data, uid, 'conversionStone', c.cfg, { ...c.item, options }, { t: now, e: 'convert', from: before.id, to: opt.id }),
  };
}

/** 정련석: 옵션 수치를 같은 등급에서 다시 굴리고, 낮은 확률로 한 등급 올린다 */
export function refineOption(state, data, uid, optionIndex, rng, { now = 0 } = {}) {
  const c = stoneCheck(state, data, uid, 'refineStone', optionIndex);
  if (!c.ok) return c;
  const before = c.item.options[optionIndex];
  const allowed = allowedOptionTiers(data, c.template.itemLevel).map((t) => t.tier);
  let tier = before.tier;
  let tierUp = false;
  if (rng() < c.cfg.tierUpChance && allowed.includes(tier - 1)) {
    tier -= 1; // T5 → T4 (숫자가 작을수록 높은 등급)
    tierUp = true;
  }
  const opt = rerollOptionValue(data, c.template, before, tier, rng);
  const options = c.item.options.map((o, i) => (i === optionIndex ? opt : o));
  return {
    ok: true,
    before,
    after: opt,
    tierUp,
    state: applyStone(state, data, uid, 'refineStone', c.cfg, { ...c.item, options }, { t: now, e: 'refine', id: opt.id, tier }),
  };
}
