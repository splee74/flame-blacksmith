import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CRAFT_REJECT, convertOption, craftCheck, craftItem, refineOption } from '../js/core/craft.js';
import { createItem, optionPool, rollOptions } from '../js/core/items.js';
import { createDefaultState } from '../js/core/state.js';
import { giveItem, loadData, seededRng } from './helpers.js';

const data = loadData();
const fresh = () => createDefaultState(data);
const stocked = (s) => ({ ...s, gold: 1e12, materials: { mat_t1: 1e6, mat_t2: 1e6, mat_t3: 1e6, essence: 1e6, conversionStone: 1e4, refineStone: 1e4 } });

describe('장비 제작', () => {
  test('조건을 만족하면 제작은 항상 성공하고 가방에 들어간다', () => {
    let s = stocked(fresh());
    const rng = seededRng(3);
    for (let i = 0; i < 50; i++) {
      const before = s;
      const r = craftItem(s, data, 'helmet_t1', rng, { now: 1 });
      assert.ok(r.ok, r.reason);
      s = r.state;
      assert.equal(Object.keys(s.items).length, Object.keys(before.items).length + 1);
      assert.equal(s.gold, before.gold - data.templates.helmet_t1.craft.gold);
    }
    assert.equal(s.stats.crafted, 50);
  });

  test('도안이 없으면 거절', () => {
    assert.equal(craftCheck(stocked(fresh()), data, 'helmet_t2').reason, CRAFT_REJECT.NO_BLUEPRINT);
  });

  test('대장장이 등급이 낮으면 거절', () => {
    const s = { ...stocked(fresh()), blueprints: [...fresh().blueprints, 'helmet_t2'] };
    const r = craftCheck(s, data, 'helmet_t2');
    assert.equal(r.reason, CRAFT_REJECT.SMITH_LEVEL);
    assert.equal(r.required, data.templates.helmet_t2.craft.smithLevel);
  });

  test('골드나 재료가 모자라면 거절하고 아무것도 차감하지 않는다', () => {
    const s = fresh();
    assert.equal(craftCheck({ ...s, gold: 0 }, data, 'helmet_t1').reason, CRAFT_REJECT.NOT_ENOUGH_GOLD);
    assert.equal(craftCheck(s, data, 'helmet_t1').reason, CRAFT_REJECT.NOT_ENOUGH_MATERIALS);
  });

  test('가방이 가득 차면 제작 거절', async () => {
    let s = stocked(fresh());
    for (let i = 0; i < 100; i++) s = (await giveItem(s, data, 'ring_t1')).state;
    assert.equal(craftCheck(s, data, 'ring_t1').reason, CRAFT_REJECT.BAG_FULL);
  });

  test('uid 는 겹치지 않는다', () => {
    let s = stocked(fresh());
    const rng = seededRng(9);
    const seen = new Set(Object.keys(s.items));
    for (let i = 0; i < 30; i++) {
      const r = craftItem(s, data, 'ring_t1', rng);
      assert.ok(!seen.has(r.item.uid));
      seen.add(r.item.uid);
      s = r.state;
    }
  });
});

