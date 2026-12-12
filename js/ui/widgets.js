// 여러 화면이 함께 쓰는 작은 UI 조각 (HTML 문자열 생성). 상태를 바꾸지 않는다.

import { ACTION_REJECT } from '../core/actions.js';
import { CRAFT_REJECT } from '../core/craft.js';
import { REJECT_REASON } from '../core/enhance.js';
import { EQUIP_REJECT } from '../core/equipment.js';
import { HUNT_REJECT } from '../core/hunt.js';
import { BUSY } from '../game/controller.js';
import { itemArt } from './art.js';
import { esc, formatCompact, formatNumber } from './format.js';

/** 장비 칸 하나 (희귀도 테두리, +강화 단계, 잠금/손상/장착 표시) */
export function itemTile(v, { extra = '', act = 'item', cls = '' } = {}) {
  if (!v) return '';
  const marks = [
    v.locked ? '<span class="tile-mark lock" title="잠금">🔒</span>' : '',
    v.damaged ? '<span class="tile-mark dmg" title="손상">!</span>' : '',
    v.equippedSlot ? '<span class="tile-mark eq" title="장착 중">E</span>' : '',
  ].join('');
  return `<button type="button" class="tile ${cls}${v.damaged ? ' damaged' : ''}" style="--r:${v.rarity.color}" data-act="${act}" data-uid="${esc(v.uid)}" aria-label="${esc(`${v.rarity.name} ${v.name} +${v.enhance}`)}">
    <span class="tile-art">${itemArt(v.art, v.rarity.color, v.image)}</span>
    ${v.enhance > 0 ? `<span class="tile-lv">+${v.enhance}</span>` : ''}
    <span class="tile-tier">${v.tier}</span>
    ${marks}${extra}
  </button>`;
}

export function rarityChip(r) {
  return `<span class="rarity-chip" style="--r:${r.color}">${esc(r.name)}</span>`;
}

const pct = (v) => `${Math.round(v * 10) / 10}%`;

