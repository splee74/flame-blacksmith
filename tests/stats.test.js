import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimateWinRate, expectedFight, simulateBattle } from '../js/core/combat.js';
import { equipItem } from '../js/core/equipment.js';
import { createDefaultState } from '../js/core/state.js';
import { compareStats, computeStats, powerScore } from '../js/core/stats.js';
import { giveItem, loadData, seededRng } from './helpers.js';

const data = loadData();
const fresh = () => createDefaultState(data);
const caps = data.combat.caps;

async function wear(state, templateId, slot, opts) {
  const g = await giveItem(state, data, templateId, opts);
  const r = equipItem(g.state, data, g.uid, slot);
  assert.ok(r.ok, r.reason);
  return r.state;
}
const opt = (stat, value) => ({ id: stat, stat, tier: 5, value });

describe('능력치 계산', () => {
  test('기본: 장검 공격력 100, 초당 1회, 치명 5% × 150%, 체력 500', () => {
    const st = computeStats(fresh(), data);
    assert.equal(st.hitDamage, 100);
    assert.equal(st.attacksPerSecond, 1);
    assert.equal(st.critChance, 5);
    assert.equal(st.critDamage, 150);
    assert.equal(st.maxHp, 500);
  });

  test('공격력 % 옵션은 합산 후 한 번만 곱한다', async () => {
    let s = await wear(fresh(), 'gloves_t1', 'gloves', { rarity: 'uncommon', options: [opt('attackPct', 10)] });
    s = await wear(s, 'ring_t1', 'ring1', { rarity: 'uncommon', options: [opt('attackPct', 10)] });
    const st = computeStats(s, data);
    // (100 무기 + 13 반지 기본 공격력(고급 ×1.1)) × (1 + 20%) = 135.6 → 135 (곱연산이면 136.7)
    assert.equal(st.attackPct, 20);
    assert.equal(st.hitDamage, Math.floor((100 + 13) * 1.2));
  });

  test('치명타 확률: %p 는 더하고, % 는 곱한다', async () => {
    let s = await wear(fresh(), 'gloves_t1', 'gloves', { options: [] }); // 장갑 기본 +2%p
    s = await wear(s, 'necklace_t1', 'necklace', { rarity: 'uncommon', options: [{ id: 'critChancePct', stat: 'critChancePct', tier: 5, value: 50 }] });
    const st = computeStats(s, data);
    assert.equal(st.critChance, (5 + 2) * 1.5); // 10.5%
  });

  test('모든 상한이 적용된다', async () => {
    const huge = [
      opt('critChance', 500), opt('critDamage', 9000), opt('attackSpeedPct', 900), opt('dodge', 500), opt('block', 500),
      opt('lifesteal', 500), opt('fireRes', 500),
    ];
    const s = await wear(fresh(), 'ring_t1', 'ring1', { rarity: 'divine', options: huge });
    const st = computeStats(s, data);
    assert.equal(st.critChance, caps.critChance);
    assert.equal(st.critDamage, caps.critDamage);
    assert.equal(st.attacksPerSecond, caps.attacksPerSecond);
    assert.equal(st.dodge, caps.dodge);
    assert.equal(st.block, caps.block);
    assert.equal(st.lifesteal, caps.lifesteal);
    assert.equal(st.resist.fire, caps.resist);
    assert.ok(st.capped.critChance && st.capped.attacksPerSecond);
  });

  test('쌍수: 두 무기가 번갈아 치며 피해를 중복 계산하지 않는다', async () => {
    const single = computeStats(fresh(), data);
    const dual = computeStats(await wear(fresh(), 'dagger_t1', 'offHand'), data);
    assert.ok(dual.dualWield);
    assert.equal(dual.hands.length, 2);
    // 1회 평균 피해 = (100 + 58)/2, 초당 공격 = 2/(1.0+0.8)
    assert.equal(dual.hitDamage, (100 + 58) / 2);
    assert.equal(dual.attacksPerSecond, Math.round((2 / 1.8) * 1000) / 1000);
    const dps = (st) => st.hitDamage * st.attacksPerSecond;
    assert.ok(dps(dual) < 100 * 1 + 58 / 0.8, '두 무기 DPS 단순 합보다 작음');
    assert.ok(dps(dual) > dps(single) * 0.8);
  });

  test('쌍수: 전역 공격력(반지)은 타격마다 한 번씩만 붙는다', async () => {
    let s = await wear(fresh(), 'dagger_t1', 'offHand');
    s = await wear(s, 'ring_t1', 'ring1', { options: [] });
    const st = computeStats(s, data);
    assert.deepEqual(st.hands.map((h) => h.hitDamage), [112, 70]);
  });

  test('같은 장비를 두 번 세지 않는다 (반지 두 칸에 다른 반지)', async () => {
    let s = await wear(fresh(), 'ring_t1', 'ring1', { options: [] });
    const one = computeStats(s, data).attackFlat;
    s = await wear(s, 'ring_t1', 'ring2', { options: [] });
    assert.equal(computeStats(s, data).attackFlat, one * 2);
  });

  test('장착 비교: 바꿨을 때 차이', async () => {
    const s = fresh();
    const g = await giveItem(s, data, 'axe_t1');
    const after = equipItem(g.state, data, g.uid, 'mainHand').state;
    const d = compareStats(computeStats(g.state, data), computeStats(after, data));
    assert.equal(d.hitDamage, 118 - 100);
    assert.ok(d.attacksPerSecond < 0);
  });
});

describe('전투', () => {
  const zone = data.hunt.zones[0];

  test('기댓값 전투: 시작 장비로 첫 사냥터는 이긴다', () => {
    const f = expectedFight(computeStats(fresh(), data), zone.monster, data);
    assert.ok(f.win);
    assert.ok(f.ttk > 0 && f.damageTaken < 500);
  });

  test('전투는 전투력 숫자만으로 정해지지 않는다: 같은 DPS 라도 생존력이 다르면 결과가 다르다', async () => {
    const boss = { ...data.hunt.zones[1].monster };
    const glass = computeStats(fresh(), data);
    const tanky = computeStats(await wear(fresh(), 'armor_t1', 'armor', { rarity: 'divine', options: [] }), data);
    const a = expectedFight(glass, boss, data);
    const b = expectedFight(tanky, boss, data);
    assert.equal(a.dps, b.dps);
    assert.ok(b.damageTaken < a.damageTaken);
  });

  test('타격 단위 전투는 시드가 같으면 같은 결과', () => {
    const st = computeStats(fresh(), data);
    const r1 = simulateBattle(st, zone.boss, data, seededRng(5));
    const r2 = simulateBattle(st, zone.boss, data, seededRng(5));
    assert.deepEqual(r1, r2);
  });

  test('보스 승률은 0~1, 시작 장비로 첫 보스는 거의 이길 수 없다', () => {
    const w = estimateWinRate(computeStats(fresh(), data), zone.boss, data, seededRng(1), 100);
    assert.ok(w >= 0 && w <= 1);
    assert.ok(w < 0.1);
  });

  test('전투력 점수는 표시용이며 장비가 좋아지면 오른다', async () => {
    const a = powerScore(computeStats(fresh(), data));
    const b = powerScore(computeStats(await wear(fresh(), 'helmet_t1', 'helmet'), data));
    assert.ok(b > a);
  });
});
