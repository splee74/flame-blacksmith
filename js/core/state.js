// 게임 상태 기본값 생성, 버전 마이그레이션, 비정상 데이터 보정 (순수 함수).
//
// v4 상태 구조 (V2.0 장비 시스템)
// {
//   gold, gems,
//   smith:      { level, exp },
//   items:      { [uid]: 장비 인스턴스 },        // core/items.js 참고
//   nextUid:    다음 장비 번호,
//   equipment:  { mainHand, offHand, helmet, armor, gloves, boots, ring1, ring2, necklace, belt } → uid | null
//   materials:  { [재료 id]: 개수 },
//   blueprints: [templateId],                   // 보유 도안
//   codex:      { [templateId]: { bestRarity, bestEnhance } },
//   hunt:       { zoneId, lastSettleAt, banked, bankedKills: {zoneId: n}, bossCleared: [zoneId], bossRetryAt },
//   settings:   { autoDismantleBelow: -1(끔) | 희귀도 인덱스 },
//   stats:      { attempts, successes, failures, downgrades, damages, highestLevel, huntGold, kills,
//                 crafted, dismantled, drops, bossAttempts, bossWins },
//   meta:       { devModified, recentRequests: [requestId] }
// }

import { createItem } from './items.js';
import { seededRng } from './random.js';

export const SAVE_VERSION = 4;

const STAT_KEYS = [
  'attempts', 'successes', 'failures', 'downgrades', 'damages', 'highestLevel', 'huntGold', 'kills',
  'crafted', 'dismantled', 'drops', 'bossAttempts', 'bossWins',
];

function emptyEquipment(data) {
  return Object.fromEntries(data.slotIds.map((s) => [s, null]));
}

