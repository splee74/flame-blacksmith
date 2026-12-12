// 게임 데이터(JSON 묶음)를 검증하고, 코드에서 쓰기 쉬운 형태(GameData)로 만든다.
// 순수 함수: 브라우저(dataLoader)와 Node(테스트, 시뮬레이터, 향후 서버)가 같이 쓴다.

import { validateRateTables } from './enhance.js';

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** families × tiers → 템플릿 목록 */
function buildTemplates(items) {
  const templates = {};
  const order = [];
  for (const [familyId, fam] of Object.entries(items.families)) {
    must(items.types[fam.type], `items.json: ${familyId} 의 type(${fam.type})이 types 에 없음`);
    must(Array.isArray(fam.names) && fam.names.length === items.tiers.length, `items.json: ${familyId} names 길이가 tiers 와 다름`);
    must(fam.baseStats && Object.keys(fam.baseStats).length > 0, `items.json: ${familyId} baseStats 비어 있음`);
    if (fam.type === 'mainHand') must(items.weaponTypes[fam.weaponType], `items.json: ${familyId} weaponType 오류`);
    if (fam.type === 'offHand') must(items.offHandKinds[fam.offHandKind], `items.json: ${familyId} offHandKind 오류`);
    items.tiers.forEach((t, i) => {
      const name = fam.names[i];
      if (!name) return;
      const id = `${familyId}_t${t.tier}`;
      const mats = { [`mat_t${t.tier}`]: Math.ceil(t.craftMaterial * fam.craftMult) };
      if (t.craftEssence > 0) mats.essence = Math.ceil(t.craftEssence * fam.craftMult);
      templates[id] = {
        id,
        family: familyId,
        name,
        tier: t.tier,
        itemLevel: t.itemLevel,
        type: fam.type,
        weaponType: fam.weaponType ?? null,
        offHandKind: fam.offHandKind ?? null,
        baseStats: fam.baseStats,
        mainStat: Object.keys(fam.baseStats)[0],
        art: Array.isArray(fam.art) ? fam.art[i] : fam.art,
        description: fam.description ?? '',
        craft: { gold: Math.floor(t.craftGold * fam.craftMult), materials: mats, smithLevel: t.smithLevel },
      };
      order.push(id);
    });
  }
  // 표시 순서: 단계 → 슬롯 순
  const typeOrder = Object.keys(items.types);
  order.sort((a, b) => {
    const ta = templates[a];
    const tb = templates[b];
    return ta.tier - tb.tier || typeOrder.indexOf(ta.type) - typeOrder.indexOf(tb.type) || a.localeCompare(b);
  });
  return { templates, order };
}

function validateItems(items, combat) {
  must(Array.isArray(items.slots) && items.slots.length === 10, 'items.json: 슬롯은 10개여야 함');
  const slotIds = new Set(items.slots.map((s) => s.id));
  must(slotIds.size === 10, 'items.json: 슬롯 id 중복');
  for (const s of items.slots) must(items.types[s.accepts], `items.json: 슬롯 ${s.id} 의 accepts 오류`);
  must(Array.isArray(items.rarities) && items.rarities.length === 8, 'items.json: 희귀도는 8단계여야 함');
  must(items.craftRarityWeights.length === items.rarities.length, 'items.json: craftRarityWeights 길이 오류');
  for (const fam of Object.values(items.families)) {
    for (const stat of Object.keys(fam.baseStats)) must(combat.stats[stat], `items.json: 알 수 없는 능력치 ${stat}`);
  }
  for (const wt of Object.values(items.weaponTypes)) {
    must(wt.attackInterval > 0, 'items.json: attackInterval 오류');
    for (const k of wt.offHandAllowed) must(items.offHandKinds[k], `items.json: offHandAllowed 의 ${k} 가 offHandKinds 에 없음`);
  }
}

