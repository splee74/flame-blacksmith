// 상단 바, 하단 메뉴, 하단 시트, 토스트 등 공통 UI.
import { emblemSvg, iconArt, navArt, navIconSvg } from './art.js';
import { formatCompact, formatNumber } from './format.js';

const $ = (id) => document.getElementById(id);

let toastTimer = 0;
export function toast(message, ms = 2200) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function mountTopBar(controller) {
  document.querySelector('.smith-emblem').innerHTML = emblemSvg();
  for (const el of document.querySelectorAll('[data-asset^="icons."]')) {
    el.innerHTML = iconArt(el.dataset.asset.split('.')[1]);
  }
  const render = () => {
    const v = controller.getTopBar();
    $('smith-grade').textContent = v.smithGrade;
    $('smith-level').textContent = `Lv.${v.smithLevel}`;
    const pct = v.smithExpToNext > 0 ? Math.min(100, (v.smithExp / v.smithExpToNext) * 100) : 100;
    $('smith-exp').style.width = `${pct}%`;
    $('gold').textContent = formatCompact(v.gold);
    $('gold').parentElement.title = `골드 ${formatNumber(v.gold)}`;
    $('gems').textContent = formatCompact(v.gems);
  };
  controller.subscribe(render);
  render();
}

const MENU_TITLES = { rank: '랭킹' };
const MENU_NOTES = {
  rank: '랭킹은 서버 검증(강화·제작·보상 판정)이 준비된 뒤 열립니다.\n지금 버전은 모든 판정을 이 기기 안에서 처리하므로 기록을 서로 비교하지 않습니다.',
};
const SCREENS = ['forge', 'hunt', 'equip', 'bag', 'codex', 'placeholder'];
const showHandlers = new Map();
let currentMenu = 'forge';

/** 화면이 보일 때마다 호출할 함수 등록 */
export function onScreenShow(menu, fn) {
  showHandlers.set(menu, fn);
}

export function currentScreen() {
  return currentMenu;
}

/** 메뉴 이동. 구현되지 않은 메뉴는 '준비 중' 화면으로 보낸다. */
export function navigate(menu) {
  const nav = $('bottom-nav');
  const target = SCREENS.includes(menu) ? menu : 'placeholder';
  currentMenu = menu;
  closeAllSheets();
  for (const n of nav.querySelectorAll('.nav-item')) n.classList.toggle('active', n.dataset.menu === menu);
  for (const name of SCREENS) $(`screen-${name}`).hidden = name !== target;
  if (target === 'placeholder') {
    $('placeholder-title').textContent = `${MENU_TITLES[menu] ?? ''} · 준비 중`;
    $('placeholder-text').innerText = MENU_NOTES[menu] ?? '이 기능은 아직 준비 중입니다.\n다음 업데이트를 기다려 주세요.';
    $('placeholder-icon').innerHTML = navIconSvg(menu);
  }
  showHandlers.get(menu)?.();
}

export function mountNav() {
  const nav = $('bottom-nav');
  for (const icon of document.querySelectorAll('[data-icon]')) {
    icon.innerHTML = icon.classList.contains('nav-icon') ? navArt(icon.dataset.icon) : navIconSvg(icon.dataset.icon);
  }
  nav.addEventListener('click', (e) => {
    const item = e.target.closest('.nav-item');
    if (item) navigate(item.dataset.menu);
  });
}

// ───────── 하단 시트 (쌓을 수 있음: 장비 → 계승 대상 고르기 → 뒤로 가면 장비로 복귀) ─────────

const sheetStack = [];

function renderTopSheet() {
  const top = sheetStack[sheetStack.length - 1];
  const backdrop = $('sheet');
  if (!top) {
    backdrop.hidden = true;
    return;
  }
  const html = top.render();
  backdrop.hidden = false;
  $('sheet-title').textContent = top.title();
  $('sheet-back').hidden = sheetStack.length < 2;
  const body = $('sheet-body');
  const scroll = body.scrollTop;
  body.innerHTML = html;
  body.scrollTop = scroll;
}

/**
 * 시트 열기.
 * render 가 null 을 돌려주면(대상 장비가 사라짐 등) 그 시트를 닫는다.
 * @param {{title: string|(()=>string), render: ()=>string|null, onClick?: (btn:HTMLElement)=>void, onChange?: (el:HTMLElement)=>void}} spec
 */
export function openSheet(spec) {
  const title = typeof spec.title === 'function' ? spec.title : () => spec.title;
  sheetStack.push({ ...spec, title });
  $('sheet-body').scrollTop = 0;
  refreshSheet();
}

export function closeSheet() {
  sheetStack.pop();
  refreshSheet();
}

export function closeAllSheets() {
  sheetStack.length = 0;
  renderTopSheet();
}

/** 상태가 바뀌었을 때 열린 시트를 다시 그린다 (대상이 사라진 시트는 닫는다) */
export function refreshSheet() {
  while (sheetStack.length && sheetStack[sheetStack.length - 1].render() === null) sheetStack.pop();
  renderTopSheet();
}

export function mountSheet() {
  const backdrop = $('sheet');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('#sheet-close')) return closeAllSheets();
    if (e.target.closest('#sheet-back')) return closeSheet();
    const btn = e.target.closest('[data-act]');
    const top = sheetStack[sheetStack.length - 1];
    if (btn && !btn.disabled && top?.onClick) top.onClick(btn);
  });
  backdrop.addEventListener('change', (e) => sheetStack[sheetStack.length - 1]?.onChange?.(e.target));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetStack.length) closeSheet();
  });
}

/**
 * 되돌릴 수 없는 동작(분해, 계승, 제작)은 두 번 눌러야 실행한다.
 * 첫 번째 누름이면 버튼 문구를 바꾸고 false, 3초 안에 다시 누르면 true.
 */
const armed = new Map();
export function confirmTap(key, btn) {
  const t = armed.get(key);
  if (t && Date.now() - t < 3000) {
    armed.delete(key);
    return true;
  }
  armed.set(key, Date.now());
  if (btn) {
    const label = btn.innerHTML;
    btn.classList.add('confirm');
    btn.innerHTML = '한 번 더 눌러 확인';
    setTimeout(() => {
      if (btn.isConnected && btn.classList.contains('confirm')) {
        btn.classList.remove('confirm');
        btn.innerHTML = label;
      }
    }, 3000);
  }
  return false;
}
