import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD_MODE, isDevMode } from '../js/config/env.js';

const loc = (hostname, search = '') => ({ hostname, search });

test('개발 빌드: localhost 또는 ?dev=1 일 때만 개발자 모드', () => {
  assert.equal(BUILD_MODE, 'development');
  assert.equal(isDevMode(loc('localhost')), true);
  assert.equal(isDevMode(loc('127.0.0.1')), true);
  assert.equal(isDevMode(loc('user.github.io')), false);
  assert.equal(isDevMode(loc('user.github.io', '?dev=1')), true);
  assert.equal(isDevMode(null), false);
});
