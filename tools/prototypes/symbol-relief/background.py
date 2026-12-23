"""Fond prolongé des tableaux à matière vivante : ce que cachent les silhouettes, repeint par un modèle de remplissage.

Quand la caméra glisse, un objet proche découvre un fond que la peinture ne contient pas. Le modèle le peint, à
condition de ne plus voir l'objet : chaque sujet dont le contour est un saut de profondeur est d'abord détouré en
entier, sinon il en repeint des morceaux (un visage, une aile) qui réapparaissent en fantômes. Le remplissage se fait
surface par surface : pour chaque pixel que la caméra peut découvrir, on lit la profondeur de ce qui affleure de
l'autre côté du contour, et l'on cache tout ce qui est plus proche. Une goutte devant un buste découvre le buste, pas
le ciel. Le sol qui passe sous un sujet reste visible : il donne au remplissage sa teinte et ses lignes.

    python background.py --paintings peintures --depth cartes --out cartes --lama-code lama --lama-weights best.ckpt

peintures/<id>-<hero|portrait>.webp, cartes/<id>-<hero|portrait>.png -> <sortie>/<id>-<hero|portrait>-back.webp
(couleur du fond ; alpha = sa profondeur, 64 = loin, 255 = proche). export.py en tire les fichiers livrés.

Modèles, licence Apache 2.0, carte graphique nécessaire : SAM 2.1 large (détourage) et big-lama (remplissage).
`--lama-code` est une copie de https://github.com/advimman/lama, `--lama-weights` le fichier models/best.ckpt de
big-lama. Dépendances : pip install torch transformers kornia numpy scipy pillow
"""
import argparse
import importlib.util
import pickle
import sys
import types
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from scipy import ndimage
from transformers import Sam2Model, Sam2Processor

from depth import spread

LONG_SIDE = 836     # la moitié de la peinture suffit : ce fond n'apparaît qu'en bande étroite
SHIFT = 24          # plus grand décalage possible à cette taille, en pixels
EDGE = .08          # écart de profondeur sur 5 pixels qui signale un contour franc
FRINGE = 7          # marge prise autour des contours : cheveux, flou de la touche
SLICE = .08         # épaisseur d'une tranche de profondeur remplie d'un seul coup
MARGIN = .05        # au-delà de cet écart, un pixel est devant la tranche
REACH = 130         # on ne cache pas ce qui est plus loin que cela, en pixels : le modèle a besoin de repères


class _Ignored:
    """Remplace tout objet du fichier de poids qui n'est pas un tenseur : aucun code du fichier n'est exécuté."""
    def __init__(self, *args, **kwargs): pass
    def __setstate__(self, state): pass
    def __setitem__(self, key, value): pass
    def append(self, value): pass
    def extend(self, values): pass
    def __call__(self, *args, **kwargs): return _Ignored()


class _Tensors(pickle.Unpickler):
    def find_class(self, module, name):
        allowed = {('collections', 'OrderedDict'), ('torch._utils', '_rebuild_tensor_v2'), ('torch._utils', '_rebuild_parameter')}
        return super().find_class(module, name) if (module, name) in allowed or (module == 'torch' and name.endswith('Storage')) else _Ignored


def load_lama(code, weights):
    package = 'saicinpainting.training.modules'
    for name in ('saicinpainting', 'saicinpainting.training', package):
        sys.modules.setdefault(name, types.ModuleType(name)).__path__ = []
    utils = types.ModuleType('saicinpainting.utils')
    utils.get_shape = lambda value: value
    sys.modules['saicinpainting.utils'] = utils
    for name in ('depthwise_sep_conv', 'multidilated_conv', 'spatial_transform', 'squeeze_excitation', 'base', 'ffc'):
        file = next(p for p in (Path(code) / 'saicinpainting/training/modules' / f'{name}.py', Path(code) / f'{name}.py') if p.exists())
        spec = importlib.util.spec_from_file_location(f'{package}.{name}', file)
        module = importlib.util.module_from_spec(spec)
        sys.modules[f'{package}.{name}'] = module
        spec.loader.exec_module(module)
    plain, fourier = dict(ratio_gin=0, ratio_gout=0, enable_lfu=False), dict(ratio_gin=.75, ratio_gout=.75, enable_lfu=False)
    net = sys.modules[f'{package}.ffc'].FFCResNetGenerator(
        4, 3, ngf=64, n_downsampling=3, n_blocks=18, add_out_act='sigmoid',
        init_conv_kwargs=plain, downsample_conv_kwargs=plain, resnet_conv_kwargs=fourier)
    if Path(weights).suffix == '.safetensors':  # le générateur seul, déjà extrait
        from safetensors.torch import load_file
        state = load_file(weights)
    else:
        reader = types.ModuleType('tensors_only')
        reader.Unpickler, reader.load = _Tensors, lambda file, **options: _Tensors(file, **options).load()
        state = torch.load(weights, map_location='cpu', weights_only=False, pickle_module=reader)['state_dict']
        state = {key[10:]: value for key, value in state.items() if key.startswith('generator.') and torch.is_tensor(value)}
    net.load_state_dict(state)
    return net.cuda().eval()


