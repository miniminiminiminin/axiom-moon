// The eye over the Moon: a place on the ground, how much of it is seen, and the lean; far off it looks through a long lens as we do from the Earth.
import { direction } from './sky.js';

export const R = 1737.4;
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rad = Math.PI / 180;
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const along = (a, s, b, t, c = [0, 0, 0], u = 0) => a.map((x, i) => x * s + b[i] * t + c[i] * u);

// across, up and out of each face, as in bake.py
export const FACES = [[[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]]];

export function onFace(d) {
    const a = d.map(Math.abs), k = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2, f = k + (d[k] < 0 ? 3 : 0), [u, v, w] = FACES[f];
    return [f, Math.atan(dot(d, u) / dot(d, w)) * 2 / Math.PI + .5, Math.atan(dot(d, v) / dot(d, w)) * 2 / Math.PI + .5];
}

export const HOME = 2120, WIDEST = 2500, NEAREST = 9;                // half the height of the view in km

export class Camera {
    constructor() { this.now = { lon: 0, lat: 0, half: HOME, tilt: 0, turn: 0 }; this.aim = { ...this.now }; this.trip = null; }

    /** Moves over to a view; from far to near it rises on the way when the places lie apart. */
    fly(to, seconds = 3.2) {
        const from = { ...this.now }, end = { tilt: 0, turn: 0, ...to };
        end.lon = from.lon + ((end.lon - from.lon + 540) % 360 + 360) % 360 - 180;
        end.turn = from.turn + ((end.turn - from.turn + 540) % 360 + 360) % 360 - 180;
        const apart = Math.acos(clamp(dot(direction(from.lon, from.lat), direction(end.lon, end.lat)), -1, 1)) * R;
        const rise = Math.max(0, Math.log(Math.min(WIDEST, Math.max(apart * .9, from.half, end.half)) / Math.max(from.half, end.half)));
        this.trip = { from, end, rise, t: 0, seconds };
        this.aim = { ...end };
    }

    drag(dx, dy, tall) {
        this.trip = null;
        const a = this.aim, km = a.half * 2 / tall / R / rad, s = Math.sin(a.turn * rad), c = Math.cos(a.turn * rad), k = Math.min(1, 1400 / a.half);
        a.lon -= (dx * c - dy * s) * km * k / Math.max(.08, Math.cos(a.lat * rad));
        a.lat = clamp(a.lat + (dx * s + dy * c) * km * k, -89.9, 89.9);
    }
    lean(dx, dy) { this.trip = null; this.aim.turn += dx * .3; this.aim.tilt = clamp(this.aim.tilt - dy * .25, 0, 82); }
    zoom(by) { this.trip = null; this.aim.half = clamp(this.aim.half * by, NEAREST, WIDEST); }

    /** Steps on by `dt` seconds; true while it still moves. */
    step(dt) {
        const n = this.now, a = this.aim, was = { ...n };
        if (this.trip) {
            const p = this.trip, t = Math.min(1, p.t += dt / p.seconds), e = ease(t);
            const d = along(direction(p.from.lon, p.from.lat), 1 - e, direction(p.end.lon, p.end.lat), e);
            if (Math.hypot(...d) > .2) { const u = unit(d); n.lat = Math.asin(u[2]) / rad; n.lon = Math.atan2(u[1], u[0]) / rad; }
            else { n.lat = mix(p.from.lat, p.end.lat, e); n.lon = mix(p.from.lon, p.end.lon, e); }
            n.half = Math.exp(mix(Math.log(p.from.half), Math.log(p.end.half), e) + p.rise * Math.sin(Math.PI * e));
            n.tilt = mix(p.from.tilt, p.end.tilt, e); n.turn = mix(p.from.turn, p.end.turn, e);
            if (t >= 1) { this.trip = null; Object.assign(n, p.end); this.aim = { ...n }; }
            return true;
        }
        const k = 1 - Math.exp(-dt * 11);
        for (const i of ['lon', 'lat', 'tilt', 'turn']) n[i] = Math.abs(a[i] - n[i]) < 1e-5 * Math.min(1, a.half / 100) ? a[i] : mix(n[i], a[i], k);
        n.half = Math.abs(a.half / n.half - 1) < 1e-5 ? a.half : Math.exp(mix(Math.log(n.half), Math.log(a.half), k));
        return Object.keys(n).some(i => n[i] !== was[i]);
    }

    /** The eye in km and its axes. `ground(dir)` gives the height of the land. */
    look(aspect, ground) {
        const { lon, lat, half, turn } = this.now, up = direction(lon, lat);
        const far = clamp(Math.log(half / 320) / Math.log(1850 / 320), 0, 1), soft = far * far * (3 - 2 * far);
        const away = Math.exp(mix(Math.log(2.6), Math.log(194), soft)), tilt = this.now.tilt * rad * (1 - clamp(Math.log(half / 260) / Math.log(4), 0, 1));
        const east = [-Math.sin(lon * rad), Math.cos(lon * rad), 0], north = cross(up, east);
        const ahead = along(east, Math.sin(turn * rad), north, Math.cos(turn * rad)), narrow = aspect > 1 ? 1 : 1 / aspect;
        const wide = mix(1, narrow * (aspect > 1 ? 1 : .94), clamp(Math.log(half / 700) / Math.log(2), 0, 1));       // the whole disc fits an upright phone too
        const land = ground(up), aim = up.map(x => x * (R + land));
        let eye = along(aim, 1, up, half * away * Math.cos(tilt), ahead, -half * away * Math.sin(tilt));
        const out = unit(eye), least = R + ground(out) + 2.5, l = Math.hypot(...eye);
        if (l < least) eye = out.map(x => x * least);
        const front = unit(along(aim, 1, eye, -1)), right = unit(cross(front, along(ahead, Math.cos(tilt) + 1e-6, up, Math.sin(tilt)))), top = cross(right, front);
        return { eye, front, right, top, tan: wide / away, half: half * wide, lift: this.now.flat ? 0 : .1 * soft };      // the disc stands a little high, over the month
    }
}
