import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createDefaultState, SAVE_VERSION, sanitizeState } from '../js/core/state.js';
import { decodeSave, encodeSave, SaveStore, STORAGE_KEYS } from '../js/services/storage.js';
import { loadBalance, MemoryStorage } from './helpers.js';

const balance = loadBalance();

describe('저장 / 불러오기', () => {
  test('저장 후 다시 불러오면 동일한 상태 (새로고침 시나리오)', () => {
    const mem = new MemoryStorage();
    const s = { ...createDefaultState(balance), gold: 4242, weapon: { id: 'longsword', level: 37 } };
    s.stats = { ...s.stats, highestLevel: 37 };
    new SaveStore(mem, balance).save(s);
    const loaded = new SaveStore(mem, balance).load();
    assert.equal(loaded.source, 'main');
    assert.deepEqual(loaded.state, s);
  });

  test('저장 데이터에 버전 정보가 포함된다', () => {
    const env = JSON.parse(encodeSave(createDefaultState(balance)));
    assert.equal(env.v, SAVE_VERSION);
    assert.ok(typeof env.checksum === 'string');
  });

  test('저장 데이터가 없으면 source=none', () => {
    const loaded = new SaveStore(new MemoryStorage(), balance).load();
    assert.equal(loaded.source, 'none');
    assert.equal(loaded.state, null);
  });

  test('본 저장이 손상되면 백업으로 복구', () => {
    const mem = new MemoryStorage();
    const store = new SaveStore(mem, balance);
    const a = { ...createDefaultState(balance), gold: 111 };
    const b = { ...createDefaultState(balance), gold: 222 };
    store.save(a);
    store.save(b); // a → backup
    mem.setItem(STORAGE_KEYS.main, mem.getItem(STORAGE_KEYS.main).slice(0, 30)); // 잘린 JSON
    const loaded = store.load();
    assert.equal(loaded.source, 'backup');
    assert.equal(loaded.corrupted, true);
    assert.equal(loaded.state.gold, 111);
    assert.ok(mem.getItem(STORAGE_KEYS.corrupt), '손상본은 분석용으로 보관');
  });

  test('값을 직접 수정해 체크섬이 맞지 않으면 손상으로 판정', () => {
    const raw = encodeSave({ ...createDefaultState(balance), gold: 10 });
    const tampered = raw.replace('"gold":10', '"gold":999999999');
    assert.equal(decodeSave(tampered, balance), null);
  });

  test('본/백업 모두 손상되면 source=none, corrupted=true', () => {
    const mem = new MemoryStorage();
    mem.setItem(STORAGE_KEYS.main, '{not json');
    mem.setItem(STORAGE_KEYS.backup, 'garbage');
    const loaded = new SaveStore(mem, balance).load();
    assert.equal(loaded.source, 'none');
    assert.equal(loaded.corrupted, true);
  });

  test('저장 실패(용량 초과 등) 시 false 반환, 예외 없음', () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    assert.equal(new SaveStore(mem, balance).save(createDefaultState(balance)), false);
  });

  test('localStorage 를 쓸 수 없는 환경(null)에서도 동작', () => {
    const store = new SaveStore(null, balance);
    assert.equal(store.save(createDefaultState(balance)), false);
    assert.equal(store.load().source, 'none');
  });
});

describe('비정상 데이터 보정', () => {
  test('범위를 벗어난 값은 허용 범위로 보정', () => {
    const { state, repaired } = sanitizeState(
      {
        gold: -500,
        gems: 'abc',
        smith: { level: 0, exp: -3 },
        weapon: { id: 'unknown', level: 250 },
        stats: { attempts: 1.7, successes: null },
      },
      balance,
    );
    assert.equal(state.gold, 0);
    assert.equal(state.gems, 0);
    assert.equal(state.smith.level, 1);
    assert.equal(state.smith.exp, 0);
    assert.equal(state.weapon.id, 'longsword');
    assert.equal(state.weapon.level, 100);
    assert.equal(state.stats.attempts, 1);
    assert.equal(state.stats.highestLevel, 100);
    for (const f of ['gold', 'gems', 'weapon.id', 'weapon.level', 'stats.attempts']) {
      assert.ok(repaired.includes(f), f);
    }
  });

  test('Infinity / NaN 골드는 기본값으로', () => {
    assert.equal(sanitizeState({ gold: Infinity }, balance).state.gold, balance.startingGold);
    assert.equal(sanitizeState({ gold: NaN }, balance).state.gold, balance.startingGold);
  });

  test('객체가 아니면 기본 상태', () => {
    for (const raw of [null, 42, 'x', []]) {
      assert.deepEqual(sanitizeState(raw, balance).state, createDefaultState(balance));
    }
  });

  test('체크섬은 맞지만 값이 비정상인 저장도 보정되어 로드', () => {
    const mem = new MemoryStorage();
    mem.setItem(STORAGE_KEYS.main, encodeSave({ ...createDefaultState(balance), gold: -10 }));
    const loaded = new SaveStore(mem, balance).load();
    assert.equal(loaded.state.gold, 0);
    assert.deepEqual(loaded.repaired, ['gold']);
  });
});
