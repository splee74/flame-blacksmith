import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { equipItem } from '../js/core/equipment.js';
import {
  challengeBoss, claimHunt, HUNT_REJECT, isIdleCapped, isZoneUnlocked, moveZone, pendingHunt, rollDrops, settleHunt, zoneFight,
} from '../js/core/hunt.js';
import { binomial } from '../js/core/random.js';
import { createDefaultState } from '../js/core/state.js';
import { giveItem, loadData, seededRng } from './helpers.js';

const data = loadData();
const T0 = 1_700_000_000_000;
const H = 3600 * 1000;
const started = () => ({ ...createDefaultState(data), hunt: { ...createDefaultState(data).hunt, lastSettleAt: T0 } });
const zone0 = data.hunt.zones[0];

describe('자동 사냥 (시간 기반)', () => {
  test('보상 = 처치 수 × 처치당 골드, 처치 시간은 전투 결과로 정한다', () => {
    const s = started();
    const f = zoneFight(s, data, zone0);
    assert.ok(f.win);
    const p = pendingHunt(s, T0 + H, data);
    assert.ok(Math.abs(p.kills - 3600 * f.killsPerSecond) < 1e-6);
    assert.equal(p.gold, Math.floor(p.kills * zone0.goldPerKill));
  });

  test('이길 수 없는 사냥터에서는 보상이 쌓이지 않는다', () => {
    const s = { ...started(), hunt: { ...started().hunt, zoneId: data.hunt.zones[5].id } };
    assert.equal(zoneFight(s, data, data.hunt.zones[5]).win, false);
    assert.equal(pendingHunt(s, T0 + H, data).gold, 0);
  });

  test('최대 8시간까지만 쌓인다', () => {
    const s = started();
    assert.equal(pendingHunt(s, T0 + 8 * H, data).gold, pendingHunt(s, T0 + 30 * H, data).gold);
    assert.ok(isIdleCapped(s, T0 + 8 * H, data));
  });

  test('시계가 뒤로 가면 보상 없음', () => {
    assert.equal(pendingHunt(started(), T0 - H, data).gold, 0);
  });

  test('정산 후 장비가 바뀌어도 지난 시간 보상은 그대로', async () => {
    let s = settleHunt(started(), T0 + H, data);
    const banked = s.hunt.banked;
    const g = await giveItem(s, data, 'sword_t3');
    s = equipItem(g.state, data, g.uid, 'mainHand').state;
    assert.equal(pendingHunt(s, T0 + H, data).gold, banked);
  });

  test('받기: 골드 + 처치 수만큼의 드랍, 소수 처치는 남는다', () => {
    const s = started();
    const r = claimHunt(s, data, T0 + 2 * H, seededRng(1));
    assert.ok(r.ok);
    assert.equal(r.state.gold, s.gold + r.gold);
    assert.ok(r.kills > 0);
    assert.ok((r.state.hunt.bankedKills[zone0.id] ?? 0) < 1);
    assert.equal(r.state.hunt.banked, 0);
    assert.equal(r.state.stats.kills, r.kills);
    assert.ok(Object.keys(r.materials).length > 0, '재료 드랍');
  });

  test('받을 것이 없으면 거절', () => {
    assert.equal(claimHunt(started(), data, T0, seededRng(1)).reason, HUNT_REJECT.NOTHING_TO_CLAIM);
  });

  test('같은 시각에 두 번 받으면 두 번째는 거절 (중복 지급 없음)', () => {
    const r1 = claimHunt(started(), data, T0 + H, seededRng(1));
    const r2 = claimHunt(r1.state, data, T0 + H, seededRng(2));
    assert.equal(r2.ok, false);
  });
});

