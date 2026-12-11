// 서비스 워커 등록 (PWA / 오프라인 / TWA 기반).
// 실패해도 게임은 그대로 동작하므로 오류를 콘솔에 남기지 않는다.

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!secure) return null;
  try {
    return await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch {
    return null;
  }
}
