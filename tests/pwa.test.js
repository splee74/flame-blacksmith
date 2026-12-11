import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GAME_VERSION } from '../js/config/env.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const precache = [...sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });
}

test('서비스 워커 VERSION = GAME_VERSION = package.json version', () => {
  const swVersion = sw.match(/const VERSION = '([^']+)'/)[1];
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(swVersion, GAME_VERSION);
  assert.equal(pkg.version, GAME_VERSION);
});

test('PRECACHE 의 모든 파일이 실제로 존재한다', () => {
  for (const f of precache) {
    if (f === './') continue;
    assert.ok(existsSync(join(root, f)), `없는 파일: ${f}`);
  }
});

test('게임 실행에 필요한 파일이 PRECACHE 에서 빠지지 않았다 (개발자 전용 파일 제외)', () => {
  const needed = [
    'index.html',
    'manifest.webmanifest',
    ...walk('js').filter((f) => !f.startsWith('js/dev/')),
    ...walk('css').filter((f) => f !== 'css/dev.css'),
    ...walk('data'),
    ...walk('assets/icons').filter((f) => f.endsWith('.png')),
  ].map((f) => relative(root, join(root, f)).replaceAll('\\', '/'));
  const missing = needed.filter((f) => !precache.includes(f));
  assert.deepEqual(missing, [], `PRECACHE 에 추가 필요: ${missing.join(', ')}`);
});

test('매니페스트 아이콘 파일이 존재하고 192/512/maskable 을 포함한다', () => {
  const m = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  for (const icon of m.icons) assert.ok(existsSync(join(root, icon.src)), icon.src);
  assert.ok(m.icons.some((i) => i.sizes === '192x192'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
});

test('index.html 의 CSS 링크에 현재 버전 쿼리가 붙어 있다 (탭 새로고침 시 옛 CSS 방지)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const links = [...html.matchAll(/href="(css\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length > 0);
  for (const href of links) assert.ok(href.endsWith(`?v=${GAME_VERSION}`), href);
});