@torch.inference_mode()
def fill(net, colour, hidden):
    h, w = hidden.shape
    pad = (0, -w % 8, 0, -h % 8)
    image = torch.nn.functional.pad(torch.from_numpy(np.ascontiguousarray(colour, np.float32)).permute(2, 0, 1)[None].cuda(), pad, 'reflect')
    mask = torch.nn.functional.pad(torch.from_numpy(hidden.astype(np.float32))[None, None].cuda(), pad, 'reflect')
    image = net(torch.cat([image * (1 - mask), mask], 1)) * mask + image * (1 - mask)
    return image[0, :, :h, :w].permute(1, 2, 0).float().cpu().numpy()


def edges(depth):
    high, low = ndimage.maximum_filter(depth, 5), ndimage.minimum_filter(depth, 5)
    return high, low, high - low


def band(depth, reach):
    """Bande cachée le long des contours, côté proche, large du décalage possible × reach ; et sa part vraiment utile.

    Elle s'arrête au sol : l'eau qui fuit vers l'horizon derrière une tête n'est pas la tête.
    """
    high, low, jump = edges(depth)
    rim = (jump > EDGE) & (depth > (high + low) / 2)
    useful = np.where(rim, SHIFT * jump + FRINGE, 0).astype(np.float32)
    budget, level = useful * reach, np.where(rim, low + np.maximum(.04, .4 * jump), 9).astype(np.float32)
    for _ in range(int((SHIFT + FRINGE) * reach)):
        spent, floor, used = ndimage.maximum_filter(budget, 3) - 1, ndimage.minimum_filter(level, 3), ndimage.maximum_filter(useful, 3) - 1
        join = (spent > budget) & (depth > floor) & (spent > 0)
        if not join.any():
            break
        useful = np.where((used > useful) & (depth > floor) & (used > 0), used, useful)
        budget, level = np.where(join, spent, budget), np.where(join, np.minimum(level, floor), level)
    return ndimage.binary_dilation(budget > 0, iterations=2), ndimage.binary_dilation(useful > 0, iterations=2)


class Cutter:
    def __init__(self, name):
        self.processor, self.model = Sam2Processor.from_pretrained(name), Sam2Model.from_pretrained(name).cuda().eval()

    @torch.inference_mode()
    def subjects(self, image, depth, known=None):
        """Les objets entiers dont le contour est un saut de profondeur, hors de ceux déjà trouvés (`known`)."""
        high, low, jump = edges(depth)
        found = []
        near = ndimage.binary_dilation((jump > EDGE) & (depth > (high + low) / 2), iterations=9)
        inside = near & ~ndimage.binary_dilation(jump > .05, iterations=3) & (depth > ndimage.minimum_filter(depth, 31) + .07)
        if known is not None:
            inside &= ~known
        ys, xs = np.nonzero(inside)
        if len(xs) < 30:
            return found
        # Des points bien répartis, juste à l'intérieur des contours : un objet par point.
        spots = np.stack([xs, ys], 1).astype(np.float32)
        spots = spots[np.random.default_rng(3).choice(len(spots), min(len(spots), 4000), replace=False)]
        spot, away, chosen = spots[np.argmax(depth[spots[:, 1].astype(int), spots[:, 0].astype(int)])], np.full(len(spots), 1e9), []
        for _ in range(22):
            chosen.append(spot.tolist())
            away = np.minimum(away, ((spots - spot) ** 2).sum(1))
            spot = spots[int(away.argmax())]
            if away.max() < 28 ** 2:
                break
        inputs = self.processor(images=image, input_points=[[[p] for p in chosen]], input_labels=[[[1]] * len(chosen)], return_tensors='pt').to('cuda')
        output = self.model(**inputs, multimask_output=True)
        masks = self.processor.post_process_masks(output.pred_masks.cpu(), inputs['original_sizes'].cpu())[0].numpy() > 0
        scores, sharp = output.iou_scores[0].cpu().numpy(), ndimage.binary_dilation(jump > .06, iterations=3)
        for options, marks in zip(masks, scores):
            for k in np.argsort(-marks):
                mask = options[k]
                if marks[k] < .72 or not .0008 <= mask.mean() <= .5:
                    continue
                outline = mask & ~ndimage.binary_erosion(mask, iterations=2)
                outline[:3] = outline[-3:] = False
                outline[:, :3] = outline[:, -3:] = False
                if outline.sum() < 20:
                    continue
                around = ndimage.binary_dilation(mask, iterations=9) & ~ndimage.binary_dilation(mask, iterations=4)
                clean = (outline & sharp).sum() / outline.sum()
                # La lune derrière des branches a des sauts tout autour, mais elle est au loin : ce n'est pas un sujet.
                if np.median(depth[mask]) < np.percentile(depth[around], 20) + .1:
                    continue
                # Deux corps enlacés : leur frontière commune n'est pas un saut, l'ensemble reste devant ce qui l'entoure.
                if clean > .45 or (clean > .22 and np.median(depth[mask]) > np.median(depth[around]) + .05):
                    found.append(mask)
                    break
        return found


