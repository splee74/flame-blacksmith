"""img/ 의 원본 PNG 를 게임용 WebP 로 줄여 assets/game/ 에 만든다.

사용: python tools/build_images.py   (Pillow 필요: pip install pillow)

원본(img/)은 그대로 두고, 게임은 assets/game/ 의 결과물만 읽는다.
원본을 바꾸거나 새로 추가하면 이 스크립트를 다시 실행한다.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'img'
OUT = ROOT / 'assets' / 'game'

SETS = ['iron', 'steel', 'ancient', 'mithril', 'dragon', 'glacier', 'abyss', 'divine']
# (원본 폴더, 원본 파일 접미사, 결과 이름)
PARTS = [
    ('weapons', 'sword', 'sword'),
    ('shields', 'shield', 'shield'),
    ('helmets', 'helmet', 'helmet'),
    ('armors', 'armor', 'armor'),
    ('gloves', 'gloves', 'gloves'),
    ('boots', 'boots', 'boots'),
    ('belts', 'belt', 'belt'),
    ('rings', 'ring1', 'ring'),
    ('necklaces', 'necklace', 'necklace'),
]
BACKGROUNDS = {
    'forge': ('backgrounds/forge_base.png', 1280),
    'hunt_forest_ruins': ('backgrounds/hunt_forest_ruins.png', 960),
    'hunt_mine': ('backgrounds/hunt_mine.png', 768),
    'hunt_orc_fortress': ('backgrounds/hunt_orc_fortress.png', 768),
    'hunt_abyss': ('backgrounds/hunt_abyss.png', 768),
    'hunt_volcano': ('backgrounds/hunt_volcano.png', 768),
    'hunt_glacier': ('backgrounds/hunt_glacier.png', 768),
    'hunt_divine_temple': ('backgrounds/hunt_divine_temple.png', 768),
}
MONSTERS = ['goblin', 'wolf', 'orc', 'lava_dragon', 'golem', 'spider']
# 보스: 시안(previews/bosses) + img/bosses/*.png (같은 이름이면 img/bosses 가 우선)
BOSS_PREVIEWS = ['orc_warlord', 'fire_dragon']
BOSS_SIZE = 256      # 보스 카드 초상 (화면 84px)

ICON_SIZE = 192      # 가방·장비창 칸 (화면 약 50~70px × 기기 배율)
FORGE_HEIGHT = 720   # 대장간 무대의 세로 무기
MONSTER_SIZE = 320


def trim(im):
    """투명 여백을 잘라낸다."""
    box = im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    return im.crop(box) if box else im


def square(im, size, margin=0.06):
    """가운데 맞춘 정사각 이미지 (여백 margin)."""
    w, h = im.size
    side = int(max(w, h) * (1 + margin * 2))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - w) // 2, (side - h) // 2), im)
    return canvas.resize((size, size), Image.LANCZOS)


def save(im, rel, quality=82):
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, 'WEBP', quality=quality, method=6)
    return path.stat().st_size


def main():
    total = 0
    count = 0
    for folder, suffix, name in PARTS:
        for s in SETS:
            im = trim(Image.open(SRC / folder / f'{s}_{suffix}.png').convert('RGBA'))
            # 칼은 가늘어서 칸을 채우도록 대각선으로 눕힌다 (칼끝이 오른쪽 위)
            icon = trim(im.rotate(-45, resample=Image.BICUBIC, expand=True)) if name == 'sword' and s != 'divine' else im  # divine 원본은 이미 대각선
            total += save(square(icon, ICON_SIZE), f'items/{s}_{name}.webp')
            count += 1
            if name == 'sword':
                w, h = im.size
                tall = im.resize((round(w * FORGE_HEIGHT / h), FORGE_HEIGHT), Image.LANCZOS)
                total += save(tall, f'forge/{s}_{name}.webp', 85)
                count += 1
    for key, (rel, width) in BACKGROUNDS.items():
        im = Image.open(SRC / rel).convert('RGB')
        if im.width > width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        total += save(im, f'backgrounds/{key}.webp', 78)
        count += 1
    for m in MONSTERS:
        im = Image.open(SRC / 'previews' / 'monsters' / f'{m}.png').convert('RGB')
        total += save(im.resize((MONSTER_SIZE, MONSTER_SIZE), Image.LANCZOS), f'monsters/{m}.webp', 80)
        count += 1
    bosses = {name: SRC / 'previews' / 'bosses' / f'{name}.png' for name in BOSS_PREVIEWS}
    bosses.update({p.stem: p for p in sorted((SRC / 'bosses').glob('*.png'))})
    for name, path in bosses.items():
        im = Image.open(path).convert('RGBA')
        if im.getchannel('A').getextrema()[0] < 255:
            im = square(trim(im), BOSS_SIZE, 0.02)  # 투명 배경이면 여백을 잘라 가운데 맞춤
        else:
            side = min(im.size)  # 불투명이면 가운데를 정사각으로 자름
            im = im.crop(((im.width - side) // 2, (im.height - side) // 2, (im.width + side) // 2, (im.height + side) // 2))
            im = im.resize((BOSS_SIZE, BOSS_SIZE), Image.LANCZOS)
        total += save(im, f'bosses/{name}.webp', 82)
        count += 1
    im = trim(Image.open(SRC / 'characters' / 'blacksmith_thumbs_up.png').convert('RGBA'))
    total += save(im.resize((round(im.width * 600 / im.height), 600), Image.LANCZOS), 'characters/blacksmith.webp', 85)
    count += 1
    print(f'{count} files, {total / 1024:.0f} KB -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
