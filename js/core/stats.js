// 전투 능력치 계산 - 순수 함수 (서버 이식 대상).
//
// 규칙
// - 공격력 % 옵션은 모두 합산한 뒤 한 번만 곱한다.
// - 치명타 확률: critChance 는 퍼센트포인트(+3 → 5%가 8%), critChancePct 는 퍼센트(+20% → 8%가 9.6%).
// - 무기 공격력(weaponAttack)은 그 무기로 때릴 때만 쓴다. 쌍수는 주무기와 보조 무기가
//   '번갈아' 공격하므로 두 무기의 피해를 한 번에 더하지 않는다.
// - 모든 상한은 data/combat.json 의 caps 에서 정한다.

import { getTemplate, itemStats } from './items.js';

const ELEMENTS = ['fire', 'ice', 'lightning'];

/** 장착 장비 능력치 합계 (weaponAttack 은 손별로 따로 다룬다) */
export function sumEquippedStats(state, data, equipment = state.equipment) {
  const sum = {};
  const hands = [];
  for (const slot of data.slotIds) {
    const uid = equipment[slot];
    if (!uid) continue;
    const item = state.items[uid];
    if (!item) continue;
    const t = getTemplate(data, item);
    const st = itemStats(data, item);
    for (const [k, v] of Object.entries(st)) {
      if (k === 'weaponAttack') continue;
      sum[k] = (sum[k] ?? 0) + v;
    }
    if (t.weaponType && (slot === 'mainHand' || slot === 'offHand')) {
      hands.push({
        slot,
        uid,
        weaponType: t.weaponType,
        weaponAttack: st.weaponAttack ?? 0,
        interval: data.items.weaponTypes[t.weaponType].attackInterval,
      });
    }
  }
  return { sum, hands };
}

const round1 = (v) => Math.round(v * 10) / 10;

/**
 * 최종 전투 능력치.
 * @param equipment 생략하면 현재 장착. 비교(장착 미리보기)할 때 다른 장착 구성을 넣는다.
 */
export function computeStats(state, data, equipment = state.equipment) {
  const { base, caps } = data.combat;
  const { sum, hands: rawHands } = sumEquippedStats(state, data, equipment);
  const g = (k) => sum[k] ?? 0;
  const capped = {};
  const cap = (key, value, limit) => {
    if (value > limit) {
      capped[key] = true;
      return limit;
    }
    return value;
  };

  const attackFlat = g('attack');
  const attackPct = g('attackPct');
  const attackMult = 1 + attackPct / 100;
  const hands = (rawHands.length ? rawHands : [{ slot: 'unarmed', uid: null, weaponType: null, weaponAttack: base.unarmedAttack, interval: base.unarmedInterval }]).map(
    (h) => ({ ...h, hitDamage: Math.floor((h.weaponAttack + attackFlat) * attackMult) }),
  );

  // 공격 속도: 손마다 간격 / 속도 배율. 쌍수는 번갈아 치므로 초당 공격 = 2 / (간격 합)
  const speedMult = 1 + g('attackSpeedPct') / 100;
  const intervalSum = hands.reduce((s, h) => s + h.interval / speedMult, 0);
  const attacksPerSecond = cap('attacksPerSecond', hands.length / intervalSum, caps.attacksPerSecond);
  const hitDamage = hands.reduce((s, h) => s + h.hitDamage, 0) / hands.length; // 1회 평균 물리 피해

  const critChance = cap('critChance', (base.critChance + g('critChance')) * (1 + g('critChancePct') / 100), caps.critChance);
  const critDamage = cap('critDamage', base.critDamage + g('critDamage'), caps.critDamage);

  const elemental = {};
  const resist = {};
  for (const e of ELEMENTS) {
    const def = data.combat.elements[e];
    elemental[e] = Math.floor(g(def.damageStat) * attackMult);
    resist[e] = cap(def.resStat, round1(g(def.resStat)), caps.resist);
  }

  return {
    hands,
    dualWield: hands.length === 2,
    attackFlat,
    attackPct,
    hitDamage,
    attacksPerSecond: Math.round(attacksPerSecond * 1000) / 1000,
    critChance: round1(critChance),
    critDamage: round1(critDamage),
    elemental,
    maxHp: Math.floor((base.maxHp + g('maxHp')) * (1 + g('maxHpPct') / 100)),
    defense: Math.floor(g('defense') * (1 + g('defensePct') / 100)),
    dodge: round1(cap('dodge', g('dodge'), caps.dodge)),
    block: round1(cap('block', g('block'), caps.block)),
    lifesteal: round1(cap('lifesteal', g('lifesteal'), caps.lifesteal)),
    resist,
    capped,
    raw: sum,
  };
}

/** 표시용 종합 전투력. 실제 전투 판정에는 쓰지 않는다 (참고 수치). */
export function powerScore(stats) {
  const ele = Object.values(stats.elemental).reduce((a, b) => a + b, 0);
  const crit = 1 + (stats.critChance / 100) * (stats.critDamage / 100 - 1);
  const dps = (stats.hitDamage + ele) * crit * stats.attacksPerSecond;
  const survive = stats.maxHp * (1 + stats.defense / 1000) / (1 - stats.dodge / 100) / (1 - (stats.block / 100) * 0.7);
  return Math.floor(Math.sqrt(dps * survive) * 10);
}

/** 장착 구성을 바꿨을 때 능력치 비교 (가방 '비교' 기능) */
export function compareStats(before, after) {
  const keys = ['hitDamage', 'attacksPerSecond', 'critChance', 'critDamage', 'maxHp', 'defense', 'dodge', 'block', 'lifesteal'];
  const out = {};
  for (const k of keys) out[k] = Math.round((after[k] - before[k]) * 1000) / 1000;
  for (const e of ELEMENTS) {
    out[`${e}Damage`] = after.elemental[e] - before.elemental[e];
    out[`${e}Res`] = Math.round((after.resist[e] - before.resist[e]) * 10) / 10;
  }
  out.power = powerScore(after) - powerScore(before);
  return out;
}
