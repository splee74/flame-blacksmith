import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  addItemsToBag, autoDismantle, bagCount, bagFree, dismantleItems, EQUIP_REJECT, equipItem, setLock, sortItems, unequipSlot,
} from '../js/core/equipment.js';
import { createItem } from '../js/core/items.js';
import { createDefaultState } from '../js/core/state.js';
import { giveItem, loadData, seededRng } from './helpers.js';

const data = loadData();
const fresh = () => createDefaultState(data);

async function equipNew(state, templateId, slot, opts) {
  const g = await giveItem(state, data, templateId, opts);
  const r = equipItem(g.state, data, g.uid, slot);
  assert.ok(r.ok, `${templateId} → ${slot}: ${r.reason}`);
  return { state: r.state, uid: g.uid };
}

/** 가방을 n칸 채운다 */
async function fillBag(state, n) {
  let s = state;
  for (let i = 0; i < n; i++) s = (await giveItem(s, data, 'helmet_t1')).state;
  return s;
}

describe('10개 장비 슬롯', () => {
  test('슬롯은 정확히 10개이며 지정된 id 를 가진다', () => {
    assert.deepEqual(data.slotIds, ['mainHand', 'offHand', 'helmet', 'armor', 'gloves', 'boots', 'ring1', 'ring2', 'necklace', 'belt']);
  });

  test('10개 슬롯 모두 장착 후 모두 해제', async () => {
    let s = fresh(); // 장검 장착 상태로 시작
    const plan = [
      ['shield_t1', 'offHand'], ['helmet_t1', 'helmet'], ['armor_t1', 'armor'], ['gloves_t1', 'gloves'], ['boots_t1', 'boots'],
      ['ring_t1', 'ring1'], ['ring_t1', 'ring2'], ['necklace_t1', 'necklace'], ['belt_t1', 'belt'],
    ];
    for (const [tid, slot] of plan) s = (await equipNew(s, tid, slot)).state;
    for (const slot of data.slotIds) assert.ok(s.equipment[slot], `${slot} 비어 있음`);
    assert.equal(bagCount(s), 0);
    for (const slot of data.slotIds) {
      const r = unequipSlot(s, data, slot);
      assert.ok(r.ok, slot);
      s = r.state;
    }
    for (const slot of data.slotIds) assert.equal(s.equipment[slot], null);
    assert.equal(bagCount(s), 10);
    assert.equal(Object.keys(s.items).length, 10, '장비가 사라지거나 늘지 않음');
  });

  test('맞지 않는 슬롯에는 장착할 수 없다', async () => {
    const g = await giveItem(fresh(), data, 'helmet_t1');
    assert.equal(equipItem(g.state, data, g.uid, 'armor').reason, EQUIP_REJECT.WRONG_SLOT);
    assert.equal(equipItem(g.state, data, g.uid, 'ring1').reason, EQUIP_REJECT.WRONG_SLOT);
  });

  test('교체하면 기존 장비는 가방으로 간다', async () => {
    let s = fresh();
    const oldMain = s.equipment.mainHand;
    const r = await equipNew(s, 'axe_t1', 'mainHand');
    assert.equal(r.state.equipment.mainHand, r.uid);
    assert.ok(r.state.items[oldMain], '기존 무기 유지');
    assert.equal(bagCount(r.state), 1);
  });
});

