"""Draw from the measured Moon the few numbers the page grows the rest from: python moon/chart.py

Writes chart.bin beside this file, about 120 kB, and says how large each part is. The page needs nothing else of the measurements.
  craters   every one of 20 km and wider in Robbins' catalogue (2018, USGS): where, how wide, how deep it still is against a new one (LDEM), and
            whether it lies on the lava. What is smaller falls by chance (moon.gene).
  land      the height of the ground every 34 km with those craters taken out, so that none is laid twice
  sea       how surely lava lies there, every 28 km: two groups by k-means over how dark and how rough the ground is
  pale      how light it is, every 21 km; tint, how blue against red, every 43 km; rough, how far hills stand out of it, every 57 km
Tables run from 180 west eastwards and from the north pole down.
"""
import json
import re
import zlib
from pathlib import Path

import cv2
import numpy as np
from numba import njit

import reference

R, LEAST, MOST = 1737.4, 20., 250.                           # wider ones are in the heights already, rims and all
OUT = Path(__file__).resolve().parent / "chart.bin"


def catalogue():
    """Longitude, latitude and width of every crater wide enough."""
    kept = reference.DATA / "look" / "robbins4.npy"
    if not kept.exists():
        rows = []
        with open(reference.DATA / "craters" / "lunar_crater_database_robbins_2018.csv", encoding="utf8") as f:
            next(f)
            for line in f:
                p = line.split(",", 12)
                if float(p[5]) >= 4:
                    rows.append([float(p[1]), float(p[2]), float(p[5]), float(p[7] or p[5]), float(p[8] or p[5]), float(p[11] or 0)])
        np.save(kept, np.array(rows))
    a = np.load(kept)
    a = a[(a[:, 2] >= LEAST) & (a[:, 2] < MOST)]
    return (a[:, 1] + 180) % 360 - 180, a[:, 0], a[:, 2]


def told_by_name(lon, lat, wide):
    """Those moon.gene strikes itself, for their rays: struck here too, or their hollow would stay in the heights, but not packed."""
    out = np.zeros(len(lon), bool)
    for a, b, w in re.findall(r"over (\S+) (\S+) wide (\S+)", next(g for g in (OUT.parent / "moon.gene", OUT.parents[2] / "genes" / "moon.gene") if g.exists()).read_text(encoding="utf8")):
        a, b, w = np.radians(float(a)), np.radians(float(b)), float(w)
        far = R * np.arccos(np.clip(np.sin(b) * np.sin(np.radians(lat)) + np.cos(b) * np.cos(np.radians(lat)) * np.cos(np.radians(lon) - a), -1, 1))
        found = (far < .35 * w) & (abs(np.log(wide / w)) < .4)
        print(f"named, {w:.0f} km: in the catalogue {', '.join(f'{x:.2f} {y:.2f} {z:.1f} km' for x, y, z in zip(lon[found], lat[found], wide[found])) or 'NOT FOUND'}")
        out |= found
    return out


def new_one(wide):
    """How deep and how high of rim a crater so wide was when it was new: process.wgsl's mark_, turning from bowl to basin at 15 km."""
    n = wide / 15
    return np.minimum(.2 * wide, .157 * 15 * n ** .3), .036 * 15 * np.maximum(n, 1) ** .4


@njit(cache=True)
def rings(high, lon, lat, wide, at, turns):
    """The median height on every ring `at` radii round each crater."""
    h, w = high.shape
    out = np.zeros((len(lon), len(at)))
    for i in range(len(lon)):
        a, b, r = np.radians(lon[i]), np.radians(lat[i]), wide[i] / 2 / 1737.4
        for j in range(len(at)):
            seen = np.zeros(turns)
            d = r * at[j]
            for k in range(turns):
                t = 2 * np.pi * k / turns
                y = np.arcsin(np.sin(b) * np.cos(d) + np.cos(b) * np.sin(d) * np.cos(t))
                x = a + np.arctan2(np.sin(t) * np.sin(d) * np.cos(b), np.cos(d) - np.sin(b) * np.sin(y))
                u, v = (x / (2 * np.pi) + .5) * w - .5, min(max((.5 - y / np.pi) * h - .5, 0), h - 1.001)
                p, q = int(np.floor(u)), int(v)
                f, g = u - p, v - q
                seen[k] = (high[q, p % w] * (1 - f) + high[q, (p + 1) % w] * f) * (1 - g) + (high[q + 1, p % w] * (1 - f) + high[q + 1, (p + 1) % w] * f) * g
            out[i, j] = np.median(seen)
    return out


