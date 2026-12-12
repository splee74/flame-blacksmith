// 전투 판정 - 순수 함수 (서버 이식 대상).
//
// 전투는 '종합 전투력' 하나로 정하지 않는다. 공격 속도, 치명타, 몬스터 방어/저항,
// 받는 피해(방어력, 회피, 막기, 저항), 생명력 흡수를 모두 반영한다.
// - expectedFight: 기댓값 계산 (자동 사냥 속도/가능 여부)
// - simulateBattle: 타격 하나하나를 굴리는 전투 (보스전, 시뮬레이터 승률)

const ELEMENTS = ['fire', 'ice', 'lightning'];

/** 몬스터에게 주는 1회 평균 피해 (치명타 제외) */
function hitVsMonster(physical, stats, monster) {
  let dmg = physical * (1 - monster.damageReduction);
  for (const e of ELEMENTS) {
    const ele = stats.elemental[e];
    if (ele > 0) dmg += ele * (1 - (monster.resist?.[e] ?? 0) / 100);
  }
  return dmg;
}

/** 플레이어 물리 피해 감소율 (0~상한) */
export function physicalReduction(stats, monster, data) {
  const c = data.combat;
  const k = c.defenseConstant * (monster.level + c.defenseLevelOffset);
  const dr = stats.defense / (stats.defense + k);
  return Math.min(c.caps.damageReduction / 100, dr);
}

/** 몬스터 1회 공격의 피해 (회피·막기 전) */
function monsterHitDamage(stats, monster, data) {
  const er = monster.element ? monster.elementRatio : 0;
  const phys = monster.attack * (1 - er) * (1 - physicalReduction(stats, monster, data));
  const res = monster.element ? (stats.resist[monster.element] ?? 0) : 0;
  const ele = monster.attack * er * (1 - res / 100);
  return phys + ele;
}

export function playerDps(stats, monster) {
  const critFactor = 1 + (stats.critChance / 100) * (stats.critDamage / 100 - 1);
  return hitVsMonster(stats.hitDamage, stats, monster) * critFactor * stats.attacksPerSecond;
}

export function monsterDps(stats, monster, data) {
  const avoid = 1 - stats.dodge / 100;
  const blockFactor = 1 - (stats.block / 100) * (1 - data.combat.blockDamageTaken);
  return (monsterHitDamage(stats, monster, data) * avoid * blockFactor) / monster.attackInterval;
}

/**
 * 기댓값 전투.
 * @returns {{dps, monsterDps, ttk, damageTaken, win, hpLeftRatio}}
 */
export function expectedFight(stats, monster, data) {
  const dps = playerDps(stats, monster);
  const mdps = monsterDps(stats, monster, data);
  const ttk = dps > 0 ? monster.hp / dps : Infinity;
  const heal = dps * (stats.lifesteal / 100);
  const net = Math.max(0, mdps - heal);
  const damageTaken = Number.isFinite(ttk) ? net * ttk : Infinity;
  const win = Number.isFinite(ttk) && ttk <= data.combat.battleTimeLimitSeconds && damageTaken < stats.maxHp;
  return {
    dps,
    monsterDps: mdps,
    ttk,
    damageTaken,
    win,
    hpLeftRatio: win ? 1 - damageTaken / stats.maxHp : 0,
  };
}

/**
 * 한 번의 전투를 타격 단위로 굴린다.
 * @returns {{win:boolean, time:number, hpLeft:number, monsterHpLeft:number, reason:'kill'|'dead'|'timeout'}}
 */
export function simulateBattle(stats, monster, data, rng, { timeLimit = data.combat.battleTimeLimitSeconds } = {}) {
  const hands = stats.hands;
  const speed = stats.attacksPerSecond * hands.reduce((s, h) => s + h.interval, 0) / hands.length; // 속도 배율(상한 반영)
  const intervals = hands.map((h) => h.interval / speed);
  const hitByHand = hands.map((h) => hitVsMonster(h.hitDamage, stats, monster));
  const critP = stats.critChance / 100;
  const critM = stats.critDamage / 100;
  const dodgeP = stats.dodge / 100;
  const blockP = stats.block / 100;
  const blockTaken = data.combat.blockDamageTaken;
  const mHit = monsterHitDamage(stats, monster, data);
  const lifesteal = stats.lifesteal / 100;

  let hp = stats.maxHp;
  let mhp = monster.hp;
  let tPlayer = intervals[0];
  let tMonster = monster.attackInterval;
  let hand = 0;
  for (let guard = 0; guard < 100000; guard++) {
    const t = Math.min(tPlayer, tMonster);
    if (t > timeLimit) return { win: false, time: timeLimit, hpLeft: hp, monsterHpLeft: mhp, reason: 'timeout' };
    if (tPlayer <= tMonster) {
      let dmg = hitByHand[hand];
      if (rng() < critP) dmg *= critM;
      mhp -= dmg;
      hp = Math.min(stats.maxHp, hp + dmg * lifesteal);
      if (mhp <= 0) return { win: true, time: t, hpLeft: hp, monsterHpLeft: 0, reason: 'kill' };
      hand = (hand + 1) % hands.length;
      tPlayer += intervals[hand];
    } else {
      if (rng() >= dodgeP) {
        hp -= rng() < blockP ? mHit * blockTaken : mHit;
        if (hp <= 0) return { win: false, time: t, hpLeft: 0, monsterHpLeft: mhp, reason: 'dead' };
      }
      tMonster += monster.attackInterval;
    }
  }
  return { win: false, time: timeLimit, hpLeft: hp, monsterHpLeft: mhp, reason: 'timeout' };
}

/** 여러 번 굴려 승률 추정 */
export function estimateWinRate(stats, monster, data, rng, trials = 200) {
  let wins = 0;
  for (let i = 0; i < trials; i++) if (simulateBattle(stats, monster, data, rng).win) wins++;
  return wins / trials;
}
