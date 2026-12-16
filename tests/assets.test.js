import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ASSETS, effectImage, forgeBackground, forgeImage, forgeTools, itemImage, smithFigure, zoneImages,
} from '../js/config/assets.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

test('assets.js 가 가리키는 이미지 파일이 모두 있다 (tools/build_images.py 실행 여부)', () => {
  const items = json('data/items.json');
  const hunt = json('data/hunt.json');
  const balance = json('data/balance.json');
  const paths = new Set();
  for (const group of Object.values(ASSETS)) for (const v of Object.values(group)) paths.add(v.src);
  for (const family of Object.keys(items.families)) {
    for (const { tier } of items.tiers) {
      paths.add(itemImage(family, tier));
      paths.add(forgeImage(family, tier));
    }
  }
  for (const { tier } of items.tiers) {
    const t = forgeTools(tier);
    paths.add(t.anvil);
    paths.add(t.hammer);
  }
  balance.smith.grades.forEach((_, i) => {
    paths.add(forgeBackground(i));
    paths.add(smithFigure(i));
  });
  for (const z of hunt.zones) {
    const i = zoneImages(z.id);
    paths.add(i.background);
    paths.add(i.monster);
    paths.add(i.boss);
  }
  for (const k of ['enhance_success', 'holy_explosion', 'critical_hit', 'slash_basic', 'slash_combo', 'slash_heavy', 'dark_explosion', 'fire_explosion']) paths.add(effectImage(k));
  paths.delete(null);
  const missing = [...paths].filter((p) => !existsSync(join(root, p)));
  assert.deepEqual(missing, []);
});
