import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { attemptEnhance, getEnhanceCost } from '../js/core/enhance.js';
import { CRAFT_REJECT, craftWeapon, equipWeapon, getWeaponStatus, WEAPON_STATUS } from '../js/core/inventory.js';
import { createDefaultState, SAVE_VERSION } from '../js/core/state.js';
import { BUSY, GameController } from '../js/game/controller.js';
import { validateBalance } from '../js/services/dataLoader.js';
import { LocalGameService } from '../js/services/gameService.js';
import { checksum, SaveStore, STORAGE_KEYS } from '../js/services/storage.js';
import { fixedRng, loadBalance, loadRates, MemoryStorage } from './helpers.js';

const balance = loadBalance();
const rates = loadRates();
const base = (over = {}) => ({ ...createDefaultState(balance), ...over });

describe('무기 데이터', () => {
  test('모든 무기에 필수 값이 있고 시작 무기는 무료 / Lv.1', () => {
    assert.equal(validateBalance(balance), true);
    for (const [id, w] of Object.entries(balance.weapons)) {
      assert.ok(w.name && w.baseAttack > 0, id);
      assert.ok(Number.isSafeInteger(w.craftCost) && w.craftCost >= 0, id);
      assert.ok(Number.isInteger(w.unlockSmithLevel) && w.unlockSmithLevel >= 1, id);
      assert.ok(w.enhanceCostMultiplier > 0, id);
    }
    const start = balance.weapons[balance.startingWeaponId];
    assert.equal(start.craftCost, 0);
    assert.equal(start.unlockSmithLevel, 1);
    assert.ok(Object.keys(balance.weapons).length >= 6);
  });

  test('상위 무기일수록 공격력 상승폭이 강화 비용 배율보다 크다 (제작할 이유가 있음)', () => {
    const list = Object.values(balance.weapons);
    for (let i = 1; i < list.length; i++) {
      const atkRatio = list[i].baseAttack / list[0].baseAttack;
      assert.ok(atkRatio > list[i].enhanceCostMultiplier, list[i].name);
      assert.ok(list[i].baseAttack > list[i - 1].baseAttack, '공격력 오름차순');
    }
  });
});

describe('제작', () => {
  test('조건 충족 시 골드 차감, +0 으로 획득, 자동 장착', () => {
    const s = base({ gold: 50000, smith: { level: 3, exp: 0 } });
    const r = craftWeapon(s, 'battleaxe', balance);
    assert.equal(r.ok, true);
    assert.equal(r.state.gold, 50000 - balance.weapons.battleaxe.craftCost);
    assert.deepEqual(r.state.weapons.battleaxe, { level: 0, bestLevel: 0 });
    assert.equal(r.state.equipped, 'battleaxe');
    assert.ok(r.state.weapons.longsword, '기존 무기 유지');
    assert.equal(s.weapons.battleaxe, undefined, '원본 불변');
  });

  test('대장장이 레벨 부족 → LOCKED', () => {
    const r = craftWeapon(base({ gold: 1e9 }), 'battleaxe', balance);
    assert.equal(r.reason, CRAFT_REJECT.LOCKED);
    assert.equal(r.requiredLevel, 3);
  });

  test('골드 1 부족 → 거부, 정확히 같으면 0 골드로 제작', () => {
    const cost = balance.weapons.battleaxe.craftCost;
    const smith = { level: 3, exp: 0 };
    assert.equal(craftWeapon(base({ gold: cost - 1, smith }), 'battleaxe', balance).reason, CRAFT_REJECT.NOT_ENOUGH_GOLD);
    assert.equal(craftWeapon(base({ gold: cost, smith }), 'battleaxe', balance).state.gold, 0);
  });

  test('이미 보유 / 없는 무기 → 거부', () => {
    assert.equal(craftWeapon(base(), 'longsword', balance).reason, CRAFT_REJECT.ALREADY_OWNED);
    assert.equal(craftWeapon(base(), 'laser', balance).reason, CRAFT_REJECT.UNKNOWN_WEAPON);
  });

  test('상태 판정: 보유 / 제작 가능 / 잠김', () => {
    const s = base({ smith: { level: 5, exp: 0 } });
    assert.equal(getWeaponStatus(s, 'longsword', balance), WEAPON_STATUS.OWNED);
    assert.equal(getWeaponStatus(s, 'spear', balance), WEAPON_STATUS.CRAFTABLE);
    assert.equal(getWeaponStatus(s, 'greatsword', balance), WEAPON_STATUS.LOCKED);
  });
});

describe('장착과 강화 대상', () => {
  const two = () =>
    base({
      gold: 1e9,
      weapons: { longsword: { level: 12, bestLevel: 15 }, battleaxe: { level: 3, bestLevel: 3 } },
      equipped: 'battleaxe',
    });

  test('강화는 장착한 무기에만 적용되고 무기별 비용 배율이 적용된다', () => {
    const s = two();
    const r = attemptEnhance(s, { balance, rates }, fixedRng(0));
    assert.equal(r.weaponId, 'battleaxe');
    assert.equal(r.state.weapons.battleaxe.level, 4);
    assert.equal(r.state.weapons.longsword.level, 12, '다른 무기는 그대로');
    assert.equal(r.cost, getEnhanceCost(3, balance, balance.weapons.battleaxe));
    assert.equal(r.cost, Math.floor(300 * 1.25 * 1.09 ** 3));
  });

  test('최고 기록(bestLevel)은 하락해도 유지된다', () => {
    const s = { ...two(), equipped: 'longsword', weapons: { ...two().weapons, longsword: { level: 25, bestLevel: 25 } } };
    const r = attemptEnhance(s, { balance, rates }, fixedRng(0.9999, 0));
    assert.equal(r.outcome, 'downgrade');
    assert.equal(r.state.weapons.longsword.level, 24);
    assert.equal(r.state.weapons.longsword.bestLevel, 25);
  });

  test('보유하지 않은 무기는 장착 불가, 보유 무기는 장착 변경', () => {
    assert.equal(equipWeapon(two(), 'spear').ok, false);
    const r = equipWeapon(two(), 'longsword');
    assert.equal(r.changed, true);
    assert.equal(r.state.equipped, 'longsword');
  });

  test('장착 무기가 보유 목록에 없으면 강화 거부', () => {
    const r = attemptEnhance({ ...two(), equipped: 'spear' }, { balance, rates }, fixedRng(0));
    assert.equal(r.ok, false);
  });
});

