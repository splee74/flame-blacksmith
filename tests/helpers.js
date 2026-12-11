import { readFileSync } from 'node:fs';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));

/** 실제 게임과 같이 hunt.json 을 balance.hunt 로 붙여서 반환 */
export const loadBalance = () => ({ ...load('balance.json'), hunt: load('hunt.json') });
export const loadRates = () => load('enhance_rates.json');

/** 재현 가능한 난수 (mulberry32) */
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
