// 밸런스 데이터(JSON) 로드 및 검증.
import { validateRateTable } from '../core/enhance.js';
import { validateHuntConfig } from '../core/hunt.js';

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} 로드 실패 (HTTP ${res.status})`);
  return res.json();
}

export function validateBalance(balance) {
  const must = (cond, msg) => {
    if (!cond) throw new Error(`balance.json: ${msg}`);
  };
  must(Number.isInteger(balance.maxEnhanceLevel) && balance.maxEnhanceLevel > 0, 'maxEnhanceLevel 오류');
  must(Number.isSafeInteger(balance.startingGold) && balance.startingGold >= 0, 'startingGold 오류');
  must(balance.weapons?.[balance.startingWeaponId], 'startingWeaponId 에 해당하는 무기가 없음');
  must(balance.enhance?.baseCost > 0, 'enhance.baseCost 오류');
  must(balance.enhance?.costGrowthPerLevel >= 0, 'enhance.costGrowthPerLevel 오류');
  must(balance.enhance?.attackGrowthPerLevel >= 0, 'enhance.attackGrowthPerLevel 오류');
  must(Array.isArray(balance.weaponGrades) && balance.weaponGrades.length > 0, 'weaponGrades 비어 있음');
  must(Array.isArray(balance.smith?.grades) && balance.smith.grades.length > 0, 'smith.grades 비어 있음');
  return true;
}

export async function loadGameData(base = './data/') {
  const [balance, rates, hunt] = await Promise.all([
    fetchJson(`${base}balance.json`),
    fetchJson(`${base}enhance_rates.json`),
    fetchJson(`${base}hunt.json`),
  ]);
  validateBalance(balance);
  validateRateTable(rates, balance.maxEnhanceLevel);
  validateHuntConfig(hunt);
  // 사냥 설정은 별도 파일이지만 코드에서는 balance.hunt 로 접근한다.
  balance.hunt = hunt;
  return { balance, rates };
}
