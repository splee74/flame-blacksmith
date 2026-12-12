// 자동 사냥 / 보스전 - 순수 함수 (서버 이식 대상).
//
// 보상은 '시간 기반'으로 계산한다. 상태에는 마지막 정산 시각(lastSettleAt)과 정산된
// 골드(banked), 사냥터별 처치 수(bankedKills: {zoneId: 처치 수})만 저장한다. 장착이나 사냥터가 바뀌기 직전에
// settleHunt 로 정산해서, 바뀐 능력치가 지난 시간에 소급 적용되지 않게 한다.
// 처치 수 기반 드랍(재료, 장비, 도안)은 '받기' 할 때 난수로 굴린다 (서버 판정 대상).
//
// 주의(프로토타입): 시각은 기기 시계를 믿는다. 기기 시계를 앞으로 돌리면 최대
// maxIdleHours 만큼 보상을 먼저 받을 수 있다. 온라인 전환 시 서버 시각으로 바꾼다.

import { expectedFight, simulateBattle } from './combat.js';
import { addItemsToBag, addMaterials, dismantleYield } from './equipment.js';
import { createItem, issueUid } from './items.js';
import { binomial, pickWeighted, randInt } from './random.js';
import { computeStats } from './stats.js';

export const HUNT_REJECT = Object.freeze({
  UNKNOWN_ZONE: 'unknown_zone',
  LOCKED: 'locked',
  NOTHING_TO_CLAIM: 'nothing_to_claim',
  ALREADY_CLEARED: 'already_cleared',
  RETRY_WAIT: 'retry_wait',
});

export function getZone(data, zoneId) {
  return data.hunt.zones.find((z) => z.id === zoneId) ?? null;
}

export function zoneIndex(data, zoneId) {
  return data.hunt.zones.findIndex((z) => z.id === zoneId);
}

/** 첫 사냥터는 항상 열림, 이후는 이전 사냥터 보스를 쓰러뜨리면 열림 */
export function isZoneUnlocked(state, data, zoneId) {
  const i = zoneIndex(data, zoneId);
  if (i < 0) return false;
  if (i === 0) return true;
  return state.hunt.bossCleared.includes(data.hunt.zones[i - 1].id);
}

/** 이 사냥터에서의 기댓값 전투 + 초당 처치 수 */
export function zoneFight(state, data, zone, stats = computeStats(state, data)) {
  const fight = expectedFight(stats, zone.monster, data);
  const kps = fight.win ? 1 / (fight.ttk + zone.respawnSeconds) : 0;
  return { ...fight, killsPerSecond: kps, goldPerSecond: kps * zone.goldPerKill };
}

function elapsedSeconds(state, now, data) {
  const last = state.hunt.lastSettleAt;
  if (!last || now <= last) return 0; // 시작 전이거나 시계가 뒤로 간 경우
  return Math.min((now - last) / 1000, data.hunt.maxIdleHours * 3600);
}

export function totalKills(bankedKills) {
  return Object.values(bankedKills).reduce((a, b) => a + b, 0);
}

/**
 * 아직 받지 않은 보상.
 * @returns {{gold:number, kills:number, bankedKills:object}} kills 는 소수 포함 합계
 */
export function pendingHunt(state, now, data, stats) {
  const zone = getZone(data, state.hunt.zoneId);
  const h = state.hunt;
  if (!zone) return { gold: h.banked, kills: totalKills(h.bankedKills), bankedKills: h.bankedKills };
  const f = zoneFight(state, data, zone, stats);
  const kills = f.killsPerSecond * elapsedSeconds(state, now, data);
  const bankedKills = kills > 0 ? { ...h.bankedKills, [zone.id]: (h.bankedKills[zone.id] ?? 0) + kills } : h.bankedKills;
  return {
    gold: Math.min(Number.MAX_SAFE_INTEGER, h.banked + Math.floor(kills * zone.goldPerKill)),
    kills: totalKills(bankedKills),
    bankedKills,
  };
}

export function isIdleCapped(state, now, data) {
  const last = state.hunt.lastSettleAt;
  return Boolean(last) && now - last >= data.hunt.maxIdleHours * 3600 * 1000;
}

/** 지금까지의 보상을 정산(banked)하고 기준 시각을 now 로 옮긴다 */
export function settleHunt(state, now, data) {
  if (!state.hunt.lastSettleAt) return { ...state, hunt: { ...state.hunt, lastSettleAt: now } };
  const p = pendingHunt(state, now, data);
  return { ...state, hunt: { ...state.hunt, banked: p.gold, bankedKills: p.bankedKills, lastSettleAt: now } };
}

