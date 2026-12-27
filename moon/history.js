// What befell one tile, in the order it did. The globe has seen some millions of impacts; a tile only feels a few dozen, and which they are is
// asked here once for all of its cells. The dice are those of process.wgsl, so that both sides know of the same impacts.
import { SIZE } from './globe.js';

const ENTRY = 20, D = 1 / 16777216, step = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function dice(x, y, z, own, out) {
    let a = Math.imul(x + Math.imul(own, 7919) | 0, 1664525) + 1013904223 | 0, b = Math.imul(y + Math.imul(own, 104729) | 0, 1664525) + 1013904223 | 0, c = Math.imul(z + Math.imul(own, 1299709) | 0, 1664525) + 1013904223 | 0;
    a = a + Math.imul(b, c) | 0; b = b + Math.imul(c, a) | 0; c = c + Math.imul(a, b) | 0;
    a ^= a >>> 16; b ^= b >>> 16; c ^= c >>> 16;
    a = a + Math.imul(b, c) | 0; b = b + Math.imul(c, a) | 0; c = c + Math.imul(a, b) | 0;
    out[0] = (a >>> 8) * D; out[1] = (b >>> 8) * D; out[2] = (c >>> 8) * D;
}
/** How many of its own radii a crater is felt over: what a great one threw out dug holes of its own (swarm in process.wgsl). */
const reach = (wide, far) => wide > 20 && wide <= 340 ? Math.max(far, 5.4) : far;
const k = [0, 0, 0], l = [0, 0, 0], h = [0, 0, 0];

/** Entries for the shader's list. `mid` is the tile's middle in the genome's axes, `wide` its half diagonal in radians. */
export function befell(history, mid, wide, level, radius, craters = []) {
    const out = [], texel = radius * Math.PI / 2 / SIZE / 2 ** level, half = wide * radius + 4 * texel, across = SIZE * texel;
    const put = (kind, a, b, c, d, e) => out.push(kind, ...a, ...b, ...c, ...d, ...e);
    const one = (g, x, y, z, w, t, number) => put(0, [g.filled, g.turns, g.far], [x, y, z, number], [w, t, g.high, g.much], g.dye, [...g.curve, g.every ? g.aged ? 1 : 0 : g.aged ? 2 : 0, g.every ? 0 : g.level]);
    for (const g of history) {
        if (g.code !== undefined) { put(1, [g.code, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]); continue; }
        if (g.known) {
            // How far each is filled up goes below 0, which says that nothing but its height shows it. So few that asking each is quicker than any index; the oldest first, and none that would be a cell or two wide.
            const found = [], [mx, my, mz] = mid;
            for (let i = 0; i < craters.length; i += 7) {
                const w = craters[i + 3];
                if (w < 2.5 * texel) continue;
                const x = craters[i] - mx, y = craters[i + 1] - my, z = craters[i + 2] - mz, far = half + w / 2 * reach(w, g.far) * 1.08;
                if ((x * x + y * y + z * z) * radius * radius < far * far) found.push(i);
            }
            found.sort((a, b) => craters[b + 4] - craters[a + 4]);
            for (const i of found) put(0, [craters[i + 5] - 1 - 1e-4, g.turns, g.far], [craters[i], craters[i + 1], craters[i + 2], craters[i + 6]], [craters[i + 3], craters[i + 4], g.high, g.much], g.dye, [...g.curve, 2, 0]);
            continue;
        }
        if (!g.every) {
            const far = Math.hypot(mid[0] - g.over[0], mid[1] - g.over[1], mid[2] - g.over[2]) * radius;
            if (far - half < g.wide / 2 * reach(g.wide, g.far) * 1.08) one(g, ...g.over, g.wide, g.old, (g.wide * .137 + g.over[0] * 3.1 + 100) % 1);
            continue;
        }
        // The widest of a generation has to span about five cells to be drawn; rays are seen from further off than their crater.
        const last = Math.min(g.oct - 1, g.far > 5 ? 99 : Math.floor(Math.log2(.866 * g.every / g.far / 2.5 / texel) + 1e-4));
        let o = 0;
        for (; o <= last; o++) {
            const every = g.every / 2 ** o;
            if (every < across * .7) break;
            const own = g.own + o * 5, share = g.share * g.gain ** o, most = 1.732 * every / g.far, n = Math.ceil((half + .5 * every + most / 2 * reach(most, g.far)) / every), c = mid.map(m => Math.floor(m * radius / every)), found = [];
            for (let z = c[2] - n; z <= c[2] + n; z++) for (let y = c[1] - n; y <= c[1] + n; y++) for (let x = c[0] - n; x <= c[0] + n; x++) {
                // Most cells of the lattice are nowhere near the surface, and the dice need not be thrown for them.
                const high = Math.hypot(x + .5, y + .5, z + .5) * every - radius;
                if (high > 1.37 * every || high < -1.37 * every) continue;
                dice(x, y, z, own, k);
                const p = (x + k[0]) * every, q = (y + k[1]) * every, s = (z + k[2]) * every, up = Math.hypot(p, q, s);
                if (Math.abs(up - radius) > .5 * every) continue;
                dice(x, y, z, own + 1, l);
                dice(Math.floor(x / 3), Math.floor(y / 3), Math.floor(z / 3), own + 2, h);
                if (l[0] >= share * (.05 + 3.8 * h[0] ** 3)) continue;
                const r = .866 * every / g.far / Math.sqrt(1 + 3 * l[1]), far = Math.hypot(mid[0] - p / up, mid[1] - q / up, mid[2] - s / up) * radius;
                if (far - half < r * reach(2 * r, g.far)) found.push([p / up, q / up, s / up, 2 * r, (g.since + (1 - g.since) * l[2]) * g.old, k[0]]);
            }
            found.sort((a, b) => b[4] - a[4]);
            for (const f of found) one(g, ...f);
        }
        if (o <= last) put(2, [g.every, g.turns, g.far], [g.share, g.own, g.gain, g.since], [0, g.old, g.high, g.much], g.dye, [...g.curve, g.aged ? 1 : 0, o + 64 * last]);
    }
    return new Float32Array(out);
}
export { ENTRY };
