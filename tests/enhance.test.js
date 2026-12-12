import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  attemptEnhance, ENHANCE_OUTCOME, getEnhanceCost, getRateInfo, inheritEnhance, mainStatAt, REJECT_REASON, repairItem, validateRateTable,
} from '../js/core/enhance.js';
import { baseStatsOf, itemStats } from '../js/core/items.js';
import { createDefaultState } from '../js/core/state.js';
import { fixedRng, giveItem, loadData, seededRng } from './helpers.js';

const data = loadData();
const cats = data.rates.categories;
const fresh = () => createDefaultState(data);
const rich = (s) => ({ ...s, gold: 1e15, materials: { ...s.materials, enhanceStone: 1e9, protectStone: 1e6, restoreStone: 1e6 } });
const mainUid = (s) => s.equipment.mainHand;
const ALWAYS_FAIL = () => 0.999999;

describe('강화 분류와 최대 단계', () => {
  test('주무기 +100, 보조장비·방어구 +30, 장신구 +20', async () => {
    assert.equal(cats.mainHand.maxLevel, 100);
    assert.equal(cats.gear.maxLevel, 30);
    assert.equal(cats.accessory.maxLevel, 20);
    for (const [tid, max] of [['sword_t1', 100], ['shield_t1', 30], ['helmet_t1', 30], ['belt_t1', 30], ['ring_t1', 20], ['necklace_t1', 20]]) {
      const g = await giveItem(rich(fresh()), data, tid, { enhance: max });
      assert.equal(attemptEnhance(g.state, data, g.uid, fixedRng(0)).reason, REJECT_REASON.MAX_LEVEL, tid);
      const below = await giveItem(rich(fresh()), data, tid, { enhance: max - 1 });
      const r = attemptEnhance(below.state, data, below.uid, fixedRng(0), { successRateOverride: 1 });
      assert.equal(r.levelAfter, max, tid);
    }
  });

  test('확률표 검증: 모든 분류의 모든 단계가 정확히 한 구간', () => {
    for (const c of Object.values(cats)) assert.ok(validateRateTable(c, c.maxLevel));
    assert.throws(() => validateRateTable({ bands: [{ from: 0, to: 5, successFrom: 1, successTo: 1, downgradeChance: 0, downgradeAmount: 0 }] }, 10));
  });

  test('주무기 확률: +0~+4 100%, 하락은 +21부터', () => {
    for (let lv = 0; lv <= 4; lv++) assert.equal(getRateInfo(lv, cats.mainHand).success, 1);
    for (let lv = 0; lv <= 20; lv++) assert.equal(getRateInfo(lv, cats.mainHand).downgradeChance, 0);
    assert.ok(getRateInfo(21, cats.mainHand).downgradeChance > 0);
  });
});

describe('능력치 증가', () => {
  test('주무기 공격력은 단계마다 기본값의 4% 씩 (선형)', async () => {
    const s = fresh();
    const item = s.items[mainUid(s)];
    assert.equal(mainStatAt(data, item, 0), 100);
    assert.equal(mainStatAt(data, item, 1), 104);
    assert.equal(mainStatAt(data, item, 10), 140);
    assert.equal(mainStatAt(data, item, 100), 500);
  });

  test('방어구는 주능력치 5%, 장신구는 주옵션 3%', async () => {
    const helm = (await giveItem(fresh(), data, 'helmet_t1')).state;
    const h = Object.values(helm.items).find((i) => i.templateId === 'helmet_t1');
    assert.equal(mainStatAt(data, h, 0), 120);
    assert.equal(mainStatAt(data, h, 10), 180); // 120 × 1.5
    const ringS = (await giveItem(fresh(), data, 'ring_t1')).state;
    const r = Object.values(ringS.items).find((i) => i.templateId === 'ring_t1');
    assert.equal(mainStatAt(data, r, 0), 12);
    assert.equal(mainStatAt(data, r, 20), Math.floor(12 * 1.6));
  });

  test('부가 옵션과 보조 능력치는 강화로 늘지 않는다', async () => {
    const opts = [{ id: 'maxHp', stat: 'maxHp', tier: 5, value: 33 }];
    const g = await giveItem(fresh(), data, 'helmet_t1', { rarity: 'uncommon', options: opts });
    const lv0 = itemStats(data, g.state.items[g.uid]);
    const lv20 = itemStats(data, { ...g.state.items[g.uid], enhance: 20 });
    const base0 = baseStatsOf(data, g.state.items[g.uid]);
    const base20 = baseStatsOf(data, { ...g.state.items[g.uid], enhance: 20 });
    assert.equal(base20.defense, base0.defense, '보조 능력치(방어력) 고정');
    assert.ok(base20.maxHp > base0.maxHp, '주능력치(체력) 증가');
    assert.equal(lv20.maxHp - base20.maxHp, 33, '옵션 값 그대로');
    assert.equal(lv0.maxHp - base0.maxHp, 33);
  });
});

