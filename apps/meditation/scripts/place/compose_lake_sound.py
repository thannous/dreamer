"""Compose the two stereo beds of the lake. Original synthesis: no samples, no network.

  python scripts/place/compose_lake_sound.py <empty output directory>   (needs ffmpeg)

- lake-shore.m4a : small waves reaching the listener's feet, placed around the head
- lake-night.m4a : wind crossing the pines, two far crickets, the cabin's fire on the left

Their lengths share no short multiple (241 s and 173 s): together they come round after 11 hours.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

RATE = 48000
TAIL = 7
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)


def band(x, low, high, order=2):
    sos = butter(order, [low, high], "bandpass", fs=RATE, output="sos")
    return sosfilt(sos, x)


def slow(rng, n, period, low, high):
    """A wandering level: random points every `period` seconds, joined without corners."""
    points = rng.uniform(low, high, int(n / RATE / period) + 4)
    x = np.arange(n) / RATE / period
    i = x.astype(int)
    f = (1 - np.cos(np.pi * (x - i))) / 2
    return points[i] * (1 - f) + points[i + 1] * f


def place(bed, start, mono, degrees):
    """Seat a sound around the head: later, softer and duller in the ear turned away."""
    side = np.sin(np.radians(degrees))
    late = int(round(abs(side) * 0.00066 * RATE))
    cutoff = 16000 * (1 - abs(side)) + 1900 * abs(side)
    a = 1 - np.exp(-2 * np.pi * cutoff / RATE)
    shadow = sosfilt([[a, 0, 0, 1, a - 1, 0]], mono) * (1 - 0.42 * abs(side))
    near, away = (1, 0) if side > 0 else (0, 1)
    for ear, sound, shift in ((near, mono, 0), (away, shadow, late)):
        first = start + shift
        last = min(bed.shape[1], first + len(sound))
        if first < last:
            bed[ear, first:last] += sound[: last - first]


def wide_noise(rng, n, shared):
    """Two ears hearing the same weather, not the same sample."""
    common = rng.standard_normal(n)
    return np.stack([shared * common + np.sqrt(1 - shared**2) * rng.standard_normal(n) for _ in range(2)])


def bubble(rng, hz, gain):
    length = int(rng.uniform(0.02, 0.075) * RATE)
    t = np.arange(length) / RATE
    decay = 0.13 * hz + 0.0072 * hz**1.5 * 0.05
    rise = hz * (1 + 0.10 * decay * t)
    fade = np.minimum(1, (length - np.arange(length)) / (0.2 * length))
    return gain * np.sin(2 * np.pi * np.cumsum(rise) / RATE) * np.exp(-decay * t) * (1 - np.exp(-t / 0.0012)) * fade


def shore(seconds):
    rng = np.random.default_rng(41)
    n = (seconds + TAIL) * RATE
    bed = np.stack([band(ear, 70, 420) for ear in wide_noise(rng, n, 0.85)]) * 0.62 * slow(rng, n, 9, 0.6, 1.0)
    bed += np.stack([band(ear, 500, 1900) for ear in wide_noise(rng, n, 0.3)]) * 0.075 * slow(rng, n, 5, 0.4, 1.0)
    at = -2.0
    heading = -20.0
    while at < seconds + TAIL:
        # A wave is a soft push of water, then the pearls of air it leaves on the stones.
        size = rng.uniform(0.35, 1.0)
        heading = np.clip(heading + rng.uniform(-55, 55), -75, 75)
        wash = rng.uniform(1.9, 3.1)
        m = int(wash * RATE)
        t = np.arange(m) / RATE / wash
        envelope = (t / 0.32) ** 1.6 * np.exp(1.6 * (1 - t / 0.32)) * (1 - t) ** 0.7
        push = band(rng.standard_normal(m + 2000), 190, 900 + 500 * size)[2000:] * envelope * 0.52 * size
        first = int(at * RATE)
        if first >= 0:
            place(bed, first, push, heading)
        for _ in range(int(60 + 120 * size)):
            when = at + wash * np.clip(rng.normal(0.46, 0.2), 0.05, 1.1)
            begin = int(when * RATE)
            if 0 <= begin < n:
                hz = np.clip(rng.lognormal(np.log(640), 0.42), 260, 2300)
                place(bed, begin, bubble(rng, hz, 0.30 * size * rng.random() ** 3), heading + rng.normal(0, 24))
        at += rng.uniform(2.7, 6.2)
    return bed


def night(seconds):
    rng = np.random.default_rng(83)
    n = (seconds + TAIL) * RATE
    # Low wind reaches both ears alike; the needles overhead do not.
    air, needles_air = wide_noise(rng, n, 0.82), wide_noise(rng, n, 0.25)
    gust = slow(rng, n, 7.5, 0.18, 1.0)
    # The gust goes across: one ear hears it a moment before the other.
    crossing = slow(rng, n, 13, -1.0, 1.0)
    bed = np.zeros((2, n))
    for ear, sign in ((0, -1), (1, 1)):
        body = band(air[ear], 160, 700) * 0.50 * (0.45 + 0.55 * gust)
        needles = band(needles_air[ear], 1100, 3900) * 0.17 * gust**1.8
        bed[ear] = (body + needles) * (1 + 0.34 * sign * crossing)
    for degrees, hz, pulses, rest, gain in ((-58, 3900, 3, 0.78, 0.030), (44, 3480, 4, 1.13, 0.022)):
        presence = slow(rng, n, 17, -0.5, 1.0).clip(0)
        at = rng.random()
        while at < seconds + TAIL - 0.5:
            level = gain * presence[int(at * RATE)]
            if level > 0.001:
                m = int(0.021 * RATE)
                t = np.arange(m) / RATE
                chirp = np.concatenate([np.concatenate([
                    np.sin(2 * np.pi * hz * t) * np.sin(np.pi * t / 0.021) ** 2, np.zeros(int(0.017 * RATE))])
                    for _ in range(pulses)])
                place(bed, int(at * RATE), chirp * level * rng.uniform(0.8, 1), degrees)
            at += rest * rng.uniform(0.94, 1.08)
    hearth = np.zeros(n)
    at = 0.0
    while at < seconds + TAIL - 0.2:
        m = int(rng.uniform(0.006, 0.03) * RATE)
        crack = rng.standard_normal(m) * np.exp(-np.arange(m) / (0.18 * m)) * rng.random() ** 4
        hearth[int(at * RATE):int(at * RATE) + m] += crack
        at += rng.exponential(0.34)
    # Heard through a wooden wall, some way along the shore.
    place(bed, 0, band(hearth, 180, 1000) * 0.62, -64)
    return bed


def save(name, bed, seconds, rms):
    n = seconds * RATE
    fade = np.linspace(0, 1, TAIL * RATE, endpoint=False) * np.pi / 2
    head = bed[:, n:n + TAIL * RATE] * np.cos(fade) + bed[:, : TAIL * RATE] * np.sin(fade)
    loop = np.concatenate([head, bed[:, TAIL * RATE:n]], axis=1)
    twice = sosfiltfilt(butter(2, 34, "highpass", fs=RATE, output="sos"), np.concatenate([loop, loop], axis=1))
    loop = np.concatenate([twice[:, n:n + n // 2], twice[:, n // 2:n]], axis=1)
    loop = np.tanh(loop * rms / np.sqrt((loop**2).mean()) * 1.6) / 1.6
    target = out / f"{name}.m4a"
    if target.exists():
        raise SystemExit(f"Refusing to overwrite {target}")
    pcm = (loop.T * 32767).round().astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "2", "-i", "-",
                    "-c:a", "aac", "-b:a", "72k", str(target)], input=pcm, check=True)
    step = np.abs(np.diff(loop)).mean(axis=1)
    seam = (np.abs(loop[:, 0] - loop[:, -1]) / step).max()
    print(name, f"seam {seam:.1f}x an ordinary step peak {np.abs(loop).max():.2f} ears {np.corrcoef(loop)[0, 1]:.2f} {target.stat().st_size // 1024} KB")


save("lake-shore", shore(241), 241, 0.05)
save("lake-night", night(173), 173, 0.045)
