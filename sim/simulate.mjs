#!/usr/bin/env node
// 밸런스 시뮬레이터: 가상 유저 N명이 D일 동안 게임을 하는 과정을 실제 게임 규칙(js/core)으로 굴린다.
//
// 사용법
//   node sim/simulate.mjs                       # 10,000명, 365일, 시드 1
//   node sim/simulate.mjs --users 2000 --seed 7 --days 7,30,90 --workers 8
//   node sim/simulate.mjs --out sim/results/run.json
//
// 같은 시드면 같은 결과가 나온다 (유저 i 의 난수 = seededRng(seed, i), 워커 수와 무관).
// 유저 행동(접속 빈도, 강화 우선순위 등)은 아래 '가상 유저 행동'에 정의된 단순한 규칙이며,
// 실제 유저 행동과 다를 수 있다.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = (p) => import(pathToFileURL(resolve(ROOT, 'js/core', p)).href);

function parseArgs(argv) {
  const a = { users: 10000, seed: 1, days: [7, 30, 60, 90, 180, 365], workers: Math.max(1, Math.min(16, cpus().length - 1)), out: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--users') (a.users = Number(v), i++);
    else if (k === '--seed') (a.seed = Number(v), i++);
    else if (k === '--days') (a.days = v.split(',').map(Number).sort((x, y) => x - y), i++);
    else if (k === '--workers') (a.workers = Number(v), i++);
    else if (k === '--out') (a.out = v, i++);
  }
  return a;
}

function loadRaw() {
  const load = (n) => JSON.parse(readFileSync(resolve(ROOT, 'data', n), 'utf8'));
  return {
    balance: load('balance.json'),
    items: load('items.json'),
    options: load('options.json'),
    combat: load('combat.json'),
    rates: load('enhance_rates.json'),
    hunt: load('hunt.json'),
  };
}

// ───────────────────────── 워커: 유저 시뮬레이션 ─────────────────────────

