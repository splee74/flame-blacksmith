import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createDefaultState, SAVE_VERSION, sanitizeState } from '../js/core/state.js';
import { checksum, decodeSave, encodeSave, SaveStore, STORAGE_KEYS } from '../js/services/storage.js';
import { giveItem, loadData, MemoryStorage } from './helpers.js';

const data = loadData();
const fresh = () => createDefaultState(data);

/** 예전 버전 형식의 저장 문자열 */
function legacySave(v, payload) {
  return JSON.stringify({ v, savedAt: 1, checksum: checksum(JSON.stringify(payload)), data: payload });
}

describe('저장 / 불러오기', () => {
  test('저장 후 다시 불러오면 동일한 상태 (새로고침 시나리오)', async () => {
    const mem = new MemoryStorage();
    let s = { ...fresh(), gold: 4242, materials: { enhanceStone: 5 } };
    s = (await giveItem(s, data, 'ring_t3', { rarity: 'legendary', enhance: 7, pity: { 9: 2 } })).state;
    s = sanitizeState(s, data).state; // 도감 기록 반영 (게임에서는 획득 시 기록됨)
    new SaveStore(mem, data).save(s);
    const loaded = new SaveStore(mem, data).load();
    assert.equal(loaded.source, 'main');
    assert.deepEqual(loaded.repaired, []);
    assert.deepEqual(loaded.state, s);
  });

  test('저장 데이터에 버전 정보가 포함된다 (v4)', () => {
    const env = JSON.parse(encodeSave(fresh()));
    assert.equal(env.v, SAVE_VERSION);
    assert.equal(SAVE_VERSION, 4);
  });

  test('저장 데이터가 없으면 source=none', () => {
    const loaded = new SaveStore(new MemoryStorage(), data).load();
    assert.equal(loaded.source, 'none');
    assert.equal(loaded.state, null);
  });

  test('본 저장이 손상되면 백업으로 복구', () => {
    const mem = new MemoryStorage();
    const store = new SaveStore(mem, data);
    store.save({ ...fresh(), gold: 111 });
    store.save({ ...fresh(), gold: 222 });
    mem.setItem(STORAGE_KEYS.main, mem.getItem(STORAGE_KEYS.main).slice(0, 30));
    const loaded = store.load();
    assert.equal(loaded.source, 'backup');
    assert.equal(loaded.corrupted, true);
    assert.equal(loaded.state.gold, 111);
    assert.ok(mem.getItem(STORAGE_KEYS.corrupt));
  });

  test('값을 직접 수정해 체크섬이 맞지 않으면 손상으로 판정', () => {
    const raw = encodeSave({ ...fresh(), gold: 10 });
    assert.equal(decodeSave(raw.replace('"gold":10', '"gold":999999999'), data), null);
  });

  test('본/백업 모두 손상되면 source=none, corrupted=true', () => {
    const mem = new MemoryStorage();
    mem.setItem(STORAGE_KEYS.main, '{not json');
    mem.setItem(STORAGE_KEYS.backup, 'garbage');
    const loaded = new SaveStore(mem, data).load();
    assert.equal(loaded.source, 'none');
    assert.equal(loaded.corrupted, true);
  });

  test('저장 실패 시 false, localStorage 없음(null)에서도 동작', () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    assert.equal(new SaveStore(mem, data).save(fresh()), false);
    assert.equal(new SaveStore(null, data).load().source, 'none');
  });
});