describe('부가 옵션', () => {
  test('희귀도별 옵션 개수, 같은 옵션 중복 없음 (모든 템플릿 × 희귀도 무작위 2만 회)', () => {
    const rng = seededRng(42);
    const ids = data.templateOrder;
    for (let i = 0; i < 20000; i++) {
      const t = data.templates[ids[i % ids.length]];
      const ri = i % data.items.rarities.length;
      const opts = rollOptions(data, t, ri, rng);
      const want = Math.min(data.items.rarities[ri].optionCount, optionPool(data, t.type).length);
      assert.equal(opts.length, want);
      assert.equal(new Set(opts.map((o) => o.id)).size, opts.length, `${t.id} 옵션 중복`);
      for (const o of opts) assert.ok(data.optionById[o.id].types.includes(t.type), '유형에 맞는 옵션만');
    }
  });

  test('옵션 등급은 아이템 레벨에 따라 열린다 (1단계 장비는 T5 만)', () => {
    const rng = seededRng(1);
    for (let i = 0; i < 300; i++) {
      for (const o of rollOptions(data, data.templates.ring_t1, 7, rng)) assert.equal(o.tier, 5);
    }
    const seen = new Set();
    for (let i = 0; i < 3000; i++) for (const o of rollOptions(data, data.templates.ring_t6, 7, rng)) seen.add(o.tier);
    assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5]);
  });

  test('옵션 값은 정의된 범위 안 (flat 은 장비 단계 배율 적용)', () => {
    const rng = seededRng(2);
    for (let i = 0; i < 2000; i++) {
      const t = data.templates[data.templateOrder[i % data.templateOrder.length]];
      for (const o of rollOptions(data, t, 7, rng)) {
        const [min, max] = data.optionById[o.id].values[String(o.tier)];
        const flat = data.combat.stats[o.stat].kind === 'flat';
        const mult = flat ? data.items.tiers[t.tier - 1].statMult : 1;
        assert.ok(o.value >= Math.floor(min * mult) - 1e-9 && o.value <= max * mult + 1e-9, `${o.id} ${o.value}`);
      }
    }
  });

  test('신화 이상은 고유 능력을 가진다', () => {
    const it = createItem(data, { templateId: 'sword_t3', rarityIdx: data.rarityIndex.mythic, uid: 'e1', now: 0 }, seededRng(1));
    assert.ok(it.unique && data.uniqueById[it.unique].types.includes('mainHand'));
    const low = createItem(data, { templateId: 'sword_t3', rarityIdx: data.rarityIndex.legendary, uid: 'e2', now: 0 }, seededRng(1));
    assert.equal(low.unique, null);
  });
});

describe('마법석', () => {
  test('변환석: 다른 옵션으로 바뀌고, 이미 붙은 옵션과 겹치지 않는다', async () => {
    const rng = seededRng(5);
    let g = await giveItem(stocked(fresh()), data, 'ring_t3', { rarity: 'legendary' });
    let s = g.state;
    for (let i = 0; i < 300; i++) {
      const before = s.items[g.uid].options;
      const r = convertOption(s, data, g.uid, i % before.length, rng);
      assert.ok(r.ok, r.reason);
      assert.notEqual(r.after.id, r.before.id);
      const ids = r.state.items[g.uid].options.map((o) => o.id);
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(r.state.materials.conversionStone, s.materials.conversionStone - 1);
      s = r.state;
    }
  });

  test('정련석: 같은 옵션의 수치를 다시 정하고 가끔 등급이 오른다', async () => {
    const rng = seededRng(6);
    let g = await giveItem(stocked(fresh()), data, 'ring_t3', { rarity: 'rare' });
    let s = g.state;
    let ups = 0;
    for (let i = 0; i < 400; i++) {
      const r = refineOption(s, data, g.uid, 0, rng);
      assert.ok(r.ok);
      assert.equal(r.after.id, r.before.id);
      assert.ok(r.after.tier <= r.before.tier, '등급은 내려가지 않음');
      assert.ok(r.after.tier >= 3, 'T3 장비(아이템 레벨 20)는 T3 보다 높아질 수 없음');
      if (r.tierUp) ups++;
      s = r.state;
    }
    assert.ok(ups > 0);
  });

  test('마법석이 없으면 거절', async () => {
    const g = await giveItem(fresh(), data, 'ring_t3', { rarity: 'rare' });
    assert.equal(convertOption(g.state, data, g.uid, 0, seededRng(1)).reason, CRAFT_REJECT.NOT_ENOUGH_STONES);
  });

  test('미구현 마법석은 데이터만 있고 쓸 수 없다', () => {
    const stones = data.options.magicStones;
    for (const id of ['awakenStone', 'chaosStone', 'blessStone', 'sealStone']) assert.equal(stones[id].implemented, false);
  });
});
