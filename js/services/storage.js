// localStorage 저장소 (프로토타입 전용).
// - 버전 정보 + 체크섬을 함께 저장하여 손상 여부를 판별한다.
// - 직전 정상 저장본을 백업 슬롯에 보관하고, 본 저장이 손상되면 백업으로 복구한다.
// - 체크섬은 '손상 감지'용이지 위변조 방지용이 아니다. 랭킹/유료 재화가 붙는 시점에는
//   서버(Firebase) 저장 + 서버 측 판정으로 전환해야 한다.

import { SAVE_VERSION, sanitizeState } from '../core/state.js';

export const STORAGE_KEYS = Object.freeze({
  main: 'flameBlacksmith.save',
  backup: 'flameBlacksmith.save.backup',
  corrupt: 'flameBlacksmith.save.corrupt',
});

/** FNV-1a 32bit 해시 (손상 감지용) */
export function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// 버전별 마이그레이션: key = 원본 버전, 함수는 key+1 버전 형식의 데이터를 반환.
const MIGRATIONS = {
  // 0: (data) => ({ ...data, newField: 0 }),
};

function migrate(data, fromVersion) {
  let v = fromVersion;
  let d = data;
  while (v < SAVE_VERSION) {
    const fn = MIGRATIONS[v];
    if (!fn) throw new Error(`no migration from v${v}`);
    d = fn(d);
    v += 1;
  }
  return d;
}

export function encodeSave(state, now = Date.now()) {
  const json = JSON.stringify(state);
  return JSON.stringify({ v: SAVE_VERSION, savedAt: now, checksum: checksum(json), data: state });
}

/** 저장 문자열을 해석. 실패 시 null. */
export function decodeSave(raw, balance) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  let env;
  try {
    env = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!env || typeof env !== 'object' || !Number.isInteger(env.v) || env.data === undefined) return null;
  if (checksum(JSON.stringify(env.data)) !== env.checksum) return null;
  let data = env.data;
  const notes = [];
  if (env.v < SAVE_VERSION) {
    try {
      data = migrate(data, env.v);
      notes.push(`migrated v${env.v}→v${SAVE_VERSION}`);
    } catch {
      return null;
    }
  } else if (env.v > SAVE_VERSION) {
    notes.push(`newer save version v${env.v}`);
  }
  const { state, repaired } = sanitizeState(data, balance);
  return { state, repaired, notes, savedAt: env.savedAt };
}

export class SaveStore {
  /** @param {Storage|null} backend localStorage 호환 객체 */
  constructor(backend, balance) {
    this.backend = backend;
    this.balance = balance;
  }

  _get(key) {
    try {
      return this.backend ? this.backend.getItem(key) : null;
    } catch {
      return null;
    }
  }

  _set(key, value) {
    this.backend.setItem(key, value);
  }

  /**
   * @returns {{state:object|null, source:'main'|'backup'|'none', repaired:string[], notes:string[], corrupted:boolean}}
   */
  load() {
    const mainRaw = this._get(STORAGE_KEYS.main);
    const main = decodeSave(mainRaw, this.balance);
    if (main) return { ...main, source: 'main', corrupted: false };

    const corrupted = mainRaw !== null;
    if (corrupted) {
      try {
        this._set(STORAGE_KEYS.corrupt, mainRaw); // 분석용 보관
      } catch {
        /* 무시 */
      }
    }
    const backup = decodeSave(this._get(STORAGE_KEYS.backup), this.balance);
    if (backup) return { ...backup, source: 'backup', corrupted };

    return { state: null, source: 'none', repaired: [], notes: [], corrupted };
  }

  /** @returns {boolean} 저장 성공 여부 */
  save(state) {
    if (!this.backend) return false;
    try {
      const prev = this._get(STORAGE_KEYS.main);
      if (prev && decodeSave(prev, this.balance)) this._set(STORAGE_KEYS.backup, prev);
      this._set(STORAGE_KEYS.main, encodeSave(state));
      return true;
    } catch {
      return false;
    }
  }

  clear() {
    if (!this.backend) return;
    for (const key of Object.values(STORAGE_KEYS)) {
      try {
        this.backend.removeItem(key);
      } catch {
        /* 무시 */
      }
    }
  }
}

/** 브라우저 localStorage 를 안전하게 얻는다 (사생활 보호 모드 등에서 실패 가능). */
export function getBrowserStorage() {
  try {
    const s = globalThis.localStorage;
    const probe = '__fb_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
