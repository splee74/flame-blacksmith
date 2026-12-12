// 난수 도구 - 순수 함수. rng 는 [0, 1) 을 돌려주는 함수.

/** 재현 가능한 난수 (mulberry32). 시드가 같으면 같은 순서를 낸다. */
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** min~max (양 끝 포함) 정수 */
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** 가중치 배열에서 인덱스 하나 선택. 가중치 합이 0 이면 -1 */
export function pickWeighted(rng, weights) {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return -1;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    const w = Math.max(0, weights[i]);
    if (r < w) return i;
    r -= w;
  }
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
  return -1;
}

/**
 * 이항분포 B(n, p) 표본. n 번 시도 중 성공 횟수.
 * 작은 n 은 직접 시도, 큰 n 은 포아송 또는 정규 근사 (긴 방치 보상 계산을 빠르게).
 */
export function binomial(rng, n, p) {
  n = Math.floor(n);
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (n <= 64) {
    let k = 0;
    for (let i = 0; i < n; i++) if (rng() < p) k++;
    return k;
  }
  const mean = n * p;
  if (mean < 25) {
    // 포아송 근사 (역변환)
    const l = Math.exp(-mean);
    let k = 0;
    let prob = l;
    let cdf = l;
    const u = rng();
    while (u > cdf && k < n) {
      k++;
      prob *= mean / k;
      cdf += prob;
    }
    return k;
  }
  // 정규 근사 (Box-Muller)
  const sd = Math.sqrt(mean * (1 - p));
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.min(n, Math.max(0, Math.round(mean + sd * z)));
}