/** count 번 '획득'에서 min~max 개씩 받은 총량 */
function rollAmount(rng, count, min, max) {
  if (count <= 0) return 0;
  if (min === max) return count * min;
  if (count <= 64) {
    let s = 0;
    for (let i = 0; i < count; i++) s += randInt(rng, min, max);
    return s;
  }
  return Math.round(count * (min + max) / 2);
}

/**
 * 처치 수만큼 드랍을 굴린다.
 * @returns {{materials:object, equipment:Array<{templateId, rarityIdx}>, blueprints:string[]}}
 */
export function rollDrops(state, data, zone, kills, rng) {
  const d = zone.drops;
  const materials = {};
  for (const m of d.materials) {
    const hits = binomial(rng, kills, m.chance);
    const amount = rollAmount(rng, hits, m.min, m.max);
    if (amount > 0) materials[m.id] = (materials[m.id] ?? 0) + amount;
  }
  const equipment = [];
  const eqHits = binomial(rng, kills, d.equipment.chance);
  if (eqHits > 0) {
    const pool = data.templateOrder.filter((id) => data.templates[id].tier === d.equipment.tier);
    for (let i = 0; i < eqHits; i++) {
      const templateId = pool[Math.floor(rng() * pool.length)];
      const rarityIdx = Math.max(0, pickWeighted(rng, d.equipment.rarityWeights));
      equipment.push({ templateId, rarityIdx });
    }
  }
  const blueprints = [];
  const bpHits = binomial(rng, kills, d.blueprint?.chance ?? 0);
  if (bpHits > 0) {
    const missing = data.templateOrder.filter((id) => data.templates[id].tier === d.blueprint.tier && !state.blueprints.includes(id));
    for (let i = 0; i < bpHits && missing.length > 0; i++) {
      blueprints.push(missing.splice(Math.floor(rng() * missing.length), 1)[0]);
    }
  }
  return { materials, equipment, blueprints };
}

/**
 * 장비 드랍을 상태에 넣는다. 자동 분해 설정 이하 희귀도는 바로 분해, 가방이 가득 차면
 * 넘친 장비도 분해한다 (기존 장비는 사라지지 않는다).
 */
function grantEquipment(state, data, drops, rng, now, source) {
  let s = state;
  const created = [];
  for (const d of drops) {
    const issued = issueUid(s);
    s = issued.state;
    created.push(createItem(data, { templateId: d.templateId, rarityIdx: d.rarityIdx, uid: issued.uid, now, source }, rng));
  }
  const auto = s.settings.autoDismantleBelow;
  const keep = [];
  let materials = s.materials;
  let autoCount = 0;
  for (const item of created) {
    if (auto >= 0 && (data.rarityIndex[item.rarity] ?? 0) <= auto) {
      materials = addMaterials(materials, dismantleYield(data, item));
      autoCount++;
    } else keep.push(item);
  }
  const r = addItemsToBag({ ...s, materials }, data, keep);
  let codex = r.state.codex;
  for (const item of created) {
    const prev = codex[item.templateId];
    const ri = data.rarityIndex[item.rarity] ?? 0;
    if (!prev || prev.bestRarity < ri) codex = { ...codex, [item.templateId]: { bestRarity: Math.max(prev?.bestRarity ?? 0, ri), bestEnhance: prev?.bestEnhance ?? 0 } };
  }
  return {
    state: { ...r.state, codex, stats: { ...r.state.stats, drops: r.state.stats.drops + created.length } },
    added: r.added,
    autoDismantled: autoCount,
    overflow: r.overflow.length,
  };
}

