// node --test moon : sky.js against JPL Horizons (observer 500@399, quantities 14, 15 and 20, asked on 2026-12-27)
import test from 'node:test';
import assert from 'node:assert/strict';
import { sky, when, direction } from './sky.js';

const AU = 149597870.7, near = (a, b, by) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) < by, `${a} is not within ${by} of ${b}`);

test('earth and sun stand where JPL has them', () => {
    for (const [day, el, eb, sl, sb, au] of [
        ['2026-12-27', 5.135362, -.591508, 323.849205, -1.116668, .00242782270373], ['2026-07-04', 354.205285, .555986, 309.732053, 1.214664, .00264557806411],
        ['2025-02-15', 2.550327, -.44207, 335.087782, -.827106, .00267557982035], ['2027-03-10', 354.535029, -5.00191, 155.733387, .737623, .002599946362]]) {
        const s = sky(Date.parse(day + 'T00:00:00Z'));
        near(s.earth.lon, el, .06); near(s.earth.lat, eb, .06); near(s.sun.lon, sl, .06); near(s.sun.lat, sb, .06);
        assert.ok(Math.abs(s.away - au * AU) < 60, `${day}: ${s.away} km`);
    }
});

test('a place is shown at a moment its sun is low', () => {
    const t = when(Date.parse('2026-12-27T00:00:00Z'), -11.36, -43.31, 12), s = sky(t).sun;
    const a = direction(s.lon, s.lat), b = direction(-11.36, -43.31);
    assert.ok(Math.abs(Math.asin(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180 / Math.PI - 12) < .4);
});
