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

const MENU_TITLES = { hunt: '사냥터', bag: '가방', codex: '도감', rank: '랭킹' };

export function mountNav() {
  const nav = $('bottom-nav');
  for (const icon of nav.querySelectorAll('[data-icon]')) icon.innerHTML = navIconSvg(icon.dataset.icon);
  const forge = $('screen-forge');
  const placeholder = $('screen-placeholder');

  nav.addEventListener('click', (e) => {
    const item = e.target.closest('.nav-item');
    if (!item) return;
    const menu = item.dataset.menu;
    for (const n of nav.querySelectorAll('.nav-item')) n.classList.toggle('active', n === item);
    const isForge = menu === 'forge';
    forge.hidden = !isForge;
    placeholder.hidden = isForge;
    if (!isForge) {
      $('placeholder-title').textContent = `${MENU_TITLES[menu] ?? ''} · 준비 중`;
      $('placeholder-icon').innerHTML = navIconSvg(menu);
    }
  });
}
