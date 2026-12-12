import { readFileSync } from 'node:fs';
import { buildGameData } from '../js/core/data.js';
import { seededRng } from '../js/core/random.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));

export function loadRaw() {
  return {
    balance: load('balance.json'),
    items: load('items.json'),
    options: load('options.json'),
    combat: load('combat.json'),
    rates: load('enhance_rates.json'),
    hunt: load('hunt.json'),
  };
}

/** 실제 게임과 같은 GameData */
export const loadData = () => buildGameData(loadRaw());

export { seededRng };

/** 고정 값 순서대로 반환하는 난수 */
export function fixedRng(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

/** localStorage 호환 메모리 저장소 */
export class MemoryStorage {
  constructor() {
    this.map = new Map();
    this.failWrites = false;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

let reqSeq = 0;
/** 테스트용 요청 객체 */
export const req = (type, payload = {}) => ({ type, requestId: `t${++reqSeq}`, payload });

/**
 * 테스트용 장비 지급 (가방에 넣는다). 옵션 없이 만들고 싶으면 options: [] 를 넘긴다.
 * @returns {{state, uid}}
 */
export async function giveItem(state, data, templateId, { rarity = 'common', enhance = 0, options, locked = false, damaged = false, pity } = {}) {
  const { createItem } = await import('../js/core/items.js');
  const uid = `e${state.nextUid}`;
  let item = createItem(data, { templateId, rarityIdx: data.rarityIndex[rarity], uid, now: 1, source: 'test' }, seededRng(state.nextUid));
  item = { ...item, enhance, bestEnhance: enhance, locked, damaged };
  if (options) item.options = options;
  if (pity) item.pity = pity;
  return { uid, state: { ...state, nextUid: state.nextUid + 1, items: { ...state.items, [uid]: item } } };
}
