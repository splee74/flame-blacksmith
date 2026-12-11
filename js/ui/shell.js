// 상단 바, 하단 메뉴, 토스트 등 공통 UI.
import { emblemSvg, iconArt, navIconSvg } from './art.js';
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
    const v = controller.getView();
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
const SCREENS = ['forge', 'hunt', 'bag', 'codex', 'placeholder'];
const showHandlers = new Map();
let currentMenu = 'forge';

/** 화면이 보일 때마다 호출할 함수 등록 (목록 화면 갱신용) */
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
  for (const n of nav.querySelectorAll('.nav-item')) n.classList.toggle('active', n.dataset.menu === menu);
  for (const name of SCREENS) $(`screen-${name}`).hidden = name !== target;
  if (target === 'placeholder') {
    $('placeholder-title').textContent = `${MENU_TITLES[menu] ?? ''} · 준비 중`;
    $('placeholder-icon').innerHTML = navIconSvg(menu);
  }
  showHandlers.get(menu)?.();
}

export function mountNav() {
  const nav = $('bottom-nav');
  for (const icon of document.querySelectorAll('[data-icon]')) icon.innerHTML = navIconSvg(icon.dataset.icon);
  nav.addEventListener('click', (e) => {
    const item = e.target.closest('.nav-item');
    if (item) navigate(item.dataset.menu);
  });
}
