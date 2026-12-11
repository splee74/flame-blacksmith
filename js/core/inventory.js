// 무기 제작 / 장착 규칙 - 순수 함수 (서버 이식 대상).

export const CRAFT_REJECT = Object.freeze({
  UNKNOWN_WEAPON: 'unknown_weapon',
  ALREADY_OWNED: 'already_owned',
  LOCKED: 'locked',
  NOT_ENOUGH_GOLD: 'not_enough_gold',
  INVALID_STATE: 'invalid_state',
});

export const WEAPON_STATUS = Object.freeze({
  OWNED: 'owned',
  CRAFTABLE: 'craftable', // 레벨 조건 충족 (골드 부족 여부는 canAfford 로 따로 판단)
  LOCKED: 'locked',
});

export function weaponIds(balance) {
  return Object.keys(balance.weapons);
}

export function getWeaponStatus(state, weaponId, balance) {
  if (state.weapons[weaponId]) return WEAPON_STATUS.OWNED;
  const def = balance.weapons[weaponId];
  return state.smith.level >= def.unlockSmithLevel ? WEAPON_STATUS.CRAFTABLE : WEAPON_STATUS.LOCKED;
}

/** 무기 제작. 성공 시 새 무기를 +0 으로 얻고 바로 장착한다. */
export function craftWeapon(state, weaponId, balance) {
  const def = balance.weapons[weaponId];
  if (!def) return { ok: false, reason: CRAFT_REJECT.UNKNOWN_WEAPON };
  if (!Number.isSafeInteger(state?.gold) || state.gold < 0 || !state.weapons) {
    return { ok: false, reason: CRAFT_REJECT.INVALID_STATE };
  }
  if (state.weapons[weaponId]) return { ok: false, reason: CRAFT_REJECT.ALREADY_OWNED };
  if (state.smith.level < def.unlockSmithLevel) {
    return { ok: false, reason: CRAFT_REJECT.LOCKED, requiredLevel: def.unlockSmithLevel };
  }
  if (state.gold < def.craftCost) {
    return { ok: false, reason: CRAFT_REJECT.NOT_ENOUGH_GOLD, cost: def.craftCost };
  }
  return {
    ok: true,
    weaponId,
    cost: def.craftCost,
    state: {
      ...state,
      gold: state.gold - def.craftCost,
      weapons: { ...state.weapons, [weaponId]: { level: 0, bestLevel: 0 } },
      equipped: weaponId,
    },
  };
}

/** 보유한 무기로 장착 변경. */
export function equipWeapon(state, weaponId) {
  if (!state.weapons?.[weaponId]) return { ok: false, reason: CRAFT_REJECT.UNKNOWN_WEAPON };
  if (state.equipped === weaponId) return { ok: true, changed: false, state };
  return { ok: true, changed: true, state: { ...state, equipped: weaponId } };
}
