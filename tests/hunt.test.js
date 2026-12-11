import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  claimHunt,
  getEquippedAttack,
  goldPerSecond,
  HUNT_REJECT,
  isIdleCapped,
  killsPerSecond,
  moveZone,
  pendingGold,
  settleHunt,
  validateHuntConfig,
} from '../js/core/hunt.js';
import { createDefaultState } from '../js/core/state.js';
import { BUSY, GameController } from '../js/game/controller.js';
import { LocalGameService } from '../js/services/gameService.js';
import { SaveStore } from '../js/services/storage.js';
import { fixedRng, loadBalance, loadRates, MemoryStorage } from './helpers.js';

const balance = loadBalance();
const rates = loadRates();
const ctx = { balance };
const hunt = balance.hunt;
const zone = (id) => hunt.zones.find((z) => z.id === id);
const T0 = 1_700_000_000_000;
const MIN = 60_000;
const HOUR = 3_600_000;

/** 장검 +level, 사냥 시작 시각 T0 */
const state = (level = 0, over = {}) => {
  const s = createDefaultState(balance);
  return {
    ...s,
    weapons: { longsword: { level, bestLevel: level } },
    hunt: { ...s.hunt, lastSettleAt: T0 },
    ...over,
  };
};

describe('사냥 데이터', () => {
  test('hunt.json 검증 통과, 사냥터는 권장 공격력 오름차순', () => {
    assert.equal(validateHuntConfig(hunt), true);
    for (let i = 1; i < hunt.zones.length; i++) {
      assert.ok(hunt.zones[i].requiredAttack > hunt.zones[i - 1].requiredAttack);
      const eff = (z) => z.goldPerKill / z.monsterHp;
      assert.ok(eff(hunt.zones[i]) >= eff(hunt.zones[i - 1]), '상위 사냥터일수록 HP 대비 보상이 같거나 높다');
    }
    assert.equal(hunt.zones[0].requiredAttack, 0, '첫 사냥터는 누구나 입장');
  });
});

describe('사냥 계산', () => {
  test('초당 골드 = min(공격력/HP, 1/최소처치시간) × 처치 보상', () => {
    const z = zone('goblin_forest'); // HP 500, 6G, 최소 2초
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
    near(killsPerSecond(100, z, hunt), 0.2);
    near(goldPerSecond(100, z, hunt), 1.2);
    near(killsPerSecond(1e9, z, hunt), 0.5); // 최소 처치 시간 제한
    near(goldPerSecond(1e9, z, hunt), 3);
  });

  test('밸런스 기준: 시작 무기로 사냥 1시간 ≈ +0 강화 10~20회분', () => {
    const perHour = goldPerSecond(100, zone('goblin_forest'), hunt) * 3600;
    const attempts = perHour / 300;
    assert.ok(attempts >= 10 && attempts <= 20, `${attempts}회`);
  });

  test('장착 무기 공격력이 사냥에 쓰인다', () => {
    assert.equal(getEquippedAttack(state(0), balance), 100);
    assert.equal(getEquippedAttack(state(10), balance), Math.floor(100 * 1.12 ** 10));
  });

  test('10분 경과 시 보상 = 1.2G/s × 600s', () => {
    assert.equal(pendingGold(state(0), T0 + 10 * MIN, ctx), 720);
  });

  test('최대 누적 시간(8시간)을 넘으면 더 쌓이지 않는다', () => {
    const s = state(0);
    const cap = 34560; // 1.2G/s × 8시간
    assert.equal(pendingGold(s, T0 + 8 * HOUR, ctx), cap);
    assert.equal(pendingGold(s, T0 + 30 * HOUR, ctx), cap);
    assert.equal(isIdleCapped(s, T0 + 8 * HOUR, hunt), true);
    assert.equal(isIdleCapped(s, T0 + 7 * HOUR, hunt), false);
  });

  test('시계가 뒤로 가거나 시작 전(lastSettleAt=0)이면 보상 0', () => {
    assert.equal(pendingGold(state(0), T0 - HOUR, ctx), 0);
    const notStarted = state(0, { hunt: { zoneId: 'goblin_forest', lastSettleAt: 0, banked: 0 } });
    assert.equal(pendingGold(notStarted, T0, ctx), 0);
  });

  test('정산 후 강화해도 지난 시간에는 이전 공격력이 적용된다', () => {
    const s = settleHunt(state(0), T0 + 10 * MIN, ctx); // 720 정산
    assert.equal(s.hunt.banked, 720);
    const stronger = { ...s, weapons: { longsword: { level: 10, bestLevel: 10 } } };
    const atk = getEquippedAttack(stronger, balance);
    const expected = 720 + Math.floor(goldPerSecond(atk, zone('goblin_forest'), hunt) * 60);
    assert.equal(pendingGold(stronger, T0 + 11 * MIN, ctx), expected);
  });

  test('보상 받기: 골드 증가, banked 초기화, 누적 통계', () => {
    const r = claimHunt(state(0, { gold: 1000 }), T0 + 10 * MIN, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.amount, 720);
    assert.equal(r.state.gold, 1720);
    assert.equal(r.state.hunt.banked, 0);
    assert.equal(r.state.hunt.lastSettleAt, T0 + 10 * MIN);
    assert.equal(r.state.stats.huntGold, 720);
    assert.equal(claimHunt(r.state, T0 + 10 * MIN, ctx).reason, HUNT_REJECT.NOTHING_TO_CLAIM, '바로 다시 받으면 0');
  });

  test('사냥터 이동: 공격력 부족 시 거부, 이동 시 이전 보상 정산', () => {
    assert.equal(moveZone(state(0), 'wolf_canyon', T0, ctx).reason, HUNT_REJECT.LOCKED);
    assert.equal(moveZone(state(0), 'nowhere', T0, ctx).reason, HUNT_REJECT.UNKNOWN_ZONE);
    const strong = state(20); // 공격력 9646 ≥ 800
    const r = moveZone(strong, 'wolf_canyon', T0 + 10 * MIN, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.state.hunt.zoneId, 'wolf_canyon');
    assert.equal(r.state.hunt.banked, pendingGold(strong, T0 + 10 * MIN, ctx));
  });
});

