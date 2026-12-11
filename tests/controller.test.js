import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { getEnhanceCost } from '../js/core/enhance.js';
import { BUSY, GameController } from '../js/game/controller.js';
import { LocalGameService } from '../js/services/gameService.js';
import { SaveStore } from '../js/services/storage.js';
import { fixedRng, loadBalance, loadRates, MemoryStorage, seededRng } from './helpers.js';

const balance = loadBalance();
const rates = loadRates();

function make({ rng = fixedRng(0), dev = false, mem = new MemoryStorage(), delay = 0 } = {}) {
  const service = new LocalGameService({ balance, rates, rng });
  if (delay > 0) {
    // 서버 판정처럼 응답 지연이 있는 상황을 흉내 낸다
    const orig = service.enhance.bind(service);
    service.enhance = async (s) => {
      await new Promise((r) => setTimeout(r, delay));
      return orig(s);
    };
  }
  const store = new SaveStore(mem, balance);
  const c = new GameController({ balance, rates, store, service, devEnabled: dev });
  c.init();
  return { c, mem, service };
}

describe('GameController', () => {
  test('첫 실행 시 시작 골드 100,000 지급 및 즉시 저장', () => {
    const { c, mem } = make();
    assert.equal(c.state.gold, 100000);
    assert.ok(mem.getItem('flameBlacksmith.save'));
  });

  test('연타(동시 요청 20회) 시 1회만 처리되어 중복 차감/중복 강화 없음', async () => {
    const { c } = make({ delay: 20 });
    const results = await Promise.all(Array.from({ length: 20 }, () => c.enhance()));
    const ok = results.filter((r) => r.ok);
    const busy = results.filter((r) => r.reason === BUSY);
    assert.equal(ok.length, 1);
    assert.equal(busy.length, 19);
    assert.equal(c.state.gold, 100000 - getEnhanceCost(0, balance));
    assert.equal(c.state.weapons.longsword.level, 1);
    assert.equal(c.state.stats.attempts, 1);
  });

  test('순차 강화는 매번 정확히 차감되고 저장된다 (새로고침 후 유지)', async () => {
    const mem = new MemoryStorage();
    const { c } = make({ mem });
    let expectedGold = 100000;
    for (let i = 0; i < 5; i++) {
      expectedGold -= getEnhanceCost(i, balance);
      await c.enhance();
    }
    assert.equal(c.state.gold, expectedGold);
    assert.equal(c.state.weapons.longsword.level, 5);

    const { c: reloaded } = make({ mem });
    assert.equal(reloaded.state.gold, expectedGold);
    assert.equal(reloaded.state.weapons.longsword.level, 5);
  });

  test('무작위 강화 수천 회: 골드 ≥ 0, 단계 0~100, 공격력 연동', async () => {
    const { c } = make({ rng: seededRng(2024), dev: true });
    c.devAddGold(1e12);
    for (let i = 0; i < 3000; i++) {
      const before = c.state.gold;
      const r = await c.enhance();
      if (!r.ok) break;
      assert.equal(c.state.gold, before - r.cost);
      assert.ok(c.state.gold >= 0);
      const v = c.getView();
      assert.ok(v.level >= 0 && v.level <= 100);
      assert.equal(v.attack, Math.floor(100 * 1.12 ** v.level));
    }
  });

  test('개발자 기능은 devEnabled=false 일 때 예외', () => {
    const { c } = make({ dev: false });
    assert.throws(() => c.devAddGold(1000));
    assert.throws(() => c.devSetLevel(50));
    assert.throws(() => c.devSetSuccessRate(1));
    assert.throws(() => c.devResetSave());
    assert.equal(c.state.gold, 100000);
  });

  test('개발자 기능: 골드 추가 / 단계 변경 / 성공률 / 초기화', async () => {
    const { c, service } = make({ dev: true, rng: fixedRng(0.99) });
    c.devAddGold(5000);
    assert.equal(c.state.gold, 105000);
    assert.equal(c.state.meta.devModified, true);

    c.devSetLevel(150);
    assert.equal(c.state.weapons.longsword.level, 100, '최대 단계로 제한');
    c.devSetLevel(-5);
    assert.equal(c.state.weapons.longsword.level, 0);

    c.devSetSuccessRate(0);
    assert.equal(service.successRateOverride, 0);
    const r = await c.enhance();
    assert.equal(r.outcome, 'fail');
    assert.equal(c.getView().rateOverridden, true);

    c.devResetSave();
    assert.equal(c.state.gold, 100000);
    assert.equal(c.state.weapons.longsword.level, 0);
    assert.equal(c.state.meta.devModified, false);
    assert.equal(service.successRateOverride, null);
  });

  test('+100 에서 enhance 는 거부되고 골드 변화 없음', async () => {
    const { c } = make({ dev: true });
    c.devSetLevel(100);
    const gold = c.state.gold;
    const r = await c.enhance();
    assert.equal(r.ok, false);
    assert.equal(c.state.gold, gold);
    assert.equal(c.getView().isMax, true);
  });
});

test('개발자 기능: 대장장이 레벨 변경 (1~최대 레벨로 제한)', () => {
  const { c } = make({ dev: true });
  c.devSetSmithLevel(12);
  assert.equal(c.state.smith.level, 12);
  c.devSetSmithLevel(500);
  assert.equal(c.state.smith.level, balance.smith.maxLevel);
  c.devSetSmithLevel(0);
  assert.equal(c.state.smith.level, 1);
});
