// node --test moon/*.mjs : what the page works out for itself, without a card
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { befell, ENTRY } from './history.js';
import { express } from './genome.js';
import { survey } from './picture.js';
import { inflate, read } from './chart.js';
import { creep, CREEP } from './creep.js';
import { Camera, R, unit } from './camera.js';

const gene = (name, row) => ({ name, row: { what: [16, 0, 0, 5], slots: [-1, -1, -1, -1], size: [400, 15, 2.4, 9], a: [1, 1, 0, .5], b: [0, 1, 0, 0], c: [0, 0, 0, 0], e: [0, 0, 0, -1], curve: [0, 1, 1, 1], warp: [0, 0, 0, 0],
    when: [[-1, 0, 1, 0], [-1, 0, 1, 0], [-1, 0, 1, 0]], dye: [0, 0, 0, 0], dye2: [0, 0, 0, 0], body: [1, -99, -99, -99], more: [-99, -99, -99, 10], from: [0, 0, 0, 0], ripple: [0, 0, 0, 0], tend: [-1, 1, -1, 0], bed: [0, 0, 0, 0], ...row } });
const ground = gene('ground', { dye: [.5, .5, .5, 1], body: [0, 1, 0, 1] }).row;
const entries = list => Array.from({ length: list.length / ENTRY }, (_, i) => [...list.slice(i * ENTRY, (i + 1) * ENTRY)]);
const all = mid => entries(befell(express({ genes: [gene('hail', {})], ground }, R).history, unit(mid), .01, 6, R));

test('neighbouring tiles know of the same impacts', () => {
    const near = a => all(a).filter(e => e[0] === 0).map(e => e.slice(4, 8).join());
    let befallen = 0, shared = 0;
    for (let i = 0; i < 40; i++) {
        const at = [Math.cos(i * 2.4), Math.sin(i * 1.7), Math.cos(i * .9 + 1)], a = near(at), b = near([at[0], at[1] + .004, at[2]]);
        befallen += Math.min(a.length, b.length); shared += a.filter(x => b.includes(x)).length;
    }
    assert.ok(befallen > 40 && shared > befallen * .8, `${shared} of ${befallen}`);
});

test('within a generation the oldest fell first, and the small ones are left to the crowd', () => {
    const e = all([.2, -.9, .4]).concat(all([-.5, .3, .8])), singles = e.filter(x => x[0] === 0), crowd = e.filter(x => x[0] === 2);
    assert.equal(crowd.length, 2);
    const smallest = Math.min(...singles.map(x => x[8]));
    assert.ok(smallest > 1, 'no single one is smaller than a kilometre at level 6');
    for (let i = 1; i < singles.length; i++) if (Math.abs(Math.log2(singles[i][8] / singles[i - 1][8])) < .2) assert.ok(singles[i][9] <= singles[i - 1][9] || singles[i][8] !== singles[i - 1][8]);
});

test('a named impact is left out where it does not reach', () => {
    const one = gene('basin', { size: [0, 15, 2.4, 1], from: [0, 0, 1, 0], b: [100, .5, 0, 0] }), history = express({ genes: [one], ground }, R).history;
    assert.equal(entries(befell(history, [0, 0, 1], .01, 6, R)).length, 1);
    assert.equal(entries(befell(history, [0, 1, 0], .01, 6, R)).length, 0);
});

test('what a page cannot grow is said by name', () => {
    assert.throws(() => express({ genes: [gene('hair', { what: [13, 0, 0, 1] })], ground }, R), /hair: a page cannot grow process 13/);
});

