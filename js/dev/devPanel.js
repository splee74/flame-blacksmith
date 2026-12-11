// 개발자 테스트 패널.
// main.js 가 개발 모드일 때만 동적 import 한다. production 빌드에서는 로드되지 않는다.
// 컨트롤러의 dev* 메서드도 devEnabled 가 아니면 예외를 던진다 (이중 차단).

import { formatNumber } from '../ui/format.js';

export function mountDevPanel(controller, toast) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'css/dev.css';
  document.head.appendChild(link);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'dev-toggle';
  toggle.textContent = 'DEV';
  toggle.setAttribute('aria-label', '개발자 패널 열기');

  const panel = document.createElement('div');
  panel.className = 'dev-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="dev-head"><strong>개발자 테스트</strong><button type="button" data-act="close" aria-label="닫기">✕</button></div>
    <p class="dev-note">개발 모드 전용 · 사용 시 저장 데이터에 devModified 표시가 남습니다.</p>
    <div class="dev-row"><span class="dev-label">골드 추가</span>
      <div class="dev-btns">
        <button type="button" data-gold="100000">+10만</button>
        <button type="button" data-gold="10000000">+1천만</button>
        <button type="button" data-gold="10000000000">+100억</button>
      </div>
    </div>
    <div class="dev-row"><span class="dev-label">강화 단계</span>
      <div class="dev-btns">
        <input type="number" min="0" max="100" step="1" inputmode="numeric" data-input="level" />
        <button type="button" data-act="set-level">적용</button>
      </div>
    </div>
    <div class="dev-row"><span class="dev-label">성공률</span>
      <div class="dev-btns">
        <select data-input="rate">
          <option value="">확률표 사용</option>
          <option value="1">100%</option>
          <option value="0.5">50%</option>
          <option value="0.1">10%</option>
          <option value="0">0% (항상 실패)</option>
        </select>
      </div>
    </div>
    <div class="dev-row"><span class="dev-label">통계</span><span class="dev-stats" data-out="stats"></span></div>
    <div class="dev-row"><button type="button" class="dev-danger" data-act="reset">저장 초기화</button></div>
  `;

  document.body.append(toggle, panel);

  const levelInput = panel.querySelector('[data-input="level"]');
  const rateSelect = panel.querySelector('[data-input="rate"]');
  const statsOut = panel.querySelector('[data-out="stats"]');

  const refresh = () => {
    const v = controller.getView();
    if (document.activeElement !== levelInput) levelInput.value = String(v.level);
    const s = v.stats;
    statsOut.textContent = `시도 ${formatNumber(s.attempts)} · 성공 ${formatNumber(s.successes)} · 하락 ${formatNumber(s.downgrades)} · 최고 +${s.highestLevel}`;
  };
  controller.subscribe(refresh);
  refresh();

  const busyMsg = () => toast('강화 진행 중에는 변경할 수 없습니다.');

  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    refresh();
  });

  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.gold) {
      if (controller.devAddGold(Number(btn.dataset.gold))) toast(`골드 +${formatNumber(Number(btn.dataset.gold))}`);
      else busyMsg();
      return;
    }
    switch (btn.dataset.act) {
      case 'close':
        panel.hidden = true;
        break;
      case 'set-level': {
        const lv = Number(levelInput.value);
        if (!Number.isFinite(lv)) return toast('숫자를 입력하세요.');
        if (controller.devSetLevel(lv)) toast(`강화 단계 +${controller.getView().level} 로 변경`);
        else busyMsg();
        break;
      }
      case 'reset':
        if (!confirm('저장 데이터를 모두 지우고 처음부터 시작할까요?')) return;
        if (controller.devResetSave()) {
          rateSelect.value = '';
          toast('저장을 초기화했습니다.');
        } else busyMsg();
        break;
    }
  });

  rateSelect.addEventListener('change', () => {
    const val = rateSelect.value === '' ? null : Number(rateSelect.value);
    if (controller.devSetSuccessRate(val)) toast(val === null ? '확률표 값 사용' : `성공률 ${val * 100}% 고정`);
    else busyMsg();
  });
}
