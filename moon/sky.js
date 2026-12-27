// Where the Earth and the Sun stand over the Moon's ground at a moment: Meeus, Astronomical Algorithms, chapters 25, 47 and 53.
// The long terms only; test_sky.mjs holds it within 0.06 degrees of JPL Horizons.
const rad = Math.PI / 180, turn = x => ((x % 360) + 360) % 360, sin = d => Math.sin(d * rad), cos = d => Math.cos(d * rad);

// elongation, Sun's anomaly, Moon's anomaly, latitude argument; longitude in 1e-6 degrees, distance in m
const LON = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925],
    [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138],
    [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661],
    [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208],
    [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403]];
const LAT = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413],
    [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216],
    [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200]];

/** @param ms Unix time. Degrees east and north on the Moon, km, and the Moon's age as an angle from new (0) over full (180). */
export function sky(ms) {
    const T = (ms / 86400000 + 2440587.5 + 69.2 / 86400 - 2451545) / 36525;
    const L = 218.3164477 + 481267.88123421 * T - .0015786 * T * T, D = 297.8501921 + 445267.1114034 * T - .0018819 * T * T;
    const M = 357.5291092 + 35999.0502909 * T, A = 134.9633964 + 477198.8675055 * T + .0087414 * T * T;
    const F = 93.272095 + 483202.0175233 * T - .0036539 * T * T, node = 125.0445479 - 1934.1362891 * T + .0020754 * T * T;
    let l = 0, b = 0, r = 0;
    for (const [d, m, a, f, x, y] of LON) { const g = d * D + m * M + a * A + f * F; l += x * sin(g); r += y * cos(g); }
    for (const [d, m, a, f, x] of LAT) b += x * sin(d * D + m * M + a * A + f * F);
    const lon = L + l * 1e-6, lat = b * 1e-6, away = 385000.56 + r / 1000;
    const centre = 1.914602 * sin(M) + .019993 * sin(2 * M) + .000289 * sin(3 * M);
    const sun = 280.46646 + 36000.76983 * T + centre, far = 149598023 * .99972 / (1 + .016709 * cos(M + centre));
    const over = (lam, bet) => {
        const W = lam - node, I = 1.54242;
        const x = cos(W) * cos(bet), y = sin(W) * cos(bet) * cos(I) - sin(bet) * sin(I);
        return { lon: turn(Math.atan2(y, x) / rad - F + 180) - 180, lat: Math.asin(-sin(W) * cos(bet) * sin(I) - sin(bet) * cos(I)) / rad };
    };
    const ratio = away / far;
    return { earth: over(lon, lat), sun: over(sun + 180 + ratio / rad * cos(lat) * sin(sun - lon), ratio * lat), away, age: turn(lon - sun) };
}

export const direction = (lon, lat) => [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];

/** The moment nearest `ms`, within half a month, when the Sun stands `high` degrees over a place; its highest if it never does. */
export function when(ms, lon, lat, high) {
    const up = direction(lon, lat), hour = 3600000;
    const sunAt = t => { const s = sky(t).sun, d = direction(s.lon, s.lat); return Math.asin(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / rad; };
    let best = ms, near = Infinity, top = ms, most = -90, was = sunAt(ms - 355 * hour);
    for (let h = -354; h <= 354; h++) {
        const t = ms + h * hour, e = sunAt(t);
        if (e > most) { most = e; top = t; }
        if ((was - high) * (e - high) <= 0 && Math.abs(h) < near) { near = Math.abs(h); best = t; }
        was = e;
    }
    return near < Infinity ? best : top;
}