describe('컨트롤러 - 사냥', () => {
  function make({ now, mem = new MemoryStorage(), dev = false } = {}) {
    let t = now ?? T0;
    const clock = { now: () => t, advance: (ms) => (t += ms) };
    const service = new LocalGameService({ balance, rates, rng: fixedRng(0) });
    const c = new GameController({ balance, rates, store: new SaveStore(mem, balance), service, now: clock.now, devEnabled: dev });
    c.init();
    return { c, clock, mem };
  }

  test('첫 실행 시 지금부터 사냥 시작 (과거 보상 없음)', () => {
    const { c } = make();
    assert.equal(c.state.hunt.lastSettleAt, T0);
    assert.equal(c.getHuntView().pending, 0);
  });

  test('앱을 닫았다 열어도(새로고침) 경과 시간만큼 보상이 쌓여 있다', () => {
    const mem = new MemoryStorage();
    make({ mem });
    const { c } = make({ mem, now: T0 + 30 * MIN });
    assert.equal(c.getHuntView().pending, 2160);
  });

  test('보상 받기 연타 시 1회만 지급', async () => {
    const { c, clock } = make();
    clock.advance(10 * MIN);
    const gold = c.state.gold;
    const results = await Promise.all([c.claimHunt(), c.claimHunt(), c.claimHunt()]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => r.reason === BUSY).length, 2);
    assert.equal(c.state.gold, gold + 720);
  });

  test('강화 성공 직전까지의 보상은 이전 공격력으로 정산된다', async () => {
    const { c, clock } = make();
    clock.advance(10 * MIN);
    await c.enhance(); // +0 → +1 (공격력 100 → 112)
    assert.equal(c.state.hunt.banked, 720);
    assert.equal(c.state.hunt.lastSettleAt, T0 + 10 * MIN);
    clock.advance(10 * MIN);
    assert.equal(c.getHuntView().pending, 720 + Math.floor(goldPerSecond(112, zone('goblin_forest'), hunt) * 600));
  });

  test('getHuntView: 사냥터 목록, 잠김 여부, 분당 골드', () => {
    const { c } = make();
    const v = c.getHuntView();
    assert.equal(v.zone.id, 'goblin_forest');
    assert.equal(v.zones.length, hunt.zones.length);
    assert.equal(v.zones[0].unlocked, true);
    assert.equal(v.zones[1].unlocked, false);
    assert.equal(v.zones[0].goldPerMinute, 72);
  });

  test('개발자: 사냥 시간 경과 시뮬레이션', () => {
    const { c } = make({ dev: true });
    c.devPassHuntTime(2);
    assert.equal(c.getHuntView().pending, 8640);
  });
});
