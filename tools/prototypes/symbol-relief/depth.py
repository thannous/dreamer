#!/usr/bin/env python3
"""Carte de profondeur d'une peinture de l'atlas (blanc = proche), pour le prototype de relief.

Modèle : Depth Anything V2 Small (licence Apache 2.0), version ONNX
https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx
Dépendances : pip install onnxruntime numpy pillow

    python depth.py model.onnx hero.webp depth/christmas-hero.png
    python depth.py --sample depth/christmas-hero.png 0.84,0.45      # valeur à lire pour relief.json

La sortie est un PNG 8 bits en niveaux de gris, 768 px sur le grand côté :
- courbe 0,6 pour étaler les plans lointains, que le modèle tasse près du noir ;
- contours dilatés de 2 px puis adoucis : l'étirement d'un décalage tombe dans le fond, pas dans le sujet.
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

LONG_SIDE_MODEL = 1036  # multiple de 14, le pas du modèle
LONG_SIDE_OUT = 768
CURVE = 0.6


def sample(path, point):
    depth = np.asarray(Image.open(path).convert('L'), dtype=np.float32) / 255
    height, width = depth.shape
    x, y = int(point[0] * width), int(point[1] * height)
    return round(float(np.median(depth[max(0, y - 9):y + 9, max(0, x - 9):x + 9])), 3)


def estimate(model, source, target):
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
    scale = LONG_SIDE_OUT / max(out.size)
    out = out.resize((round(out.width * scale), round(out.height * scale)), Image.LANCZOS)
    curved = (np.asarray(out, dtype=np.float32) / 255) ** CURVE
    out = Image.fromarray((curved * 255 + 0.5).astype(np.uint8))
    out.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.8)).save(target, optimize=True)


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == '--sample':
        print(sample(sys.argv[2], [float(v) for v in sys.argv[3].split(',')]))
    elif len(sys.argv) == 4:
        estimate(*sys.argv[1:])
    else:
        sys.exit(__doc__)