describe('강화 성공 / 실패 / 비용', () => {
  test('성공하면 +1, 골드 차감, 통계 기록', () => {
    const s = fresh();
    const r = attemptEnhance(s, data, mainUid(s), fixedRng(0));
    assert.ok(r.ok);
    assert.equal(r.outcome, ENHANCE_OUTCOME.SUCCESS);
    assert.equal(r.state.items[mainUid(s)].enhance, 1);
    assert.equal(r.state.gold, s.gold - getEnhanceCost(data, s.items[mainUid(s)]).gold);
    assert.equal(r.state.stats.attempts, 1);
    assert.equal(s.items[mainUid(s)].enhance, 0, '입력 상태는 바뀌지 않음');
  });

  test('실패하면 단계 유지 (하락 구간 전)', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 10 });
    const r = attemptEnhance(g.state, data, g.uid, ALWAYS_FAIL);
    assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
    assert.equal(r.levelAfter, 10);
  });

  test('+21 이상에서 실패하면 하락할 수 있다 (장비는 사라지지 않음)', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 25 });
    const r = attemptEnhance(g.state, data, g.uid, fixedRng(0.99, 0));
    assert.equal(r.outcome, ENHANCE_OUTCOME.DOWNGRADE);
    assert.equal(r.levelAfter, 24);
    assert.ok(r.state.items[g.uid], '강화 파괴 없음');
  });

  test('골드가 부족하면 거절되고 골드는 음수가 되지 않는다', () => {
    const s = { ...fresh(), gold: 10 };
    const r = attemptEnhance(s, data, mainUid(s), fixedRng(0));
    assert.equal(r.reason, REJECT_REASON.NOT_ENOUGH_GOLD);
  });

  test('강화석이 부족하면 거절', async () => {
    const g = await giveItem({ ...fresh(), gold: 1e12 }, data, 'sword_t1', { enhance: 12 });
    assert.equal(attemptEnhance(g.state, data, g.uid, fixedRng(0)).reason, REJECT_REASON.NOT_ENOUGH_STONES);
  });

  test('골드를 다 쓸 때까지 강화해도 골드·재료는 절대 음수가 되지 않는다', () => {
    let s = { ...fresh(), gold: 3_000_000, materials: { enhanceStone: 50 } };
    const rng = seededRng(7);
    const uid = mainUid(s);
    for (let i = 0; i < 5000; i++) {
      const r = attemptEnhance(s, data, uid, rng);
      if (!r.ok) break;
      s = r.state;
      assert.ok(s.gold >= 0 && s.materials.enhanceStone >= 0);
    }
    assert.ok(s.gold >= 0);
  });

  test('비용은 단계·장비 단계에 따라 오른다', async () => {
    const a = (await giveItem(fresh(), data, 'sword_t1')).state;
    const b = (await giveItem(fresh(), data, 'sword_t3')).state;
    const it1 = Object.values(a.items).at(-1);
    const it3 = Object.values(b.items).at(-1);
    assert.ok(getEnhanceCost(data, it1, 10).gold > getEnhanceCost(data, it1, 9).gold);
    assert.ok(getEnhanceCost(data, it3, 10).gold > getEnhanceCost(data, it1, 10).gold);
  });
});

