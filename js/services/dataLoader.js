// 게임 데이터(JSON) 로드 및 검증.
import { buildGameData } from '../core/data.js';

const FILES = {
  balance: 'balance.json',
  items: 'items.json',
  options: 'options.json',
  combat: 'combat.json',
  rates: 'enhance_rates.json',
  hunt: 'hunt.json',
};

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} 로드 실패 (HTTP ${res.status})`);
  return res.json();
}

/** 모든 데이터 파일을 읽어 검증된 GameData 를 만든다 */
export async function loadGameData(base = './data/') {
  const entries = await Promise.all(Object.entries(FILES).map(async ([k, f]) => [k, await fetchJson(`${base}${f}`)]));
  return buildGameData(Object.fromEntries(entries));
}
