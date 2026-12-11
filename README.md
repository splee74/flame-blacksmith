# 불꽃 대장장이 (Flame Blacksmith) — 프로토타입 v0.3.0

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
  collection.css           가방 · 도감 · 무기 제작 시트
  hunt.css                 사냥터
  dev.css                  개발자 패널 (개발 모드에서만 로드)
data/
  balance.json             밸런스 수치 (시작 골드, 공격력/비용 성장률, 등급, 대장장이 경험치, 무기 목록)
  enhance_rates.json       강화 확률표 (구간별 성공률, 하락 확률)
  hunt.json                사냥터 목록 (몬스터 HP, 처치 보상, 필요 공격력, 최대 방치 시간)
js/
  main.js                  진입점
  config/env.js            BUILD_MODE (development / production), 개발자 모드 판정
  config/assets.js         이미지 경로 설정 (null 이면 임시 그래픽)
  core/enhance.js          강화 규칙 ─┐
  core/inventory.js        제작 · 장착 ├ 순수 함수 (서버 이식 대상)
  core/hunt.js             자동 사냥  ─┘
  core/state.js            기본 상태, 저장 버전 마이그레이션, 비정상 데이터 보정
  game/controller.js       상태 보관, 요청 직렬화(연타 방지), 저장, 개발자 기능
  services/gameService.js  강화·제작·사냥 판정 서비스 (현재 Local, 추후 Firebase로 교체)
  services/storage.js      localStorage 저장 (버전 · 체크섬 · 백업 슬롯)
  services/dataLoader.js   JSON 로드 및 검증
  services/pwa.js          서비스 워커 등록
  ui/forgeView.js          대장간 화면
  ui/huntView.js           사냥터 화면
  ui/collectionView.js     가방 · 도감 · 무기 제작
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

- 공격력 = `floor(무기 기본 공격력 × 1.12^단계)` → 장검 +100 에서 8,352,226
- 비용 = `floor(300 × 무기별 배율 × 1.09^현재단계)` → 장검 +99→+100 시도 비용 1,521,754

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

### 무기 (`balance.json` → `weapons`)

무기는 종류당 1개만 가지며, 무기마다 강화 단계가 따로 저장됩니다. 대장간에서는 **장착한 무기**를 강화합니다. 새 무기는 대장간의 **무기 제작** 버튼(또는 도감)에서 골드로 제작하고, 제작 즉시 +0 으로 장착됩니다.

| 무기 | 기본 공격력 | 제작비 | 필요 대장장이 Lv | 강화 비용 배율 |
| --- | --- | --- | --- | --- |
| 장검 | 100 | 시작 무기 | 1 | ×1 |
| 전투 도끼 | 160 | 20,000 | 3 | ×1.25 |
| 기사의 창 | 240 | 60,000 | 5 | ×1.5 |
| 대검 | 380 | 200,000 | 8 | ×2 |
| 룬 블레이드 | 600 | 1,000,000 | 12 | ×2.5 |
| 용아검 | 1,000 | 5,000,000 | 18 | ×3 |

대장장이 레벨은 강화를 시도할 때마다 경험치(시도 10 + 성공 시 5)를 얻어 오릅니다.

### 사냥터 (`data/hunt.json`)

장착 무기의 공격력으로 자동 사냥합니다. 보상은 시간 기반으로 계산되어 **앱을 꺼도 쌓이고**(최대 8시간), 사냥터 화면의 **보상 받기**로 골드가 됩니다.

- 초당 골드 = `min(공격력 ÷ 몬스터 HP, 1 ÷ 최소 처치 시간) × 처치 보상`
- 사냥터는 **필요 공격력** 이상일 때 입장할 수 있습니다.
- 강화·장착·제작·사냥터 이동 직전에 그때까지의 보상을 정산하므로, 바뀐 공격력이 지난 시간에 소급되지 않습니다.
- 기준 밸런스: 시작 무기로 사냥 1시간 ≈ +0 강화 약 14회분.

| 사냥터 | 몬스터 HP | 처치 보상 | 필요 공격력 |
| --- | --- | --- | --- |
| 고블린 숲 | 500 | 6 | 0 |
| 늑대 협곡 | 3,000 | 42 | 800 |
| 오크 요새 | 20,000 | 320 | 6,000 |
| 망자의 묘지 | 150,000 | 2,700 | 45,000 |
| 화산 동굴 | 1,200,000 | 24,000 | 350,000 |
| 용의 둥지 | 10,000,000 | 220,000 | 3,000,000 |

## 개발자 모드