def grow(mask, steps=6):
    return ndimage.binary_dilation(mask, iterations=steps)


def stands_out(depth, mask):
    """Vrai si l'objet passe devant ce qui l'entoure sur une bonne part de son contour ; le sol sous un sujet, lui, est derrière ou à niveau.

    Un sol qui fuit vers l'horizon s'approche aussi, mais en pente : on retire du saut ce que la pente explique déjà
    juste à l'intérieur du contour.
    """
    def around(where, size):
        share = ndimage.uniform_filter(where.astype(np.float32), size)
        return ndimage.uniform_filter(depth * where, size) / np.maximum(share, 1e-3), share
    inner = {steps: ndimage.binary_erosion(mask, iterations=steps, border_value=1) for steps in (1, 2, 4, 8)}
    outline = mask & ~inner[2]
    outline[:4] = outline[-4:] = False
    outline[:, :4] = outline[:, -4:] = False
    if not outline.any():
        return False
    rim, deeper, outside = around(inner[1] & ~inner[4], 9)[0], around(inner[4] & ~inner[8], 17), around(grow(mask, 5) & ~grow(mask, 2), 11)[0]
    slope = np.where(deeper[1] > .02, np.maximum(deeper[0] - rim, 0) * 1.6, 0)
    step = (rim - outside - slope)[outline]
    return (step > .05).mean() > max(.3, 1.5 * (step < -.05).mean())


def slices(beyond, where):
    """Coupe les profondeurs découvertes en tranches d'au plus SLICE, là où il y en a ; onze au plus."""
    values, found = np.sort(beyond[where]), []
    while len(values):
        count = np.searchsorted(values, values[0] + SLICE, 'right')
        found.append((float(values[0]), float(values[count - 1]), count))
        values = values[count:]
    while len(found) > 11:
        k = min(range(len(found) - 1), key=lambda i: found[i][2] + found[i + 1][2] + 1e6 * max(found[i + 1][1] - found[i][0] - .17, 0))
        _, end, count = found.pop(k + 1)
        found[k] = (found[k][0], end, found[k][2] + count)
    return found


