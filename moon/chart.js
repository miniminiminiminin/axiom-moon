// What was measured of the Moon, as chart.py packed it: some thousand craters and five small tables of numbers. Nothing here is a picture; all that is finer
// than a table's step is grown.

export async function inflate(bytes) {
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
const ORDER = ['land', 'sea', 'pale', 'tint', 'rough'], mix = (a, b, t) => a + (b - a) * t;
const LEFT = [.1, .3, .5, .7, .9, 1.1], AGE = [.70, .46, .30, .19, .09, .02];
const aged = l => { if (l <= LEFT[0]) return AGE[0]; for (let i = 1; i < LEFT.length; i++) if (l < LEFT[i]) return mix(AGE[i - 1], AGE[i], (l - LEFT[i - 1]) / (LEFT[i] - LEFT[i - 1])); return AGE[5]; };

/** `craters`: x y z of the genome's axes, width, time, how much of its depth is left, its number; `tables`: all of them one behind the other, and where each lies. */
export function read(buffer) {
    const b = new Uint8Array(buffer), long = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + long))), n = head.craters;
    let at = 4 + long;
    const part = size => b.subarray(at, at += size), uh = part(n), ul = part(n), vh = part(n), vl = part(n), w = part(n), l = part(n), craters = new Float32Array(n * 7);
    for (let i = 0, u = 0, v = 0; i < n; i++) {
        u = u + (uh[i] << 8 | ul[i]) & 65535; v = v + (vh[i] << 8 | vl[i]) & 65535;
        const lon = (u / 65535 * 2 - 1) * Math.PI, lat = (v / 65535 - .5) * Math.PI, wide = head.least * 2 ** (w[i] / 40), left = ((l[i] >> 1 << 2) + 1.5) / 127 * 1.27;
        const lava = l[i] & 1, t = Math.min(aged(left), lava ? .07 : 1), number = i * .6180339887 % 1;
        craters.set([Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon), wide, t, Math.min(1, left), number], i * 7);
    }
    const sizes = ORDER.map(k => head.tables[k]), tables = new Float32Array(sizes.reduce((s, t) => s + t.wide * t.high, 0)), places = [];
    let from = 0;
    for (const { wide, high, lo, hi, most } of sizes) {
        const q = new Int32Array(wide * high), d = part(wide * high);
        for (let y = 0, i = 0; y < high; y++) for (let x = 0; x < wide; x++, i++) {
            const a = q[i - 1], c = q[i - wide], e = q[i - wide - 1];
            const guess = x && y ? Math.min(Math.max(a + c - e, Math.min(a, c)), Math.max(a, c)) : x ? a : y ? c : 0;
            q[i] = guess + d[i] & 255;
            tables[from + i] = lo + q[i] / most * (hi - lo);
        }
        places.push([from, wide, high]);
        from += wide * high;
    }
    return { craters, tables, places };
}
