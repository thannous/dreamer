"""Split the Constellation painting into the layers its living scene needs.

  python scripts/place/build_lake_layers.py [preview_dir]

- lake-night.webp : the painting without its moon and without the moon's path on the water
- lake-moon.webp  : only that light, on black, so the scene can add it back anywhere
- lake-map.png    : R nearness (parallax), G water, B mist

Nothing is generated: every pixel comes from assets/worlds/constellation-v2.webp.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "assets/worlds/constellation-v2.webp"
OUT = ROOT / "assets/places"
HORIZON = 768
MOON = (528, 334)

painting = cv2.imread(str(SOURCE)).astype(np.float32)
H, W = painting.shape[:2]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
rng = np.random.default_rng(7)


def smooth(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)


# --- Sky: fill the moon from the ring of sky around it, then give the fill the same grain.
clean = painting.copy()
hole = (np.hypot(xx - MOON[0], yy - MOON[1]) < 104).astype(np.uint8)
small = cv2.resize(painting, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
small_hole = cv2.dilate(cv2.resize(hole, (W // 4, H // 4), interpolation=cv2.INTER_NEAREST), np.ones((3, 3), np.uint8))
filled = cv2.inpaint(np.clip(small, 0, 255).astype(np.uint8), small_hole, 24, cv2.INPAINT_TELEA).astype(np.float32)
filled = cv2.GaussianBlur(cv2.resize(filled, (W, H), interpolation=cv2.INTER_CUBIC), (0, 0), 9)
grain = painting - cv2.GaussianBlur(painting, (0, 0), 3)
# Borrowed from the empty sky above. Around a star the grain is dropped with its whole
# surroundings: only its brightest pixels gone, a constellation leaves its drawing behind.
grain = np.roll(grain, 212, axis=0)
starry = cv2.dilate((np.abs(grain).max(axis=2) > 9).astype(np.uint8), np.ones((25, 25), np.uint8))
grain *= 1 - cv2.GaussianBlur(starry.astype(np.float32), (0, 0), 4)[..., None]
sky_mask = smooth(116, 92, np.hypot(xx - MOON[0], yy - MOON[1]))[..., None]
clean = clean * (1 - sky_mask) + (filled + grain) * sky_mask

# --- Water: each row under the moon takes the tone of its two banks and their ripples.
LEFT, RIGHT = 400, 662
for y in range(HORIZON - 2, 1190):
    row = painting[y]
    bank_l = row[LEFT - 46:LEFT].mean(axis=0)
    bank_r = row[RIGHT:RIGHT + 46].mean(axis=0)
    t = np.linspace(0, 1, RIGHT - LEFT)[:, None]
    base = bank_l * (1 - t) + bank_r * t
    # Open water only: further right, the far cabin's lamps would leave a second reflection.
    open_water = row[RIGHT:RIGHT + 160]
    side = np.concatenate([open_water, open_water[::-1]])[:RIGHT - LEFT]
    ripple = side - cv2.GaussianBlur(side.reshape(1, -1, 3), (0, 0), 30).reshape(-1, 3)
    edge = np.minimum(smooth(0, 0.16, t), smooth(1, 0.84, t))
    clean[y, LEFT:RIGHT] = row[LEFT:RIGHT] * (1 - edge) + (base + ripple * 0.8) * edge

clean = np.clip(clean, 0, 255)
light = np.clip(painting - clean, 0, 255)
near_moon = smooth(150, 84, np.hypot(xx - MOON[0], yy - MOON[1]))
on_water = smooth(HORIZON - 3, HORIZON + 2, yy) * smooth(1190, 1040, yy)
light *= np.maximum(near_moon, on_water)[..., None]
# The faintest light is grain, not moon: it fades out instead of being cut along its edge.
light *= smooth(3, 11, cv2.GaussianBlur(light.max(axis=2), (0, 0), 3))[..., None]

# --- Map. Water comes nearer towards the viewer; the two banks stand before the mountains.
water = smooth(HORIZON - 1, HORIZON + 10, yy)
shore_l = smooth(330, 262, xx) * smooth(505, 560, yy) * smooth(784, 770, yy)
shore_r = smooth(690, 860, xx) * smooth(600, 650, yy) * smooth(766, 752, yy)
ridge = smooth(520, 700, yy) * smooth(HORIZON + 4, HORIZON - 8, yy)
near = 0.06 + 0.16 * ridge
near = np.maximum(near, 0.52 * shore_l)
near = np.maximum(near, 0.40 * shore_r)
near = np.maximum(near, water * (0.30 + 0.70 * np.clip((yy - HORIZON) / (H - HORIZON), 0, 1) ** 0.8))
water *= 1 - smooth(320, 290, xx) * smooth(786, 772, yy)
mist = np.exp(-((yy - 716) / 58) ** 2) * (1 - 0.72 * shore_l) * (1 - 0.35 * shore_r)
maps = np.dstack([mist, water, cv2.GaussianBlur(near.astype(np.float32), (0, 0), 20)])  # BGR on disk

OUT.mkdir(parents=True, exist_ok=True)
cv2.imwrite(str(OUT / "lake-night.webp"), clean.round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
cv2.imwrite(str(OUT / "lake-moon.webp"), light.round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 86])
small_map = cv2.resize(maps.astype(np.float32), (256, 384), interpolation=cv2.INTER_AREA)
cv2.imwrite(str(OUT / "lake-map.png"), (np.clip(small_map, 0, 1) * 255).round().astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])

if len(sys.argv) > 1:
    preview = Path(sys.argv[1])
    back = np.clip(clean + light, 0, 255)
    sheet = np.hstack([painting, clean, light, back, cv2.resize(small_map, (W, H)) * 255])
    cv2.imwrite(str(preview / "lake-layers.jpg"), cv2.resize(sheet.astype(np.uint8), None, fx=0.36, fy=0.36, interpolation=cv2.INTER_AREA))
    print("largest rebuild error", float(np.abs(back - painting).mean(axis=2).max()))
for f in sorted(OUT.glob("lake-*")):
    print(f.name, f.stat().st_size)