@njit(cache=True)
def laid(shape, lon, lat, wide, deep, rim, left):
    """All of them struck into flat ground, the first of the list first, their floors filled up as far as they are; each wipes out what is not half as wide again as itself, as the page's do."""
    h, w = shape
    by = np.zeros((12, h, w), np.float32)
    for i in range(len(lon)):
        a, b, r = np.radians(lon[i]), np.radians(lat[i]), wide[i] / 2 / 1737.4
        own = min(max(int(round(np.log2(wide[i]))), 0), 11)
        till = min(max(int(round(np.log2(wide[i] * (1.5 if wide[i] < 340 else .9)))), 0), 11)
        far = 2.3 * r
        for y in range(max(int((.5 - (b + far) / np.pi) * h), 0), min(int((.5 - (b - far) / np.pi) * h) + 2, h)):
            c = (.5 - (y + .5) / h) * np.pi
            reach = min(np.pi, far / max(np.cos(c), 1e-3) * 1.05)
            m = int(reach / (2 * np.pi) * w) + 1
            mid = int((a / (2 * np.pi) + .5) * w)
            for x in range(mid - m, min(mid + m + 1, mid - m + w)):
                l = ((x + .5) / w - .5) * 2 * np.pi - a
                d = np.arccos(min(max(np.sin(b) * np.sin(c) + np.cos(b) * np.cos(c) * np.cos(l), -1), 1)) / r
                if d > 2.3:
                    continue
                g = x % w
                if d < 1.1:
                    s = min(max((1.1 - d) / .13, 0), 1)
                    for k in range(till + 1):
                        by[k, y, g] *= 1 - s
                if d < 1:
                    s = min(max((d - .55) / .51, 0), 1)
                    e = min(max((d - .45) / .55, 0), 1)
                    by[own, y, g] += max(deep[i] * (s * s * (3 - 2 * s) / .965 - 1) + rim[i] * e * e * (3 - 2 * e), rim[i] - deep[i] * left[i])
                else:
                    e = min(max((2.3 - d) / .6, 0), 1)
                    by[own, y, g] += rim[i] / d ** 3 * e
    out = np.zeros((h, w), np.float32)
    for k in range(12):
        out += by[k]
    return out