function validateOptions(options, items, combat) {
  const ids = new Set();
  const tiers = options.tiers.map((t) => String(t.tier));
  for (const o of options.options) {
    must(!ids.has(o.id), `options.json: 옵션 id 중복 ${o.id}`);
    ids.add(o.id);
    must(combat.stats[o.stat], `options.json: ${o.id} 의 stat(${o.stat}) 이 combat.json 에 없음`);
    for (const t of o.types) must(items.types[t], `options.json: ${o.id} 의 type ${t} 오류`);
    for (const tier of tiers) {
      const v = o.values[tier];
      must(Array.isArray(v) && v.length === 2 && v[0] <= v[1], `options.json: ${o.id} T${tier} 값 오류`);
    }
  }
  for (const u of options.uniques) {
    for (const stat of Object.keys(u.stats)) must(combat.stats[stat], `options.json: 고유 능력 ${u.id} 의 ${stat} 오류`);
  }
}

function validateHunt(hunt, templates, items) {
  must(hunt.maxIdleHours > 0, 'hunt.json: maxIdleHours 오류');
  must(Array.isArray(hunt.zones) && hunt.zones.length > 0, 'hunt.json: zones 비어 있음');
  must(hunt.zones.some((z) => z.id === hunt.startingZoneId), 'hunt.json: startingZoneId 오류');
  const ids = new Set();
  for (const z of hunt.zones) {
    must(!ids.has(z.id), `hunt.json: 사냥터 id 중복 ${z.id}`);
    ids.add(z.id);
    for (const m of [z.monster, z.boss]) {
      must(m && m.hp > 0 && m.attack >= 0 && m.attackInterval > 0 && m.level >= 1, `hunt.json: ${z.id} 몬스터 수치 오류`);
      must(m.damageReduction >= 0 && m.damageReduction < 1, `hunt.json: ${z.id} damageReduction 오류`);
    }
    must(z.goldPerKill >= 0 && z.respawnSeconds > 0, `hunt.json: ${z.id} 보상/리젠 오류`);
    for (const d of z.drops.materials) must(items.materials[d.id], `hunt.json: ${z.id} 재료 ${d.id} 없음`);
    must(z.drops.equipment.rarityWeights.length === items.rarities.length, `hunt.json: ${z.id} rarityWeights 길이 오류`);
    for (const b of z.boss.firstClear.blueprints ?? []) must(templates[b], `hunt.json: ${z.id} 보스 도안 ${b} 없음`);
    for (const m of Object.keys(z.boss.firstClear.materials ?? {})) must(items.materials[m], `hunt.json: ${z.id} 보스 재료 ${m} 없음`);
  }
}

/**
 * JSON 묶음 → GameData
 * @param {{balance, items, options, combat, rates, hunt}} raw
 */
export function buildGameData(raw) {
  const { balance, items, options, combat, rates, hunt } = raw;
  must(Number.isSafeInteger(balance.startingGold) && balance.startingGold >= 0, 'balance.json: startingGold 오류');
  must(balance.inventory?.bagSize > 0, 'balance.json: inventory.bagSize 오류');
  validateItems(items, combat);
  const { templates, order } = buildTemplates(items);
  validateOptions(options, items, combat);
  validateRateTables(rates);
  validateHunt(hunt, templates, items);
  for (const id of items.starterBlueprints) must(templates[id], `items.json: starterBlueprints ${id} 없음`);
  for (const s of items.starterItems) must(templates[s.templateId], `items.json: starterItems ${s.templateId} 없음`);

  const rarityIndex = {};
  items.rarities.forEach((r, i) => (rarityIndex[r.id] = i));
  return {
    balance,
    items,
    options,
    combat,
    rates,
    hunt,
    templates,
    templateOrder: order,
    slotIds: items.slots.map((s) => s.id),
    slotById: Object.fromEntries(items.slots.map((s) => [s.id, s])),
    rarityIndex,
    optionById: Object.fromEntries(options.options.map((o) => [o.id, o])),
    uniqueById: Object.fromEntries(options.uniques.map((u) => [u.id, u])),
  };
}
