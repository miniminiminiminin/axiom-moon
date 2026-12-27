// A globe grown on the reader's own card. The page gets a genome of a few thousand letters; each tile that comes into view is grown once,
// and kept while there is room. A picture only lights what is kept.
import { ENTRY, befell } from './history.js';
import { express } from './genome.js';
import { CREEP, creep } from './creep.js';
import { read } from './chart.js';

export const SIZE = 128, BORDER = 4, FULL = SIZE + 2 * BORDER;
export const name = (f, l, x, y) => (f | l << 3 | x << 7 | y << 19) >>> 0;
const LIST = 32768;                                                             // entries of history for the tiles of one picture
const MANY = 8192;                                                              // places in the table the shadows are looked up in

export class Globe {
    static async make(gpu, genome, { radius, slots, deepest, grid, text, chart }) {
        const g = new Globe();
        Object.assign(g, { gpu, radius, slots, deepest, grid, at: new Map(), held: new Array(slots).fill(null), clock: 0, land: 0, sun: 0, grown: 0 });
        const rows = creep(), { craters, tables, places } = read(chart);
        g.craters = craters;
        g.head = `const CHARTS = array<vec4u, 5>(${places.map(p => `vec4u(${p.join('u, ')}u, 0u)`).join(', ')});\nconst RADIUS = ${radius.toFixed(4)}; const SIZE = ${SIZE}.; const BORDER = ${BORDER}.; const FULL = ${FULL}; const DEEPEST = ${deepest}; const GRID = ${grid}u; const MANY = ${MANY}u;
const WORN_ACROSS = ${CREEP.across}.; const WORN_REACH = ${CREEP.reach}; const WORN_AGES = ${CREEP.ages}.; const WORN_FIRST = ${CREEP.first}; const WORN_LAST = ${CREEP.last}.;\n` + text.globe;
        const module = (label, code) => gpu.createShaderModule({ label, code: g.head + code });
        const compute = (m, entryPoint) => gpu.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module: m, entryPoint } });
        const told = express(genome, radius), grow = module('grow', text.grow + text.process + told.code), shade = module('shade', text.shade);
        [g.grow, g.lean, g.shade, g.sound] = await Promise.all([compute(grow, 'grow'), compute(module('lean', text.lean), 'lean'), compute(shade, 'shade'), compute(shade, 'sound')]);
        const T = GPUTextureUsage, B = GPUBufferUsage, sheet = format => gpu.createTexture({ size: [FULL, FULL, slots], format, usage: T.TEXTURE_BINDING | T.STORAGE_BINDING });
        g.history = told.history;
        g.clouds = gpu.createBuffer({ size: told.clouds.byteLength, usage: B.STORAGE | B.COPY_DST });
        gpu.queue.writeBuffer(g.clouds, 0, told.clouds);
        g.tables = gpu.createBuffer({ size: tables.byteLength, usage: B.STORAGE | B.COPY_DST });
        gpu.queue.writeBuffer(g.tables, 0, tables);
        g.worn = gpu.createBuffer({ size: rows.byteLength, usage: B.STORAGE | B.COPY_DST });
        gpu.queue.writeBuffer(g.worn, 0, rows);
        g.blows = gpu.createBuffer({ size: LIST * ENTRY * 4, usage: B.STORAGE | B.COPY_DST });
        g.high = sheet('r32float'); g.dye = sheet('rgba8unorm'); g.slope = sheet('rgba16float'); g.lit = sheet('rgba8unorm');
        g.names = gpu.createBuffer({ size: slots * 256, usage: B.UNIFORM | B.COPY_DST });
        g.sunAt = gpu.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
        g.places = gpu.createBuffer({ size: MANY * 8, usage: B.STORAGE | B.COPY_DST });
        g.asked = gpu.createBuffer({ size: 32, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
        g.told = gpu.createBuffer({ size: 32, usage: B.MAP_READ | B.COPY_DST });
        g.layers = new Array(slots);
        return g;
    }

    /** Everything one layer is ever bound to but its parent, made once. */
    #layer(s) {
        const one = t => t.createView({ dimension: '2d', baseArrayLayer: s, arrayLayerCount: 1 }), all = t => t.createView({ dimension: '2d-array' });
        const own = { buffer: this.names, offset: s * 256, size: 16 }, group = (p, list) => this.gpu.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((resource, binding) => ({ binding, resource })) });
        return this.layers[s] ??= { own, high: one(this.high), dye: one(this.dye),
            lean: group(this.lean, [own, one(this.high), one(this.slope)]),
            shade: group(this.shade, [own, { buffer: this.sunAt }, all(this.high), { buffer: this.places }, one(this.lit)]) };
    }

    #room() {
        let best = -1, old = this.clock;
        for (let s = 0; s < this.slots; s++) {
            const h = this.held[s];
            if (!h) return s;
            if (h.used < old && h.l > 0) { old = h.used; best = s; }
        }
        return best;
    }

    has(f, l, x, y) { return this.at.get(name(f, l, x, y)); }

    /** The tile itself, or the nearest above it that is there. */
    nearest(f, l, x, y) {
        for (; l >= 0; l--, x >>= 1, y >>= 1) { const t = this.at.get(name(f, l, x, y)); if (t) return t; }
        return null;
    }

    /** Light from another side: what is kept of shadows is old now. */
    light(dir, peak) { this.gpu.queue.writeBuffer(this.sunAt, 0, new Float32Array([...dir, peak])); this.sun++; }

    /** Grows up to `most` of `wanted` (coarse before fine), and casts up to `shadows` tiles' shadows again. True while work is left. */
    work(encoder, wanted, most, shadows, now) {
        this.clock++;
        for (const w of wanted) { const t = this.at.get(w.name); if (t) t.used = this.clock; }
        const born = [];
        let left = false;
        for (const w of wanted) {
            if (this.at.has(w.name)) continue;
            if (born.length >= most) { left = true; break; }
            const s = this.#room();
            if (s < 0) break;
            const gone = this.held[s];
            if (gone) this.at.delete(gone.name);
            const t = { ...w, s, used: this.clock, born: now, sun: -1, land: -1 };
            this.held[s] = t;
            this.at.set(w.name, t);
            born.push(t);
        }
        const over = Math.ceil(FULL / 8);
        let written = 0;
        for (const t of born) {
            const [e, n, u] = t.mid, past = befell(this.history, [n, u, e], t.wide, t.l, this.radius, this.craters), end = written + past.length / ENTRY;
            this.gpu.queue.writeBuffer(this.blows, written * ENTRY * 4, past);
            this.gpu.queue.writeBuffer(this.names, t.s * 256, new Uint32Array([t.f, t.l, t.x | written << 12, t.y | end << 12]));
            written = end;
            const here = this.#layer(t.s), p = this.grow, pass = encoder.beginComputePass();
            const list = [[0, here.own], [3, here.high], [4, here.dye], [5, { buffer: this.clouds }], [6, { buffer: this.blows }], [7, { buffer: this.worn }], [8, { buffer: this.tables }]];
            pass.setPipeline(p);
            pass.setBindGroup(0, this.gpu.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map(([binding, resource]) => ({ binding, resource })) }));
            pass.dispatchWorkgroups(over, over);
            pass.setPipeline(this.lean);
            pass.setBindGroup(0, here.lean);
            pass.dispatchWorkgroups(over, over);
            pass.end();
        }
        if (born.length) {
            this.grown += born.length;
            this.land++;
            const table = new Uint32Array(MANY * 2);
            for (const t of this.at.values()) {
                let i = Math.imul(t.name, 2654435769) >>> 16 & MANY - 1;
                while (table[i * 2]) i = i + 1 & MANY - 1;
                table[i * 2] = t.name + 1; table[i * 2 + 1] = t.s;
            }
            this.gpu.queue.writeBuffer(this.places, 0, table);
        }
        // First those that never were lit, then where the Sun moved, last where only neighbours came.
        const dark = wanted.map(w => this.at.get(w.name)).filter(t => t && (t.sun !== this.sun || t.land !== this.land));
        dark.sort((a, b) => (a.sun < 0 ? 0 : a.sun !== this.sun ? 1 : 2) - (b.sun < 0 ? 0 : b.sun !== this.sun ? 1 : 2) || a.sun - b.sun);
        const unlit = dark.findIndex(t => t.sun >= 0), news = unlit < 0 ? dark.length : unlit;
        // While land is still coming, shadows of old land would only be cast to be cast again.
        const cast = dark.slice(0, born.length ? news + 6 : Math.max(shadows, news));
        if (cast.length) {
            const pass = encoder.beginComputePass();
            pass.setPipeline(this.shade);
            for (const t of cast) { pass.setBindGroup(0, this.#layer(t.s).shade); pass.dispatchWorkgroups(over, over); t.sun = this.sun; t.land = this.land; }
            pass.end();
        }
        return left || dark.length > cast.length;
    }

    /** Asks how high the ground is in two directions; the answer comes a picture or two later. */
    ask(encoder, a, b) {
        if (this.asking) return null;
        this.asking = true;
        this.gpu.queue.writeBuffer(this.asked, 0, new Float32Array([...a, 0, ...b, 0]));
        this.askGroups ??= [this.gpu.createBindGroup({ layout: this.sound.getBindGroupLayout(0), entries: [{ binding: 2, resource: this.high.createView({ dimension: '2d-array' }) }, { binding: 3, resource: { buffer: this.places } }] }),
            this.gpu.createBindGroup({ layout: this.sound.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.asked } }] })];
        const pass = encoder.beginComputePass();
        pass.setPipeline(this.sound);
        this.askGroups.forEach((g, i) => pass.setBindGroup(i, g));
        pass.dispatchWorkgroups(1);
        pass.end();
        encoder.copyBufferToBuffer(this.asked, 0, this.told, 0, 32);
        return async () => { await this.told.mapAsync(GPUMapMode.READ); const v = new Float32Array(this.told.getMappedRange().slice(0)); this.told.unmap(); this.asking = false; return [v[3], v[7]]; };
    }
}