def evened(im, blur):
    """Smoothed as far across the ground at the poles as at the equator."""
    h, w = im.shape
    out = np.empty_like(im)
    down = cv2.GaussianBlur(np.vstack([np.roll(im, w // 2, 1)[63::-1], im, np.roll(im, w // 2, 1)[:-65:-1]]), (1, 0), sigmaX=1e-3, sigmaY=blur)[64:-64]
    f, k = np.fft.rfft(down, axis=1), np.fft.rfftfreq(w)
    wide = blur / np.maximum(np.cos((np.arange(h) + .5) / h * np.pi - np.pi / 2), 1e-3)
    out[:] = np.fft.irfft(f * np.exp(-2 * (np.pi * k[None] * wide[:, None]) ** 2), n=w, axis=1)
    return out


def two_groups(x, turns=60):
    """k-means for two, begun from the darkest and the lightest tenth; how far over to the first group each point stands, 0 to 1."""
    x = (x - x.mean(0)) / x[:, 0].std()                             # the second counts for as much as it was given
    a, b = x[x[:, 0] < np.quantile(x[:, 0], .1)].mean(0), x[x[:, 0] > np.quantile(x[:, 0], .9)].mean(0)
    for _ in range(turns):
        near = ((x - a) ** 2).sum(1) < ((x - b) ** 2).sum(1)
        a, b = x[near].mean(0), x[~near].mean(0)
    side = ((x - b) ** 2).sum(1) - ((x - a) ** 2).sum(1)
    return np.clip(.5 + side / (2 * ((a - b) ** 2).sum()) * 2, 0, 1)


def packed(im, size, bits, lo=None, hi=None):
    """A table of small numbers, each told as its difference from what its neighbours lead one to expect."""
    im = cv2.resize(im, size, interpolation=cv2.INTER_AREA)
    lo, hi = float(im.min() if lo is None else lo), float(im.max() if hi is None else hi)
    q = np.clip(np.round((im - lo) / (hi - lo) * (2 ** bits - 1)), 0, 2 ** bits - 1).astype(np.int32)
    guess = np.zeros_like(q)
    a, b, c = q[1:, :-1], q[:-1, 1:], q[:-1, :-1]
    guess[1:, 1:] = np.clip(a + b - c, np.minimum(a, b), np.maximum(a, b))
    guess[0, 1:], guess[1:, 0] = q[0, :-1], q[:-1, 0]
    return dict(wide=size[0], high=size[1], lo=round(lo, 4), hi=round(hi, 4), most=2 ** bits - 1), ((q - guess) & 255).astype(np.uint8).tobytes(), q / (2 ** bits - 1) * (hi - lo) + lo


def draw():
    s = reference.small()
    high, dye = s["high"].astype(np.float32), s["dye"].astype(np.float32)[..., ::-1]            # red first
    lon, lat, wide = catalogue()
    ring = rings(high, lon, lat, wide, np.array([0., .12, .24, .36, .92, .97, 1.02, 1.07, 1.6, 1.8]), 48)
    floor, crest = np.median(ring[:, :4], 1), ring[:, 4:8].max(1)
    deep, rim = new_one(wide)
    left = np.clip((crest - floor) / deep, .06, 1.25)

    # lava: dark and smooth
    light = (dye / 255) ** 2.2
    lum = light @ np.array([.2126, .7152, .0722], np.float32)
    rough = np.sqrt(evened((high - evened(high, 6)) ** 2, 10))                                 # how far the ground departs from its own 16 km mean, over 27 km
    small = lambda im: cv2.resize(im, (1024, 512), interpolation=cv2.INTER_AREA)
    x = np.stack([np.log(small(evened(lum, 6)) + 1e-3), 1.05 * np.log(small(rough) + .01)], -1)
    weigh = np.cos((np.arange(512) + .5) / 512 * np.pi - np.pi / 2)
    rows = np.random.default_rng(1).choice(512, 512 * 400, p=weigh / weigh.sum())
    picked = np.random.default_rng(2).integers(0, 1024, rows.size)
    both = np.concatenate([x[rows, picked], x.reshape(-1, 2)])
    sea = two_groups(both)[rows.size:].reshape(512, 1024).astype(np.float32)
    sea = cv2.morphologyEx(np.hstack([sea, sea, sea]), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))[:, 1024:2048]     # a crater in the lava is rough, and is lava still
    sea = evened(sea, 2.2)
    on = sea[np.clip(((90 - lat) / 180 * 512).astype(int), 0, 511), np.clip(((lon + 180) / 360 * 1024).astype(int), 0, 1023)] > .5

    # oldest first: what is shallower for its width has been there longer
    age = np.interp(left, [.1, .3, .5, .7, .9, 1.1], [.70, .46, .30, .19, .09, .02])
    order = np.argsort(-age, kind="stable")
    struck = laid(high.shape, lon[order], lat[order], wide[order], deep[order], rim[order], np.minimum(left, 1.)[order])
    parts = dict(
        land=packed(evened(high - struck, 5.5), (320, 160), 8),
        sea=packed(sea, (384, 192), 3, 0, 1),
        pale=packed(np.sqrt(evened(lum, 3)), (512, 256), 6),
        tint=packed(evened(np.log((light[..., 2] + .004) / (light[..., 0] + .004)), 7), (256, 128), 5),
        rough=packed(np.log(evened(np.abs(high - evened(high, 6)), 12) + .01), (192, 96), 4))

    o = np.lexsort((lon, np.round(lat / 2)))
    o = o[~told_by_name(lon, lat, wide)[o]]
    u = np.round((lon[o] + 180) / 360 * 65535).astype(np.uint16)
    v = np.round((lat[o] + 90) / 180 * 65535).astype(np.uint16)
    w = np.clip(np.round(np.log2(wide[o] / LEAST) * 40), 0, 255).astype(np.uint8)
    l = (np.clip(np.round(left[o] / 1.27 * 127), 0, 127).astype(np.uint8) >> 2 << 1) | (on[o] & (left[o] > .45)).astype(np.uint8)
    step = lambda a: np.diff(a, prepend=a.dtype.type(0)).astype(np.uint16)
    du, dv = step(u), step(v)
    raw = b"".join((np.uint8(du >> 8).tobytes(), np.uint8(du & 255).tobytes(), np.uint8(dv >> 8).tobytes(), np.uint8(dv & 255).tobytes(), w.tobytes(), l.tobytes()))
    head = dict(craters=len(o), least=LEAST, tables={k: p[0] for k, p in parts.items()})
    told = json.dumps(head, separators=(",", ":")).encode()
    body = len(told).to_bytes(4, "little") + told + raw + b"".join(p[1] for p in parts.values())
    tight = zlib.compressobj(9, zlib.DEFLATED, -15)
    OUT.write_bytes(tight.compress(body) + tight.flush())
    print(f"{len(o)} craters {len(zlib.compress(raw, 9)) / 1000:.1f} kB, " + ", ".join(f"{k} {len(zlib.compress(p[1], 9)) / 1000:.1f}" for k, p in parts.items()) + f"; chart.bin {OUT.stat().st_size / 1000:.1f} kB")
    print("still as deep as new:", np.quantile(left, [.1, .25, .5, .75, .9]).round(2), " on lava", int(on.sum()), " lava covers", round(float((sea > .5).mean(1) @ weigh / weigh.sum()), 3))
    return parts, sea, struck, high


if __name__ == "__main__":
    parts, sea, struck, high = draw()
    look = [cv2.applyColorMap(np.uint8(np.clip((im - a) / (b - a), 0, 1) * 255), cv2.COLORMAP_BONE) for im, a, b in ((high, -6, 6), (struck, -4, 2), (cv2.resize(parts["land"][2].astype(np.float32), (1024, 512)), -6, 6), (sea, 0, 1))]
    look = [cv2.resize(im, (1000, 500), interpolation=cv2.INTER_AREA) for im in look]
    cv2.imwrite(str(reference.DATA / "look" / "chart.png"), np.vstack([np.hstack(look[:2]), np.hstack(look[2:])]))