describe('저장 v1 → 최신 마이그레이션', () => {
  const v1Envelope = (data) => {
    const json = JSON.stringify(data);
    return JSON.stringify({ v: 1, savedAt: 1, checksum: checksum(json), data });
  };

  test('v1 저장(장검 +37)이 최신 형식으로 변환되어 진행 상황이 유지된다', () => {
    assert.equal(SAVE_VERSION, 3);
    const mem = new MemoryStorage();
    const v1 = {
      gold: 12345,
      gems: 0,
      smith: { level: 4, exp: 20 },
      weapon: { id: 'longsword', level: 37 },
      stats: { attempts: 80, successes: 50, failures: 30, downgrades: 4, highestLevel: 39 },
      meta: { devModified: false },
    };
    mem.setItem(STORAGE_KEYS.main, v1Envelope(v1));
    const loaded = new SaveStore(mem, balance).load();
    assert.equal(loaded.source, 'main');
    assert.deepEqual(loaded.notes, ['migrated v1→v3']);
    assert.equal(loaded.state.gold, 12345);
    assert.equal(loaded.state.smith.level, 4);
    assert.deepEqual(loaded.state.weapons, { longsword: { level: 37, bestLevel: 39 } });
    assert.equal(loaded.state.equipped, 'longsword');
    assert.equal(loaded.state.stats.attempts, 80);
    assert.deepEqual(loaded.state.hunt, { zoneId: 'goblin_forest', lastSettleAt: 0, banked: 0 });
  });

  test('마이그레이션 후 컨트롤러가 즉시 최신 형식으로 다시 저장한다', () => {
    const mem = new MemoryStorage();
    mem.setItem(
      STORAGE_KEYS.main,
      v1Envelope({ ...createDefaultState(balance), weapons: undefined, equipped: undefined, weapon: { id: 'longsword', level: 5 } }),
    );
    const service = new LocalGameService({ balance, rates });
    const c = new GameController({ balance, rates, store: new SaveStore(mem, balance), service });
    c.init();
    const env = JSON.parse(mem.getItem(STORAGE_KEYS.main));
    assert.equal(env.v, SAVE_VERSION);
    assert.equal(env.data.weapons.longsword.level, 5);
  });
});

describe('컨트롤러 - 제작 / 장착', () => {
  const make = (state) => {
    const mem = new MemoryStorage();
    const service = new LocalGameService({ balance, rates, rng: fixedRng(0) });
    const c = new GameController({ balance, rates, store: new SaveStore(mem, balance), service, devEnabled: true });
    c.init();
    if (state) c.state = state;
    return { c, mem };
  };

  test('제작 연타 시 1회만 처리, 골드 1회 차감', async () => {
    const { c } = make(base({ gold: 100000, smith: { level: 3, exp: 0 } }));
    const results = await Promise.all([c.craft('battleaxe'), c.craft('battleaxe'), c.craft('battleaxe')]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => r.reason === BUSY).length, 2);
    assert.equal(c.state.gold, 100000 - balance.weapons.battleaxe.craftCost);
  });

  test('강화 진행 중에는 장착 변경이 거부된다', async () => {
    const { c } = make(base({ gold: 1e6, smith: { level: 3, exp: 0 } }));
    await c.craft('battleaxe');
    const pending = c.enhance();
    assert.equal(c.equip('longsword').reason, BUSY);
    await pending;
    assert.equal(c.equip('longsword').ok, true);
    assert.equal(c.getView().weaponId, 'longsword');
  });

  test('getCollection: 전체 무기 목록과 상태', () => {
    const { c } = make(base({ gold: 30000, smith: { level: 3, exp: 0 } }));
    const list = c.getCollection();
    assert.equal(list.length, Object.keys(balance.weapons).length);
    const axe = list.find((w) => w.id === 'battleaxe');
    assert.equal(axe.status, WEAPON_STATUS.CRAFTABLE);
    assert.equal(axe.canAfford, true);
    assert.equal(list.find((w) => w.id === 'longsword').equipped, true);
    assert.equal(list.find((w) => w.id === 'dragonfang').status, WEAPON_STATUS.LOCKED);
  });

  test('제작한 무기는 새로고침 후에도 유지', async () => {
    const { c, mem } = make(base({ gold: 100000, smith: { level: 3, exp: 0 } }));
    await c.craft('battleaxe');
    const c2 = new GameController({
      balance,
      rates,
      store: new SaveStore(mem, balance),
      service: new LocalGameService({ balance, rates }),
    });
    c2.init();
    assert.ok(c2.state.weapons.battleaxe);
    assert.equal(c2.state.equipped, 'battleaxe');
  });
});
