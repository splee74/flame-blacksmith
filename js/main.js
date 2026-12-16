// 진입점: 데이터 로드 → 저장 불러오기 → 화면 연결.
import { isDevMode } from './config/env.js';
import { GameController } from './game/controller.js';
import { loadGameData } from './services/dataLoader.js';
import { LocalGameService } from './services/gameService.js';
import { registerServiceWorker } from './services/pwa.js';
import { getBrowserStorage, SaveStore } from './services/storage.js';
import { BagView } from './ui/bagView.js';
import { Effects } from './ui/effects.js';
import { EquipView } from './ui/equipView.js';
import { ForgeView } from './ui/forgeView.js';
import { formatNumber } from './ui/format.js';
import { HuntView } from './ui/huntView.js';
import { mountBackGuard, mountNav, mountSheet, mountTopBar, refreshSheet, toast } from './ui/shell.js';

const $ = (id) => document.getElementById(id);

function showBootError(err) {
  const box = $('boot-error');
  const fileProto = location.protocol === 'file:';
  box.hidden = false;
  box.innerHTML = '';
  const h = document.createElement('h2');
  h.textContent = '게임을 시작할 수 없습니다';
  const p = document.createElement('p');
  p.textContent = fileProto
    ? 'index.html 을 직접 열면 데이터 파일을 읽을 수 없습니다. 로컬 웹 서버로 실행해 주세요 (README 참고).'
    : String(err?.message ?? err);
  box.append(h, p);
}

async function boot() {
  const data = await loadGameData();

  const backend = getBrowserStorage();
  const store = new SaveStore(backend, data);
  const service = new LocalGameService({ data });
  const devEnabled = isDevMode();
  const controller = new GameController({ data, store, service, devEnabled });
  const loaded = controller.init();

  mountTopBar(controller);
  mountNav();
  mountSheet();
  mountBackGuard();
  const effects = new Effects({
    app: $('app'),
    stage: $('stage'),
    fxLayer: $('fx-layer'),
    hammer: $('hammer'),
    weaponWrap: $('weapon-wrap'),
    banner: $('result-banner'),
  });
  new ForgeView({ controller, effects, toast }).mount();
  new HuntView({ controller, toast }).mount();
  new EquipView({ controller, toast }).mount();
  new BagView({ controller, toast }).mount();
  // 열린 시트(장비 정보 등)는 상태가 바뀔 때마다 다시 그린다
  controller.subscribe(() => refreshSheet());

  if (!backend) toast('저장 공간을 사용할 수 없어 진행 상황이 저장되지 않습니다.', 4000);
  else if (loaded.source === 'backup') toast('저장 데이터가 손상되어 백업본으로 복구했습니다.', 3500);
  else if (loaded.corrupted) toast('저장 데이터가 손상되어 새 게임으로 시작합니다.', 3500);
  else if (loaded.repaired.length > 0) toast('비정상 저장 값을 보정했습니다.', 3000);
  else if (loaded.notes.some((n) => n.startsWith('migrated'))) toast('저장 데이터를 새 버전(장비 10칸)으로 옮겼습니다.', 3500);

  // 자리를 비운 동안 쌓인 사냥 보상 안내 (1분치 이상일 때)
  const hv = controller.getHunt();
  if (!loaded.corrupted && hv.zone && hv.pendingGold >= Math.max(1, hv.zone.goldPerMinute)) {
    setTimeout(() => toast(`자리를 비운 동안 ${formatNumber(hv.pendingGold)} 골드를 모았습니다. 사냥터에서 받으세요.`, 4000), 3600);
  }

  if (devEnabled) {
    const { mountDevPanel } = await import('./dev/devPanel.js');
    mountDevPanel(controller, toast);
  }
}

boot().catch(showBootError);
registerServiceWorker();
