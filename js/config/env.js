// 빌드 / 실행 환경 설정.
//
// 정식 출시 시 BUILD_MODE 를 'production' 으로 바꾼다.
// production 에서는 어떤 URL 파라미터로도 개발자 기능이 켜지지 않으며,
// 개발자 패널 모듈(js/dev/devPanel.js) 자체를 불러오지 않는다.
// (출시 빌드에서는 js/dev 폴더를 배포 대상에서 제외해도 된다.)

export const BUILD_MODE = 'production'; // 'development' | 'production'

export const GAME_VERSION = '0.2.0';

/**
 * 개발자 모드 활성 여부.
 * development 빌드라도 localhost 접속이거나 URL 에 ?dev=1 이 있을 때만 켠다.
 */
export function isDevMode(loc = globalThis.location, mode = BUILD_MODE) {
  if (mode === 'production') return false;
  if (!loc) return false;
  const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(loc.hostname);
  const flag = new URLSearchParams(loc.search).get('dev') === '1';
  return local || flag;
}