async function runWorker({ from, to, seed, days }) {
  const { buildGameData } = await core('data.js');
  const { createDefaultState } = await core('state.js');
  const { applyAction, ACTION } = await core('actions.js');
  const { seededRng } = await core('random.js');
  const { computeStats, powerScore } = await core('stats.js');
  const { expectedFight, estimateWinRate } = await core('combat.js');
  const { zoneFight, isZoneUnlocked, zoneIndex } = await core('hunt.js');
  const { enhanceCategory, getTemplate } = await core('items.js');
  const { getEnhanceCost, attemptEnhance } = await core('enhance.js');
  const { craftCheck } = await core('craft.js');
  const { bagUids, slotsForItem } = await core('equipment.js');

  const data = buildGameData(loadRaw());
  const HOUR = 3600_000;
  const DAY = 24 * HOUR;
  const T0 = Date.UTC(2026, 0, 1);
  const maxDay = days[days.length - 1];
  const finalZone = data.hunt.zones.at(-1);

  // 가상 유저 행동 ─────────────────────────────────────────────
  // 유형: 접속 횟수/일 (깨어 있는 16시간에 고르게), 강화에 쓰는 골드 비율, 보호석 사용 여부
  const PROFILES = [
    { name: '라이트', weight: 35, sessions: [1, 2], spend: 0.9 },
    { name: '일반', weight: 45, sessions: [3, 4], spend: 0.95 },
    { name: '헤비', weight: 20, sessions: [6, 8], spend: 1.0 },
  ];

  function pickProfile(rng) {
    const total = PROFILES.reduce((s, p) => s + p.weight, 0);
    let r = rng() * total;
    for (const p of PROFILES) {
      if (r < p.weight) return p;
      r -= p.weight;
    }
    return PROFILES[0];
  }

  function simulateUser(i) {
    const rng = seededRng((seed * 1_000_003 + i * 7919) >>> 0);
    const profile = pickProfile(rng);
    const sessions = profile.sessions[0] + Math.floor(rng() * (profile.sessions[1] - profile.sessions[0] + 1));
    let state = createDefaultState(data);
    state = { ...state, hunt: { ...state.hunt, lastSettleAt: T0 }, settings: { autoDismantleBelow: 1 } };
    let req = 0;
    const craftedTemplates = new Set(); // 같은 템플릿을 반복 제작하지 않는다
    const counters = { goldEarned: 0, bossGold: 0, materialsEarned: 0, attempts: 0, crafts: 0, drops: 0, bossAttempts: 0, finalBossDay: null, inherits: 0 };
    const act = (type, payload, now) => {
      const r = applyAction(state, data, { type, requestId: `${i}-${req++}`, payload }, { rng, now });
      if (r.ok && r.state) state = r.state;
      return r;
    };
    const snaps = {};

    // 장착 장비 평가: 전투력 점수 (근사)
    const power = (s) => powerScore(computeStats(s, data));

    function bestEquip(now) {
      // 가방의 각 장비를 그 슬롯에 꼈을 때 전투력이 오르면 장착 (필요하면 강화 계승 먼저)
      for (const uid of bagUids(state)) {
        const item = state.items[uid];
        if (!item) continue;
        for (const slot of slotsForItem(data, item)) {
          const cur = state.equipment[slot];
          const base = power(state);
          const curItem = cur ? state.items[cur] : null;
          const inheritLv = curItem && curItem.enhance > 0 ? Math.floor(curItem.enhance * data.items.inherit.ratio) : 0;
          const lv = Math.max(item.enhance, inheritLv);
          const trial = { ...state, items: { ...state.items, [uid]: { ...item, enhance: lv } }, equipment: { ...state.equipment, [slot]: uid } };
          if (slot === 'mainHand' || slot === 'offHand') {
            // 양손/활 규칙은 실제 장착 판정에 맡기고 대략 비교
          }
          if (power(trial) > base * 1.01) {
            if (inheritLv > item.enhance && getTemplate(data, curItem).type === getTemplate(data, item).type) {
              const r = act(ACTION.INHERIT, { from: cur, to: uid }, now);
              if (r.ok) counters.inherits++;
            }
            act(ACTION.EQUIP, { uid, slot }, now);
            break;
          }
        }
      }
      // 장착하지 않은 장비는 분해 (가방 정리)
      const left = bagUids(state).filter((u) => !state.items[u].locked);
      if (left.length > 0) act(ACTION.DISMANTLE, { uids: left }, now);
    }

    function craftUpgrades(now) {
      // 장착 장비보다 높은 단계를 만들 수 있으면 슬롯마다 하나씩 제작 (주무기 우선)
      const order = ['mainHand', 'armor', 'helmet', 'offHand', 'gloves', 'boots', 'belt', 'ring1', 'ring2', 'necklace'];
      for (const slot of order) {
        const cur = state.equipment[slot] ? state.items[state.equipment[slot]] : null;
        const curTier = cur ? getTemplate(data, cur).tier : 0;
        const accepts = data.slotById[slot].accepts;
        const candidates = data.templateOrder.filter((id) => {
          const t = data.templates[id];
          if (t.type !== accepts || t.tier <= curTier || craftedTemplates.has(id)) return false;
          if (slot === 'mainHand' && cur && t.family !== getTemplate(data, cur).family && t.family !== 'sword') return false;
          if (slot === 'offHand') {
            const main = state.equipment.mainHand ? getTemplate(data, state.items[state.equipment.mainHand]) : null;
            const wt = main ? data.items.weaponTypes[main.weaponType] : null;
            if (wt && !wt.offHandAllowed.includes(t.offHandKind)) return false;
            if (t.offHandKind !== 'shield' && t.offHandKind !== 'quiver') return false;
          }
          return true;
        });
        for (const id of candidates.reverse()) {
          const c = craftCheck(state, data, id);
          if (!c.ok) continue;
          if (c.cost.gold > state.gold * 0.6) continue; // 강화 골드를 너무 깎지 않게
          if (act(ACTION.CRAFT, { templateId: id }, now).ok) {
            counters.crafts++;
            craftedTemplates.add(id);
          }
          break;
        }
      }
    }

    function enhanceLoop(now) {
      const budgetFloor = state.gold * (1 - profile.spend);
      const done = new Set();
      for (let guard = 0; guard < 4000; guard++) {
        // 강화 대상: (강화 단계 / 최대 단계)가 가장 낮은 장착 장비, 주무기는 가중치 2배
        let best = null;
        let bestScore = Infinity;
        for (const slot of data.slotIds) {
          const uid = state.equipment[slot];
          if (!uid || done.has(uid)) continue;
          const it = state.items[uid];
          const cat = enhanceCategory(data, it);
          if (it.enhance >= cat.maxLevel) continue;
          const score = (it.enhance / cat.maxLevel) * (slot === 'mainHand' ? 0.5 : 1);
          if (score < bestScore) (bestScore = score), (best = uid);
        }
        if (!best) break;
        const it = state.items[best];
        if (it.damaged) {
          const r = (state.materials.restoreStone ?? 0) > 0 ? act(ACTION.REPAIR, { uid: best }, now) : act(ACTION.REPAIR, { uid: best, useGold: true }, now);
          if (!r.ok) done.add(best);
          continue;
        }
        const cost = getEnhanceCost(data, it);
        if (state.gold - cost.gold < budgetFloor || (state.materials.enhanceStone ?? 0) < cost.stones) {
          done.add(best);
          continue;
        }
        const protect = (state.materials.protectStone ?? 0) > 0 && it.enhance >= 30;
        // 속도를 위해 요청 처리(applyAction)를 거치지 않고 같은 강화 규칙 함수를 직접 호출한다
        // (세션 시작 시 사냥 정산이 끝났으므로 결과는 동일)
        const r = attemptEnhance(state, data, best, rng, { protect, now });
        if (!r.ok) done.add(best);
        else {
          state = r.state;
          counters.attempts++;
        }
      }
    }

    function pickZone(now) {
      const st = computeStats(state, data);
      let bestId = state.hunt.zoneId;
      let bestGps = -1;
      for (const z of data.hunt.zones) {
        if (!isZoneUnlocked(state, data, z.id)) continue;
        const f = zoneFight(state, data, z, st);
        // 드랍 가치도 있으므로 골드/초가 비슷하면 높은 단계 선호
        const value = f.goldPerSecond * (1 + 0.05 * z.tier);
        if (f.win && value > bestGps) (bestGps = value), (bestId = z.id);
      }
      if (bestId !== state.hunt.zoneId) act(ACTION.MOVE_ZONE, { zoneId: bestId }, now);
    }

    function tryBoss(now, day) {
      for (const z of data.hunt.zones) {
        if (!isZoneUnlocked(state, data, z.id) || state.hunt.bossCleared.includes(z.id)) continue;
        const st = computeStats(state, data);
        if (!expectedFight(st, z.boss, data).win) continue; // 기댓값으로 질 것 같으면 도전하지 않음
        counters.bossAttempts++;
        const r = act(ACTION.BOSS, { zoneId: z.id }, now);
        if (r.ok && r.win) {
          counters.bossGold += r.reward.gold;
          if (z.id === finalZone.id && counters.finalBossDay === null) counters.finalBossDay = day;
        }
        return;
      }
    }

    const snapshot = (day, now) => {
      const st = computeStats(state, data);
      const zi = zoneIndex(data, state.hunt.zoneId);
      const nextBoss = data.hunt.zones.find((z) => !state.hunt.bossCleared.includes(z.id) && isZoneUnlocked(state, data, z.id));
      const eq = {};
      for (const slot of data.slotIds) {
        const u = state.equipment[slot];
        eq[slot] = u ? state.items[u].enhance : null;
      }
      const tiers = data.slotIds.map((s) => (state.equipment[s] ? getTemplate(data, state.items[state.equipment[s]]).tier : 0));
      return {
        day,
        profile: profile.name,
        sessions,
        goldEarned: state.stats.huntGold + counters.bossGold,
        gold: state.gold,
        materialsEarned: counters.materialsEarned,
        attempts: state.stats.attempts,
        enhance: eq,
        mainHand: eq.mainHand ?? 0,
        avgTier: tiers.reduce((a, b) => a + b, 0) / tiers.length,
        zone: zi + 1,
        bossesCleared: state.hunt.bossCleared.length,
        drops: state.stats.drops,
        crafts: state.stats.crafted,
        kills: state.stats.kills,
        power: powerScore(st),
        idleWin: zoneFight(state, data, data.hunt.zones[zi], st).win ? 1 : 0,
        bossWinRate: nextBoss ? estimateWinRate(st, nextBoss.boss, data, rng, 20) : 1,
        finalBossDay: counters.finalBossDay,
        smithLevel: state.smith.level,
      };
    };

    for (let day = 1; day <= maxDay; day++) {
      const dayStart = T0 + (day - 1) * DAY;
      for (let k = 0; k < sessions; k++) {
        // 08:00 ~ 24:00 사이에 고르게, ±30분 흔들기
        const now = dayStart + 8 * HOUR + Math.floor(((k + 0.5) / sessions) * 16 * HOUR + (rng() - 0.5) * HOUR);
        const before = state.materials;
        const r = act(ACTION.CLAIM_HUNT, {}, now);
        if (r.ok) {
          counters.materialsEarned += Object.values(r.materials).reduce((a, b) => a + b, 0);
          counters.drops += r.items.length + r.autoDismantled + r.overflow;
        }
        void before;
        bestEquip(now);
        tryBoss(now, day);
        pickZone(now);
        craftUpgrades(now);
        bestEquip(now);
        enhanceLoop(now);
        pickZone(now);
      }
      if (days.includes(day)) snaps[day] = snapshot(day, dayStart + DAY - 1);
    }
    return snaps;
  }

  const out = [];
  for (let i = from; i < to; i++) out.push(simulateUser(i));
  return out;
}

