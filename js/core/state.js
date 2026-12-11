// 게임 상태 기본값 생성, 버전 마이그레이션, 비정상 데이터 보정 (순수 함수).
//
// v2 상태 구조
// {
//   gold, gems,
//   smith:   { level, exp },
//   weapons: { [weaponId]: { level, bestLevel } },   // 보유 무기 (종류당 1개)
//   equipped: weaponId,                              // 강화 대상
//   hunt:    { zoneId, lastSettleAt, banked },       // 자동 사냥 (v3)
//   stats:   { attempts, successes, failures, downgrades, highestLevel, huntGold },
//   meta:    { devModified }
// }

export const SAVE_VERSION = 3;

export function createDefaultState(balance) {
  return {
    gold: balance.startingGold,
    gems: balance.startingGems,
    smith: { level: 1, exp: 0 },
    weapons: { [balance.startingWeaponId]: { level: 0, bestLevel: 0 } },
    equipped: balance.startingWeaponId,
    // lastSettleAt 0 = 아직 사냥 시작 전 (컨트롤러가 첫 실행 시 현재 시각으로 설정)
    hunt: { zoneId: balance.hunt?.startingZoneId ?? null, lastSettleAt: 0, banked: 0 },
    stats: { attempts: 0, successes: 0, failures: 0, downgrades: 0, highestLevel: 0, huntGold: 0 },
    meta: { devModified: false },
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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
  // v2 → v3: 자동 사냥 추가 (기존 유저는 마이그레이션 시점부터 사냥 시작)
  2: (d) => (isObj(d) ? { ...d, hunt: { zoneId: null, lastSettleAt: 0, banked: 0 } } : d),
};

function intIn(v, min, max, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return { value: fallback, fixed: true };
  const n = Math.floor(v);
  const c = Math.min(max, Math.max(min, n));
  return { value: c, fixed: c !== v };
}

/**
 * 저장 데이터의 각 필드를 검사하여 허용 범위로 보정한다.
 * @returns {{state:object, repaired:string[]}} repaired: 보정된 필드 목록
 */
export function sanitizeState(raw, balance) {
  const def = createDefaultState(balance);
  const repaired = [];
  if (!isObj(raw)) return { state: def, repaired: ['root'] };

  const take = (path, v, min, max, fallback) => {
    const r = intIn(v, min, max, fallback);
    if (r.fixed) repaired.push(path);
    return r.value;
  };
  const MAX = Number.MAX_SAFE_INTEGER;
  const maxLv = balance.maxEnhanceLevel;

  // 보유 무기
  const weapons = {};
  const rawWeapons = isObj(raw.weapons) ? raw.weapons : (repaired.push('weapons'), {});
  for (const [id, w] of Object.entries(rawWeapons)) {
    if (!balance.weapons[id] || !isObj(w)) {
      repaired.push(`weapons.${id}`);
      continue;
    }
    const level = take(`weapons.${id}.level`, w.level, 0, maxLv, 0);
    let bestLevel = take(`weapons.${id}.bestLevel`, w.bestLevel, 0, maxLv, level);
    if (bestLevel < level) bestLevel = level;
    weapons[id] = { level, bestLevel };
  }
  if (Object.keys(weapons).length === 0) {
    weapons[balance.startingWeaponId] = { level: 0, bestLevel: 0 };
    repaired.push('weapons.empty');
  }

  let equipped = raw.equipped;
  if (typeof equipped !== 'string' || !weapons[equipped]) {
    equipped = weapons[balance.startingWeaponId] ? balance.startingWeaponId : Object.keys(weapons)[0];
    repaired.push('equipped');
  }

  // 자동 사냥
  const huntRaw = isObj(raw.hunt) ? raw.hunt : (repaired.push('hunt'), {});
  const zones = balance.hunt?.zones ?? [];
  let zoneId = huntRaw.zoneId;
  if (!zones.some((z) => z.id === zoneId)) {
    if (zoneId !== null && zoneId !== undefined) repaired.push('hunt.zoneId');
    zoneId = balance.hunt?.startingZoneId ?? null;
  }
  const hunt = {
    zoneId,
    lastSettleAt: take('hunt.lastSettleAt', huntRaw.lastSettleAt ?? 0, 0, MAX, 0),
    banked: take('hunt.banked', huntRaw.banked ?? 0, 0, MAX, 0),
  };

  const smithRaw = isObj(raw.smith) ? raw.smith : {};
  const statsRaw = isObj(raw.stats) ? raw.stats : {};

  const state = {
    gold: take('gold', raw.gold, 0, MAX, def.gold),
    gems: take('gems', raw.gems, 0, MAX, def.gems),
    smith: {
      level: take('smith.level', smithRaw.level, 1, balance.smith.maxLevel, 1),
      exp: take('smith.exp', smithRaw.exp, 0, MAX, 0),
    },
    weapons,
    equipped,
    hunt,
    stats: {
      attempts: take('stats.attempts', statsRaw.attempts, 0, MAX, 0),
      successes: take('stats.successes', statsRaw.successes, 0, MAX, 0),
      failures: take('stats.failures', statsRaw.failures, 0, MAX, 0),
      downgrades: take('stats.downgrades', statsRaw.downgrades, 0, MAX, 0),
      highestLevel: take('stats.highestLevel', statsRaw.highestLevel, 0, maxLv, 0),
      huntGold: take('stats.huntGold', statsRaw.huntGold ?? 0, 0, MAX, 0),
    },
    meta: { devModified: Boolean(raw.meta?.devModified) },
  };
  const bestOwned = Math.max(...Object.values(weapons).map((w) => w.bestLevel));
  if (state.stats.highestLevel < bestOwned) state.stats.highestLevel = bestOwned;
  return { state, repaired };
}
