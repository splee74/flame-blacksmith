// 강화 규칙 - 순수 함수만 둔다 (DOM, localStorage, 전역 상태 사용 금지).
// 향후 Firebase Cloud Functions 에서 이 모듈을 그대로 import 하여
// 서버 측 강화 판정에 재사용할 수 있도록 설계했다.

export const ENHANCE_OUTCOME = Object.freeze({
  SUCCESS: 'success',
  FAIL: 'fail',
  DOWNGRADE: 'downgrade',
});

export const REJECT_REASON = Object.freeze({
  MAX_LEVEL: 'max_level',
  NOT_ENOUGH_GOLD: 'not_enough_gold',
  INVALID_STATE: 'invalid_state',
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** 확률표 검증. 문제가 있으면 Error 를 던진다. */
export function validateRateTable(table, maxLevel) {
  if (!table || !Array.isArray(table.bands) || table.bands.length === 0) {
    throw new Error('enhance_rates: bands 가 비어 있습니다.');
  }
  for (let level = 0; level < maxLevel; level++) {
    const bands = table.bands.filter((b) => level >= b.from && level <= b.to);
    if (bands.length !== 1) {
      throw new Error(`enhance_rates: +${level} 단계에 해당하는 구간이 ${bands.length}개입니다 (정확히 1개 필요).`);
    }
  }
  for (const b of table.bands) {
    for (const key of ['successFrom', 'successTo', 'downgradeChance']) {
      const v = b[key];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
        throw new Error(`enhance_rates: ${b.from}~${b.to} 구간의 ${key} 값(${v})이 0~1 범위가 아닙니다.`);
      }
    }
    if (!Number.isInteger(b.downgradeAmount) || b.downgradeAmount < 0) {
      throw new Error(`enhance_rates: ${b.from}~${b.to} 구간의 downgradeAmount 는 0 이상의 정수여야 합니다.`);
    }
  }
  for (const [lv, v] of Object.entries(table.overrides ?? {})) {
    if (typeof v !== 'number' || v < 0 || v > 1) {
      throw new Error(`enhance_rates: overrides[${lv}] 값(${v})이 0~1 범위가 아닙니다.`);
    }
  }
  return true;
}

/**
 * 현재 강화 단계(level → level+1 시도)의 확률 정보.
 * @returns {{success:number, downgradeChance:number, downgradeAmount:number}}
 */
export function getRateInfo(level, table) {
  const band = table.bands.find((b) => level >= b.from && level <= b.to);
  if (!band) return { success: 0, downgradeChance: 0, downgradeAmount: 0 };
  let success;
  const override = table.overrides?.[String(level)];
  if (typeof override === 'number') {
    success = override;
  } else if (band.to === band.from) {
    success = band.successFrom;
  } else {
    const t = (level - band.from) / (band.to - band.from);
    success = band.successFrom + (band.successTo - band.successFrom) * t;
  }
  // 부동소수 오차 정리 (표시/판정 일관성)
  success = Math.round(clamp01(success) * 1e6) / 1e6;
  return {
    success,
    downgradeChance: clamp01(band.downgradeChance),
    downgradeAmount: band.downgradeAmount,
  };
}

/** 강화 단계별 공격력. 기본 공격력 × (1 + 성장률)^단계, 소수점 버림. */
export function getAttack(baseAttack, level, balance) {
  return Math.floor(baseAttack * Math.pow(1 + balance.enhance.attackGrowthPerLevel, level));
}

/** 현재 단계에서 다음 단계로 강화하는 비용. weaponDef 가 있으면 무기별 배율 적용. */
export function getEnhanceCost(level, balance, weaponDef) {
  const mult = weaponDef?.enhanceCostMultiplier ?? 1;
  return Math.floor(balance.enhance.baseCost * mult * Math.pow(1 + balance.enhance.costGrowthPerLevel, level));
}

export function getWeaponGrade(level, balance) {
  let grade = balance.weaponGrades[0];
  for (const g of balance.weaponGrades) if (level >= g.minLevel) grade = g;
  return grade;
}

export function getSmithGrade(smithLevel, balance) {
  let grade = balance.smith.grades[0];
  for (const g of balance.smith.grades) if (smithLevel >= g.minLevel) grade = g;
  return grade;
}

export function getSmithExpToNext(smithLevel, balance) {
  const s = balance.smith;
  return Math.floor(s.expToNextBase * Math.pow(1 + s.expToNextGrowth, smithLevel - 1));
}

/** 대장장이 경험치 추가 (불변 객체 반환). */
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

/**
 * 강화 1회 시도. 입력 state 는 변경하지 않고 새 state 를 반환한다.
 *
 * @param {object} state 현재 게임 상태
 * @param {{balance:object, rates:object, successRateOverride?:number|null}} ctx
 * @param {() => number} rng 0 이상 1 미만 난수 함수
 */
export function attemptEnhance(state, ctx, rng) {
  const { balance, rates } = ctx;
  const maxLevel = balance.maxEnhanceLevel;
  const weaponId = state?.equipped;
  const owned = state?.weapons?.[weaponId];
  const weaponDef = balance.weapons[weaponId];
  const level = owned?.level;
  const gold = state?.gold;

  if (!weaponDef || !owned) {
    return { ok: false, reason: REJECT_REASON.INVALID_STATE };
  }

  if (!Number.isInteger(level) || level < 0 || level > maxLevel || !Number.isSafeInteger(gold) || gold < 0) {
    return { ok: false, reason: REJECT_REASON.INVALID_STATE };
  }
  if (level >= maxLevel) {
    return { ok: false, reason: REJECT_REASON.MAX_LEVEL };
  }
  const cost = getEnhanceCost(level, balance, weaponDef);
  if (gold < cost) {
    return { ok: false, reason: REJECT_REASON.NOT_ENOUGH_GOLD, cost };
  }

  const rate = getRateInfo(level, rates);
  const successChance =
    typeof ctx.successRateOverride === 'number' ? clamp01(ctx.successRateOverride) : rate.success;

  const roll = rng();
  let outcome;
  let newLevel = level;
  if (roll < successChance) {
    outcome = ENHANCE_OUTCOME.SUCCESS;
    newLevel = level + 1;
  } else if (rate.downgradeAmount > 0 && rate.downgradeChance > 0 && rng() < rate.downgradeChance) {
    outcome = ENHANCE_OUTCOME.DOWNGRADE;
    newLevel = Math.max(0, level - rate.downgradeAmount);
  } else {
    outcome = ENHANCE_OUTCOME.FAIL;
  }

  const success = outcome === ENHANCE_OUTCOME.SUCCESS;
  const expGain = balance.smith.expPerAttempt + (success ? balance.smith.expPerSuccessBonus : 0);
  const stats = state.stats;
  const next = {
    ...state,
    gold: gold - cost,
    weapons: {
      ...state.weapons,
      [weaponId]: { ...owned, level: newLevel, bestLevel: Math.max(owned.bestLevel, newLevel) },
    },
    smith: addSmithExp(state.smith, expGain, balance),
    stats: {
      ...stats,
      attempts: stats.attempts + 1,
      successes: stats.successes + (success ? 1 : 0),
      failures: stats.failures + (success ? 0 : 1),
      downgrades: stats.downgrades + (outcome === ENHANCE_OUTCOME.DOWNGRADE ? 1 : 0),
      highestLevel: Math.max(stats.highestLevel, newLevel),
    },
  };

  return {
    ok: true,
    outcome,
    weaponId,
    cost,
    successChance,
    levelBefore: level,
    levelAfter: newLevel,
    state: next,
  };
}