describe('저장 데이터 이전 (마이그레이션)', () => {
  test('v3 (무기 6종 + 사냥) → v4 장비: 강화 단계, 최고 기록, 골드, 장착, 사냥 보상 유지', () => {
    const v3 = {
      gold: 54321, gems: 0, smith: { level: 9, exp: 30 },
      weapons: { longsword: { level: 37, bestLevel: 41 }, battleaxe: { level: 12, bestLevel: 12 } },
      equipped: 'battleaxe',
      hunt: { zoneId: 'orc_fortress', lastSettleAt: 1000, banked: 777 },
      stats: { attempts: 500, successes: 300, failures: 200, downgrades: 20, highestLevel: 41, huntGold: 9999 },
      meta: { devModified: false },
    };
    const loaded = decodeSave(legacySave(3, v3), data);
    assert.ok(loaded);
    assert.ok(loaded.notes.includes('migrated v3→v4'));
    const s = loaded.state;
    assert.equal(s.gold, 54321);
    const items = Object.values(s.items);
    assert.equal(items.length, 2);
    const sword = items.find((i) => i.templateId === 'sword_t1');
    const axe = items.find((i) => i.templateId === 'axe_t2');
    assert.equal(sword.enhance, 37);
    assert.equal(sword.bestEnhance, 41);
    assert.equal(axe.enhance, 12);
    assert.equal(s.equipment.mainHand, axe.uid, '장착 무기 유지');
    assert.equal(s.hunt.zoneId, 'orc_fortress', '사냥터 유지 (이전 보스는 처치로 기록)');
    assert.deepEqual(s.hunt.bossCleared, ['goblin_forest', 'wolf_canyon']);
    assert.equal(s.hunt.banked, 777);
    assert.equal(s.stats.highestLevel, 41);
    assert.ok(s.nextUid > 2, 'uid 가 다시 쓰이지 않음');
  });

  test('v1 (무기 하나) → v4 까지 연속 이전', () => {
    const v1 = { gold: 500, gems: 0, smith: { level: 3, exp: 0 }, weapon: { id: 'longsword', level: 18 }, stats: { highestLevel: 18 }, meta: {} };
    const s = decodeSave(legacySave(1, v1), data).state;
    const sword = s.items[s.equipment.mainHand];
    assert.equal(sword.templateId, 'sword_t1');
    assert.equal(sword.enhance, 18);
    assert.equal(s.hunt.zoneId, data.hunt.startingZoneId);
  });

  test('이전 후 다시 저장·불러오기 해도 그대로', () => {
    const mem = new MemoryStorage();
    mem.setItem(STORAGE_KEYS.main, legacySave(2, { gold: 1, gems: 0, smith: { level: 1, exp: 0 }, weapons: { spear: { level: 5, bestLevel: 5 } }, equipped: 'spear', stats: {}, meta: {} }));
    const store = new SaveStore(mem, data);
    const first = store.load().state;
    store.save(first);
    assert.deepEqual(store.load().state, first);
  });
});

describe('비정상 데이터 보정', () => {
  test('범위를 벗어난 값은 허용 범위로 보정', () => {
    const { state, repaired } = sanitizeState({ gold: -500, gems: 'abc', smith: { level: 0, exp: -3 }, stats: { attempts: 1.7 } }, data);
    assert.equal(state.gold, 0);
    assert.equal(state.gems, 0);
    assert.equal(state.smith.level, 1);
    assert.equal(state.stats.attempts, 1);
    for (const f of ['gold', 'gems', 'smith.level', 'stats.attempts']) assert.ok(repaired.includes(f), f);
  });

  test('없는 템플릿 장비는 제거, 강화 단계는 분류 상한으로', async () => {
    let s = (await giveItem(fresh(), data, 'ring_t1', { enhance: 5 })).state;
    const uid = Object.keys(s.items).at(-1);
    s.items[uid].enhance = 99; // 장신구 상한 20
    s.items.e500 = { uid: 'e500', templateId: 'nope' };
    const r = sanitizeState(s, data);
    assert.equal(r.state.items[uid].enhance, 20);
    assert.ok(!r.state.items.e500);
  });

  test('같은 장비를 두 슬롯에 낀 저장은 한 슬롯만 남긴다 (중복 장착 방지)', async () => {
    let s = (await giveItem(fresh(), data, 'ring_t1')).state;
    const uid = Object.keys(s.items).at(-1);
    s = { ...s, equipment: { ...s.equipment, ring1: uid, ring2: uid } };
    const r = sanitizeState(s, data);
    assert.equal(r.state.equipment.ring1, uid);
    assert.equal(r.state.equipment.ring2, null);
    assert.ok(r.repaired.includes('equipment.ring2'));
  });

  test('양손 무기 + 보조장비 조합의 저장은 보조장비를 빼서 고친다', async () => {
    let s = fresh();
    const gs = await giveItem(s, data, 'greatsword_t1');
    const sh = await giveItem(gs.state, data, 'shield_t1');
    s = { ...sh.state, equipment: { ...sh.state.equipment, mainHand: gs.uid, offHand: sh.uid } };
    const r = sanitizeState(s, data);
    assert.equal(r.state.equipment.offHand, null);
  });

  test('nextUid 가 기존 장비 번호보다 작으면 올린다 (uid 중복 발급 방지)', () => {
    const s = { ...fresh(), nextUid: 1 };
    const r = sanitizeState(s, data);
    assert.ok(r.state.nextUid > 1);
  });

  test('같은 옵션이 두 번 붙은 장비는 하나만 남긴다', async () => {
    const o = { id: 'attack', stat: 'attack', tier: 5, value: 5 };
    const g = await giveItem(fresh(), data, 'ring_t1', { rarity: 'epic', options: [o, o, o] });
    const r = sanitizeState(g.state, data);
    assert.equal(r.state.items[g.uid].options.length, 1);
  });

  test('객체가 아니면 기본 상태', () => {
    for (const raw of [null, 42, 'x', []]) assert.deepEqual(sanitizeState(raw, data).state, fresh());
  });
});