/** 쌓인 사냥 보상 받기 (골드 + 드랍) */
export function claimHunt(state, data, now, rng) {
  const settled = settleHunt(state, now, data);
  const h = settled.hunt;
  const gold = h.banked;
  // 사냥터별로 정수 처치 수만큼 드랍을 굴리고, 소수 부분은 남겨 둔다
  const drops = { materials: {}, equipment: [], blueprints: [] };
  const leftKills = {};
  let kills = 0;
  let s0 = settled;
  for (const [zoneId, k] of Object.entries(h.bankedKills)) {
    const whole = Math.floor(k);
    if (k - whole > 0) leftKills[zoneId] = k - whole;
    const zone = getZone(data, zoneId);
    if (!zone || whole <= 0) continue;
    kills += whole;
    const d = rollDrops(s0, data, zone, whole, rng);
    for (const [m, v] of Object.entries(d.materials)) drops.materials[m] = (drops.materials[m] ?? 0) + v;
    drops.equipment.push(...d.equipment);
    drops.blueprints.push(...d.blueprints);
    s0 = { ...s0, blueprints: [...s0.blueprints, ...d.blueprints] }; // 같은 도안 중복 방지
  }
  if (gold <= 0 && kills <= 0) return { ok: false, reason: HUNT_REJECT.NOTHING_TO_CLAIM };

  let s = {
    ...settled,
    gold: Math.min(Number.MAX_SAFE_INTEGER, settled.gold + gold),
    materials: addMaterials(settled.materials, drops.materials),
    blueprints: [...settled.blueprints, ...drops.blueprints],
    hunt: { ...h, banked: 0, bankedKills: leftKills },
    stats: {
      ...settled.stats,
      huntGold: Math.min(Number.MAX_SAFE_INTEGER, settled.stats.huntGold + gold),
      kills: settled.stats.kills + kills,
    },
  };
  const eq = grantEquipment(s, data, drops.equipment, rng, now, 'drop');
  s = eq.state;
  return {
    ok: true,
    gold,
    kills,
    materials: drops.materials,
    blueprints: drops.blueprints,
    items: eq.added,
    autoDismantled: eq.autoDismantled,
    overflow: eq.overflow,
    state: s,
  };
}

/** 사냥터 이동 (이전 보상은 정산되어 유지) */
export function moveZone(state, data, zoneId, now) {
  const zone = getZone(data, zoneId);
  if (!zone) return { ok: false, reason: HUNT_REJECT.UNKNOWN_ZONE };
  if (!isZoneUnlocked(state, data, zoneId)) return { ok: false, reason: HUNT_REJECT.LOCKED };
  if (state.hunt.zoneId === zoneId) return { ok: true, changed: false, state };
  // 이전 사냥터의 처치 수는 사냥터별로 따로 쌓여, 받을 때 그 사냥터의 드랍표로 굴린다
  const settled = settleHunt(state, now, data);
  return { ok: true, changed: true, state: { ...settled, hunt: { ...settled.hunt, zoneId } } };
}

/**
 * 보스 도전. 타격 단위 전투를 한 번 굴린다.
 * 첫 처치 시 보상 + 다음 사냥터 개방. 지면 bossRetrySeconds 동안 재도전 불가.
 */
export function challengeBoss(state, data, zoneId, now, rng) {
  const zone = getZone(data, zoneId);
  if (!zone) return { ok: false, reason: HUNT_REJECT.UNKNOWN_ZONE };
  if (!isZoneUnlocked(state, data, zoneId)) return { ok: false, reason: HUNT_REJECT.LOCKED };
  if (state.hunt.bossCleared.includes(zoneId)) return { ok: false, reason: HUNT_REJECT.ALREADY_CLEARED };
  if (now < state.hunt.bossRetryAt) return { ok: false, reason: HUNT_REJECT.RETRY_WAIT, retryAt: state.hunt.bossRetryAt };

  const settled = settleHunt(state, now, data);
  const stats = computeStats(settled, data);
  const battle = simulateBattle(stats, zone.boss, data, rng);
  const st = { ...settled.stats, bossAttempts: settled.stats.bossAttempts + 1 };
  if (!battle.win) {
    return {
      ok: true,
      win: false,
      battle,
      state: { ...settled, stats: st, hunt: { ...settled.hunt, bossRetryAt: now + data.hunt.bossRetrySeconds * 1000 } },
    };
  }
  const reward = zone.boss.firstClear;
  const newBlueprints = (reward.blueprints ?? []).filter((b) => !settled.blueprints.includes(b));
  return {
    ok: true,
    win: true,
    battle,
    reward: { gold: reward.gold ?? 0, materials: reward.materials ?? {}, blueprints: newBlueprints },
    final: Boolean(zone.boss.final),
    state: {
      ...settled,
      gold: Math.min(Number.MAX_SAFE_INTEGER, settled.gold + (reward.gold ?? 0)),
      materials: addMaterials(settled.materials, reward.materials ?? {}),
      blueprints: [...settled.blueprints, ...newBlueprints],
      hunt: { ...settled.hunt, bossCleared: [...settled.hunt.bossCleared, zoneId], bossRetryAt: 0 },
      stats: { ...st, bossWins: st.bossWins + 1 },
    },
  };
}
