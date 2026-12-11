// 게임 상태 기본값 생성 및 비정상 데이터 보정 (순수 함수).

export const SAVE_VERSION = 1;

export function createDefaultState(balance) {
  return {
    gold: balance.startingGold,
    gems: balance.startingGems,
    smith: { level: 1, exp: 0 },
    weapon: { id: balance.startingWeaponId, level: 0 },
    stats: { attempts: 0, successes: 0, failures: 0, downgrades: 0, highestLevel: 0 },
    meta: { devModified: false },
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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

  const weaponId =
    isObj(raw.weapon) && typeof raw.weapon.id === 'string' && balance.weapons[raw.weapon.id]
      ? raw.weapon.id
      : (repaired.push('weapon.id'), def.weapon.id);

  const smithRaw = isObj(raw.smith) ? raw.smith : {};
  const statsRaw = isObj(raw.stats) ? raw.stats : {};

  const state = {
    gold: take('gold', raw.gold, 0, MAX, def.gold),
    gems: take('gems', raw.gems, 0, MAX, def.gems),
    smith: {
      level: take('smith.level', smithRaw.level, 1, balance.smith.maxLevel, 1),
      exp: take('smith.exp', smithRaw.exp, 0, MAX, 0),
    },
    weapon: {
      id: weaponId,
      level: take('weapon.level', raw.weapon?.level, 0, balance.maxEnhanceLevel, 0),
    },
    stats: {
      attempts: take('stats.attempts', statsRaw.attempts, 0, MAX, 0),
      successes: take('stats.successes', statsRaw.successes, 0, MAX, 0),
      failures: take('stats.failures', statsRaw.failures, 0, MAX, 0),
      downgrades: take('stats.downgrades', statsRaw.downgrades, 0, MAX, 0),
      highestLevel: take('stats.highestLevel', statsRaw.highestLevel, 0, balance.maxEnhanceLevel, 0),
    },
    meta: { devModified: Boolean(raw.meta?.devModified) },
  };
  if (state.stats.highestLevel < state.weapon.level) state.stats.highestLevel = state.weapon.level;
  return { state, repaired };
}
