import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ACTION, ACTION_REJECT, applyAction } from '../js/core/actions.js';
import { bagUids, dismantleYield } from '../js/core/equipment.js';
import { createDefaultState } from '../js/core/state.js';
import { loadData, seededRng } from './helpers.js';

const data = loadData();
const T0 = 1_700_000_000_000;
const ctx = (now = T0, seed = 1) => ({ rng: seededRng(seed), now });
const started = () => {
  const s = createDefaultState(data);
  return { ...s, gold: 5_000_000, materials: { mat_t1: 500, enhanceStone: 500, conversionStone: 20, refineStone: 20 }, hunt: { ...s.hunt, lastSettleAt: T0 } };
};

describe('중복 요청 방지 (장비·재화 복제 방지)', () => {
  test('같은 requestId 로 제작을 두 번 보내면 한 번만 처리된다', () => {
    const s = started();
    const action = { type: ACTION.CRAFT, requestId: 'craft-1', payload: { templateId: 'ring_t1' } };
    const r1 = applyAction(s, data, action, ctx());
    assert.ok(r1.ok);
    const r2 = applyAction(r1.state, data, action, ctx());
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, ACTION_REJECT.DUPLICATE_REQUEST);
    assert.equal(Object.keys(r1.state.items).length, Object.keys(s.items).length + 1);
  });

  test('같은 requestId 로 사냥 보상을 두 번 받으면 한 번만 지급', () => {
    const s = started();
    const action = { type: ACTION.CLAIM_HUNT, requestId: 'claim-1' };
    const r1 = applyAction(s, data, action, ctx(T0 + 3600_000));
    const r2 = applyAction(r1.state, data, action, ctx(T0 + 7200_000));
    assert.equal(r2.reason, ACTION_REJECT.DUPLICATE_REQUEST);
  });

  test('같은 requestId 로 분해를 반복해도 재료는 한 번만 들어온다', () => {
    let s = started();
    s = applyAction(s, data, { type: ACTION.CRAFT, requestId: 'c', payload: { templateId: 'helmet_t1' } }, ctx()).state;
    const uid = bagUids(s)[0];
    const action = { type: ACTION.DISMANTLE, requestId: 'd', payload: { uids: [uid] } };
    const r1 = applyAction(s, data, action, ctx());
    const r2 = applyAction(r1.state, data, action, ctx());
    assert.equal(r2.ok, false);
    assert.equal(r1.state.materials.essence, (s.materials.essence ?? 0) + dismantleYield(data, s.items[uid]).essence);
  });

  test('requestId 가 없으면 거절', () => {
    assert.equal(applyAction(started(), data, { type: ACTION.CRAFT, payload: {} }, ctx()).reason, ACTION_REJECT.BAD_REQUEST);
  });

  test('기억하는 요청 수는 제한된다 (저장 용량 보호)', () => {
    let s = started();
    for (let i = 0; i < 200; i++) {
      const r = applyAction(s, data, { type: ACTION.LOCK, requestId: `l${i}`, payload: { uid: s.equipment.mainHand, locked: i % 2 === 0 } }, ctx());
      s = r.state;
    }
    assert.equal(s.meta.recentRequests.length, data.balance.recentRequestLimit);
  });
});

describe('무작위 요청 퍼징: 불변 조건', () => {
  test('무작위 요청 3,000개 후에도 재화는 음수가 아니고, 장비는 복제되지 않는다', () => {
    const rng = seededRng(2024);
    let s = started();
    let now = T0;
    const types = Object.values(ACTION);
    for (let i = 0; i < 3000; i++) {
      now += Math.floor(rng() * 600_000);
      const uids = Object.keys(s.items);
      const anyUid = uids[Math.floor(rng() * uids.length)];
      const otherUid = uids[Math.floor(rng() * uids.length)];
      const type = types[Math.floor(rng() * types.length)];
      const payload = {
        uid: anyUid, from: anyUid, to: otherUid, uids: [anyUid, otherUid], protect: rng() < 0.3, useGold: rng() < 0.5,
        optionIndex: 0, slot: data.slotIds[Math.floor(rng() * 10)], locked: rng() < 0.3, maxRarity: Math.floor(rng() * 3) - 1,
        templateId: data.templateOrder[Math.floor(rng() * data.templateOrder.length)],
        zoneId: data.hunt.zones[Math.floor(rng() * 2)].id,
      };
      const r = applyAction(s, data, { type, requestId: `f${i}`, payload }, { rng, now });
      if (!r.ok) continue;
      const before = s;
      s = r.state;
      assert.ok(Number.isSafeInteger(s.gold) && s.gold >= 0, `gold ${s.gold} after ${type}`);
      for (const [k, v] of Object.entries(s.materials)) assert.ok(Number.isSafeInteger(v) && v >= 0, `${k} ${v}`);
      // 장비 수 변화는 제작(+1), 드랍(+n), 분해(-n) 에서만
      const dn = Object.keys(s.items).length - Object.keys(before.items).length;
      if (![ACTION.CRAFT, ACTION.CLAIM_HUNT, ACTION.DISMANTLE, ACTION.AUTO_DISMANTLE].includes(type)) assert.equal(dn, 0, type);
      // 모든 uid 는 고유하며 nextUid 보다 작다
      for (const uid of Object.keys(s.items)) assert.ok(Number(uid.slice(1)) < s.nextUid);
      // 같은 장비가 두 슬롯에 끼지 않는다
      const eq = Object.values(s.equipment).filter(Boolean);
      assert.equal(new Set(eq).size, eq.length);
      for (const u of eq) assert.ok(s.items[u], '장착 장비는 존재');
    }
  });
});