describe('양손 / 한손 / 활 / 쌍수 규칙', () => {
  test('양손 무기 장착 시 보조장비는 가방으로 간다', async () => {
    let s = (await equipNew(fresh(), 'shield_t1', 'offHand')).state;
    const shield = s.equipment.offHand;
    const r = await equipNew(s, 'greatsword_t1', 'mainHand');
    assert.equal(r.state.equipment.offHand, null);
    assert.ok(r.state.items[shield]);
    assert.equal(bagCount(r.state), 2); // 장검 + 방패
  });

  test('양손 무기를 든 채로 보조장비를 낄 수 없다', async () => {
    const s = (await equipNew(fresh(), 'spear_t1', 'mainHand')).state;
    const g = await giveItem(s, data, 'shield_t1');
    assert.equal(equipItem(g.state, data, g.uid, 'offHand').reason, EQUIP_REJECT.OFFHAND_BLOCKED_TWO_HANDED);
  });

  test('한손 무기는 방패, 보조 무기, 마도서를 쓸 수 있다', async () => {
    for (const tid of ['shield_t1', 'dagger_t1', 'tome_t1']) {
      const r = await equipNew(fresh(), tid, 'offHand');
      assert.ok(r.state.equipment.offHand);
    }
  });

  test('한손 무기에 화살통은 낄 수 없다', async () => {
    const g = await giveItem(fresh(), data, 'quiver_t1');
    assert.equal(equipItem(g.state, data, g.uid, 'offHand').reason, EQUIP_REJECT.OFFHAND_INCOMPATIBLE);
  });

  test('활은 화살통만 허용, 방패는 거절', async () => {
    let s = (await equipNew(fresh(), 'bow_t1', 'mainHand')).state;
    const shield = await giveItem(s, data, 'shield_t1');
    assert.equal(equipItem(shield.state, data, shield.uid, 'offHand').reason, EQUIP_REJECT.OFFHAND_INCOMPATIBLE);
    const r = await equipNew(s, 'quiver_t1', 'offHand');
    assert.ok(r.state.equipment.offHand);
  });

  test('방패를 든 채 활로 바꾸면 방패는 가방으로 간다', async () => {
    let s = (await equipNew(fresh(), 'shield_t1', 'offHand')).state;
    const r = await equipNew(s, 'bow_t1', 'mainHand');
    assert.equal(r.state.equipment.offHand, null);
  });

  test('주무기를 빼면 화살통도 함께 빠진다 (주무기 없이 못 씀)', async () => {
    let s = (await equipNew(fresh(), 'bow_t1', 'mainHand')).state;
    s = (await equipNew(s, 'quiver_t1', 'offHand')).state;
    const r = unequipSlot(s, data, 'mainHand');
    assert.ok(r.ok);
    assert.equal(r.state.equipment.offHand, null);
    assert.equal(r.removed.length, 2);
  });
});

describe('반지 중복 장착 방지', () => {
  test('같은 반지(같은 uid)를 두 슬롯에 낄 수 없다', async () => {
    const r = await equipNew(fresh(), 'ring_t1', 'ring1');
    const again = equipItem(r.state, data, r.uid, 'ring2');
    assert.equal(again.ok, false);
    assert.equal(again.reason, EQUIP_REJECT.ALREADY_EQUIPPED_ELSEWHERE);
  });

  test('같은 종류의 다른 반지 두 개는 낄 수 있다', async () => {
    let s = (await equipNew(fresh(), 'ring_t1', 'ring1')).state;
    s = (await equipNew(s, 'ring_t1', 'ring2')).state;
    assert.ok(s.equipment.ring1 && s.equipment.ring2);
    assert.notEqual(s.equipment.ring1, s.equipment.ring2);
  });

  test('슬롯을 지정하지 않으면 빈 반지 칸에 들어간다', async () => {
    let s = (await equipNew(fresh(), 'ring_t1', 'ring1')).state;
    const g = await giveItem(s, data, 'ring_t1');
    const r = equipItem(g.state, data, g.uid);
    assert.equal(r.slot, 'ring2');
  });
});

