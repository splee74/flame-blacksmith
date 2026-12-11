# 불꽃 대장장이 (Flame Blacksmith) — 1차 프로토타입

모바일 세로형 무기 강화 성장 게임. 순수 HTML / CSS / JavaScript(ES Modules), 프레임워크 없음.

## 실행 방법

ES Modules 와 JSON `fetch` 를 사용하므로 **index.html 을 더블클릭으로 열면 동작하지 않습니다.** 로컬 웹 서버로 실행하세요.

```bash
# 프로젝트 폴더에서
python -m http.server 8080      # 또는: npm run serve / npx serve .
# 브라우저: http://localhost:8080
```

- 모바일 확인: PC 브라우저 개발자도구의 기기 모드, 또는 같은 Wi-Fi 의 휴대폰에서 `http://<PC IP>:8080`
- GitHub Pages: 저장소 루트를 그대로 배포하면 됩니다 (빌드 과정 없음).

### 테스트

```bash
npm test        # = node --test "tests/*.test.js"  (Node 18+ , 외부 패키지 없음)
```

## 파일 구조

```text
index.html                 화면 뼈대
manifest.webmanifest       PWA 매니페스트 (앱 이름, 아이콘, 세로 고정)
sw.js                      서비스 워커 (오프라인 실행, 업데이트 즉시 반영)
assets/icons/              앱 아이콘 (icon.svg 원본 + PNG)
css/
  style.css                레이아웃 · 중세 대장간 테마 · 반응형
  effects.css              강화 연출 (망치, 불티, 불꽃, 연기, 진동, 플래시)
  dev.css                  개발자 패널 (개발 모드에서만 로드)
data/
  balance.json             모든 밸런스 수치 (시작 골드, 공격력/비용 성장률, 등급, 대장장이 경험치)
  enhance_rates.json       강화 확률표 (구간별 성공률, 하락 확률)
js/
  main.js                  진입점
  config/env.js            BUILD_MODE (development / production), 개발자 모드 판정
  config/assets.js         이미지 경로 설정 (null 이면 임시 그래픽)
  core/enhance.js          강화 규칙 — 순수 함수 (서버 이식 대상)
  core/state.js            기본 상태, 비정상 데이터 보정
  game/controller.js       상태 보관, 강화 요청 직렬화(연타 방지), 저장, 개발자 기능
  services/enhanceService.js  강화 판정 서비스 (현재 Local, 추후 Firebase로 교체)
  services/storage.js      localStorage 저장 (버전 · 체크섬 · 백업 슬롯)
  services/dataLoader.js   JSON 로드 및 검증
  services/pwa.js          서비스 워커 등록
  ui/forgeView.js          대장간 화면
  ui/shell.js              상단 바 · 하단 메뉴 · 토스트
  ui/effects.js            연출 제어
  ui/art.js                임시 그래픽(SVG) / 실제 이미지 전환
  ui/format.js             숫자 표시 (1.2만, 3.4억 …)
  dev/devPanel.js          개발자 테스트 패널 (개발 모드에서만 동적 import)
tests/                     Node 내장 테스트 러너용 테스트
```

## 밸런스 수정

| 항목 | 위치 | 현재값 |
| --- | --- | --- |
| 시작 골드 | `balance.json` → `startingGold` | 100,000 |
| 최대 강화 | `maxEnhanceLevel` | 100 |
| 장검 기본 공격력 | `weapons.longsword.baseAttack` | 100 |
| 공격력 성장 | `enhance.attackGrowthPerLevel` | 0.12 (단계당 12%) |
| 강화 비용 | `enhance.baseCost`, `costGrowthPerLevel` | 300, 0.09 |
| 강화 확률 | `enhance_rates.json` → `bands` | 아래 표 |

- 공격력 = `floor(100 × 1.12^단계)` → +100 에서 8,352,226
- 비용 = `floor(300 × 1.09^현재단계)` → +99→+100 시도 비용 1,521,754

확률표의 `level` 은 **현재 단계**(+N → +N+1 시도)입니다. 구간 안에서 `successFrom`→`successTo` 로 선형 보간하며, 특정 단계만 바꾸려면 `"overrides": { "50": 0.2 }` 처럼 적습니다. 게임 시작 시 확률표를 검증하므로 구간 누락/중복이나 0~1 범위를 벗어난 값이 있으면 오류 화면이 뜹니다.

