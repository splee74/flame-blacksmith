// 게임 판정 서비스 인터페이스.
// 지금은 LocalGameService(클라이언트 판정)만 존재한다.
// 온라인 랭킹 / 유료 재화가 연결되면 같은 인터페이스를 가진
// RemoteGameService(Firebase Callable Function 호출)로 교체한다.
//
//   interface GameService {
//     enhance(state): Promise<EnhanceResult>          // 강화 판정 + 새 상태
//     craft(state, weaponId): Promise<CraftResult>    // 제작 판정 + 새 상태
//     claimHunt(state, now): Promise<ClaimResult>     // 사냥 보상 수령
//     moveZone(state, zoneId, now): Promise<Result>   // 사냥터 이동
//   }
// (서버 판정 시 now 는 서버 시각을 쓴다)
//
// 서버 판정 시에는 클라이언트가 보낸 state 를 신뢰하지 않고, 서버가 보관한
// 상태로 core/enhance.js · core/inventory.js 의 함수를 실행해야 한다.
// (장착 변경은 재화와 무관하므로 클라이언트에서 처리해도 된다.)

import { attemptEnhance } from '../core/enhance.js';
import { claimHunt, moveZone } from '../core/hunt.js';
import { craftWeapon } from '../core/inventory.js';

export function cryptoRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x100000000; // [0, 1)
}

export class LocalGameService {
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

  async craft(state, weaponId) {
    return craftWeapon(state, weaponId, this.balance);
  }

  async claimHunt(state, now) {
    return claimHunt(state, now, { balance: this.balance });
  }

  async moveZone(state, zoneId, now) {
    return moveZone(state, zoneId, now, { balance: this.balance });
  }
}