def background(net, cutter, painting, depth_image):
    scale = LONG_SIDE / max(painting.size)
    size = (round(painting.width * scale), round(painting.height * scale))
    small = painting.resize(size, Image.LANCZOS)
    colour = np.asarray(small, np.float32) / 255
    depth = np.clip(np.asarray(depth_image.convert('F').resize(size, Image.BICUBIC), np.float32) / 255, 0, 1)
    narrow, useful = band(depth, 2.2)
    keep = grow(useful, 10)
    filled, level = colour, depth
    if useful.any():
        # Chaque objet : sa profondeur, son détourage, le même un peu élargi.
        found = cutter.subjects(small, depth)
        for _ in range(2):  # un petit personnage au milieu d'un grand décor échappe aux premiers points
            more = cutter.subjects(small, depth, np.logical_or.reduce([grow(mask, 4) for mask in found])) if found else []
            if not more:
                break
            found += more
        subjects = [(float(np.percentile(depth[mask], 15)), mask, grow(mask)) for mask in found if stands_out(depth, mask)]
        everything = np.logical_or.reduce([wide for _, _, wide in subjects]) if subjects else np.zeros(depth.shape, bool)

        # `beyond` : la profondeur de la surface qui affleure de l'autre côté du contour le plus proche ; `across` : le même
        # point, reculé de quelques pixels, où l'on est franchement sur cette surface et plus dans le contour.
        high, low, jump = edges(depth)
        far_side, near_side = (jump > EDGE) & (depth <= (high + low) / 2), (jump > EDGE) & (depth > (high + low) / 2)
        across = tuple(ndimage.distance_transform_edt(~far_side, return_indices=True)[1])
        beyond = np.minimum(low[across], low)
        clear = grow(far_side, 9) & ~grow(near_side, 5)
        if clear.any():
            across = tuple(ndimage.distance_transform_edt(~clear, return_indices=True)[1][(slice(None), *across)])
        nearest = ndimage.maximum_filter(depth, 11)
        smooth = (ndimage.maximum_filter(depth, 3) - ndimage.minimum_filter(depth, 3) < .035) & ~everything & ~narrow
        grounds = ndimage.label(smooth, np.ones((3, 3)))[0]

        total, sum_colour, sum_level = np.zeros(depth.shape), np.zeros(colour.shape), np.zeros(depth.shape)
        for start, end, _ in slices(beyond, keep):
            here = keep & (beyond >= start) & (beyond <= end)
            ahead, cut = nearest > end + MARGIN, np.zeros(depth.shape, bool)
            for front, mask, wide in subjects:
                inside = here & wide & (depth > beyond + .05)
                if (front > end + .03 and mask[across][here].mean() < .2) or (inside.any() and mask[across][inside].mean() < .4):
                    cut |= wide
            # Le sol de la même surface, suivi de proche en proche sans franchir ni contour ni sujet.
            border = grow(here, 14) & smooth & (depth >= start - MARGIN) & (depth <= end + MARGIN)
            ground = np.isin(grounds, np.setdiff1d(np.unique(grounds[border]), [0]))
            missed = here & ~cut & (depth > end + MARGIN)
            distance = ndimage.distance_transform_edt(~here)
            hole = ndimage.distance_transform_edt(~missed) if missed.mean() > .002 else np.full(depth.shape, 1e9)
            for reach in (REACH, REACH * .7, REACH * .45, 40):
                hidden = (ahead & (distance < reach) & (~ground | (hole < 60))) | cut | (narrow & (nearest > end + .02) & (depth > end))
                if hidden.mean() < .88:
                    break
            weight = ~hidden * np.where((depth <= end + MARGIN) | ground, 1 + 1e-4, 1e-4)
            behind = np.clip(spread(depth[..., None], weight.astype(np.float32))[..., 0], np.maximum(beyond - .1, 0), beyond + .12)
            behind = np.minimum(np.where(hidden, behind, depth), depth)
            share = ndimage.gaussian_filter(here.astype(np.float32), 2) + 1e-6 * here
            total += share
            sum_colour += (fill(net, colour, hidden) if hidden.any() else colour) * share[..., None]
            sum_level += behind * share
        done = total > 1e-7
        filled = np.where(done[..., None], sum_colour / np.maximum(total, 1e-7)[..., None], colour)
        level = np.where(done, sum_level / np.maximum(total, 1e-7), depth)

    # Loin des contours, ce fond ne sert jamais : une teinte fondue y pèse moins lourd.
    keep = keep.astype(np.float32)
    soft = ndimage.gaussian_filter(keep, 3)[..., None]
    flat = spread(filled.astype(np.float32), keep) if keep.any() else filled
    filled = np.clip(filled * soft + flat * (1 - soft), 0, 1)
    level = np.clip(ndimage.gaussian_filter(level, 1.5), 0, 1)
    return Image.fromarray(np.dstack([filled * 255, 64 + level * 191]).round().astype(np.uint8), 'RGBA')


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    for name in ('paintings', 'depth', 'out', 'lama-code', 'lama-weights'):
        cli.add_argument('--' + name, type=Path, required=True)
    cli.add_argument('--symbols', type=lambda value: value.split(','))
    cli.add_argument('--sam', default='facebook/sam2.1-hiera-large')
    args = cli.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    lama, sam = load_lama(args.lama_code, args.lama_weights), Cutter(args.sam)
    names = [f'{symbol}-{role}' for symbol in args.symbols or () for role in ('hero', 'portrait')]
    for name in names or sorted(file.stem for file in args.paintings.glob('*.webp') if file.stem.endswith(('-hero', '-portrait'))):
        result = background(lama, sam, Image.open(args.paintings / f'{name}.webp').convert('RGB'), Image.open(args.depth / f'{name}.png').convert('L'))
        result.save(args.out / f'{name}-back.webp', lossless=True, quality=30, method=2, exact=True)
        print(name, flush=True)
