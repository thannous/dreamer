"""Masques des matières : peint les zones décrites dans docs-src/config/symbol-matter.json.

Un masque par cadrage : rouge, vert et bleu = zones 0, 1 et 2, 512 px de large (paysage) ou 384 (portrait).
Modèles : Grounding DINO base (formes `text`) et SAM 2.1 large (contours), licence Apache 2.0, carte graphique
conseillée. Dépendances : pip install torch transformers numpy pillow

    python masks.py --paintings peintures --depth cartes --out masques [--symbols ocean,fire]

peintures/<id>-<hero|portrait>.webp et cartes/<id>-<hero|portrait>.<avif|png>.

Une zone part de sa première forme, puis chacune ajoute (`op` "add", par défaut), croise ("and") ou retire ("not") :
    {"text": "sea water", "threshold": 0.27}   ce que le modèle reconnaît
    {"points": [[x, y]], "out": [[x, y]]}      l'objet sous ces points
    {"box": [x0, y0, x1, y1], "sam": true}     l'objet de la boîte (sans "sam" : la boîte elle-même)
    {"polygon": [[x, y]]}  {"ellipse": [cx, cy, rx, ry], "soft": 0.5}  {"line": [x0, y0, x1, y1, épaisseur]}
    {"luma": [a, b]}  {"depth": [a, b]}  {"bright": [a, b]}     clarté, profondeur, points plus clairs que leur voisinage
`feather` fond le bord (vers l'intérieur si `hard`), `spread` fait déborder la zone ; x, y et rayons de 0 à 1.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFilter
from transformers import AutoProcessor, GroundingDinoForObjectDetection, Sam2Model, Sam2Processor

CONFIG = Path(__file__).resolve().parents[3] / 'docs-src/config/symbol-matter.json'
FRAMINGS = {'landscape': ('hero', 512), 'portrait': ('portrait', 384)}
MEASURED = {'luma', 'depth', 'bright'}  # Tranches de valeurs : elles n'ont pas de contour à élargir.
DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'


def ramp(value, low, high):
    return np.clip((value - low) / max(high - low, 1e-3), 0, 1)


@torch.inference_mode()
def blur(mask, radius):
    if radius <= .2:
        return mask
    n = int(np.ceil(radius * 3))
    kernel = torch.exp(-.5 * (torch.arange(-n, n + 1, device=DEVICE).float() / radius) ** 2)
    kernel /= kernel.sum()
    image = torch.from_numpy(np.ascontiguousarray(np.clip(mask, 0, 1), np.float32)).to(DEVICE)[None, None]
    pad, conv = torch.nn.functional.pad, torch.nn.functional.conv2d
    image = conv(pad(image, (n, n, 0, 0), mode='replicate'), kernel[None, None, None])
    return conv(pad(image, (0, 0, n, n), mode='replicate'), kernel[None, None, :, None])[0, 0].cpu().numpy()


def grow(mask, radius):
    size = 2 * max(1, round(radius)) + 1
    image = torch.from_numpy(np.ascontiguousarray(mask))[None, None]
    pool = torch.nn.functional.max_pool2d
    return pool(pool(image, (size, 1), 1, (size // 2, 0)), (1, size), 1, (0, size // 2))[0, 0].numpy()


class Painter:
    def __init__(self, dino, sam):
        self.words = AutoProcessor.from_pretrained(dino)
        self.finder = GroundingDinoForObjectDetection.from_pretrained(dino).to(DEVICE).eval()
        self.outlines = Sam2Processor.from_pretrained(sam)
        self.cutter = Sam2Model.from_pretrained(sam).to(DEVICE).eval()

    def load(self, painting, depth):
        image = Image.open(painting).convert('RGB')
        width = min(image.width, 1024)
        self.image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        self.depth = np.asarray(Image.open(depth).convert('L').resize(self.image.size, Image.BILINEAR), np.float32) / 255

    @torch.inference_mode()
    def cut(self, **prompt):
        inputs = self.outlines(images=self.image, return_tensors='pt', **prompt).to(DEVICE)
        found = self.cutter(**inputs, multimask_output=False)
        masks = self.outlines.post_process_masks(found.pred_masks.cpu(), inputs['original_sizes'].cpu())[0][:, 0].numpy()
        return (masks > 0).any(0).astype(np.float32)

    @torch.inference_mode()
    def find(self, text, threshold):
        inputs = self.words(images=self.image, text=text.lower().rstrip('.') + '.', return_tensors='pt').to(DEVICE)
        found = self.words.post_process_grounded_object_detection(
            self.finder(**inputs), inputs.input_ids, threshold=threshold, text_threshold=.2, target_sizes=[self.image.size[::-1]])[0]
        boxes = found['boxes'].cpu().tolist()
        return self.cut(input_boxes=[boxes]) if boxes else np.zeros(self.image.size[::-1], np.float32)

    def shape(self, shape):
        w, h = self.image.size
        at = lambda point: [point[0] * w, point[1] * h]
        grey = self.image.convert('L')
        if 'text' in shape:
            return self.find(shape['text'], shape.get('threshold', .27))
        if 'points' in shape:
            out = shape.get('out', [])
            labels = [1] * len(shape['points']) + [0] * len(out)
            return self.cut(input_points=[[[at(p) for p in shape['points'] + out]]], input_labels=[[labels]])
        if 'box' in shape:
            x0, y0, x1, y1 = shape['box']
            if shape.get('sam'):
                return self.cut(input_boxes=[[at((x0, y0)) + at((x1, y1))]])
            mask = np.zeros((h, w), np.float32)
            mask[int(max(y0, 0) * h):int(np.ceil(y1 * h)), int(max(x0, 0) * w):int(np.ceil(x1 * w))] = 1
            return mask
        if 'ellipse' in shape:
            cx, cy, rx, ry = shape['ellipse']
            y, x = np.mgrid[0:h, 0:w]
            return np.clip((1 - np.sqrt(((x / w - cx) / rx) ** 2 + ((y / h - cy) / ry) ** 2)) / shape.get('soft', .5), 0, 1).astype(np.float32)
        if 'luma' in shape:
            return ramp(np.asarray(grey, np.float32) / 255, *shape['luma'])
        if 'depth' in shape:
            low, high = shape['depth']
            return ((self.depth >= low) & (self.depth <= high)).astype(np.float32)
        if 'bright' in shape:
            around = np.asarray(grey.filter(ImageFilter.GaussianBlur(w * .012)), np.float32)
            return ramp((np.asarray(grey, np.float32) - around) / 255, *shape['bright'])
        canvas = Image.new('L', (w, h))
        if 'polygon' in shape:
            ImageDraw.Draw(canvas).polygon([tuple(at(p)) for p in shape['polygon']], fill=255)
        else:
            x0, y0, x1, y1, thick = shape['line']
            ImageDraw.Draw(canvas).line([(x0 * w, y0 * h), (x1 * w, y1 * h)], fill=255, width=max(1, round(thick * w)))
        return np.asarray(canvas, np.float32) / 255

    def zone(self, zone):
        w, h = self.image.size
        feather, hard = zone.get('feather', .012), zone.get('hard', True)
        margin = max(.004, feather * (.35 if hard else 1.1)) * w
        mask = np.zeros((h, w), np.float32)
        for rank, shape in enumerate(zone['mask']):
            value, op = self.shape(shape), shape.get('op', 'add')
            # Une forme retirée l'est avec une marge : sinon le fondu mord sur elle et une lune laisse un anneau dans les nuages.
            if op == 'not' and rank and not MEASURED & set(shape):
                value = grow(value, margin)
            mask = np.maximum(mask, value) if op == 'add' or rank == 0 else np.minimum(mask, value) if op == 'and' else mask * (1 - value)
        spread = zone.get('spread', 0) * w
        if spread:
            return blur(np.clip(blur(mask, spread) * 2.2, 0, 1), feather * w)
        return np.clip(blur(mask, feather * w) * 2 - 1, 0, 1) if hard else blur(mask, feather * w)

    def paint(self, zones, width):
        w, h = self.image.size
        size = (width, round(h * width / w))
        planes = [Image.fromarray((np.clip(self.zone(zone), 0, 1) * 255).astype(np.uint8)).resize(size, Image.BOX) for zone in zones]
        for zone, plane in zip(zones, planes):
            if not plane.getextrema()[1]:
                raise ValueError(f'zone « {zone["kind"]} » vide : la forme ne trouve rien')
        return Image.merge('RGB', planes + [Image.new('L', size)] * (3 - len(planes)))


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    for name in ('paintings', 'depth', 'out'):
        cli.add_argument('--' + name, type=Path, required=True)
    cli.add_argument('--symbols', type=lambda value: value.split(','))
    cli.add_argument('--dino', default='IDEA-Research/grounding-dino-base')
    cli.add_argument('--sam', default='facebook/sam2.1-hiera-large')
    args = cli.parse_args()
    settings = json.loads(CONFIG.read_text(encoding='utf8'))['symbols']
    args.out.mkdir(parents=True, exist_ok=True)
    painter = Painter(args.dino, args.sam)
    for symbol in args.symbols or settings:
        for name, (role, width) in FRAMINGS.items():
            zones = settings[symbol][name].get('zones')
            if not zones:
                continue
            painter.load(args.paintings / f'{symbol}-{role}.webp', next(args.depth.glob(f'{symbol}-{role}.*')))
            painter.paint(zones, width).save(args.out / f'{symbol}-{role}.png')
        print(symbol, flush=True)
