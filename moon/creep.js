// How a crater wears: every small blow and every warm day lets soil creep downhill, as heat spreads, so a rim rounds off and a floor fills from the foot
// of its wall. Solved here once for a crater of any width: `ages` rows of `across` places from the middle to `reach` radii, one after another in time.
export const CREEP = { across: 64, reach: 2.6, ages: 40, first: 2e-4, last: 8 };
const N = 260, OUT = 4, FLOOR = .55, step = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** [bowl of depth 1, basin with a floor of depth 1, rim of height 1, 0] each. The law is a sum of its parts, so the three can be mixed as a crater asks. */
export function creep({ across, reach, ages, first, last } = CREEP) {
    const dx = OUT / N, at = i => (i + .5) * dx, rows = new Float32Array(ages * across * 4);
    const parts = [x => x < 1 ? x * x - 1 : 0, x => x < 1 ? step((x - FLOOR) / (1.06 - FLOOR)) / step((1 - FLOOR) / (1.06 - FLOOR)) - 1 : 0, x => x < 1 ? step((x - .45) / .55) : x ** -3];
    parts.forEach((shape, part) => {
        const h = Float64Array.from({ length: N }, (_, i) => shape(at(i))), c = new Float64Array(N), d = new Float64Array(N);
        let time = 0;
        for (let a = 0; a < ages; a++) {
            const until = first * (last / first) ** (a / (ages - 1)), dt = (until - time) / 6;
            for (let k = 0; k < 6; k++) {                          // backwards in time and so never unsteady; what flows out of one ring flows into the next
                const w = dt / dx / dx;
                for (let i = 0; i < N; i++) {
                    const lo = i ? w * (at(i) - dx / 2) / at(i) : 0, hi = i < N - 1 ? w * (at(i) + dx / 2) / at(i) : 0, below = 1 + lo + hi - (i ? lo * -c[i - 1] : 0);
                    c[i] = -hi / below; d[i] = (h[i] + (i ? lo * d[i - 1] : 0)) / below;
                }
                h[N - 1] = d[N - 1];
                for (let i = N - 2; i >= 0; i--) h[i] = d[i] - c[i] * h[i + 1];
            }
            time = until;
            for (let i = 0; i < across; i++) {
                const p = i / (across - 1) * reach / dx - .5, j = Math.max(0, Math.floor(p)), f = Math.max(0, p - j);
                rows[(a * across + i) * 4 + part] = h[j] * (1 - f) + h[j + 1] * f;
            }
        }
    });
    return rows;
}
