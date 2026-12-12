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

// ── 장비 이미지 (assets/game/ 은 tools/build_images.py 가 img/ 원본으로 만든다) ──
// 장비 단계(1~6) → 이미지 세트. 남는 세트(abyss, divine)는 나중 단계용.
const ITEM_SETS = ['iron', 'steel', 'ancient', 'mithril', 'glacier', 'dragon'];
// 장비 계열(data/items.json families) → 이미지 이름. 없는 계열은 코드 그래픽을 쓴다.
const ITEM_PARTS = {
  sword: 'sword', shield: 'shield', helmet: 'helmet', armor: 'armor', gloves: 'gloves',
  boots: 'boots', belt: 'belt', ring: 'ring', necklace: 'necklace',
};
// 대장간 무대에 세워 보여줄 세로 이미지가 있는 계열
const FORGE_PARTS = new Set(['sword']);

function itemSet(family, tier) {
  const set = ITEM_SETS[tier - 1];
  return set && ITEM_PARTS[family] ? `${set}_${ITEM_PARTS[family]}` : null;
}

/** 장비 아이콘 경로 (가방·장비창·도감). 없으면 null */
export function itemImage(family, tier) {
  const k = itemSet(family, tier);
  return k ? `assets/game/items/${k}.webp` : null;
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
  wolf_canyon: { background: 'hunt_mine', monster: 'wolf', boss: null }, // 늑대 우두머리
  orc_fortress: { background: 'hunt_orc_fortress', monster: 'orc', boss: 'orc_warlord' }, // 오크 대족장
  cursed_graveyard: { background: 'hunt_abyss', monster: null, boss: null }, // 묘지기 리치
  volcano_cave: { background: 'hunt_volcano', monster: null, boss: null }, // 용암 거인
  dragon_lair: { background: 'hunt_glacier', monster: 'lava_dragon', boss: 'fire_dragon' }, // 고룡 이그니스
};

/** 사냥터 이미지 경로 { background, monster, boss } (없는 항목은 null) */
export function zoneImages(zoneId) {
  const z = ZONES[zoneId] ?? {};
  return {
    background: z.background ? `assets/game/backgrounds/${z.background}.webp` : null,
    monster: z.monster ? `assets/game/monsters/${z.monster}.webp` : null,
    boss: z.boss ? `assets/game/bosses/${z.boss}.webp` : null,
  };
}

/** 경로가 지정된 에셋만 반환. 없으면 null. */
export function assetSrc(group, key) {
  return ASSETS[group]?.[key]?.src ?? null;
}
