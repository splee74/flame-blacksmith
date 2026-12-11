// 자동 사냥 규칙 - 순수 함수 (서버 이식 대상).
//
// 보상은 '시간 기반'으로 계산한다. 상태에는 마지막 정산 시각(lastSettleAt)과
// 정산된 보상(banked)만 저장하고, 화면은 now 를 넣어 실시간 값을 계산한다.
// 공격력이나 사냥터가 바뀌기 직전에 settleHunt 로 정산해서, 바뀐 공격력이
// 지난 시간에 소급 적용되지 않게 한다.
//
// 주의(프로토타입): 시각은 기기 시계를 믿는다. 기기 시계를 앞으로 돌리면 최대
// maxIdleHours 만큼 보상을 먼저 받을 수 있다. 온라인 전환 시 서버 시각으로 바꾼다.

import { getAttack } from './enhance.js';

export const HUNT_REJECT = Object.freeze({
  UNKNOWN_ZONE: 'unknown_zone',
  LOCKED: 'locked',
  NOTHING_TO_CLAIM: 'nothing_to_claim',
});

export function validateHuntConfig(hunt) {
  const must = (cond, msg) => {
    if (!cond) throw new Error(`hunt.json: ${msg}`);
  };
  must(hunt.hitsPerSecond > 0, 'hitsPerSecond 오류');
  must(hunt.maxIdleHours > 0, 'maxIdleHours 오류');
  must(Array.isArray(hunt.zones) && hunt.zones.length > 0, 'zones 비어 있음');
  must(hunt.zones.some((z) => z.id === hunt.startingZoneId), 'startingZoneId 에 해당하는 사냥터가 없음');
  const ids = new Set();
  for (const z of hunt.zones) {
    must(typeof z.id === 'string' && !ids.has(z.id), `사냥터 id 중복/누락: ${z.id}`);
    ids.add(z.id);
    must(z.monsterHp > 0 && z.goldPerKill > 0 && z.minKillSeconds > 0, `${z.id} 수치 오류`);
    must(z.requiredAttack >= 0, `${z.id} requiredAttack 오류`);
  }
  return true;
}

export function getZone(hunt, zoneId) {
  return hunt.zones.find((z) => z.id === zoneId) ?? null;
}

/** 장착 무기의 현재 공격력 */
export function getEquippedAttack(state, balance) {
  const def = balance.weapons[state.equipped];
  const owned = state.weapons[state.equipped];
  if (!def || !owned) return 0;
  return getAttack(def.baseAttack, owned.level, balance);
}

/** 초당 처치 수 (최소 처치 시간 제한 적용) */
export function killsPerSecond(attack, zone, hunt) {
  const dps = attack * hunt.hitsPerSecond;
  return Math.min(dps / zone.monsterHp, 1 / zone.minKillSeconds);
}

export function goldPerSecond(attack, zone, hunt) {
  return killsPerSecond(attack, zone, hunt) * zone.goldPerKill;
}

/** 한 마리 처치에 걸리는 시간(초) */
export function killSeconds(attack, zone, hunt) {
  const kps = killsPerSecond(attack, zone, hunt);
  return kps > 0 ? 1 / kps : Infinity;
}

export function isZoneUnlocked(attack, zone) {
  return attack >= zone.requiredAttack;
}

function elapsedSeconds(state, now, hunt) {
  const last = state.hunt.lastSettleAt;
  if (!last || now <= last) return 0; // 아직 시작 전이거나 시계가 뒤로 간 경우
  return Math.min((now - last) / 1000, hunt.maxIdleHours * 3600);
}

/** 아직 받지 않은 보상 (정산분 + 마지막 정산 이후 분) */
export function pendingGold(state, now, ctx) {
  const zone = getZone(ctx.balance.hunt, state.hunt.zoneId);
  if (!zone) return state.hunt.banked;
  const attack = getEquippedAttack(state, ctx.balance);
  const earned = Math.floor(goldPerSecond(attack, zone, ctx.balance.hunt) * elapsedSeconds(state, now, ctx.balance.hunt));
  return Math.min(Number.MAX_SAFE_INTEGER, state.hunt.banked + earned);
}

/** 보상이 최대 누적 시간에 도달했는지 */
export function isIdleCapped(state, now, hunt) {
  const last = state.hunt.lastSettleAt;
  return Boolean(last) && now - last >= hunt.maxIdleHours * 3600 * 1000;
}

/** 지금까지의 보상을 banked 로 정산하고 기준 시각을 now 로 옮긴다. */
export function settleHunt(state, now, ctx) {
  return {
    ...state,
    hunt: { ...state.hunt, banked: pendingGold(state, now, ctx), lastSettleAt: now },
  };
}

/** 쌓인 보상을 골드로 받는다. */
export function claimHunt(state, now, ctx) {
  const amount = pendingGold(state, now, ctx);
  if (amount <= 0) return { ok: false, reason: HUNT_REJECT.NOTHING_TO_CLAIM };
  return {
    ok: true,
    amount,
    state: {
      ...state,
      gold: Math.min(Number.MAX_SAFE_INTEGER, state.gold + amount),
      hunt: { ...state.hunt, banked: 0, lastSettleAt: now },
      stats: { ...state.stats, huntGold: Math.min(Number.MAX_SAFE_INTEGER, (state.stats.huntGold ?? 0) + amount) },
    },
  };
}

/** 사냥터 이동 (이전 사냥터 보상은 정산되어 유지) */
export function moveZone(state, zoneId, now, ctx) {
  const zone = getZone(ctx.balance.hunt, zoneId);
  if (!zone) return { ok: false, reason: HUNT_REJECT.UNKNOWN_ZONE };
  const attack = getEquippedAttack(state, ctx.balance);
  if (!isZoneUnlocked(attack, zone)) {
    return { ok: false, reason: HUNT_REJECT.LOCKED, requiredAttack: zone.requiredAttack };
  }
  const settled = settleHunt(state, now, ctx);
  return { ok: true, state: { ...settled, hunt: { ...settled.hunt, zoneId } } };
}