describe('드랍 테이블', () => {
  test('시드가 같으면 같은 드랍', () => {
    const s = started();
    assert.deepEqual(rollDrops(s, data, zone0, 5000, seededRng(4)), rollDrops(s, data, zone0, 5000, seededRng(4)));
  });

  test('드랍 장비는 그 사냥터 단계의 장비', () => {
    const d = rollDrops(started(), data, data.hunt.zones[2], 20000, seededRng(4));
    assert.ok(d.equipment.length > 0);
    for (const e of d.equipment) assert.equal(data.templates[e.templateId].tier, data.hunt.zones[2].drops.equipment.tier);
  });

  test('재료 드랍 기댓값이 설정과 맞다 (표준편차 4배 이내)', () => {
    const kills = 200000;
    const d = rollDrops(started(), data, zone0, kills, seededRng(11));
    for (const m of zone0.drops.materials) {
      const hits = kills * m.chance;
      const expected = hits * (m.min + m.max) / 2;
      const tolerance = 4 * Math.sqrt(hits) * m.max;
      assert.ok(Math.abs((d.materials[m.id] ?? 0) - expected) < tolerance, `${m.id}: ${d.materials[m.id]} vs ${expected}`);
    }
  });

  test('도안은 미보유 도안만, 같은 도안은 한 번만', () => {
    const z = data.hunt.zones[0];
    const d = rollDrops(started(), data, z, 2_000_000, seededRng(3));
    assert.equal(new Set(d.blueprints).size, d.blueprints.length);
    for (const b of d.blueprints) assert.equal(data.templates[b].tier, z.drops.blueprint.tier);
  });

  test('이항분포 표본의 평균이 n·p 에 가깝다', () => {
    const rng = seededRng(8);
    for (const [n, p] of [[30, 0.3], [1000, 0.004], [100000, 0.1]]) {
      let sum = 0;
      for (let i = 0; i < 2000; i++) sum += binomial(rng, n, p);
      assert.ok(Math.abs(sum / 2000 - n * p) / (n * p) < 0.05, `${n},${p}`);
    }
  });

  test('자동 분해 설정 이하 희귀도는 받자마자 재료로 바뀐다', () => {
    const s = { ...started(), settings: { autoDismantleBelow: 7 } };
    const r = claimHunt(s, data, T0 + 8 * H, seededRng(5));
    assert.ok(r.autoDismantled > 0);
    assert.equal(r.items.length, 0);
    assert.equal(Object.keys(r.state.items).length, 1);
  });

  test('사냥터마다 처치 수가 따로 쌓여, 낮은 사냥터 처치로 높은 사냥터 드랍을 받을 수 없다', () => {
    let s = { ...started(), hunt: { ...started().hunt, bossCleared: [zone0.id] } };
    s = moveZone(s, data, data.hunt.zones[1].id, T0 + H).state;
    assert.ok(s.hunt.bankedKills[zone0.id] > 0);
    assert.equal(s.hunt.bankedKills[data.hunt.zones[1].id] ?? 0, 0);
  });
});

describe('사냥터 개방 / 보스', () => {
  test('다음 사냥터는 이전 보스를 잡아야 열린다', () => {
    const s = started();
    assert.ok(isZoneUnlocked(s, data, zone0.id));
    assert.equal(isZoneUnlocked(s, data, data.hunt.zones[1].id), false);
    assert.equal(moveZone(s, data, data.hunt.zones[1].id, T0).reason, HUNT_REJECT.LOCKED);
  });

  test('보스에게 지면 재도전 대기, 이기면 보상과 다음 사냥터 개방 (한 번만)', async () => {
    let s = started();
    const lose = challengeBoss(s, data, zone0.id, T0, seededRng(1));
    assert.ok(lose.ok && !lose.win);
    assert.equal(challengeBoss(lose.state, data, zone0.id, T0 + 1000, seededRng(1)).reason, HUNT_REJECT.RETRY_WAIT);

    // 강한 장비로 이긴다
    const g = await giveItem(s, data, 'sword_t3', { rarity: 'legendary', enhance: 30 });
    s = equipItem(g.state, data, g.uid, 'mainHand').state;
    const win = challengeBoss(s, data, zone0.id, T0, seededRng(1));
    assert.ok(win.win, JSON.stringify(win.battle));
    assert.ok(isZoneUnlocked(win.state, data, data.hunt.zones[1].id));
    assert.equal(win.state.gold, s.gold + zone0.boss.firstClear.gold);
    for (const b of zone0.boss.firstClear.blueprints) assert.ok(win.state.blueprints.includes(b));
    assert.equal(challengeBoss(win.state, data, zone0.id, T0, seededRng(1)).reason, HUNT_REJECT.ALREADY_CLEARED);
  });
});