describe('가방', () => {
  test('기본 크기는 100칸', () => {
    assert.equal(data.balance.inventory.bagSize, 100);
    assert.equal(bagFree(fresh(), data), 100); // 장착 장비는 칸을 차지하지 않음
  });

  test('가방이 가득 차면 새 장비는 넘쳐서 재료로 분해되고 기존 장비는 그대로', async () => {
    let s = await fillBag(fresh(), 100);
    assert.equal(bagFree(s, data), 0);
    const before = Object.keys(s.items).length;
    const extra = createItem(data, { templateId: 'armor_t1', rarityIdx: 0, uid: 'e999', now: 1 }, seededRng(1));
    const r = addItemsToBag(s, data, [extra]);
    assert.equal(r.added.length, 0);
    assert.equal(r.overflow.length, 1);
    assert.equal(Object.keys(r.state.items).length, before);
    assert.ok(r.state.materials.essence > 0);
  });

  test('가방이 가득 차면 양손 무기 교체를 막는다 (보조장비가 갈 곳이 없음)', async () => {
    let s = (await equipNew(fresh(), 'shield_t1', 'offHand')).state;
    const gs = await giveItem(s, data, 'greatsword_t1');
    s = await fillBag(gs.state, 99); // 대검 포함 100칸
    assert.equal(bagFree(s, data), 0);
    const r = equipItem(s, data, gs.uid, 'mainHand');
    assert.equal(r.ok, false);
    assert.equal(r.reason, EQUIP_REJECT.BAG_FULL);
  });

  test('가방이 가득 차도 1:1 교체는 된다', async () => {
    let s = fresh();
    const g = await giveItem(s, data, 'axe_t1');
    s = await fillBag(g.state, 99);
    const r = equipItem(s, data, g.uid, 'mainHand');
    assert.ok(r.ok);
    assert.equal(bagFree(r.state, data), 0);
  });

  test('가방이 가득 차면 해제를 막는다', async () => {
    const s = await fillBag(fresh(), 100);
    assert.equal(unequipSlot(s, data, 'mainHand').reason, EQUIP_REJECT.BAG_FULL);
  });

  test('정렬: 희귀도 높은 순', async () => {
    let s = fresh();
    for (const r of ['common', 'epic', 'rare', 'legendary']) s = (await giveItem(s, data, 'ring_t1', { rarity: r })).state;
    const order = sortItems(data, Object.values(s.items).filter((it) => it.templateId === 'ring_t1'), 'rarity').map((u) => s.items[u].rarity);
    assert.deepEqual(order, ['legendary', 'epic', 'rare', 'common']);
  });
});

describe('잠금 / 분해', () => {
  test('잠긴 장비는 분해할 수 없다', async () => {
    let g = await giveItem(fresh(), data, 'helmet_t1');
    const s = setLock(g.state, g.uid, true).state;
    const r = dismantleItems(s, data, [g.uid]);
    assert.equal(r.ok, false);
    assert.equal(r.reason, EQUIP_REJECT.LOCKED);
    assert.ok(s.items[g.uid]);
  });

  test('장착 중인 장비는 분해할 수 없다', () => {
    const s = fresh();
    assert.equal(dismantleItems(s, data, [s.equipment.mainHand]).reason, EQUIP_REJECT.EQUIPPED);
  });

  test('자동 분해는 잠금·장착 장비를 건너뛴다', async () => {
    let s = fresh();
    const a = await giveItem(s, data, 'helmet_t1'); s = a.state;
    const b = await giveItem(s, data, 'helmet_t1', { locked: true }); s = b.state;
    const c = await giveItem(s, data, 'helmet_t1', { rarity: 'epic' }); s = c.state;
    const r = autoDismantle(s, data, data.rarityIndex.rare);
    assert.ok(r.ok);
    assert.equal(r.count, 1);
    assert.ok(!r.state.items[a.uid]);
    assert.ok(r.state.items[b.uid], '잠금 장비 유지');
    assert.ok(r.state.items[c.uid], '기준보다 높은 희귀도 유지');
    assert.ok(r.state.items[s.equipment.mainHand], '장착 장비 유지');
  });

  test('분해하면 재료를 얻고, 같은 uid 를 두 번 넘겨도 한 번만 분해된다', async () => {
    const g = await giveItem(fresh(), data, 'helmet_t1', { rarity: 'rare', enhance: 10 });
    const r = dismantleItems(g.state, data, [g.uid, g.uid]);
    assert.equal(r.count, 1);
    assert.equal(r.state.materials.essence, 4);
    assert.equal(r.state.materials.enhanceStone, 5);
  });
});