describe('강화 천장', () => {
  test('그 단계에서 정해진 횟수만큼 실패하면 다음 시도는 반드시 성공', async () => {
    const info = getRateInfo(25, cats.mainHand);
    let g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 25 });
    let s = g.state;
    for (let i = 0; i < info.pityFailures; i++) {
      // 실패하되 하락은 안 하는 난수 (성공 굴림 0.99, 하락 굴림 0.99, 손상 굴림 0.99)
      const r = attemptEnhance(s, data, g.uid, fixedRng(0.99, 0.99, 0.99));
      assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
      s = r.state;
    }
    assert.equal(s.items[g.uid].pity['25'], info.pityFailures);
    const r = attemptEnhance(s, data, g.uid, ALWAYS_FAIL);
    assert.equal(r.outcome, ENHANCE_OUTCOME.SUCCESS);
    assert.ok(r.pityUsed);
    assert.equal(r.state.items[g.uid].pity['25'], undefined, '사용한 단계의 천장은 비워짐');
  });

  test('하락해도 천장 진행도는 초기화되지 않는다 (단계별로 유지)', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 25, pity: { 25: 5 } });
    const down = attemptEnhance(g.state, data, g.uid, fixedRng(0.99, 0));
    assert.equal(down.outcome, ENHANCE_OUTCOME.DOWNGRADE);
    assert.equal(down.state.items[g.uid].pity['25'], 6, '실패 1회 추가');
    // +24 에서 성공해 다시 +25 로 올라와도 +25 진행도는 남아 있다
    const up = attemptEnhance(down.state, data, g.uid, fixedRng(0));
    assert.equal(up.levelAfter, 25);
    assert.equal(up.state.items[g.uid].pity['25'], 6);
  });

  test('천장 진행도는 장비마다 따로 관리된다', async () => {
    let g1 = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 25 });
    const g2 = await giveItem(g1.state, data, 'sword_t1', { enhance: 25 });
    const r = attemptEnhance(g2.state, data, g1.uid, fixedRng(0.99, 0.99, 0.99));
    assert.equal(r.state.items[g1.uid].pity['25'], 1);
    assert.equal(r.state.items[g2.uid].pity['25'], undefined);
  });
});

describe('손상 / 수리 / 보호석', () => {
  test('높은 단계 실패 시 손상될 수 있고, 손상되면 능력치가 줄고 강화가 막힌다', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 60 });
    const r = attemptEnhance(g.state, data, g.uid, fixedRng(0.99, 0.99, 0));
    assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
    assert.ok(r.damaged);
    const item = r.state.items[g.uid];
    assert.ok(item.damaged);
    assert.ok(baseStatsOf(data, item).weaponAttack < baseStatsOf(data, { ...item, damaged: false }).weaponAttack);
    assert.equal(attemptEnhance(r.state, data, g.uid, fixedRng(0)).reason, REJECT_REASON.DAMAGED);
    assert.ok(r.state.items[g.uid], '장비는 사라지지 않음');
  });

  test('복원석으로 수리', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 60, damaged: true });
    const r = repairItem(g.state, data, g.uid);
    assert.ok(r.ok);
    assert.equal(r.state.items[g.uid].damaged, false);
    assert.equal(r.state.materials.restoreStone, g.state.materials.restoreStone - 1);
  });

  test('복원석이 없으면 골드로 수리 가능, 둘 다 없으면 거절', async () => {
    const g = await giveItem({ ...fresh(), gold: 1e9, materials: {} }, data, 'sword_t1', { enhance: 60, damaged: true });
    assert.equal(repairItem(g.state, data, g.uid).reason, REJECT_REASON.NOT_ENOUGH_STONES);
    const poor = { ...g.state, gold: 0 };
    assert.equal(repairItem(poor, data, g.uid, { useGold: true }).reason, REJECT_REASON.NOT_ENOUGH_GOLD);
    const ok = repairItem(g.state, data, g.uid, { useGold: true });
    assert.ok(ok.ok && ok.state.gold < g.state.gold);
  });

  test('보호석을 쓰면 실패해도 하락·손상하지 않는다', async () => {
    const g = await giveItem(rich(fresh()), data, 'sword_t1', { enhance: 60 });
    const r = attemptEnhance(g.state, data, g.uid, fixedRng(0.99, 0, 0), { protect: true });
    assert.equal(r.outcome, ENHANCE_OUTCOME.FAIL);
    assert.equal(r.levelAfter, 60);
    assert.equal(r.state.items[g.uid].damaged, false);
    assert.equal(r.state.materials.protectStone, g.state.materials.protectStone - 1);
  });
});

