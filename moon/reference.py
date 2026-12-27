"""The measured Moon as a disc, to hold the grown one against; nothing of it goes into the page: python moon/reference.py LON LAT [LON LAT ...]

Reads NASA's CGI Moon Kit (svs.gsfc.nasa.gov/4720) in the folder MOON_DATA names (here store/data/matter/moon) and writes colour and height beside each other into its look/ folder. `ground LON LAT HALF_KM SUN_LON SUN_LAT OUT.png`: a place from straight above in that light.
"""
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from numba import njit, prange

DATA = Path(os.environ.get("MOON_DATA") or Path(__file__).resolve().parents[3] / "store" / "data" / "matter" / "moon")
SMALL = DATA / "look" / "small.npz"


def small():
    if not SMALL.exists():
        dye = cv2.resize(cv2.imread(str(DATA / "lroc_color_16bit_srgb.tif"), cv2.IMREAD_UNCHANGED), (4096, 2048), interpolation=cv2.INTER_AREA)
        high = cv2.resize(cv2.imread(str(DATA / "ldem_64_uint.tif"), cv2.IMREAD_UNCHANGED), (4096, 2048), interpolation=cv2.INTER_AREA)
        np.savez(SMALL, dye=(dye >> 8).astype(np.uint8), high=high * .0005 - 10)
    return np.load(SMALL)


def disc(plate, lon, lat, side=900):
    y, x = np.mgrid[0:side, 0:side]
    x, y = (x + .5) / side * 2.1 - 1.05, 1.05 - (y + .5) / side * 2.1
    r2 = x * x + y * y
    z = np.sqrt(np.maximum(1 - r2, 0))
    a, b = np.radians(lat), np.radians(lon)
    north, near = y * np.cos(a) + z * np.sin(a), z * np.cos(a) - y * np.sin(a)
    u = (np.arctan2(x, near) + b) / (2 * np.pi) + .5
    v = .5 - np.arcsin(np.clip(north, -1, 1)) / np.pi
    h, w = plate.shape[:2]
    out = cv2.remap(plate, ((u % 1) * w - .5).astype(np.float32), (v * h - .5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out[r2 > 1] = 0
    return out


@njit(parallel=True, cache=True)
def lit(high, dye, lon, lat, half, side, sun):
    """A square of measured ground seen from straight above in the light of `sun`, shadows cast, with the soil law of view.wgsl's shape."""
    R, hh, hw, dw, dh = 1737.4, high.shape[0], high.shape[1], dye.shape[1], dye.shape[0]
    a, b = np.radians(lon), np.radians(lat)
    up = np.array([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)])
    east = np.array([-np.sin(a), np.cos(a), 0.0])
    north = np.array([-np.sin(b) * np.cos(a), -np.sin(b) * np.sin(a), np.cos(b)])

    def land(p):
        r = np.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2)
        u = (np.arctan2(p[1], p[0]) / (2 * np.pi) + .5) * hw - .5
        v = (.5 - np.arcsin(p[2] / r) / np.pi) * hh - .5
        i, j = int(np.floor(u)), int(np.floor(v))
        f, g = u - i, v - j
        j0, j1 = min(max(j, 0), hh - 1), min(max(j + 1, 0), hh - 1)
        return ((high[j0, i % hw] * (1 - f) + high[j0, (i + 1) % hw] * f) * (1 - g) + (high[j1, i % hw] * (1 - f) + high[j1, (i + 1) % hw] * f) * g) * .0005 - 10

    out = np.zeros((side, side, 3))
    km = 2 * half / side
    for y in prange(side):
        for x in range(side):
            e, n = (x + .5) * km - half, half - (y + .5) * km
            r2 = e * e + n * n
            if r2 > R * R:
                continue
            p = east * e + north * n + up * np.sqrt(R * R - r2)
            d = p / R
            s = max(km, .55)
            t1 = east - d * (d @ east)
            t1 /= np.sqrt(t1 @ t1)
            t2 = np.array([d[1] * t1[2] - d[2] * t1[1], d[2] * t1[0] - d[0] * t1[2], d[0] * t1[1] - d[1] * t1[0]])
            m = d - t1 * (land(p + t1 * s) - land(p - t1 * s)) / (2 * s) - t2 * (land(p + t2 * s) - land(p - t2 * s)) / (2 * s)
            m /= np.sqrt(m @ m)
            i, view = m @ sun, max(m @ up, .05)
            if i <= 0:
                continue
            h, far, vis = land(p), 1.2 * s, 1.0
            for _ in range(90):
                q = d * (R + h + .05 * s) + sun * far
                r = np.sqrt(q @ q)
                if r - R > 11 or vis <= -1:
                    break
                vis = min(vis, (r - R - land(q)) / (far * .00465))
                far *= 1.08
            c = dye[min(int((.5 - np.arcsin(d[2]) / np.pi) * dh), dh - 1), int((np.arctan2(d[1], d[0]) / (2 * np.pi) + .5) * dw) % dw]
            k = (.5 + .5 * max(min(vis, 1.0), -1.0)) * (1.2 * i / (i + view) + .4 * i)
            for n_ in range(3):
                out[y, x, n_] = (c[n_] / 255.0) ** 2.2 * k
    return out


def ground(lon, lat, half, sun_lon, sun_lat, path, side=1000):
    import tifffile
    a, b = np.radians(sun_lon), np.radians(sun_lat)
    sun = np.array([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)])
    c = lit(np.asarray(tifffile.memmap(DATA / "ldem_64_uint.tif", mode="r")), small()["dye"], lon, lat, half, side, sun)
    c *= .62 / max(np.percentile(c.max(-1), 97), 1e-3)
    cv2.imwrite(str(path), np.uint8(np.clip(c, 0, 1) ** (1 / 2.2) * 255))


if __name__ == "__main__":
    if sys.argv[1] == "ground":                                     # ground LON LAT HALF_KM SUN_LON SUN_LAT OUT.png
        ground(*map(float, sys.argv[2:7]), sys.argv[7])
        sys.exit()
    s, told = small(), [float(a) for a in sys.argv[1:]]
    dye, high = s["dye"], s["high"].astype(np.float32)
    for lon, lat in zip(told[::2], told[1::2]):
        relief = cv2.applyColorMap(np.uint8(np.clip((disc(high, lon, lat) + 6) / 12, 0, 1) * 255), cv2.COLORMAP_TURBO)
        cv2.imwrite(str(DATA / "look" / f"real_{lon:.0f}_{lat:.0f}.png"), np.hstack([disc(dye, lon, lat), relief]))
