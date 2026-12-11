// 이미지 에셋 경로 설정.
//
// 실제 이미지가 준비되면 src 에 경로를 적는다 (예: 'assets/images/weapons/longsword.png').
// src 가 null 이면 코드로 그린 임시 그래픽(SVG/CSS)을 사용한다.
// → 파일이 없을 때 404 요청이 발생하지 않으므로 콘솔 오류도 없다.
//
// 규칙: 이미지 안에 글자(이름/수치)를 넣지 않는다. 모든 텍스트는 코드에서 표시한다.

export const ASSETS = {
  backgrounds: {
    forge: { src: null }, // 권장 1080x1920 세로, 중앙 하단에 모루가 올 자리 비워둠
  },
  props: {
    anvil: { src: null }, // 권장 768x384 PNG(투명 배경)
  },
  weapons: {
    // key 는 data/balance.json 의 weapons key 와 동일
    longsword: { src: null }, // 권장 512x1024 PNG(투명 배경), 칼끝이 위를 향하도록
  },
  icons: {
    gold: { src: null },
    gem: { src: null },
  },
};

/** 경로가 지정된 에셋만 반환. 없으면 null. */
export function assetSrc(group, key) {
  return ASSETS[group]?.[key]?.src ?? null;
}
