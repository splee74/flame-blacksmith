import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  attemptEnhance,
  ENHANCE_OUTCOME,
  getAttack,
  getEnhanceCost,
  getRateInfo,
  REJECT_REASON,
  validateRateTable,
} from '../js/core/enhance.js';
import { createDefaultState } from '../js/core/state.js';
import { validateBalance } from '../js/services/dataLoader.js';
import { fixedRng, loadBalance, loadRates, seededRng } from './helpers.js';

const balance = loadBalance();
const rates = loadRates();
const ctx = { balance, rates };
const withLevel = (level, gold = balance.startingGold) => {
  const s = createDefaultState(balance);
  return { ...s, gold, weapons: { longsword: { level, bestLevel: level } }, stats: { ...s.stats, highestLevel: level } };
};

describe('데이터 파일', () => {
  test('balance.json 이 요구 수치를 따른다', () => {
    assert.equal(validateBalance(balance), true);
    assert.equal(balance.maxEnhanceLevel, 100);
    assert.equal(balance.startingGold, 100000);
    assert.equal(balance.weapons.longsword.baseAttack, 100);
    assert.equal(balance.enhance.attackGrowthPerLevel, 0.12);
    assert.equal(balance.enhance.baseCost, 300);
    assert.equal(balance.enhance.costGrowthPerLevel, 0.09);
  });

  test('확률표가 0~99 모든 단계를 정확히 한 번씩 덮는다', () => {
    assert.equal(validateRateTable(rates, balance.maxEnhanceLevel), true);
  });

  test('잘못된 확률표는 거부된다', () => {
    const gap = { bands: [{ from: 0, to: 10, successFrom: 1, successTo: 1, downgradeChance: 0, downgradeAmount: 0 }] };
    assert.throws(() => validateRateTable(gap, 100), /구간/);
    const bad = structuredClone(rates);
    bad.bands[1].successFrom = 1.5;
    assert.throws(() => validateRateTable(bad, 100), /0~1/);
  });
});

describe('확률', () => {
  test('+0 ~ +4 (5강까지) 성공률 100%', () => {
    for (let lv = 0; lv <= 4; lv++) assert.equal(getRateInfo(lv, rates).success, 1);
  });

  test('+5 이후 성공률은 단조 감소(증가하지 않음)하며 0보다 크다', () => {
    let prev = 1;
    for (let lv = 5; lv < 100; lv++) {
      const r = getRateInfo(lv, rates).success;
      assert.ok(r <= prev, `+${lv}: ${r} > ${prev}`);
      assert.ok(r > 0 && r < 1, `+${lv}: ${r}`);
      prev = r;
    }
  });

  test('하락 가능성은 +21부터만 존재한다', () => {
    for (let lv = 0; lv <= 20; lv++) assert.equal(getRateInfo(lv, rates).downgradeChance, 0, `+${lv}`);
    for (let lv = 21; lv < 100; lv++) {
      const r = getRateInfo(lv, rates);
      assert.ok(r.downgradeChance > 0 && r.downgradeAmount > 0, `+${lv}`);
    }
  });

  test('overrides 로 특정 단계 확률을 바꿀 수 있다', () => {
    const custom = { ...rates, overrides: { 50: 0.77 } };
    assert.equal(getRateInfo(50, custom).success, 0.77);
    assert.notEqual(getRateInfo(51, custom).success, 0.77);
  });

  test('대량 시뮬레이션 성공 빈도가 표의 확률과 일치한다 (±1.5%p)', () => {
    const rng = seededRng(12345);
    for (const lv of [7, 15, 25]) {
      const p = getRateInfo(lv, rates).success;
      let ok = 0;
      const N = 20000;
      for (let i = 0; i < N; i++) {
        const r = attemptEnhance(withLevel(lv, 1e12), ctx, rng);
        if (r.outcome === ENHANCE_OUTCOME.SUCCESS) ok++;
      }
      assert.ok(Math.abs(ok / N - p) < 0.015, `+${lv}: 기대 ${p}, 실제 ${ok / N}`);
    }
  });
});

describe('공격력 / 비용 공식', () => {
  test('공격력 = 100 × 1.12^단계 (버림)', () => {
    assert.equal(getAttack(100, 0, balance), 100);
    assert.equal(getAttack(100, 1, balance), 112);
    assert.equal(getAttack(100, 2, balance), 125); // 125.44
    assert.equal(getAttack(100, 10, balance), Math.floor(100 * 1.12 ** 10));
    assert.equal(getAttack(100, 100, balance), Math.floor(100 * 1.12 ** 100));
  });

  test('비용 = 300 × 1.09^단계 (버림)', () => {
    assert.equal(getEnhanceCost(0, balance), 300);
    assert.equal(getEnhanceCost(1, balance), 327);
    assert.equal(getEnhanceCost(2, balance), 356); // 356.43
    assert.equal(getEnhanceCost(99, balance), Math.floor(300 * 1.09 ** 99));
  });
});

