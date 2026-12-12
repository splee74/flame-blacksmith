#!/usr/bin/env node
// 몬스터 수치 보정 도구: '기준 장비 단계'에서 원하는 처치 시간/받는 피해가 나오도록
// hunt.json 의 몬스터 HP·공격력을 계산해 출력한다 (--write 를 주면 파일에 반영).
//
// 기준(사냥터 k)
//   일반 몬스터: entry 단계 장비로 targetKill 초에 잡고, 체력의 targetHurt 만큼 잃는다
//   보스:        boss 단계 장비로 bossKill 초에 잡고, 체력의 bossHurt 만큼 잃는다

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = (p) => import(pathToFileURL(resolve(ROOT, 'js/core', p)).href);
const { buildGameData } = await core('data.js');
const { createItem } = await core('items.js');
const { createDefaultState } = await core('state.js');
const { computeStats } = await core('stats.js');
const { expectedFight } = await core('combat.js');
const { seededRng } = await core('random.js');

const load = (n) => JSON.parse(readFileSync(resolve(ROOT, 'data', n), 'utf8'));
const raw = { balance: load('balance.json'), items: load('items.json'), options: load('options.json'), combat: load('combat.json'), rates: load('enhance_rates.json'), hunt: load('hunt.json') };
const data = buildGameData(raw);

// [장비 단계, 희귀도, 주무기 강화, 방어구 강화, 장신구 강화]
export const STAGES = [
  { entry: 'starter',                    boss: [1, 'uncommon', 20, 10, 6] }, // 시작 장비(장검 하나)로 사냥 가능해야 함
  { entry: [1, 'uncommon', 20, 10, 6],   boss: [2, 'rare', 35, 15, 10] },
  { entry: [2, 'rare', 35, 15, 10],      boss: [3, 'rare', 50, 20, 13] },
  { entry: [3, 'rare', 50, 20, 13],      boss: [4, 'epic', 65, 24, 16] },
  { entry: [4, 'epic', 65, 24, 16],      boss: [5, 'legendary', 85, 28, 19] },
  { entry: [5, 'legendary', 85, 28, 19], boss: [6, 'transcendent', 100, 30, 20] },
];
const T = { targetKill: 6, targetHurt: 0.35, bossKill: 55, bossHurt: 0.8 };
const KIT = { mainHand: 'sword', offHand: 'shield', helmet: 'helmet', armor: 'armor', gloves: 'gloves', boots: 'boots', ring1: 'ring', ring2: 'ring', necklace: 'necklace', belt: 'belt' };

function refStats(stage) {
  if (stage === 'starter') return computeStats(createDefaultState(data), data);
  const [tier, rarity, mainLv, gearLv, accLv] = stage;
  let s = createDefaultState(data);
  s = { ...s, items: {}, equipment: Object.fromEntries(data.slotIds.map((x) => [x, null])) };
  let n = 1;
  for (const [slot, fam] of Object.entries(KIT)) {
    const lv = slot === 'mainHand' ? mainLv : ['ring1', 'ring2', 'necklace'].includes(slot) ? accLv : gearLv;
    const uid = `e${n++}`;
    // 옵션은 실제처럼 굴린다 (시드 고정)
    const item = { ...createItem(data, { templateId: `${fam}_t${tier}`, rarityIdx: data.rarityIndex[rarity], uid, now: 0 }, seededRng(n * 101 + tier)), enhance: lv };
    s.items[uid] = item;
    s.equipment[slot] = uid;
  }
  return computeStats(s, data);
}

const nice = (v) => {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
};

function fit(monster, stats, kill, hurt) {
  const f = expectedFight(stats, { ...monster, hp: 1 }, data);
  const hp = nice(f.dps * kill);
  // 받는 피해는 공격력에 비례 (흡혈 제외) → 비율로 맞춘다
  const probe = expectedFight(stats, { ...monster, hp }, data);
  const ratio = probe.damageTaken > 0 ? (hurt * stats.maxHp) / probe.damageTaken : 1;
  return { hp, attack: nice(monster.attack * ratio) };
}

const hunt = raw.hunt;
hunt.zones.forEach((z, k) => {
  const st = STAGES[k];
  const m = fit(z.monster, refStats(st.entry), T.targetKill, T.targetHurt);
  const b = fit(z.boss, refStats(st.boss), T.bossKill, T.bossHurt);
  console.log(`${z.id.padEnd(18)} monster hp ${z.monster.hp} → ${m.hp}, atk ${z.monster.attack} → ${m.attack} | boss hp ${z.boss.hp} → ${b.hp}, atk ${z.boss.attack} → ${b.attack}`);
  Object.assign(z.monster, m);
  Object.assign(z.boss, b);
});

if (process.argv.includes('--write')) {
  // 수치만 바꾸고 나머지 형식은 유지하기 위해 기존 텍스트에서 해당 값만 교체
  let text = readFileSync(resolve(ROOT, 'data/hunt.json'), 'utf8');
  for (const z of hunt.zones) {
    for (const [key, m] of [['monster', z.monster], ['boss', z.boss]]) {
      const re = new RegExp(`("id": "${z.id}"[\\s\\S]*?"${key}": \\{[^}]*?"hp": )\\d+(, "attack": )\\d+`);
      text = text.replace(re, `$1${m.hp}$2${m.attack}`);
    }
  }
  writeFileSync(resolve(ROOT, 'data/hunt.json'), text);
  console.log('data/hunt.json 에 반영했습니다.');
}
