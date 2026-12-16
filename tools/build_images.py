"""img/ 의 원본 PNG 를 게임용 WebP 로 줄여 assets/game/ 에 만든다.

사용: python tools/build_images.py   (Pillow 필요: pip install pillow)

원본(img/)은 그대로 두고, 게임은 assets/game/ 의 결과물만 읽는다.
원본을 바꾸거나 새로 추가하면 이 스크립트를 다시 실행한다.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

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
    'hunt_ancient_ruins': ('backgrounds/hunt_ancient_ruins.png', 960),
    'hunt_ritual_cavern': ('backgrounds/hunt_ritual_cavern.png', 960),
    'hunt_skull_wasteland': ('backgrounds/hunt_skull_wasteland.png', 960),
    # 대장간 배경 (대장장이 등급별)
    'forge_artisan': ('backgrounds/forge_artisan.png', 900),
    'forge_legendary': ('backgrounds/forge_legendary.png', 900),
    'forge_divine': ('backgrounds/forge_divine.png', 900),
}
# 투명 배경 몬스터 (원본 경로, 결과 이름). 카드형 시안(MONSTERS)보다 우선.
MONSTER_CUTOUTS = [
    ('monsters/lava_golem.png', 'lava_golem'),
    ('variants/monsters/orc_highres.png', 'orc_cutout'),
    ('variants/monsters/crystal_golem_highres.png', 'crystal_golem'),
] + [(f'monsters/{n}.png', n) for n in [
    'basilisk', 'gargoyle', 'giant_scorpion', 'harpy', 'hellhound', 'ice_elemental', 'imp',
    'lightning_wraith', 'lizardman', 'minotaur', 'moss_golem', 'ogre', 'zombie']]
# 재료 (data/items.json materials 의 key → 원본)
MATERIALS = {
    'enhanceStone': 'stones/promotion.png',
    'essence': 'materials/lightning_crystal.png',
    'mat_t1': 'materials/iron_ore.png',
    'mat_t2': 'materials/silver_ore.png',
    'mat_t3': 'materials/steel_ingot.png',
    'mat_t4': 'materials/mithril_ore.png',
    'mat_t5': 'materials/ice_crystal.png',
    'mat_t6': 'materials/dragon_scale.png',
    'conversionStone': 'stones/transmutation.png',
    'refineStone': 'stones/refinement.png',
    'protectStone': 'stones/protection.png',
    'restoreStone': 'stones/restoration.png',
}
# 화면 아이콘 (결과 이름 → 원본): 상단 재화, 하단 메뉴
UI_ICONS = {
    'gold': 'icons/gold.png', 'gem': 'icons/gems.png',
    'nav_forge': 'icons/forge.png', 'nav_hunt': 'icons/hunt.png', 'nav_equip': 'icons/equipment.png',
    'nav_bag': 'icons/inventory.png', 'nav_codex': 'icons/codex.png', 'nav_rank': 'icons/ranking.png',
}
# 대장장이 인물 (등급 순서, data/balance.json smith.grades)
SMITHS = ['smith_01', 'smith_03', 'smith_04', 'smith_05', 'smith_06']
# 연출 이펙트 (결과 이름 → (원본, 크기)): 강화 성공·실패, 사냥 타격
EFFECTS = {
    'enhance_success': ('effects/enhance_success.png', 512),
    'holy_explosion': ('effects/holy_explosion.png', 384),
    'critical_hit': ('effects/critical_hit.png', 256),
    'slash_basic': ('effects/slash_basic.png', 256),
    'slash_combo': ('effects/slash_combo.png', 256),
    'slash_heavy': ('effects/slash_heavy.png', 256),
    # 강화 실패
    'dark_explosion': ('effects/dark_explosion.png', 384),
    'fire_explosion': ('effects/fire_explosion.png', 384),
}
# 활: 단계별 카드 시안(previews/weapon_cards, 어두운 배경)을 오려서 쓴다. divine 은 투명 원본.
BOW_CARDS = ['iron', 'steel', 'ancient', 'mithril', 'glacier', 'dragon']
# 투명 원본이 한 장뿐인 보조장비 (결과 이름 → 원본). 모든 단계에 같은 그림을 쓴다.
SINGLE_ITEMS = {
    'divine_bow': 'weapons/divine_bow.png',
    'divine_quiver': 'shields/divine_quiver.png',
    'divine_tome': 'shields/divine_spellbook.png',
}
# 망치 원본 중 비스듬한 것 → 세우는 각도
HAMMER_TILT = {'abyss': 32, 'divine': 32, 'dragon': 32, 'glacier': 32}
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


def cut_card(im):
    """카드 시안에서 테두리를 잘라내고, 가장자리와 이어진 어두운 무채색 배경을 투명하게 만든다.
    활시위(가는 선)에 막히지 않도록 배경 마스크를 넓혀서 채운 뒤 원래 마스크와 겹치는 곳만 지운다."""
    w, h = im.size
    m = int(w * 0.07)
    im = im.convert('RGB').crop((m, m, w - m, h - m))
    W, H = im.size
    px = im.load()
    like = Image.new('L', (W, H), 0)
    lp = like.load()
    for y in range(H):
        for x in range(W):
            r, g, b = px[x, y]
            hi, lo = max(r, g, b), min(r, g, b)
            if (hi < 85 and hi - lo < 30) or (hi < 70 and hi - lo < 60):
                lp[x, y] = 255
    grown = like.filter(ImageFilter.MaxFilter(5))
    for p in [(x, 0) for x in range(W)] + [(x, H - 1) for x in range(W)] + \
             [(0, y) for y in range(H)] + [(W - 1, y) for y in range(H)]:
        if grown.getpixel(p) == 255:
            ImageDraw.floodfill(grown, p, 128)
    gp = grown.load()
    alpha = Image.new('L', (W, H), 255)
    ap = alpha.load()
    for y in range(H):
        for x in range(W):
            if gp[x, y] == 128 and lp[x, y] == 255:
                ap[x, y] = 0
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert('RGBA')
    out.putalpha(alpha)
    return out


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
    for s in BOW_CARDS:
        im = trim(cut_card(Image.open(SRC / 'previews' / 'weapon_cards' / f'{s}_bow.png')))
        total += save(square(im, ICON_SIZE), f'items/{s}_bow.webp')
        count += 1
    for name, rel in SINGLE_ITEMS.items():
        total += save(square(trim(Image.open(SRC / rel).convert('RGBA')), ICON_SIZE), f'items/{name}.webp')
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
    for rel, name in MONSTER_CUTOUTS:
        im = trim(Image.open(SRC / rel).convert('RGBA'))
        total += save(square(im, MONSTER_SIZE, 0.02), f'monsters/{name}.webp', 82)
        count += 1
    for key, rel in MATERIALS.items():
        total += save(square(trim(Image.open(SRC / rel).convert('RGBA')), 160), f'materials/{key}.webp')
        count += 1
    for key, rel in UI_ICONS.items():
        total += save(square(trim(Image.open(SRC / rel).convert('RGBA')), 128, 0.02), f'icons/{key}.webp')
        count += 1
    for s in SETS:
        # 모루: 2:1 캔버스 아래쪽에 맞춤 (윗면이 코드의 --anvil-top 근처에 오도록)
        im = trim(Image.open(SRC / 'forge_tools' / 'anvils' / f'anvil_{s}.png').convert('RGBA'))
        cw, ch = 480, 240
        k = min(cw / im.width, ch * 0.86 / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        canvas = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        canvas.paste(im, ((cw - im.width) // 2, ch - im.height), im)
        total += save(canvas, f'forge/anvil_{s}.webp', 85)
        # 망치: 머리가 위, 손잡이 끝이 아래 가운데 (120:140 캔버스)
        im = Image.open(SRC / 'forge_tools' / 'hammers' / f'hammer_{s}.png').convert('RGBA')
        if s in HAMMER_TILT:
            im = im.rotate(HAMMER_TILT[s], resample=Image.BICUBIC, expand=True)
        im = trim(im)
        cw, ch = 240, 280
        k = min(cw / im.width, ch / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        canvas = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        canvas.paste(im, ((cw - im.width) // 2, ch - im.height), im)
        total += save(canvas, f'forge/hammer_{s}.webp', 85)
        count += 2
    for key, (rel, size) in EFFECTS.items():
        total += save(square(trim(Image.open(SRC / rel).convert('RGBA')), size, 0.02), f'effects/{key}.webp', 85)
        count += 1
    for i, name in enumerate(SMITHS):
        im = trim(Image.open(SRC / 'characters' / 'blacksmith_candidates' / f'{name}.png').convert('RGBA'))
        total += save(im.resize((round(im.width * 600 / im.height), 600), Image.LANCZOS), f'characters/smith_{i + 1}.webp', 85)
        count += 1
    im = trim(Image.open(SRC / 'characters' / 'blacksmith_thumbs_up.png').convert('RGBA'))
    total += save(im.resize((round(im.width * 600 / im.height), 600), Image.LANCZOS), 'characters/blacksmith.webp', 85)
    count += 1
    print(f'{count} files, {total / 1024:.0f} KB -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
