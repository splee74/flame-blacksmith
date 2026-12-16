// 이미지 에셋 경로 설정. (텍스트·능력치와 분리: 이름과 수치는 data/*.json 에 있다)
//
// 실제 이미지가 준비되면 src 에 경로를 적는다 (예: 'assets/images/items/longsword.png').
// src 가 null 이면 코드로 그린 임시 그래픽(SVG/CSS)을 사용한다.
// → 파일이 없을 때 404 요청이 발생하지 않으므로 콘솔 오류도 없다.
//
// 규칙: 이미지 안에 글자(이름/수치)를 넣지 않는다. 모든 텍스트는 코드에서 표시한다.
// key 는 data/items.json families[].art 값과 같다.

const empty = (keys) => Object.fromEntries(keys.map((k) => [k, { src: null }]));

export const ASSETS = {
  backgrounds: {
    forge: { src: null }, // 권장 1080x1920 세로, 중앙 하단에 모루가 올 자리 비워둠
  },
  props: {
    anvil: { src: null }, // 권장 768x384 PNG(투명 배경)
    character: { src: null }, // 장비창 가운데 인물 실루엣. 권장 600x960 PNG(투명 배경)
  },
  // 대장간 무대에 세워 보여주는 세로 무기 그래픽.
  // 권장 512x1536 PNG(투명 배경, 1:3), 칼끝/날이 위, 손잡이 끝이 아래. 아래 약 25% 는 모루에 가려진다.
  weapons: empty(['longsword', 'greatsword', 'runeblade', 'dragonfang', 'battleaxe', 'spear', 'bow', 'dagger']),
  // 가방·장비창·도감용 정사각 아이콘. 권장 256x256 PNG(투명 배경), 희귀도 테두리는 코드가 그린다.
  items: empty([
    'longsword', 'greatsword', 'runeblade', 'dragonfang', 'battleaxe', 'spear', 'bow', 'dagger',
    'shield', 'tome', 'quiver', 'helmet', 'armor', 'gloves', 'boots', 'belt', 'ring', 'necklace',
  ]),
  // 재료 아이콘. 권장 128x128 PNG(투명 배경). key 는 data/items.json materials 의 key
  materials: empty([
    'enhanceStone', 'essence', 'mat_t1', 'mat_t2', 'mat_t3', 'mat_t4', 'mat_t5', 'mat_t6',
    'conversionStone', 'refineStone', 'protectStone', 'restoreStone',
  ]),
  icons: {
    gold: { src: null },
    gem: { src: null },
  },
};

ASSETS.backgrounds.forge.src = 'assets/game/backgrounds/forge.webp';
ASSETS.props.character.src = 'assets/game/characters/blacksmith.webp';
for (const k of Object.keys(ASSETS.materials)) ASSETS.materials[k].src = `assets/game/materials/${k}.webp`;
ASSETS.icons.gold.src = 'assets/game/icons/gold.webp';
ASSETS.icons.gem.src = 'assets/game/icons/gem.webp';
// 하단 메뉴 아이콘 (index.html 의 data-icon). 없는 key 는 선 아이콘(SVG)
ASSETS.nav = Object.fromEntries(['forge', 'hunt', 'equip', 'bag', 'codex', 'rank'].map((k) => [k, { src: `assets/game/icons/nav_${k}.webp` }]));

// ── 대장장이 등급별 (data/balance.json smith.grades 순서: 견습·숙련·장인·명장·전설의 명장) ──
const FORGE_BACKGROUNDS = ['forge', 'forge', 'forge_artisan', 'forge_legendary', 'forge_divine'];
const SMITH_FIGURES = 5; // assets/game/characters/smith_1~5.webp

/** 대장간 배경 (등급 번호 0~) */
export function forgeBackground(gradeIndex) {
  const k = FORGE_BACKGROUNDS[Math.min(Math.max(gradeIndex, 0), FORGE_BACKGROUNDS.length - 1)];
  return `assets/game/backgrounds/${k}.webp`;
}

/** 장비창 가운데 대장장이 인물 (등급 번호 0~) */
export function smithFigure(gradeIndex) {
  return `assets/game/characters/smith_${Math.min(Math.max(gradeIndex, 0), SMITH_FIGURES - 1) + 1}.webp`;
}

