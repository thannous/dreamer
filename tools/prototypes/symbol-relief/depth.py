#!/usr/bin/env python3
"""Carte de profondeur d'une peinture de l'atlas (blanc = proche), pour le prototype de relief.

Modèle : Depth Anything V2 Small (licence Apache 2.0), version ONNX
https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx
Dépendances : pip install onnxruntime numpy pillow (et scipy pour --back)

    python depth.py model.onnx hero.webp maps/christmas-hero.png
    python depth.py --fine model.onnx hero.webp foo-hero.png          # 1024 px, contours plus nets : fiches à matière vivante
    python depth.py --sample maps/christmas-hero.png 0.84,0.45       # valeur à lire pour symbol-relief.json
    python depth.py --back hero.webp maps/christmas-hero.png maps/christmas-hero-back.webp
    python depth.py --scene model.onnx scene-640.webp maps/christmas-scene-<id>.png    # écrit la carte, affiche ses plans

La sortie est un PNG 8 bits en niveaux de gris, 768 px sur le grand côté (1024 avec --fine) :
- courbe 0,6 pour étaler les plans lointains, que le modèle tasse près du noir ;
- contours dilatés de 2 px puis adoucis : l'étirement d'un décalage tombe dans le fond, pas dans le sujet.
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

LONG_SIDE_MODEL = 1036  # multiple de 14, le pas du modèle
LONG_SIDE_OUT = 768
CURVE = 0.6
SCENE_SIZE = (512, 288)
SCENE_CENTER = (0.25, 0.8, 0.2, 0.8)  # haut, bas, gauche, droite : là où se tient le sujet d'une scène
BACK_LONG_SIDE = 836  # la moitié de la peinture suffit : ce fond est flou par nature
BACK_REACH = 72       # pixels repeints sous les premiers plans, un peu plus que le plus grand décalage
BACK_MIRROR = 28      # portée de la matière reprise en miroir depuis le contour ; au-delà, une teinte fondue
BACK_EDGE = 0.1       # écart de profondeur sur 5 pixels qui signale un contour franc
BACK_STEP = 0.08      # écart toléré avec la profondeur du contour quand on suit l'objet
BACK_FAR = 0.2        # au-delà de cet écart avec le plus lointain alentour, ce n'est plus du fond


def sample(path, point):
    depth = np.asarray(Image.open(path).convert('L'), dtype=np.float32) / 255
    height, width = depth.shape
    x, y = int(point[0] * width), int(point[1] * height)
    return round(float(np.median(depth[max(0, y - 9):y + 9, max(0, x - 9):x + 9])), 3)


def estimate(model, source, target, long_side=LONG_SIDE_OUT, blur=1.8):
    import onnxruntime as ort

    session = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
    image = Image.open(source).convert('RGB')
    scale = LONG_SIDE_MODEL / max(image.size)
    size = tuple(max(14, round(side * scale / 14) * 14) for side in image.size)
    pixels = np.asarray(image.resize(size, Image.BICUBIC), dtype=np.float32) / 255
    pixels = (pixels - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
    depth = session.run(None, {session.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]})[0].squeeze()
    depth = (depth - depth.min()) / (depth.max() - depth.min())
    out = Image.fromarray((depth * 255).astype(np.uint8)).resize(image.size, Image.BICUBIC)
    scale = long_side / max(out.size)
    out = out.resize((round(out.width * scale), round(out.height * scale)), Image.LANCZOS)
    curved = (np.asarray(out, dtype=np.float32) / 255) ** CURVE
    out = Image.fromarray((curved * 255 + 0.5).astype(np.uint8))
    out.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(blur)).save(target, optimize=True)


def scene(model, source, target):
    """Carte d'une scène (512 × 288) et ses deux plans pour la clé `scenes` de symbol-relief.json.

    Une scène n'a pas de point net choisi à la main : le plan net est la profondeur du centre de l'image
    (60e centile, tenu entre 0,2 et 0,6), le fond le 4e centile de toute la carte.
    """
    import os
    import tempfile

    with tempfile.TemporaryDirectory() as folder:
        full = os.path.join(folder, 'depth.png')
        estimate(model, source, full)
        image = Image.open(full).convert('L')
        image.load()
    depth = np.asarray(image, dtype=np.float32) / 255
    height, width = depth.shape
    top, bottom, left, right = SCENE_CENTER
    center = depth[int(height * top):int(height * bottom), int(width * left):int(width * right)]
    image.resize(SCENE_SIZE, Image.LANCZOS).save(target, optimize=True)
    return {'focus': round(float(min(0.6, max(0.2, np.percentile(center, 60)))), 3), 'far': round(float(np.percentile(depth, 4)), 3)}


def spread(values, weight):
    """Comble les trous (poids 0) à partir des seuls points connus, du plus fin au plus large."""
    height, width = weight.shape
    known = values * weight[..., None]
    if min(height, width) <= 2:
        return np.broadcast_to(known.sum((0, 1)) / max(float(weight.sum()), 1e-6), values.shape).copy()
    pad = ((0, height % 2), (0, width % 2))
    sum_w = np.pad(weight, pad).reshape((height + 1) // 2, 2, (width + 1) // 2, 2).sum((1, 3))
    sum_v = np.pad(known, pad + ((0, 0),)).reshape((height + 1) // 2, 2, (width + 1) // 2, 2, -1).sum((1, 3))
    coarse = spread(sum_v / np.maximum(sum_w, 1e-6)[..., None], np.minimum(sum_w, 1))
    up = np.dstack([np.asarray(Image.fromarray(coarse[..., c]).resize((width, height), Image.BILINEAR)) for c in range(coarse.shape[2])])
    return known + up * (1 - weight[..., None])


def back(source, depth_path, target):
    """Arrière-plan prolongé derrière les silhouettes, pour ce qu'un décalage découvre.

    1. Ce qui cache : les objets situés du côté proche d'un contour franc de la carte de profondeur.
    2. On repeint ces zones à partir du seul fond qui les entoure : près du contour, le fond voisin repris
       en miroir (il garde sa matière) ; plus loin, une teinte fondue. Jamais la couleur de l'objet.
    Sortie : WebP, couleur = peinture sans ses premiers plans près des contours, alpha = profondeur de ce
    fond (64 = loin, 255 = proche ; jamais 0, pour que la couleur survive au décodage).
    """
    from scipy import ndimage

    depth_image = Image.open(depth_path).convert('L')
    scale = BACK_LONG_SIDE / max(depth_image.size)
    size = (round(depth_image.width * scale), round(depth_image.height * scale))
    depth = np.asarray(depth_image.resize(size, Image.BICUBIC), dtype=np.float32) / 255
    color = np.asarray(Image.open(source).convert('RGB').resize(size, Image.LANCZOS), dtype=np.float32) / 255
    # Les contours francs (pas les pentes : un sol qui fuit n'en est pas un), côté proche…
    high, low = ndimage.maximum_filter(depth, 5), ndimage.minimum_filter(depth, 5)
    hidden = (high - low > BACK_EDGE) & (depth > (high + low) / 2)
    # … puis l'objet qui s'y rattache, tant que sa profondeur reste celle du contour.
    level = np.where(hidden, depth, -1).astype(np.float32)
    for _ in range(BACK_REACH):
        around = ndimage.maximum_filter(level, 3)
        join = ~hidden & (around >= 0) & (np.abs(depth - around) <= BACK_STEP)
        level = np.where(join, around, level)
        hidden |= join
    hidden = ndimage.binary_dilation(hidden, iterations=4)
    # Le fond, c'est ce qu'il y a de plus lointain alentour : lui seul sert à repeindre.
    far = ndimage.minimum_filter(depth, 2 * BACK_REACH + 1)
    smooth = spread(color, ~hidden * np.where(depth <= far + BACK_FAR, 1, 0.02).astype(np.float32))
    distance, (near_y, near_x) = ndimage.distance_transform_edt(hidden, return_indices=True)
    rows, cols = np.indices(depth.shape)
    mirror_y = np.clip(2 * near_y - rows, 0, size[1] - 1)
    mirror_x = np.clip(2 * near_x - cols, 0, size[0] - 1)
    usable = ~hidden[mirror_y, mirror_x] & (depth[mirror_y, mirror_x] <= far + BACK_FAR)
    detail = np.clip(1 - distance / BACK_MIRROR, 0, 1) * usable
    rgb = smooth * (1 - detail[..., None]) + color[mirror_y, mirror_x] * detail[..., None]
    rgb = np.where(hidden[..., None], rgb, color)
    image = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8))
    soft = np.asarray(Image.fromarray((hidden * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)), dtype=np.float32)[..., None] / 255
    rgb = np.asarray(image, dtype=np.float32) * (1 - soft) + np.asarray(image.filter(ImageFilter.GaussianBlur(1.6)), dtype=np.float32) * soft
    behind = np.where(hidden, far, depth)
    alpha = np.asarray(Image.fromarray((behind * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), dtype=np.float32)
    out = np.dstack([rgb, 64 + alpha * (191 / 255)])
    Image.fromarray((out + 0.5).astype(np.uint8), 'RGBA').save(target, quality=82, method=6, exact=True)


if __name__ == '__main__':
    if len(sys.argv) == 5 and sys.argv[1] == '--back':
        back(*sys.argv[2:])
    elif len(sys.argv) == 5 and sys.argv[1] == '--scene':
        print(scene(*sys.argv[2:]))
    elif len(sys.argv) == 5 and sys.argv[1] == '--fine':
        estimate(*sys.argv[2:], long_side=1024, blur=1.0)
    elif len(sys.argv) == 4 and sys.argv[1] == '--sample':
        print(sample(sys.argv[2], [float(v) for v in sys.argv[3].split(',')]))
    elif len(sys.argv) == 4:
        estimate(*sys.argv[1:])
    else:
        sys.exit(__doc__)
