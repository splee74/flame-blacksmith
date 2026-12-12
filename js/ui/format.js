// 숫자 / 퍼센트 표시 형식.

const full = new Intl.NumberFormat('ko-KR');

export function formatNumber(n) {
  return full.format(n);
}

/** 상단 바처럼 좁은 곳용: 1.2만, 3.4억, 5.6조 */
export function formatCompact(n) {
  const units = [
    [1e16, '경'],
    [1e12, '조'],
    [1e8, '억'],
    [1e4, '만'],
  ];
  for (const [v, u] of units) {
    if (n >= v) {
      const x = n / v;
      const digits = x >= 100 ? 0 : 1;
      return `${(Math.floor(x * 10 ** digits) / 10 ** digits).toFixed(digits).replace(/\.0$/, '')}${u}`;
    }
  }
  return full.format(n);
}

/** 0.0123 → "1.23%" */
export function formatPercent(p) {
  const v = p * 100;
  if (v >= 10 || v === 0) return `${Math.round(v * 10) / 10}%`;
  return `${Math.round(v * 100) / 100}%`;
}

/** HTML 에 넣을 문자열 이스케이프 */
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** 능력치 한 줄 표시: 공격력 +120 / 치명타 확률 +3% */
export function formatStat(line, { sign = false } = {}) {
  const v = line.percent ? Math.round(line.value * 10) / 10 : Math.round(line.value);
  const s = line.percent ? `${v}${line.unit || '%'}` : formatNumber(v);
  return sign && line.value > 0 ? `+${s}` : s;
}

export function formatSeconds(sec) {
  if (!Number.isFinite(sec)) return '-';
  if (sec < 10) return `${Math.round(sec * 10) / 10}초`;
  if (sec < 60) return `${Math.round(sec)}초`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m}분 ${s}초` : `${m}분`;
}