/** 새 게임 상태 (시작 장비 지급) */
export function createDefaultState(data) {
  let state = {
    gold: data.balance.startingGold,
    gems: data.balance.startingGems,
    smith: { level: 1, exp: 0 },
    items: {},
    nextUid: 1,
    equipment: emptyEquipment(data),
    materials: {},
    blueprints: [...data.items.starterBlueprints],
    codex: {},
    // lastSettleAt 0 = 아직 사냥 시작 전 (컨트롤러가 첫 실행 시 현재 시각으로 설정)
    hunt: { zoneId: data.hunt.startingZoneId, lastSettleAt: 0, banked: 0, bankedKills: {}, bossCleared: [], bossRetryAt: 0 },
    settings: { autoDismantleBelow: -1 },
    stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
    meta: { devModified: false, recentRequests: [] },
  };
  // 시작 장비는 옵션이 없는 일반 등급이라 난수 결과와 무관하지만, 재현성을 위해 고정 시드 사용
  const rng = seededRng(1);
  for (const s of data.items.starterItems) {
    const uid = `e${state.nextUid}`;
    const item = createItem(data, { templateId: s.templateId, rarityIdx: data.rarityIndex[s.rarity] ?? 0, uid, now: 0, source: 'starter' }, rng);
    state = { ...state, nextUid: state.nextUid + 1, items: { ...state.items, [uid]: item } };
    if (s.equip) state.equipment = { ...state.equipment, [s.equip]: uid };
    state.codex = { ...state.codex, [s.templateId]: { bestRarity: data.rarityIndex[s.rarity] ?? 0, bestEnhance: 0 } };
  }
  return state;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** v3 이전 무기 id → v4 템플릿 */
export const LEGACY_WEAPON_TEMPLATES = Object.freeze({
  longsword: 'sword_t1',
  battleaxe: 'axe_t2',
  spear: 'spear_t3',
  greatsword: 'greatsword_t4',
  runeblade: 'sword_t5',
  dragonfang: 'sword_t6',
});

const LEGACY_ZONES = ['goblin_forest', 'wolf_canyon', 'orc_fortress', 'cursed_graveyard', 'volcano_cave', 'dragon_lair'];

/** 저장 버전별 마이그레이션: key = 원본 버전, 결과는 key+1 버전 형식 */
export const MIGRATIONS = {
  // v1: 무기 1개 { weapon: { id, level } } → v2: 무기 목록 + 장착
  1: (d) => {
    if (!isObj(d)) return d;
    const { weapon, ...rest } = d;
    const id = isObj(weapon) && typeof weapon.id === 'string' ? weapon.id : 'longsword';
    const level = isObj(weapon) ? weapon.level : 0;
    const best = Math.max(Number(level) || 0, Number(d.stats?.highestLevel) || 0);
    return { ...rest, weapons: { [id]: { level, bestLevel: best } }, equipped: id };
  },
  // v2 → v3: 자동 사냥 추가
  2: (d) => (isObj(d) ? { ...d, hunt: { zoneId: null, lastSettleAt: 0, banked: 0 } } : d),
  // v3 → v4: 무기 목록 → 장비 인스턴스 + 10슬롯. 강화 단계, 최고 기록, 골드, 사냥 보상은 유지.
  //   무기는 일반 등급(옵션 없음)으로 옮긴다. 사냥터는 예전에 들어가 있던 곳까지 열어 준다.
  3: (d) => {
    if (!isObj(d)) return d;
    const { weapons, equipped, hunt, ...rest } = d;
    const items = {};
    const equipment = {};
    const codex = {};
    const blueprints = [];
    let n = 1;
    for (const [wid, w] of Object.entries(isObj(weapons) ? weapons : {})) {
      const templateId = LEGACY_WEAPON_TEMPLATES[wid];
      if (!templateId || !isObj(w)) continue;
      const uid = `e${n++}`;
      const level = Number(w.level) || 0;
      const best = Math.max(level, Number(w.bestLevel) || 0);
      items[uid] = {
        uid, templateId, rarity: 'common', itemLevel: 0, enhance: level, bestEnhance: best,
        options: [], unique: null, locked: false, damaged: false, pity: {},
        history: [{ t: 0, e: 'migrated', from: wid }], createdAt: 0,
      };
      if (wid === equipped) equipment.mainHand = uid;
      codex[templateId] = { bestRarity: 0, bestEnhance: best };
      blueprints.push(templateId);
    }
    const zi = LEGACY_ZONES.indexOf(isObj(hunt) ? hunt.zoneId : null);
    const bossCleared = zi > 0 ? LEGACY_ZONES.slice(0, zi) : [];
    return {
      ...rest,
      items,
      nextUid: n,
      equipment,
      codex,
      blueprints, // 시작 도안은 sanitize 에서 합쳐진다
      materials: {},
      hunt: {
        zoneId: isObj(hunt) ? hunt.zoneId : null,
        lastSettleAt: isObj(hunt) ? hunt.lastSettleAt : 0,
        banked: isObj(hunt) ? hunt.banked : 0,
        bankedKills: {},
        bossCleared,
        bossRetryAt: 0,
      },
      settings: { autoDismantleBelow: -1 },
      meta: { devModified: Boolean(d.meta?.devModified), recentRequests: [] },
    };
  },
};

function intIn(v, min, max, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return { value: fallback, fixed: true };
  const n = Math.floor(v);
  const c = Math.min(max, Math.max(min, n));
  return { value: c, fixed: c !== v };
}

function numIn(v, min, max, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return { value: fallback, fixed: true };
  const c = Math.min(max, Math.max(min, v));
  return { value: c, fixed: c !== v };
}

/** 장비 인스턴스 하나 보정. 쓸 수 없으면 null */
function sanitizeItem(raw, uid, data, take, repaired) {
  if (!isObj(raw)) return null;
  const t = data.templates[raw.templateId];
  if (!t) return null;
  const cat = data.rates.categories[data.items.types[t.type].category];
  const p = `items.${uid}`;
  const rarity = data.rarityIndex[raw.rarity] !== undefined ? raw.rarity : (repaired.push(`${p}.rarity`), 'common');
  const enhance = take(`${p}.enhance`, raw.enhance, 0, cat.maxLevel, 0);
  let bestEnhance = take(`${p}.bestEnhance`, raw.bestEnhance ?? enhance, 0, cat.maxLevel, enhance);
  if (bestEnhance < enhance) bestEnhance = enhance;

  // 옵션: 이 유형에 맞는 정의만, 같은 옵션 id 는 하나만
  const options = [];
  const seen = new Set();
  for (const o of Array.isArray(raw.options) ? raw.options : []) {
    const def = isObj(o) ? data.optionById[o.id] : null;
    if (!def || !def.types.includes(t.type) || seen.has(o.id) || typeof o.value !== 'number' || !Number.isFinite(o.value)) {
      repaired.push(`${p}.options`);
      continue;
    }
    seen.add(o.id);
    const tier = data.options.tiers.some((x) => x.tier === o.tier) ? o.tier : 5;
    options.push({ id: o.id, stat: def.stat, tier, value: o.value });
  }
  const maxOpt = data.items.rarities[data.rarityIndex[rarity]].optionCount;
  if (options.length > maxOpt) {
    repaired.push(`${p}.options.count`);
    options.length = maxOpt;
  }
  const unique = raw.unique && data.uniqueById[raw.unique]?.types.includes(t.type) ? raw.unique : null;

  const pity = {};
  if (isObj(raw.pity)) {
    for (const [lv, v] of Object.entries(raw.pity)) {
      const n = Number(lv);
      if (Number.isInteger(n) && n >= 0 && n < cat.maxLevel && Number.isSafeInteger(v) && v > 0) pity[lv] = v;
    }
  }
  const history = Array.isArray(raw.history)
    ? raw.history.filter(isObj).slice(-(data.items.historyLimit ?? 12))
    : [];
  return {
    uid,
    templateId: t.id,
    rarity,
    itemLevel: t.itemLevel,
    enhance,
    bestEnhance,
    options,
    unique,
    locked: Boolean(raw.locked),
    damaged: Boolean(raw.damaged),
    pity,
    history,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
  };
}

/**
 * 저장 데이터의 각 필드를 검사하여 허용 범위로 보정한다.
 * @returns {{state:object, repaired:string[]}} repaired: 보정된 필드 목록
 */
export function sanitizeState(raw, data) {
  const def = createDefaultState(data);
  const repaired = [];
  if (!isObj(raw)) return { state: def, repaired: ['root'] };
  const take = (path, v, min, max, fallback) => {
    const r = intIn(v, min, max, fallback);
    if (r.fixed) repaired.push(path);
    return r.value;
  };
  const MAX = Number.MAX_SAFE_INTEGER;

  // 장비
  const items = {};
  let maxUidNum = 0;
  for (const [uid, it] of Object.entries(isObj(raw.items) ? raw.items : {})) {
    const m = /^e(\d+)$/.exec(uid);
    const item = m ? sanitizeItem(it, uid, data, take, repaired) : null;
    if (!item) {
      repaired.push(`items.${uid}`);
      continue;
    }
    items[uid] = item;
    maxUidNum = Math.max(maxUidNum, Number(m[1]));
  }
  // uid 재사용 방지: nextUid 는 항상 가장 큰 번호보다 크다
  let nextUid = take('nextUid', raw.nextUid ?? 1, 1, MAX, maxUidNum + 1);
  if (nextUid <= maxUidNum) {
    nextUid = maxUidNum + 1;
    repaired.push('nextUid');
  }

  // 장착: 슬롯 규칙과 중복 장착 검사
  const equipment = emptyEquipment(data);
  const used = new Set();
  const rawEq = isObj(raw.equipment) ? raw.equipment : {};
  for (const slot of data.slotIds) {
    const uid = rawEq[slot];
    if (uid === null || uid === undefined) continue;
    const item = items[uid];
    const ok = item && !used.has(uid) && data.templates[item.templateId].type === data.slotById[slot].accepts;
    if (!ok) {
      repaired.push(`equipment.${slot}`);
      continue;
    }
    equipment[slot] = uid;
    used.add(uid);
  }
  // 양손 무기 / 맞지 않는 보조장비 정리
  const main = equipment.mainHand ? data.templates[items[equipment.mainHand].templateId] : null;
  if (equipment.offHand) {
    const kind = data.templates[items[equipment.offHand].templateId].offHandKind;
    const wt = main ? data.items.weaponTypes[main.weaponType] : null;
    const compatible = wt ? !wt.occupiesOffHand && wt.offHandAllowed.includes(kind) : Boolean(data.items.offHandKinds[kind]?.withoutMainHand);
    if (!compatible) {
      equipment.offHand = null;
      repaired.push('equipment.offHand');
    }
  }

  // 재료
  const materials = {};
  for (const [k, v] of Object.entries(isObj(raw.materials) ? raw.materials : {})) {
    if (!data.items.materials[k]) continue;
    const n = take(`materials.${k}`, v, 0, MAX, 0);
    if (n > 0) materials[k] = n;
  }

  const blueprints = [...new Set([...data.items.starterBlueprints, ...(Array.isArray(raw.blueprints) ? raw.blueprints : [])])].filter(
    (id) => data.templates[id],
  );

  const codex = {};
  for (const [id, c] of Object.entries(isObj(raw.codex) ? raw.codex : {})) {
    if (!data.templates[id] || !isObj(c)) continue;
    codex[id] = {
      bestRarity: take(`codex.${id}.bestRarity`, c.bestRarity, 0, data.items.rarities.length - 1, 0),
      bestEnhance: take(`codex.${id}.bestEnhance`, c.bestEnhance, 0, 100, 0),
    };
  }
  for (const it of Object.values(items)) {
    const c = codex[it.templateId];
    const ri = data.rarityIndex[it.rarity];
    if (!c || c.bestRarity < ri || c.bestEnhance < it.bestEnhance) {
      codex[it.templateId] = { bestRarity: Math.max(c?.bestRarity ?? 0, ri), bestEnhance: Math.max(c?.bestEnhance ?? 0, it.bestEnhance) };
    }
  }

  // 사냥
  const huntRaw = isObj(raw.hunt) ? raw.hunt : (repaired.push('hunt'), {});
  const zoneIds = data.hunt.zones.map((z) => z.id);
  const bossCleared = (Array.isArray(huntRaw.bossCleared) ? huntRaw.bossCleared : []).filter((z, i, a) => zoneIds.includes(z) && a.indexOf(z) === i);
  let zoneId = huntRaw.zoneId;
  const zi = zoneIds.indexOf(zoneId);
  if (zi < 0 || (zi > 0 && !bossCleared.includes(zoneIds[zi - 1]))) {
    if (zoneId !== null && zoneId !== undefined) repaired.push('hunt.zoneId');
    zoneId = data.hunt.startingZoneId;
  }
  const bankedKills = {};
  for (const [z, k] of Object.entries(isObj(huntRaw.bankedKills) ? huntRaw.bankedKills : {})) {
    if (!zoneIds.includes(z)) continue;
    const r = numIn(k, 0, 1e9, 0);
    if (r.fixed) repaired.push(`hunt.bankedKills.${z}`);
    if (r.value > 0) bankedKills[z] = r.value;
  }
  const hunt = {
    zoneId,
    lastSettleAt: take('hunt.lastSettleAt', huntRaw.lastSettleAt ?? 0, 0, MAX, 0),
    banked: take('hunt.banked', huntRaw.banked ?? 0, 0, MAX, 0),
    bankedKills,
    bossCleared,
    bossRetryAt: take('hunt.bossRetryAt', huntRaw.bossRetryAt ?? 0, 0, MAX, 0),
  };

  const smithRaw = isObj(raw.smith) ? raw.smith : {};
  const statsRaw = isObj(raw.stats) ? raw.stats : {};
  const settingsRaw = isObj(raw.settings) ? raw.settings : {};
  const metaRaw = isObj(raw.meta) ? raw.meta : {};
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = take(`stats.${k}`, statsRaw[k] ?? 0, 0, MAX, 0);
  const bestMain = Math.max(0, ...Object.values(items).filter((it) => data.templates[it.templateId].type === 'mainHand').map((it) => it.bestEnhance));
  if (stats.highestLevel < bestMain) stats.highestLevel = bestMain;
  if (stats.highestLevel > 100) stats.highestLevel = 100;

  const state = {
    gold: take('gold', raw.gold, 0, MAX, def.gold),
    gems: take('gems', raw.gems, 0, MAX, def.gems),
    smith: {
      level: take('smith.level', smithRaw.level, 1, data.balance.smith.maxLevel, 1),
      exp: take('smith.exp', smithRaw.exp, 0, MAX, 0),
    },
    items,
    nextUid,
    equipment,
    materials,
    blueprints,
    codex,
    hunt,
    settings: {
      autoDismantleBelow: take('settings.autoDismantleBelow', settingsRaw.autoDismantleBelow ?? -1, -1, data.items.rarities.length - 1, -1),
    },
    stats,
    meta: {
      devModified: Boolean(metaRaw.devModified),
      recentRequests: (Array.isArray(metaRaw.recentRequests) ? metaRaw.recentRequests : [])
        .filter((r) => typeof r === 'string')
        .slice(-data.balance.recentRequestLimit),
    },
  };
  return { state, repaired };
}
