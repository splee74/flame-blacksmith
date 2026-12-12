// 모든 '상태를 바꾸는 요청'의 단일 입구 - 순수 함수 (서버 이식 대상).
//
// 서버(Firebase) 연동 시 Cloud Function 은 이 applyAction 을 그대로 호출한다:
//   1) 서버가 보관한 상태를 읽고  2) applyAction(서버상태, data, 요청, {rng: 서버난수, now: 서버시각})
//   3) ok 이면 트랜잭션으로 저장. 클라이언트가 보낸 상태는 믿지 않는다.
//
// 중복 요청 방지: 요청마다 requestId 가 있어야 하며, 최근 처리한 ID 는 state.meta.recentRequests 에
// 남긴다. 같은 ID 가 다시 오면(네트워크 재전송, 연타) 처리하지 않는다 → 장비·재화 복제 불가.

import { claimHunt, challengeBoss, moveZone, settleHunt } from './hunt.js';
import { convertOption, craftItem, refineOption } from './craft.js';
import { attemptEnhance, inheritEnhance, repairItem } from './enhance.js';
import { autoDismantle, dismantleItems, equipItem, recordHistory, setLock, unequipSlot } from './equipment.js';

export const ACTION = Object.freeze({
  ENHANCE: 'enhance',
  REPAIR: 'repair',
  INHERIT: 'inherit',
  CRAFT: 'craft',
  CONVERT: 'convertOption',
  REFINE: 'refineOption',
  EQUIP: 'equip',
  UNEQUIP: 'unequip',
  LOCK: 'lock',
  DISMANTLE: 'dismantle',
  AUTO_DISMANTLE: 'autoDismantle',
  SET_AUTO_DISMANTLE: 'setAutoDismantle',
  CLAIM_HUNT: 'claimHunt',
  MOVE_ZONE: 'moveZone',
  BOSS: 'challengeBoss',
});

export const ACTION_REJECT = Object.freeze({
  DUPLICATE_REQUEST: 'duplicate_request',
  BAD_REQUEST: 'bad_request',
  UNKNOWN_ACTION: 'unknown_action',
});

function remember(state, data, requestId) {
  const list = [...state.meta.recentRequests, requestId];
  const limit = data.balance.recentRequestLimit;
  return { ...state, meta: { ...state.meta, recentRequests: list.length > limit ? list.slice(list.length - limit) : list } };
}

function run(state, data, action, ctx) {
  const p = action.payload ?? {};
  const { rng, now } = ctx;
  switch (action.type) {
    case ACTION.ENHANCE:
      return attemptEnhance(state, data, p.uid, rng, { protect: p.protect, successRateOverride: ctx.successRateOverride, now });
    case ACTION.REPAIR:
      return repairItem(state, data, p.uid, { useGold: p.useGold, now });
    case ACTION.INHERIT:
      return inheritEnhance(state, data, p.from, p.to, { now });
    case ACTION.CRAFT:
      return craftItem(state, data, p.templateId, rng, { now });
    case ACTION.CONVERT:
      return convertOption(state, data, p.uid, p.optionIndex, rng, { now });
    case ACTION.REFINE:
      return refineOption(state, data, p.uid, p.optionIndex, rng, { now });
    case ACTION.EQUIP: {
      const r = equipItem(state, data, p.uid, p.slot ?? null);
      if (r.ok && r.changed) r.state = recordHistory(r.state, data, p.uid, { t: now, e: 'equip', slot: r.slot });
      return r;
    }
    case ACTION.UNEQUIP:
      return unequipSlot(state, data, p.slot);
    case ACTION.LOCK:
      return setLock(state, p.uid, Boolean(p.locked));
    case ACTION.DISMANTLE:
      return dismantleItems(state, data, Array.isArray(p.uids) ? p.uids : []);
    case ACTION.AUTO_DISMANTLE:
      return autoDismantle(state, data, p.maxRarity);
    case ACTION.SET_AUTO_DISMANTLE: {
      const v = Number.isInteger(p.maxRarity) ? Math.min(data.items.rarities.length - 1, Math.max(-1, p.maxRarity)) : -1;
      return { ok: true, state: { ...state, settings: { ...state.settings, autoDismantleBelow: v } } };
    }
    case ACTION.CLAIM_HUNT:
      return claimHunt(state, data, now, rng);
    case ACTION.MOVE_ZONE:
      return moveZone(state, data, p.zoneId, now);
    case ACTION.BOSS:
      return challengeBoss(state, data, p.zoneId, now, rng);
    default:
      return { ok: false, reason: ACTION_REJECT.UNKNOWN_ACTION };
  }
}

/**
 * 요청 하나를 처리한다.
 * @param {{type:string, requestId:string, payload?:object}} action
 * @param {{rng:()=>number, now:number, successRateOverride?:number|null}} ctx
 */
export function applyAction(state, data, action, ctx) {
  if (!action || typeof action.type !== 'string' || typeof action.requestId !== 'string' || action.requestId.length === 0) {
    return { ok: false, reason: ACTION_REJECT.BAD_REQUEST };
  }
  if (state.meta.recentRequests.includes(action.requestId)) {
    return { ok: false, reason: ACTION_REJECT.DUPLICATE_REQUEST };
  }
  // 능력치나 사냥터가 바뀌기 전에 지금까지의 사냥을 정산한다 (같은 시각이면 이미 정산됨)
  const settled = state.hunt.lastSettleAt === ctx.now ? state : settleHunt(state, ctx.now, data);
  const result = run(settled, data, action, ctx);
  if (!result.ok || !result.state) return result;
  return { ...result, state: remember(result.state, data, action.requestId) };
}
