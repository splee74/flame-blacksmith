import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD_MODE, isDevMode } from '../js/config/env.js';

const loc = (hostname, search = '') => ({ hostname, search });

test('BUILD_MODE 는 development 또는 production', () => {
  assert.ok(['development', 'production'].includes(BUILD_MODE));
});

test('development: localhost 또는 ?dev=1 일 때만 개발자 모드', () => {
  const dev = (l) => isDevMode(l, 'development');
  assert.equal(dev(loc('localhost')), true);
  assert.equal(dev(loc('127.0.0.1')), true);
  assert.equal(dev(loc('user.github.io')), false);
  assert.equal(dev(loc('user.github.io', '?dev=1')), true);
  assert.equal(dev(null), false);
});

test('production: 어떤 주소로도 개발자 모드가 켜지지 않는다', () => {
  for (const l of [loc('localhost'), loc('127.0.0.1', '?dev=1'), loc('user.github.io', '?dev=1')]) {
    assert.equal(isDevMode(l, 'production'), false);
  }
});
