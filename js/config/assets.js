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

/** 경로가 지정된 에셋만 반환. 없으면 null. */
export function assetSrc(group, key) {
  return ASSETS[group]?.[key]?.src ?? null;
}
