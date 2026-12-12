// 서비스 워커: 오프라인 실행 + 업데이트 즉시 반영.
//
// 전략: 네트워크 우선 (network-first, HTTP 캐시 재검증).
//  - 온라인이면 항상 서버에서 최신 파일을 확인하므로 배포 후 옛 화면이 남지 않는다.
//  - 오프라인이거나 응답이 너무 늦으면 캐시본으로 실행한다.
//
// 배포 시: 파일을 추가/삭제하면 PRECACHE 목록을 고친다 (tests/pwa.test.js 가 누락을 검사).
//          VERSION 은 js/config/env.js 의 GAME_VERSION 과 같아야 한다 (테스트가 검사).

const VERSION = '0.4.2';
const CACHE_PREFIX = 'flame-blacksmith-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'css/effects.css',
  'css/collection.css',
  'css/hunt.css',
  'css/gear.css',
  'data/balance.json',
  'data/items.json',
  'data/options.json',
  'data/combat.json',
  'data/enhance_rates.json',
  'data/hunt.json',
  'js/main.js',
  'js/config/env.js',
  'js/config/assets.js',
  'js/core/actions.js',
  'js/core/combat.js',
  'js/core/craft.js',
  'js/core/data.js',
  'js/core/enhance.js',
  'js/core/equipment.js',
  'js/core/hunt.js',
  'js/core/items.js',
  'js/core/random.js',
  'js/core/state.js',
  'js/core/stats.js',
  'js/game/controller.js',
  'js/game/views.js',
  'js/services/dataLoader.js',
  'js/services/gameService.js',
  'js/services/pwa.js',
  'js/services/storage.js',
  'js/ui/art.js',
  'js/ui/bagView.js',
  'js/ui/effects.js',
  'js/ui/equipView.js',
  'js/ui/forgeView.js',
  'js/ui/format.js',
  'js/ui/huntView.js',
  'js/ui/itemSheet.js',
  'js/ui/shell.js',
  'js/ui/widgets.js',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function fromCache(request) {
  return caches.match(request, { ignoreSearch: true }).then((hit) => {
    if (hit) return hit;
    if (request.mode === 'navigate') return caches.match('index.html');
    return undefined;
  });
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  // navigate 요청은 RequestInit 으로 재구성할 수 없으므로 URL 로 다시 요청한다.
  const network = fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
    if (res.ok && res.type === 'basic') cache.put(request.url.split('?')[0], res.clone());
    return res;
  });

  const cached = await fromCache(request);
  if (!cached) {
    // 캐시가 없으면 네트워크 결과를 그대로 기다린다.
    return network;
  }
  // 캐시가 있으면 네트워크가 늦거나 실패할 때 캐시본 사용.
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  return Promise.race([network.catch(() => cached), timeout]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    networkFirst(request).catch(() => fromCache(request).then((r) => r ?? Response.error())),
  );
});