describe('강화 계승', () => {
  async function pair(srcLevel, dstLevel, srcT = 'sword_t1', dstT = 'sword_t2') {
    let s = rich(fresh());
    const a = await giveItem(s, data, srcT, { enhance: srcLevel, pity: { 30: 4 } });
    const b = await giveItem(a.state, data, dstT, { enhance: dstLevel });
    return { s: b.state, src: a.uid, dst: b.uid };
  }

  test('원본 단계의 90%(내림)를 옮기고 원본은 +0', async () => {
    const { s, src, dst } = await pair(37, 0);
    const r = inheritEnhance(s, data, src, dst);
    assert.ok(r.ok);
    assert.equal(r.state.items[dst].enhance, 33); // floor(37 × 0.9)
    assert.equal(r.state.items[src].enhance, 0);
  });

  test('대상이 이미 같거나 더 높으면 차단', async () => {
    const { s, src, dst } = await pair(20, 18);
    const r = inheritEnhance(s, data, src, dst);
    assert.equal(r.reason, REJECT_REASON.TARGET_HIGHER);
    assert.equal(s.items[src].enhance, 20);
  });

  test('호환되지 않는 장비(유형 다름)는 차단', async () => {
    const { s, src, dst } = await pair(20, 0, 'helmet_t1', 'armor_t1');
    assert.equal(inheritEnhance(s, data, src, dst).reason, REJECT_REASON.INCOMPATIBLE);
  });

  test('같은 장비끼리는 차단', async () => {
    const { s, src } = await pair(20, 0);
    assert.equal(inheritEnhance(s, data, src, src).reason, REJECT_REASON.SAME_ITEM);
  });

  test('강화 수치·천장 진행도가 복제되지 않는다', async () => {
    const { s, src, dst } = await pair(40, 0);
    const r = inheritEnhance(s, data, src, dst);
    const total = (st) => st.items[src].enhance + st.items[dst].enhance;
    assert.ok(total(r.state) <= total(s), '강화 단계 합은 늘지 않음');
    assert.deepEqual(r.state.items[dst].pity, {}, '천장 진행도는 옮겨지지 않음');
    assert.deepEqual(r.state.items[src].pity, s.items[src].pity, '원본 천장은 원본에 남음');
    // 되돌려 계승해도 원래보다 커지지 않는다 (90% × 90%)
    const back = inheritEnhance(r.state, data, dst, src);
    assert.ok(back.state.items[src].enhance < 40);
    assert.equal(Object.keys(back.state.items).length, Object.keys(s.items).length, '장비 수 그대로');
  });

  test('계승 비용이 부족하면 거절, 골드는 음수가 되지 않는다', async () => {
    const { s, src, dst } = await pair(40, 0);
    const r = inheritEnhance({ ...s, gold: 5 }, data, src, dst);
    assert.equal(r.reason, REJECT_REASON.NOT_ENOUGH_GOLD);
  });
});