test('every view keeps to the tiles the card has room for, and the foreground gets the finest', () => {
    const camera = new Camera();
    for (const [half, tilt] of [[2120, 0], [500, 0], [60, 60], [10, 80], [9, 0]]) {
        Object.assign(camera.now, { lon: 20, lat: -10, half, tilt });
        for (const [w, h, room] of [[2560, 1440, 960], [1170, 2532, 388]]) {
            const { patches, wanted } = survey(camera.look(w / h, () => 0), h, w / h, R, 12, room, 0);
            assert.ok(wanted.length <= room && patches.length > 5, `${half} km, ${wanted.length} tiles`);
            assert.ok(patches[0].l >= Math.max(...patches.map(p => p.l)) - 1, `${half} km, lean ${tilt}: the nearest patch is as fine as any`);
        }
    }
});

const kept = await inflate(readFileSync(new URL('./chart.bin', import.meta.url))), chart = read(kept);
const place = (lon, lat) => { const a = lon * Math.PI / 180, b = lat * Math.PI / 180; return [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)]; };
const told = (k, lon, lat) => { const [from, wide, high] = chart.places[k]; return chart.tables[from + Math.floor((90 - lat) / 180 * high) * wide + Math.floor((lon + 180) / 360 * wide)]; };

test('the measured tables lie the right way round', () => {
    for (const [name, lon, lat] of [['Imbrium', -16, 35], ['Tranquillitatis', 30, 8], ['Crisium', 59, 17], ['Procellarum', -55, 20]]) assert.ok(told(1, lon, lat) > .9 && told(2, lon, lat) < .56, `lava in ${name}`);
    for (const [name, lon, lat] of [['the southern highlands', 10, -40], ['the far side', -150, 30]]) assert.ok(told(1, lon, lat) < .1 && told(2, lon, lat) > .7, `no lava in ${name}`);
    assert.ok(told(0, -160, 5) > told(0, -16, 35) + 4, 'the far side stands high above Imbrium');
});

test('the catalogue is there, crater by crater, and a tile is told only of those it feels', () => {
    const n = chart.craters.length / 7, find = (lon, lat, wide) => { const p = place(lon, lat); for (let i = 0; i < n; i++) { const c = chart.craters.subarray(i * 7, i * 7 + 7); if (Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) * R < 12 && Math.abs(c[3] / wide - 1) < .12) return c; } };
    assert.ok(n > 6500, `${n} craters`);
    for (const [name, ...at] of [['Plato', -9.4, 51.6, 101], ['Clavius', -14.4, -58.4, 225], ['Theophilus', 26.3, -11.4, 99]]) assert.ok(find(...at), name);
    assert.ok(find(26.3, -11.4, 99)[4] < find(-9.4, 51.6, 101)[4], 'Theophilus is younger than Plato, whose floor lava filled');
    const history = [{ known: true, turns: 15, far: 2.4, high: 1, much: 0, dye: [0, 0, 0, 0], curve: [0, 1] }];
    const near = entries(befell(history, place(26.3, -11.4), .01, 7, R, chart.craters)), all = entries(befell(history, place(26.3, -11.4), .8, 0, R, chart.craters));
    assert.ok(near.length > 0 && near.length < 60 && all.length < 700, `${near.length} near, ${all.length} from afar`);
    for (let i = 1; i < all.length; i++) assert.ok(all[i][9] <= all[i - 1][9], 'the oldest first');
});

test('soil that creeps is neither made nor lost, and only ever lowers what stands high', () => {
    const rows = creep(), { across, ages, reach } = CREEP, at = (a, i, p) => rows[(a * across + i) * 4 + p];
    for (let a = 1; a < ages; a++) { assert.ok(at(a, 0, 0) >= at(a - 1, 0, 0) - 1e-6, 'a bowl fills up'); assert.ok(Math.max(...Array.from({ length: across }, (_, i) => at(a, i, 2))) <= Math.max(...Array.from({ length: across }, (_, i) => at(a - 1, i, 2))) + 1e-6, 'a rim wears down'); }
    const held = a => { let s = 0; for (let i = 0; i < across; i++) s += at(a, i, 0) * i; return s * (reach / (across - 1)) ** 2; };
    assert.ok(Math.abs(held(12) / held(0) - 1) < .02, `${held(0)} then ${held(12)}`);
});
