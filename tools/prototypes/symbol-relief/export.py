"""Fichiers livrés d'un tableau à matière vivante, en AVIF : profondeur, fond prolongé, masque, scènes.

    python export.py --depth cartes --masks masques --out docs-src/static/js/symbol-relief/maps [--symbols ocean,fire]

cartes/<id>-<rôle>.png           profondeur (depth.py) des deux cadrages et des scènes (<id>-scene-<scène>)
cartes/<id>-<rôle>-back.webp     fond prolongé, sa profondeur dans l'alpha (background.py)
masques/<id>-<rôle>.png          matières (masks.py)

Un cadrage pèse environ 22 Ko : le fond n'est gardé net que là où le décalage peut le découvrir.

Une scène, et un cadrage marqué `"back": false`, n'ont pas de fond prolongé : leur profondeur est à **pente bornée**.
Le sujet garde sa forme, la profondeur redescend doucement autour de lui, et le décor s'étire au lieu de se découvrir.
Aucune silhouette fantôme, aucun bord déchiré ; en échange, une droite peinte juste derrière le sujet se courbe un peu,
et c'est l'amplitude qui garde cette courbe invisible.
Dépendances : pip install pillow (11.3 ou plus, pour l'AVIF) numpy scipy
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

CONFIG = Path(__file__).resolve().parents[3] / 'docs-src/config/symbol-matter.json'
BACK_WIDTH = {'hero': 832, 'portrait': 624}
SCENE_SLOPE = .04   # par pixel d'une carte de 512 : au-delà, à l'amplitude 0,5, le décor s'étire du double
VIEW_SLOPE = .018   # par pixel d'une carte de 1024, jusqu'à l'amplitude 0,6
SMALL = 13          # demi-épaisseur, en pixels, sous laquelle un sujet isolé d'une scène reste collé à son décor


def anchored(depth):
    """Oiseau, passant, silhouette lointaine : un petit sujet isolé prend la profondeur de ce qui l'entoure."""
    y, x = np.mgrid[-SMALL:SMALL + 1, -SMALL:SMALL + 1]
    wide = np.pad(depth, SMALL, mode='edge')
    level = ndimage.grey_erosion(wide, footprint=x * x + y * y <= SMALL * SMALL)
    while True:
        grown = np.minimum(ndimage.grey_dilation(level, size=(3, 3)), wide)
        if np.abs(grown - level).max() < 1e-4:
            break
        level = grown
    level = level[SMALL:-SMALL, SMALL:-SMALL]
    small = depth - level > .1
    return np.where(ndimage.binary_dilation(small, iterations=3), level, depth) if small.sum() >= 30 else depth


def bounded(depth, slope, soft):
    """La plus petite carte qui couvre `depth` sans jamais descendre plus vite que `slope` par pixel."""
    steps = [(0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)]
    depth = ndimage.gaussian_filter(depth, .8)
    for _ in range(80):
        wide, grown = np.pad(depth, 2, mode='edge'), depth
        for a, b in steps + [(-a, -b) for a, b in steps]:
            near = wide[2 + a:wide.shape[0] - 2 + a, 2 + b:wide.shape[1] - 2 + b]
            grown = np.maximum(grown, near - slope * np.hypot(a, b))
        if np.abs(grown - depth).max() < 1e-4:
            break
        depth = grown
    return ndimage.gaussian_filter(depth, soft)


def values(image):
    return np.asarray(image, np.float32) / 255


def picture(depth):
    return Image.fromarray((depth * 255).round().clip(0, 255).astype(np.uint8))


def uncovered(depth, size):
    """La bande où le fond peut paraître : autour des sauts de profondeur, sur la portée du décalage (7 % de la largeur)."""
    small = depth.resize((256, round(256 * size[1] / size[0])), Image.BILINEAR)
    high = np.asarray(small.filter(ImageFilter.MaxFilter(5)), np.float32)
    low = np.asarray(small.filter(ImageFilter.MinFilter(5)), np.float32)
    edges = Image.fromarray(((high - low > 14) * 255).astype(np.uint8))
    return edges.filter(ImageFilter.MaxFilter(35)).filter(ImageFilter.GaussianBlur(4)).resize(size, Image.BILINEAR)


def back(source, depth, width):
    image = Image.open(source).convert('RGBA')
    size = (width, round(image.height * width / image.width))
    image = image.resize(size, Image.LANCZOS)
    band = uncovered(depth, size)
    smooth = lambda plane: plane.resize((max(1, size[0] // 48), max(1, size[1] // 48)), Image.BOX).resize(size, Image.BICUBIC)
    colour, alpha = image.convert('RGB'), image.getchannel('A')
    colour, alpha = Image.composite(colour, smooth(colour), band), Image.composite(alpha, smooth(alpha), band)
    colour.putalpha(alpha)
    return colour


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    for name in ('depth', 'masks', 'out'):
        cli.add_argument('--' + name, type=Path, required=True)
    cli.add_argument('--symbols', type=lambda value: value.split(','))
    args = cli.parse_args()
    settings = json.loads(CONFIG.read_text(encoding='utf8'))['symbols']
    for symbol in args.symbols or settings:
        for name, role in (('landscape', 'hero'), ('portrait', 'portrait')):
            stem = f'{symbol}-{role}'
            depth = Image.open(args.depth / f'{stem}.png').convert('L')
            still = settings[symbol][name].get('back') is False
            if still:
                depth = picture(bounded(values(depth), VIEW_SLOPE * 1024 / max(depth.size), 2.2))
            depth.save(args.out / f'{stem}.avif', speed=2, quality=88 if still else 86, subsampling='4:0:0')
            if not still:
                back(args.depth / f'{stem}-back.webp', depth, BACK_WIDTH[role]).save(args.out / f'{stem}-back.avif', speed=2, quality=52, alpha_quality=70)
            if settings[symbol][name].get('zones'):
                Image.open(args.masks / f'{stem}.png').convert('RGB').save(args.out / f'{stem}-matter.avif', speed=2, quality=62, subsampling='4:4:4')
        for scene in settings[symbol]['scenes']:
            depth = Image.open(args.depth / f'{symbol}-scene-{scene}.png').convert('L')
            depth = values(depth.resize((512, round(512 * depth.height / depth.width)), Image.LANCZOS))
            picture(bounded(anchored(depth), SCENE_SLOPE, 1.6)).save(args.out / f'{symbol}-scene-{scene}.avif', speed=2, quality=84, subsampling='4:0:0')
