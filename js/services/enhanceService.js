// 강화 판정 서비스 인터페이스.
// 지금은 LocalEnhanceService(클라이언트 판정)만 존재한다.
// 온라인 랭킹 / 유료 재화가 연결되면 같은 인터페이스를 가진
// RemoteEnhanceService(Firebase Callable Function 호출)로 교체한다.
//
//   interface EnhanceService {
//     enhance(state): Promise<EnhanceResult>   // 판정 + 새 상태 반환
//   }
//
// 서버 판정 시에는 클라이언트가 보낸 state 를 신뢰하지 않고, 서버가 보관한
// 상태로 core/enhance.js 의 attemptEnhance 를 실행해야 한다.

import { attemptEnhance } from '../core/enhance.js';

export function cryptoRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x100000000; // [0, 1)
}

export class LocalEnhanceService {
  constructor({ balance, rates, rng = cryptoRandom }) {
    this.balance = balance;
    this.rates = rates;
    this.rng = rng;
    /** 개발자 모드 전용: null 이면 확률표 사용 */
    this.successRateOverride = null;
  }

  async enhance(state) {
    return attemptEnhance(
      state,
      { balance: this.balance, rates: this.rates, successRateOverride: this.successRateOverride },
      this.rng,
    );
  }
}
