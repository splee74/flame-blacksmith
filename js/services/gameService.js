// 게임 판정 서비스 인터페이스.
// 지금은 LocalGameService(클라이언트 판정)만 존재한다.
// 서버가 붙으면 같은 인터페이스의 RemoteGameService(Firebase Callable Function 호출)로 교체한다.
//
//   interface GameService {
//     apply(state, action): Promise<Result>   // action = { type, requestId, payload }
//   }
//
// 서버 판정 시에는 클라이언트가 보낸 state 를 믿지 않는다. 서버가 보관한 상태로
// core/actions.js 의 applyAction 을 실행하고(서버 시각, 서버 난수), 결과 상태를 돌려준다.
// requestId 로 중복 요청을 거른다 (재전송·연타로 장비·재화가 복제되지 않음).
//
// ⚠ 현재는 프로토타입: 모든 판정이 기기 안에서 일어나므로 조작을 막지 못한다.
//   서버 검증(강화, 제작, 장비 생성, 분해, 계승, 재화 지급, 오프라인 보상, 랭킹)은 아직 없다.

import { applyAction } from '../core/actions.js';

export function cryptoRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x100000000; // [0, 1)
}

let seq = 0;
/** 요청 ID (기기 안에서 겹치지 않으면 충분. 서버에서는 계정별로 검사) */
export function newRequestId(now = Date.now()) {
  seq = (seq + 1) % 1e6;
  return `${now.toString(36)}-${seq.toString(36)}-${Math.floor(cryptoRandom() * 1e9).toString(36)}`;
}

export class LocalGameService {
  constructor({ data, rng = cryptoRandom }) {
    this.data = data;
    this.rng = rng;
    /** 개발자 모드 전용: null 이면 확률표 사용 */
    this.successRateOverride = null;
    /** 서버가 아님을 화면에 알리기 위한 표시 */
    this.serverValidated = false;
  }

  async apply(state, action, now) {
    return applyAction(state, this.data, action, { rng: this.rng, now, successRateOverride: this.successRateOverride });
  }
}
