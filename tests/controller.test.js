import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { getEnhanceCost } from '../js/core/enhance.js';
import { BUSY, GameController } from '../js/game/controller.js';
import { LocalGameService } from '../js/services/gameService.js';
import { SaveStore } from '../js/services/storage.js';
import { fixedRng, loadData, MemoryStorage } from './helpers.js';

const data = loadData();
const T0 = 1_700_000_000_000;

function make({ rng = fixedRng(0), dev = false, mem = new MemoryStorage(), delay = 0, now = () => T0 } = {}) {
  const service = new LocalGameService({ data, rng });
  if (delay > 0) {
    // 서버 판정처럼 응답 지연이 있는 상황
    const orig = service.apply.bind(service);
    service.apply = async (...a) => {
      await new Promise((r) => setTimeout(r, delay));
      return orig(...a);
    };
  }
  const c = new GameController({ data, store: new SaveStore(mem, data), service, devEnabled: dev, now });
  c.init();
  return { c, mem, service };
}

describe('GameController', () => {
  test('첫 실행: 시작 골드, 장검 장착, 즉시 저장', () => {
    const { c, mem } = make();
    assert.equal(c.state.gold, 100000);
    assert.equal(c.state.items[c.state.equipment.mainHand].templateId, 'sword_t1');
    assert.ok(mem.getItem('flameBlacksmith.save'));
  });

  test('연타(동시 요청 20회) 시 1회만 처리되어 중복 차감 없음', async () => {
    const { c } = make({ delay: 20 });
    const uid = c.state.equipment.mainHand;
    const results = await Promise.all(Array.from({ length: 20 }, () => c.enhance(uid)));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => r.reason === BUSY).length, 19);
    assert.equal(c.state.gold, 100000 - getEnhanceCost(data, { templateId: 'sword_t1', enhance: 0, rarity: 'common' }).gold);
    assert.equal(c.state.items[uid].enhance, 1);
  });

  test('강화·제작 후 새로고침해도 유지', async () => {
    const mem = new MemoryStorage();
    const { c } = make({ mem });
    const uid = c.state.equipment.mainHand;
    for (let i = 0; i < 5; i++) await c.enhance(uid);
    const gold = c.state.gold;
    const { c: re } = make({ mem });
    assert.equal(re.state.gold, gold);
    assert.equal(re.state.items[uid].enhance, 5);
  });

  test('대장간 대상은 기본이 주무기, 선택하면 그 장비', () => {
    const { c } = make();
    assert.equal(c.getForge().uid, c.state.equipment.mainHand);
    assert.equal(c.selectForge('nope'), false);
  });

  test('화면 모델이 예외 없이 만들어진다', () => {
    const { c } = make();
    assert.ok(c.getTopBar().smithGrade);
    assert.equal(c.getEquipment().slots.length, 10);
    assert.equal(c.getBag().capacity, 100);
    assert.ok(c.getCraft().length > 0);
    assert.equal(c.getCodex().total, Object.keys(data.templates).length);
    const h = c.getHunt(T0 + 60_000);
    assert.ok(h.zone && h.zones.length === data.hunt.zones.length);
    assert.ok(c.getMaterials().length > 0);
  });

  test('개발자 기능은 devEnabled 가 아니면 예외', () => {
    const { c } = make();
    assert.throws(() => c.devAddGold(1));
  });

  test('개발자 기능 사용 시 devModified 표시', () => {
    const { c } = make({ dev: true });
    c.devAddGold(500);
    assert.equal(c.state.gold, 100500);
    assert.equal(c.state.meta.devModified, true);
  });
});