| 현재 단계 | 성공률 | 실패 시 하락 |
| --- | --- | --- |
| +0 ~ +4 | 100% | 없음 |
| +5 ~ +9 | 95% → 75% | 없음 |
| +10 ~ +14 | 70% → 56% | 없음 |
| +15 ~ +20 | 52% → 40% | 없음 |
| +21 ~ +30 | 38% → 25% | 30% 확률로 -1 |
| +31 ~ +50 | 24% → 12% | 40% 확률로 -1 |
| +51 ~ +70 | 11% → 6% | 50% 확률로 -1 |
| +71 ~ +90 | 5.5% → 3% | 60% 확률로 -1 |
| +91 ~ +99 | 2.5% → 1% | 70% 확률로 -1 |

비용은 성공/실패와 관계없이 시도할 때마다 차감됩니다.

## 개발자 모드

현재 저장소는 **production** 으로 설정되어 있습니다. 개발 중에는 `BUILD_MODE = 'development'` 로 바꿔 쓰고, 이 변경은 커밋하지 마세요.

- `js/config/env.js` 의 `BUILD_MODE = 'development'` 이고, **localhost 접속** 또는 **URL 에 `?dev=1`** 일 때 우측 상단 `DEV` 버튼이 나타납니다.
- 기능: 골드 추가, 강화 단계 변경, 성공률 고정(100/50/10/0%), 저장 초기화, 통계 확인.
- 개발자 기능을 쓰면 저장 데이터에 `meta.devModified = true` 가 남습니다 (추후 랭킹 제외용).
- **출시 시 `BUILD_MODE = 'production'`** 으로 바꾸면 `?dev=1` 로도 켜지지 않고, `js/dev/` 모듈 자체를 불러오지 않습니다. 컨트롤러의 dev 메서드도 예외를 던집니다 (이중 차단). 출시 빌드에서는 `js/dev/`, `css/dev.css` 를 배포 대상에서 빼도 됩니다.

## 이미지 교체

`js/config/assets.js` 의 `src` 에 경로를 적으면 해당 이미지가 임시 그래픽 대신 표시됩니다. `null` 이면 요청 자체를 하지 않으므로 이미지가 없어도 404·콘솔 오류가 나지 않습니다. 이미지 안에는 글자를 넣지 않습니다.

## PWA / 배포

- 서비스 워커는 **네트워크 우선** 전략입니다. 온라인이면 항상 서버의 최신 파일을 확인하므로 배포 직후에도 새로고침 한 번이면 새 버전이 보이고, 오프라인이거나 응답이 4초 이상 늦으면 마지막으로 받은 버전으로 실행됩니다.
- 휴대폰 크롬에서 사이트를 열고 메뉴의 **홈 화면에 추가 / 앱 설치**를 누르면 주소창 없는 앱처럼 실행됩니다.

### 배포 체크리스트

1. 버전 올리기: `package.json` 의 `version`, `js/config/env.js` 의 `GAME_VERSION`, `sw.js` 의 `VERSION` (세 값이 다르면 테스트 실패)
2. 게임 파일을 추가/삭제했다면 `sw.js` 의 `PRECACHE` 목록 수정 (빠지면 테스트 실패)
3. `BUILD_MODE` 가 `'production'` 인지 확인
4. `npm test` 통과 후 `git push` → GitHub Pages 가 1분 안팎으로 자동 반영

### 안드로이드 TWA 출시 시 주의

TWA 는 Play 스토어 앱과 사이트를 연결하는 `/.well-known/assetlinks.json` 파일이 **도메인 최상위**에 있어야 합니다. 현재 주소 `splee74.github.io/flame-blacksmith/` 는 하위 경로라 이 저장소만으로는 둘 수 없습니다. 출시 전에 다음 중 하나가 필요합니다.

- 사용자 지정 도메인 연결 (권장, 예: `flameblacksmith.com`)
- 또는 `splee74.github.io` 라는 이름의 저장소를 따로 만들어 그 최상위에 `assetlinks.json` 배치

TWA 앱 생성은 Bubblewrap(`npx @bubblewrap/cli init --manifest <주소>/manifest.webmanifest`) 또는 PWABuilder 를 사용합니다.