// ───────────────────────── 집계 ─────────────────────────

function quantile(sorted, q) {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function summarize(values) {
  const v = values.filter((x) => x !== null && x !== undefined && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return { n: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return { n: v.length, mean, p10: quantile(v, 0.1), p25: quantile(v, 0.25), median: quantile(v, 0.5), p75: quantile(v, 0.75), p90: quantile(v, 0.9), min: v[0], max: v[v.length - 1] };
}

function aggregate(users, days, slotIds) {
  const report = {};
  for (const day of days) {
    const snaps = users.map((u) => u[day]);
    const metric = (f) => summarize(snaps.map(f));
    const enhanceBySlot = {};
    for (const slot of slotIds) enhanceBySlot[slot] = metric((s) => s.enhance[slot]);
    const finalDays = snaps.map((s) => s.finalBossDay).filter((d) => d !== null);
    report[day] = {
      goldEarned: metric((s) => s.goldEarned),
      materialsEarned: metric((s) => s.materialsEarned),
      attempts: metric((s) => s.attempts),
      mainHandEnhance: metric((s) => s.mainHand),
      enhanceBySlot,
      avgTier: metric((s) => s.avgTier),
      zone: metric((s) => s.zone),
      bossesCleared: metric((s) => s.bossesCleared),
      drops: metric((s) => s.drops),
      crafts: metric((s) => s.crafts),
      power: metric((s) => s.power),
      idleWinShare: snaps.reduce((a, s) => a + s.idleWin, 0) / snaps.length,
      nextBossWinRate: metric((s) => s.bossWinRate),
      finalBossClearedShare: finalDays.length / snaps.length,
      finalBossDay: summarize(finalDays),
      byProfile: Object.fromEntries(
        [...new Set(snaps.map((s) => s.profile))].map((p) => {
          const g = snaps.filter((s) => s.profile === p);
          return [p, { users: g.length, mainHand: summarize(g.map((s) => s.mainHand)).median, zone: summarize(g.map((s) => s.zone)).median, goldEarned: summarize(g.map((s) => s.goldEarned)).median, finalBossShare: g.filter((s) => s.finalBossDay !== null).length / g.length }];
        }),
      ),
    };
  }
  return report;
}

const fmt = (n) => {
  if (n === null || n === undefined) return '-';
  if (Math.abs(n) >= 1e12) return `${(n / 1e12).toFixed(1)}조`;
  if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(1)}억`;
  if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(1)}만`;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
};

function printReport(report, meta) {
  const lines = [];
  const row = (label, m) => lines.push(`  ${label.padEnd(14)} 평균 ${fmt(m.mean).padStart(8)} | 하위10% ${fmt(m.p10).padStart(8)} | 하위25% ${fmt(m.p25).padStart(8)} | 중앙 ${fmt(m.median).padStart(8)} | 상위25% ${fmt(m.p75).padStart(8)} | 상위10% ${fmt(m.p90).padStart(8)}`);
  lines.push(`불꽃 대장장이 밸런스 시뮬레이션 — 유저 ${meta.users}명, 시드 ${meta.seed}, ${meta.elapsedSec.toFixed(1)}초`);
  for (const [day, r] of Object.entries(report)) {
    lines.push(`\n[${day}일차]`);
    row('누적 골드', r.goldEarned);
    row('누적 재료', r.materialsEarned);
    row('강화 시도', r.attempts);
    row('주무기 강화', r.mainHandEnhance);
    for (const [slot, m] of Object.entries(r.enhanceBySlot)) if (slot !== 'mainHand' && m.n) row(`  ${slot}`, m);
    row('평균 장비 단계', r.avgTier);
    row('사냥터(1~6)', r.zone);
    row('보스 처치 수', r.bossesCleared);
    row('장비 드랍', r.drops);
    row('제작', r.crafts);
    row('전투력', r.power);
    row('다음 보스 승률', r.nextBossWinRate);
    lines.push(`  사냥터 자동전투 승리 유저 비율 ${(r.idleWinShare * 100).toFixed(1)}%`);
    lines.push(`  최종 보스 처치 유저 비율 ${(r.finalBossClearedShare * 100).toFixed(1)}%` + (r.finalBossDay.n ? ` (처치일 중앙 ${fmt(r.finalBossDay.median)}일, 하위10% ${fmt(r.finalBossDay.p10)}일, 상위10% ${fmt(r.finalBossDay.p90)}일)` : ''));
    for (const [p, g] of Object.entries(r.byProfile)) lines.push(`  · ${p} ${g.users}명: 주무기 중앙 +${fmt(g.mainHand)}, 사냥터 중앙 ${fmt(g.zone)}, 골드 중앙 ${fmt(g.goldEarned)}, 최종 보스 ${(g.finalBossShare * 100).toFixed(1)}%`);
  }
  return lines.join('\n');
}

// ───────────────────────── 메인 ─────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const t0 = Date.now();
  const n = Math.min(args.workers, args.users);
  const chunk = Math.ceil(args.users / n);
  const jobs = [];
  for (let w = 0; w < n; w++) {
    const from = w * chunk;
    const to = Math.min(args.users, from + chunk);
    if (from >= to) continue;
    jobs.push(
      new Promise((res, rej) => {
        const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { from, to, seed: args.seed, days: args.days } });
        worker.on('message', res);
        worker.on('error', rej);
      }),
    );
  }
  const users = (await Promise.all(jobs)).flat();
  const { buildGameData } = await core('data.js');
  const data = buildGameData(loadRaw());
  const report = aggregate(users, args.days, data.slotIds);
  const meta = { users: args.users, seed: args.seed, days: args.days, elapsedSec: (Date.now() - t0) / 1000, generatedAt: new Date().toISOString() };
  console.log(printReport(report, meta));
  if (args.out) {
    mkdirSync(dirname(resolve(args.out)), { recursive: true });
    writeFileSync(resolve(args.out), JSON.stringify({ meta, report }, null, 2));
    writeFileSync(resolve(args.out).replace(/\.json$/, '.txt'), printReport(report, meta));
    console.log(`\n저장: ${args.out}`);
  }
}

if (isMainThread) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  runWorker(workerData).then((r) => parentPort.postMessage(r));
}