describe('강화 시도 - 골드 차감', () => {
  test('성공 시 비용만큼 정확히 차감되고 단계 +1', () => {
    const s = withLevel(0);
    const r = attemptEnhance(s, ctx, fixedRng(0.5));
    assert.equal(r.ok, true);
    assert.equal(r.outcome, ENHANCE_OUTCOME.SUCCESS);
    assert.equal(r.state.gold, 100000 - 300);
    assert.equal(r.state.weapons.longsword.level, 1);
    assert.equal(s.gold, 100000, '원본 state 는 변경되지 않는다');
    assert.equal(s.weapons.longsword.level, 0);
  });

  test('실패해도 비용은 차감되고 단계는 유지 (+20 이하)', () => {
    const s = withLevel(15);
    const r = attemptEnhance(s, ctx, fixedRng(0.9999));
    assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
    assert.equal(r.state.gold, 100000 - getEnhanceCost(15, balance));
    assert.equal(r.state.weapons.longsword.level, 15);
  });

  test('+21 이상 실패 시 하락 판정', () => {
    const cost = getEnhanceCost(30, balance);
    const down = attemptEnhance(withLevel(30), ctx, fixedRng(0.9999, 0.0));
    assert.equal(down.outcome, ENHANCE_OUTCOME.DOWNGRADE);
    assert.equal(down.state.weapons.longsword.level, 29);
    assert.equal(down.state.gold, 100000 - cost);
    assert.equal(down.state.stats.downgrades, 1);

    const keep = attemptEnhance(withLevel(30), ctx, fixedRng(0.9999, 0.9999));
    assert.equal(keep.outcome, ENHANCE_OUTCOME.FAIL);
    assert.equal(keep.state.weapons.longsword.level, 30);
  });

  test('+20 에서 실패하면 하락하지 않는다', () => {
    const r = attemptEnhance(withLevel(20), ctx, fixedRng(0.9999, 0.0));
    assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
    assert.equal(r.state.weapons.longsword.level, 20);
  });

  test('골드가 비용보다 1 적으면 거부되고 상태가 바뀌지 않는다', () => {
    const s = withLevel(3, getEnhanceCost(3, balance) - 1);
    const r = attemptEnhance(s, ctx, fixedRng(0));
    assert.equal(r.ok, false);
    assert.equal(r.reason, REJECT_REASON.NOT_ENOUGH_GOLD);
    assert.equal(r.state, undefined);
  });

  test('골드가 비용과 정확히 같으면 강화되고 0 이 된다', () => {
    const cost = getEnhanceCost(3, balance);
    const r = attemptEnhance(withLevel(3, cost), ctx, fixedRng(0));
    assert.equal(r.ok, true);
    assert.equal(r.state.gold, 0);
  });

  test('골드가 바닥날 때까지 반복해도 음수가 되지 않는다', () => {
    const rng = seededRng(7);
    let s = createDefaultState(balance);
    let spent = 0;
    for (let i = 0; i < 10000; i++) {
      const r = attemptEnhance(s, ctx, rng);
      if (!r.ok) break;
      spent += r.cost;
      assert.equal(r.state.gold, s.gold - r.cost);
      s = r.state;
      assert.ok(s.gold >= 0);
    }
    assert.equal(s.gold + spent, balance.startingGold, '차감 총액 = 시작 골드 - 잔액');
  });

  test('+100 에서는 강화되지 않는다', () => {
    const r = attemptEnhance(withLevel(100, 1e15), ctx, fixedRng(0));
    assert.equal(r.ok, false);
    assert.equal(r.reason, REJECT_REASON.MAX_LEVEL);
  });

  test('성공률 100% 고정 시 +100 에서 정확히 멈춘다', () => {
    let s = withLevel(0, Number.MAX_SAFE_INTEGER);
    for (let i = 0; i < 150; i++) {
      const r = attemptEnhance(s, { ...ctx, successRateOverride: 1 }, fixedRng(0.5));
      if (!r.ok) {
        assert.equal(r.reason, REJECT_REASON.MAX_LEVEL);
        break;
      }
      s = r.state;
    }
    assert.equal(s.weapons.longsword.level, 100);
    assert.equal(s.stats.attempts, 100);
  });

  test('비정상 상태(음수 골드, 범위 밖 단계)는 거부된다', () => {
    assert.equal(attemptEnhance(withLevel(0, -1), ctx, fixedRng(0)).reason, REJECT_REASON.INVALID_STATE);
    assert.equal(attemptEnhance(withLevel(101), ctx, fixedRng(0)).reason, REJECT_REASON.INVALID_STATE);
    assert.equal(attemptEnhance(withLevel(1.5), ctx, fixedRng(0)).reason, REJECT_REASON.INVALID_STATE);
    assert.equal(attemptEnhance(withLevel(0, NaN), ctx, fixedRng(0)).reason, REJECT_REASON.INVALID_STATE);
  });

  test('강화 단계와 공격력이 항상 일치한다', () => {
    const rng = seededRng(99);
    let s = withLevel(0, 1e13);
    for (let i = 0; i < 3000; i++) {
      const r = attemptEnhance(s, ctx, rng);
      if (!r.ok) break;
      s = r.state;
      const expected = Math.floor(100 * 1.12 ** s.weapons.longsword.level);
      assert.equal(getAttack(100, s.weapons.longsword.level, balance), expected);
    }
  });
});