// ── 장비 이미지 (assets/game/ 은 tools/build_images.py 가 img/ 원본으로 만든다) ──
// 장비 단계(1~6) → 이미지 세트. 남는 세트(abyss, divine)는 나중 단계용.
const ITEM_SETS = ['iron', 'steel', 'ancient', 'mithril', 'glacier', 'dragon'];
// 장비 계열(data/items.json families) → 이미지 이름. 없는 계열은 코드 그래픽을 쓴다.
const ITEM_PARTS = {
  sword: 'sword', shield: 'shield', helmet: 'helmet', armor: 'armor', gloves: 'gloves',
  boots: 'boots', belt: 'belt', ring: 'ring', necklace: 'necklace', bow: 'bow',
};
// 원본이 한 장뿐인 계열: 모든 단계에 같은 이미지
const SINGLE_PARTS = { quiver: 'divine_quiver', tome: 'divine_tome' };
// 대장간 무대에 세워 보여줄 세로 이미지가 있는 계열
const FORGE_PARTS = new Set(['sword']);

function itemSet(family, tier) {
  const set = ITEM_SETS[tier - 1];
  return set && ITEM_PARTS[family] ? `${set}_${ITEM_PARTS[family]}` : null;
}

/** 장비 아이콘 경로 (가방·장비창·도감). 없으면 null */
export function itemImage(family, tier) {
  const k = SINGLE_PARTS[family] ?? itemSet(family, tier);
  return k ? `assets/game/items/${k}.webp` : null;
}

/** 대장간 모루·망치 (강화 중인 장비의 단계 세트). 없으면 null */
export function forgeTools(tier) {
  const set = ITEM_SETS[tier - 1];
  return set
    ? { anvil: `assets/game/forge/anvil_${set}.webp`, hammer: `assets/game/forge/hammer_${set}.webp` }
    : { anvil: null, hammer: null };
}

/** 대장간 무대용 세로 이미지 경로. 없으면 null */
export function forgeImage(family, tier) {
  const k = FORGE_PARTS.has(family) ? itemSet(family, tier) : null;
  return k ? `assets/game/forge/${k}.webp` : null;
}

// 사냥터(data/hunt.json zones[].id) → 배경 / 몬스터 / 보스 이미지. null 이면 코드 그래픽.
// 보스 이미지: img/bosses/<이름>.png 를 넣고 tools/build_images.py 실행 → 아래 boss 에 <이름> 을 적는다.
const ZONES = {
  goblin_forest: { background: 'hunt_forest_ruins', monster: 'goblin', boss: null }, // 고블린 족장
  wolf_canyon: { background: 'hunt_ancient_ruins', monster: 'wolf', boss: null }, // 늑대 우두머리
  orc_fortress: { background: 'hunt_orc_fortress', monster: 'orc_cutout', boss: 'orc_warlord' }, // 오크 대족장
  cursed_graveyard: { background: 'hunt_skull_wasteland', monster: null, boss: null }, // 묘지기 리치
  volcano_cave: { background: 'hunt_volcano', monster: 'lava_golem', boss: null }, // 용암 거인
  dragon_lair: { background: 'hunt_ritual_cavern', monster: 'lava_dragon', boss: 'fire_dragon' }, // 고룡 이그니스
};
// 카드형 시안(배경이 불투명)이라 가장자리를 흐리게 처리해야 하는 몬스터
const CARD_MONSTERS = new Set(['goblin', 'wolf', 'orc', 'lava_dragon', 'golem', 'spider']);

/** 사냥터 이미지 경로 { background, monster, boss } (없는 항목은 null) */
export function zoneImages(zoneId) {
  const z = ZONES[zoneId] ?? {};
  return {
    background: z.background ? `assets/game/backgrounds/${z.background}.webp` : null,
    monster: z.monster ? `assets/game/monsters/${z.monster}.webp` : null,
    monsterCard: CARD_MONSTERS.has(z.monster),
    boss: z.boss ? `assets/game/bosses/${z.boss}.webp` : null,
  };
}

// 연출 이펙트 (assets/game/effects/). 목록에서 빼면 그 연출은 코드 효과만 남는다.
const EFFECTS = new Set(['enhance_success', 'holy_explosion', 'critical_hit', 'slash_basic', 'slash_combo', 'slash_heavy', 'dark_explosion', 'fire_explosion']);

/** 이펙트 이미지 경로. 없으면 null */
export function effectImage(key) {
  return EFFECTS.has(key) ? `assets/game/effects/${key}.webp` : null;
}

/** 경로가 지정된 에셋만 반환. 없으면 null. */
export function assetSrc(group, key) {
  return ASSETS[group]?.[key]?.src ?? null;
}