/** 능력치 판넬 (장비창/사냥터). 상한에 걸린 값은 '최대' 표시 */
export function statsPanel(stats, data, { compact = false } = {}) {
  const capTag = (k) => (stats.capped?.[k] ? '<em class="cap">최대</em>' : '');
  const rows = [
    ['1회 피해', formatNumber(Math.floor(stats.hitDamage)) + (stats.dualWield ? ' <small>(쌍수 평균)</small>' : '')],
    ['초당 공격', `${stats.attacksPerSecond}${capTag('attacksPerSecond')}`],
    ['치명타 확률', `${pct(stats.critChance)}${capTag('critChance')}`],
    ['치명타 배율', `${pct(stats.critDamage)}${capTag('critDamage')}`],
    ['최대 체력', formatNumber(stats.maxHp)],
    ['방어력', formatNumber(stats.defense)],
    ['회피', `${pct(stats.dodge)}${capTag('dodge')}`],
    ['막기', `${pct(stats.block)}${capTag('block')}`],
    ['흡혈', `${pct(stats.lifesteal)}${capTag('lifesteal')}`],
  ];
  if (!compact) {
    for (const [e, def] of Object.entries(data.combat.elements)) {
      if (stats.elemental[e] > 0) rows.push([`${def.name} 피해`, formatNumber(stats.elemental[e])]);
    }
    for (const [e, def] of Object.entries(data.combat.elements)) {
      if (stats.resist[e] > 0) rows.push([`${def.name} 저항`, `${pct(stats.resist[e])}${capTag(def.resStat)}`]);
    }
  }
  return `<dl class="stats-panel">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

const DIFF_LABELS = {
  power: ['전투력', false],
  hitDamage: ['1회 피해', false],
  attacksPerSecond: ['초당 공격', false],
  critChance: ['치명타 확률', true],
  critDamage: ['치명타 배율', true],
  maxHp: ['최대 체력', false],
  defense: ['방어력', false],
  dodge: ['회피', true],
  block: ['막기', true],
  lifesteal: ['흡혈', true],
};

/** 비교 결과 (0 이 아닌 항목만) */
export function diffRows(diff, data) {
  const rows = [];
  for (const [k, v] of Object.entries(diff)) {
    if (!v) continue;
    let label = DIFF_LABELS[k];
    if (!label) {
      const m = k.match(/^(\w+?)(Damage|Res)$/);
      const el = m && data.combat.elements[m[1]];
      if (!el) continue;
      label = [`${el.name} ${m[2] === 'Res' ? '저항' : '피해'}`, m[2] === 'Res'];
    }
    const [name, isPct] = label;
    const val = isPct ? `${Math.round(Math.abs(v) * 10) / 10}%` : k === 'attacksPerSecond' ? Math.abs(v).toFixed(2) : formatCompact(Math.abs(Math.round(v)));
    rows.push(`<li class="${v > 0 ? 'up' : 'down'}"><span>${name}</span><b>${v > 0 ? '▲' : '▼'} ${val}</b></li>`);
  }
  return rows.length ? `<ul class="diff-list">${rows.join('')}</ul>` : '<p class="muted">능력치 변화 없음</p>';
}

const REJECT_TEXT = {
  [BUSY]: '처리 중입니다. 잠시 후 다시 시도해 주세요.',
  [ACTION_REJECT.DUPLICATE_REQUEST]: '이미 처리된 요청입니다.',
  [ACTION_REJECT.BAD_REQUEST]: '잘못된 요청입니다.',
  [REJECT_REASON.NO_ITEM]: '장비를 찾을 수 없습니다.',
  [REJECT_REASON.MAX_LEVEL]: '이미 최대 강화 단계입니다.',
  [REJECT_REASON.NOT_ENOUGH_GOLD]: '골드가 부족합니다.',
  [REJECT_REASON.NOT_ENOUGH_STONES]: '강화석이 부족합니다.',
  [REJECT_REASON.NOT_ENOUGH_PROTECT]: '보호석이 부족합니다.',
  [REJECT_REASON.DAMAGED]: '손상된 장비입니다. 먼저 수리해 주세요.',
  [REJECT_REASON.NOT_DAMAGED]: '손상되지 않은 장비입니다.',
  [REJECT_REASON.SAME_ITEM]: '같은 장비에는 계승할 수 없습니다.',
  [REJECT_REASON.INCOMPATIBLE]: '같은 종류의 장비끼리만 계승할 수 있습니다.',
  [REJECT_REASON.NOTHING_TO_INHERIT]: '계승할 강화 단계가 없습니다.',
  [REJECT_REASON.TARGET_HIGHER]: '받는 장비의 강화 단계가 이미 같거나 높습니다.',
  [REJECT_REASON.LOCKED]: '잠긴 장비입니다.',
  [EQUIP_REJECT.WRONG_SLOT]: '그 칸에 낄 수 없는 장비입니다.',
  [EQUIP_REJECT.ALREADY_EQUIPPED_ELSEWHERE]: '이미 다른 칸에 장착된 장비입니다.',
  [EQUIP_REJECT.OFFHAND_BLOCKED_TWO_HANDED]: '양손 무기를 들고 있어 보조장비를 낄 수 없습니다.',
  [EQUIP_REJECT.OFFHAND_INCOMPATIBLE]: '지금 주무기와 함께 쓸 수 없는 보조장비입니다.',
  [EQUIP_REJECT.OFFHAND_NEEDS_MAINHAND]: '주무기를 먼저 장착해야 합니다.',
  [EQUIP_REJECT.BAG_FULL]: '가방이 가득 차 교체할 수 없습니다. 가방을 비워 주세요.',
  [EQUIP_REJECT.EMPTY_SLOT]: '비어 있는 칸입니다.',
  [EQUIP_REJECT.EQUIPPED]: '장착 중인 장비는 분해할 수 없습니다.',
  [EQUIP_REJECT.NOTHING]: '분해할 장비가 없습니다.',
  [CRAFT_REJECT.NO_BLUEPRINT]: '도안이 없습니다.',
  [CRAFT_REJECT.SMITH_LEVEL]: '대장장이 레벨이 부족합니다.',
  [CRAFT_REJECT.NOT_ENOUGH_MATERIALS]: '재료가 부족합니다.',
  [CRAFT_REJECT.NO_OPTION]: '옵션이 없습니다.',
  [CRAFT_REJECT.NO_ALTERNATIVE]: '바꿀 수 있는 다른 옵션이 없습니다.',
  [CRAFT_REJECT.NOT_IMPLEMENTED]: '아직 준비 중인 기능입니다.',
  [HUNT_REJECT.LOCKED]: '이전 사냥터의 보스를 먼저 처치해야 합니다.',
  [HUNT_REJECT.NOTHING_TO_CLAIM]: '아직 쌓인 보상이 없습니다.',
  [HUNT_REJECT.ALREADY_CLEARED]: '이미 처치한 보스입니다.',
  [HUNT_REJECT.RETRY_WAIT]: '잠시 후 다시 도전할 수 있습니다.',
};

export function rejectText(reason) {
  return REJECT_TEXT[reason] ?? '지금은 할 수 없습니다.';
}