현재 저장소는 **production** 으로 설정되어 있습니다. 개발 중에는 `BUILD_MODE = 'development'` 로 바꿔 쓰고, 이 변경은 커밋하지 마세요.

- `js/config/env.js` 의 `BUILD_MODE = 'development'` 이고, **localhost 접속** 또는 **URL 에 `?dev=1`** 일 때 우측 상단 `DEV` 버튼이 나타납니다.
- 기능: 골드 추가, 장착 무기 강화 단계 변경, 대장장이 레벨 변경, 사냥 시간 +1/+8시간(방치 보상 확인), 성공률 고정(100/50/10/0%), 저장 초기화, 통계 확인.
- 개발자 기능을 쓰면 저장 데이터에 `meta.devModified = true` 가 남습니다 (추후 랭킹 제외용).
- **출시 시 `BUILD_MODE = 'production'`** 으로 바꾸면 `?dev=1` 로도 켜지지 않고, `js/dev/` 모듈 자체를 불러오지 않습니다. 컨트롤러의 dev 메서드도 예외를 던집니다 (이중 차단). 출시 빌드에서는 `js/dev/`, `css/dev.css` 를 배포 대상에서 빼도 됩니다.

## 이미지 교체

`js/config/assets.js` 의 `src` 에 경로를 적으면 해당 이미지가 임시 그래픽 대신 표시됩니다. `null` 이면 요청 자체를 하지 않으므로 이미지가 없어도 404·콘솔 오류가 나지 않습니다. 이미지 안에는 글자를 넣지 않습니다.

## PWA / 배포

- 서비스 워커는 **네트워크 우선** 전략입니다. 온라인이면 항상 서버의 최신 파일을 확인하므로 배포 직후에도 새로고침 한 번이면 새 버전이 보이고, 오프라인이거나 응답이 4초 이상 늦으면 마지막으로 받은 버전으로 실행됩니다.
- 휴대폰 크롬에서 사이트를 열고 메뉴의 **홈 화면에 추가 / 앱 설치**를 누르면 주소창 없는 앱처럼 실행됩니다.

### 배포 체크리스트

1. 버전 올리기: `package.json` 의 `version`, `js/config/env.js` 의 `GAME_VERSION`, `sw.js` 의 `VERSION`, `index.html` 의 CSS 링크 `?v=` (값이 다르면 테스트 실패)
2. 게임 파일을 추가/삭제했다면 `sw.js` 의 `PRECACHE` 목록 수정 (빠지면 테스트 실패)
3. `BUILD_MODE` 가 `'production'` 인지 확인
4. `npm test` 통과 후 `git push` → GitHub Pages 가 1분 안팎으로 자동 반영

### 안드로이드 TWA 출시 시 주의

TWA 는 Play 스토어 앱과 사이트를 연결하는 `/.well-known/assetlinks.json` 파일이 **도메인 최상위**에 있어야 합니다. 현재 주소 `splee74.github.io/flame-blacksmith/` 는 하위 경로라 이 저장소만으로는 둘 수 없습니다. 출시 전에 다음 중 하나가 필요합니다.

- 사용자 지정 도메인 연결 (권장, 예: `flameblacksmith.com`)
- 또는 `splee74.github.io` 라는 이름의 저장소를 따로 만들어 그 최상위에 `assetlinks.json` 배치

TWA 앱 생성은 Bubblewrap(`npx @bubblewrap/cli init --manifest <주소>/manifest.webmanifest`) 또는 PWABuilder 를 사용합니다.

## 저장 데이터 버전

| 버전 | 내용 |
| --- | --- |
| v1 | 장검 1자루 (`weapon: { id, level }`) |
| v2 | 무기 목록 + 장착 (`weapons`, `equipped`) |
| v3 | 자동 사냥 (`hunt: { zoneId, lastSettleAt, banked }`) |

이전 버전 저장은 불러올 때 `core/state.js` 의 `MIGRATIONS` 로 자동 변환되고 곧바로 최신 형식으로 다시 저장됩니다.

## 알려진 제한

- 사냥 보상은 기기 시계를 기준으로 합니다. 기기 시계를 앞으로 돌리면 최대 8시간분을 미리 받을 수 있습니다 (서버 시각 전환 필요).
- 저장 데이터는 브라우저 안에만 있고 위변조를 막지 못합니다. 랭킹·유료 재화 연결 전 서버 판정으로 전환해야 합니다.
- 이미 열려 있는 탭에서 새로고침하면 JS 파일은 잠시(최대 약 10분) 이전 버전이 쓰일 수 있습니다. 앱을 새로 열면 항상 최신입니다.
