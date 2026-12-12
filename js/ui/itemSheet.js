// 장비 상세 시트: 옵션, 비교, 장착/해제, 강화, 잠금, 분해, 계승, 수리, 이력.
import { itemArt } from './art.js';
import { esc, formatCompact, formatNumber, formatStat } from './format.js';
import { closeSheet, confirmTap, navigate, openSheet } from './shell.js';
import { diffRows, itemTile, rarityChip, rejectText } from './widgets.js';

/** {정수: 12, ...} → "정수 12 · 철광석 3" */
export function materialsText(data, mats) {
  return Object.entries(mats ?? {})
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${data.items.materials[id]?.name ?? id} ${formatNumber(n)}`)
    .join(' · ');
}

function stoneCount(controller, id) {
  return controller.state.materials[id] ?? 0;
}

function formatTime(t) {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function renderItem(controller, uid) {
  const v = controller.getItem(uid);
  if (!v) return null;
  const data = controller.data;
  const slotName = v.equippedSlot ? data.slotById[v.equippedSlot].name : null;
  const conv = stoneCount(controller, 'conversionStone');
  const refi = stoneCount(controller, 'refineStone');
  const cmp = v.equippedSlot ? null : controller.getCompare(uid);

  const options = v.options.length
    ? v.options
        .map(
          (o, i) => `<li class="opt">
        <span class="opt-tier t${o.tier}">T${o.tier}</span>
        <span class="opt-name">${esc(o.name)}</span>
        <b>${formatStat(o, { sign: true })}</b>
        <span class="opt-btns">
          <button type="button" class="mini-btn" data-act="convert" data-idx="${i}" ${conv > 0 ? '' : 'disabled'} title="변환석: 다른 옵션으로 바꿉니다">변환</button>
          <button type="button" class="mini-btn" data-act="refine" data-idx="${i}" ${refi > 0 ? '' : 'disabled'} title="정련석: 수치를 다시 굴리고 낮은 확률로 등급이 오릅니다">정련</button>
        </span>
      </li>`,
        )
        .join('')
    : '<li class="muted">부가 옵션 없음</li>';

  const unique = v.unique
    ? `<div class="unique-box"><strong>고유 능력 · ${esc(v.unique.name)}</strong>
        <span>${v.unique.stats.map((s) => `${esc(s.name)} ${formatStat(s, { sign: true })}`).join(' · ')}</span></div>`
    : '';

  const repair = v.damaged
    ? `<div class="warn-box">손상된 장비입니다. 능력치가 줄고 강화할 수 없습니다.
        <div class="btn-row">
          <button type="button" class="wcard-btn" data-act="repair" ${stoneCount(controller, 'restoreStone') > 0 ? '' : 'disabled'}>복원석으로 수리<small>보유 ${stoneCount(controller, 'restoreStone')}</small></button>
          <button type="button" class="wcard-btn" data-act="repair-gold">골드로 수리<small>${formatCompact(controller.getRepairCost(uid)?.gold ?? 0)}</small></button>
        </div></div>`
    : '';

  const compare = cmp
    ? `<section class="sheet-sec"><h3>장착 시 변화 <small>(${esc(data.slotById[cmp.slot].name)}${cmp.current ? ` · ${esc(cmp.current.name)} +${cmp.current.enhance} 과 교체` : ''})</small></h3>${diffRows(cmp.diff, data)}</section>`
    : '';

  const canDismantle = !v.equippedSlot && !v.locked;
  return `
    <div class="item-head" style="--r:${v.rarity.color}">
      <div class="item-big">${itemArt(v.art, v.rarity.color, v.image)}</div>
      <div class="item-head-body">
        <div class="item-title">${rarityChip(v.rarity)} <strong>${esc(v.name)}</strong> <span class="lv">+${v.enhance}</span></div>
        <div class="muted">${esc(v.kind)}${v.twoHanded ? ' · 양손' : ''} · ${v.tier}단계 (아이템 레벨 ${v.itemLevel}) · 강화 최대 +${v.maxEnhance}</div>
        <div class="item-main">${esc(v.mainStat.name)} <b>${formatStat(v.mainStat)}</b></div>
        <div class="muted">${v.baseStats.slice(1).map((s) => `${esc(s.name)} ${formatStat(s)}`).join(' · ')}</div>
        <div class="item-flags">${slotName ? `<span class="flag eq">${esc(slotName)} 장착 중</span>` : ''}${v.locked ? '<span class="flag">잠금</span>' : ''}${v.damaged ? '<span class="flag bad">손상</span>' : ''}</div>
      </div>
    </div>
    ${repair}
    <section class="sheet-sec"><h3>부가 옵션 <small>변환석 ${conv} · 정련석 ${refi}</small></h3><ul class="opt-list">${options}</ul>${unique}</section>
    ${compare}
    <div class="btn-grid">
      ${v.equippedSlot ? '<button type="button" class="wcard-btn" data-act="unequip">해제</button>' : '<button type="button" class="wcard-btn" data-act="equip">장착</button>'}
      <button type="button" class="wcard-btn" data-act="enhance" ${v.enhance >= v.maxEnhance ? 'disabled' : ''}>강화</button>
      <button type="button" class="wcard-btn" data-act="lock">${v.locked ? '잠금 해제' : '잠금'}</button>
      <button type="button" class="wcard-btn" data-act="inherit" ${v.enhance > 0 && !v.locked ? '' : 'disabled'}>계승</button>
      <button type="button" class="wcard-btn danger" data-act="dismantle" ${canDismantle ? '' : 'disabled'}>분해</button>
    </div>
    ${canDismantle ? '' : `<p class="muted center">${v.equippedSlot ? '장착 중인 장비는' : '잠긴 장비는'} 분해할 수 없습니다.</p>`}
    <details class="history"><summary>장비 이력 (${v.history.length})</summary>
      <ul>${v.history.map((h) => `<li><span>${formatTime(h.t)}</span>${esc(h.text)}</li>`).join('') || '<li class="muted">기록 없음</li>'}</ul>
    </details>`;
}

export function openItemSheet(ctx, uid) {
  const { controller, toast } = ctx;
  const data = controller.data;
  openSheet({
    title: () => {
      const v = controller.getItem(uid);
      return v ? `${v.name} +${v.enhance}` : '장비';
    },
    render: () => renderItem(controller, uid),
    onClick: async (btn) => {
      const v = controller.getItem(uid);
      if (!v) return;
      const act = btn.dataset.act;
      let r;
      switch (act) {
        case 'equip':
          r = await controller.equip(uid);
          if (r.ok) toast(`${data.slotById[r.slot].name}에 장착했습니다.${r.removed?.length ? ` (${r.removed.length}개는 가방으로)` : ''}`);
          break;
        case 'unequip':
          r = await controller.unequip(v.equippedSlot);
          if (r.ok) toast('장비를 해제해 가방에 넣었습니다.');
          break;
        case 'enhance':
          controller.selectForge(uid);
          navigate('forge');
          return;
        case 'lock':
          r = await controller.setLock(uid, !v.locked);
          if (r.ok) toast(v.locked ? '잠금을 풀었습니다.' : '잠갔습니다. 분해·자동 분해되지 않습니다.');
          break;
        case 'dismantle':
          if (!confirmTap(`dis:${uid}`, btn)) return;
          r = await controller.dismantle([uid]);
          if (r.ok) toast(`분해: ${materialsText(data, r.gained) || '얻은 재료 없음'}`);
          break;
        case 'inherit':
          openInheritSheet(ctx, uid);
          return;
        case 'repair':
        case 'repair-gold':
          r = await controller.repair(uid, act === 'repair-gold');
          if (r.ok) toast('수리했습니다.');
          break;
        case 'convert':
          r = await controller.convertOption(uid, Number(btn.dataset.idx));
          if (r.ok) toast('옵션을 변환했습니다.');
          break;
        case 'refine':
          r = await controller.refineOption(uid, Number(btn.dataset.idx));
          if (r.ok) toast(r.tierUp ? '정련 성공! 옵션 등급이 올랐습니다.' : '옵션 수치를 다시 정련했습니다.');
          break;
        default:
          return;
      }
      if (r && !r.ok) toast(rejectText(r.reason));
    },
  });
}

/** 계승: 이 장비의 강화 단계를 같은 종류의 다른 장비로 옮긴다 */
function openInheritSheet(ctx, srcUid) {
  const { controller, toast } = ctx;
  openSheet({
    title: '강화 계승',
    render: () => {
      const src = controller.getItem(srcUid);
      if (!src) return null;
      const ratio = Math.round(controller.data.items.inherit.ratio * 100);
      const list = controller.getInheritCandidates(srcUid);
      const rows = list
        .map((c) => {
          const p = c.preview;
          const side = p.ok
            ? `<button type="button" class="wcard-btn" data-act="do-inherit" data-uid="${esc(c.uid)}">+${c.enhance} → +${p.level}<small>${formatCompact(p.gold)} 골드</small></button>`
            : `<span class="wcard-tag locked-tag">${esc(rejectText(p.reason))}</span>`;
          return `<article class="wcard">${itemTile(c, { act: 'noop' })}<div class="wcard-body"><div class="wcard-title"><strong>${esc(c.name)}</strong></div><div class="wcard-stats">${esc(c.rarity.name)} · ${c.tier}단계${c.equippedSlot ? ' · 장착 중' : ''}</div></div><div class="wcard-side">${side}</div></article>`;
        })
        .join('');
      return `<p class="list-hint"><b>${esc(src.name)} +${src.enhance}</b> 의 강화 단계 ${ratio}% (소수점 버림)를 같은 종류 장비로 옮깁니다. 보내는 장비는 +0 이 됩니다. 받는 장비가 이미 같거나 높으면 계승할 수 없습니다.</p>
        <div class="weapon-list">${rows || '<p class="list-empty">같은 종류의 다른 장비가 없습니다.</p>'}</div>`;
    },
    onClick: async (btn) => {
      if (btn.dataset.act !== 'do-inherit') return;
      if (!confirmTap(`inh:${srcUid}:${btn.dataset.uid}`, btn)) return;
      const r = await controller.inherit(srcUid, btn.dataset.uid);
      if (r.ok) {
        toast(`계승 완료: +${r.level}`);
        closeSheet();
      } else toast(rejectText(r.reason));
    },
  });
}
