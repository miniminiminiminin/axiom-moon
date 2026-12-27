// Which tiles a view needs, and the passes that draw them.
import { dot, FACES, unit } from './camera.js';
import { SIZE, name } from './globe.js';

const PEAK = 13;
const nodes = new Map();
function node(f, l, x, y, radius) {
    const k = name(f, l, x, y);
    let n = nodes.get(k);
    if (n) return n;
    const on = (u, v) => { const [a, b, c] = FACES[f], s = Math.tan((u / 2 ** l - .5) * Math.PI / 2), t = Math.tan((v / 2 ** l - .5) * Math.PI / 2); return unit(a.map((_, i) => a[i] * s + b[i] * t + c[i])); };
    const mid = on(x + .5, y + .5), wide = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => Math.acos(Math.min(1, dot(mid, on(x + i, y + j))))));
    n = { name: k, f, l, x, y, mid, wide, chord: 2 * Math.sin(wide / 2) * radius, size: radius * Math.PI / 2 / 2 ** l };
    if (nodes.size > 60000) nodes.clear();
    nodes.set(k, n);
    return n;
}

/** The patches to draw, near ones first, and every tile they want, coarse ones first. */
export function survey(look, tall, aspect, radius, deepest, room, land) {
    const away = Math.hypot(...look.eye), out = look.eye.map(x => x / away), dip = Math.acos(Math.min(1, radius / away)) + .13, pixel = 2 * look.tan / tall;
    const sx = Math.hypot(1, look.tan * aspect), sy = Math.hypot(1, look.tan);
    for (let q = 1; ; q *= 1.25) {
        const patches = [], wanted = [];
        const go = (f, l, x, y) => {
            const n = node(f, l, x, y, radius), reach = n.chord + PEAK;
            if (Math.acos(Math.max(-1, Math.min(1, dot(n.mid, out)))) - n.wide > dip) return;
            const p = n.mid.map((m, i) => m * radius - look.eye[i]), z = dot(p, look.front), a = Math.abs(dot(p, look.right)), b = Math.abs(dot(p, look.top));
            if (z < -reach || a - z * look.tan * aspect > reach * sx || b - z * look.tan * (1 + look.lift) > reach * sy) return;
            // How near it is goes by the land under the eye, not by the highest there could be: or the tiles run out before the foreground is served.
            const far = Math.max(Math.hypot(...n.mid.map((m, i) => m * (radius + land) - look.eye[i])) - n.chord, (away - radius - land) * .7, .3);
            wanted.push(n);
            if (l < deepest && n.size / (far * pixel) > SIZE * 1.15 * q) for (let k = 0; k < 4; k++) go(f, l + 1, x * 2 + (k & 1), y * 2 + (k >> 1));
            else { n.far = far; patches.push(n); }
        };
        for (let f = 0; f < 6; f++) go(f, 0, 0, 0);
        if (wanted.length > room && q < 60) continue;
        patches.sort((a, b) => a.far - b.far);
        const middle = n => dot(n.mid, out);
        wanted.sort((a, b) => a.l - b.l || middle(b) - middle(a));
        return { patches, wanted };
    }
}

export class Picture {
    constructor(gpu, globe, canvas, text) {
        Object.assign(this, { gpu, globe, canvas, sum: 0 });
        this.context = canvas.getContext('webgpu');
        const wide = matchMedia('(color-gamut: p3)').matches, high = matchMedia('(dynamic-range: high)').matches;
        this.p3 = wide; this.white = 1;
        this.format = high ? 'rgba16float' : navigator.gpu.getPreferredCanvasFormat();
        this.context.configure({ device: gpu, format: this.format, colorSpace: wide ? 'display-p3' : 'srgb', ...(high ? { toneMapping: { mode: 'extended' } } : {}) });
        if (high && this.context.getConfiguration?.().toneMapping?.mode === 'extended') this.white = 2.2;
        const module = gpu.createShaderModule({ label: 'view', code: globe.head + text.view }), S = GPUShaderStage, all = { viewDimension: '2d-array' };
        const first = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: S.VERTEX | S.FRAGMENT, buffer: {} }, { binding: 1, visibility: S.FRAGMENT, sampler: {} },
            ...[2, 3, 4].map(binding => ({ binding, visibility: S.FRAGMENT, texture: all })), { binding: 5, visibility: S.VERTEX, texture: { ...all, sampleType: 'unfilterable-float' } }] });
        this.second = gpu.createBindGroupLayout({ entries: [0, 1].map(binding => ({ binding, visibility: S.FRAGMENT, texture: {} })) });
        const layout = gpu.createPipelineLayout({ bindGroupLayouts: [first, this.second] }), light = 'rgba16float';
        const flat = (entryPoint, format) => gpu.createRenderPipeline({ layout, vertex: { module, entryPoint: 'whole' }, fragment: { module, entryPoint, targets: [{ format }] } });
        this.ground = gpu.createRenderPipeline({
            layout: gpu.createPipelineLayout({ bindGroupLayouts: [first] }), multisample: { count: 4 }, primitive: { cullMode: 'none' },
            vertex: { module, entryPoint: 'land', buffers: [{ arrayStride: 36, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'uint32x4' }, { shaderLocation: 1, offset: 16, format: 'uint32x4' }, { shaderLocation: 2, offset: 32, format: 'float32' }] }] },
            fragment: { module, entryPoint: 'ground', targets: [{ format: light }] }, depthStencil: { format: 'depth32float', depthCompare: 'greater', depthWriteEnabled: true } });
        this.gather = flat('gather', light); this.develop = flat('develop', this.format);
        const B = GPUBufferUsage, side = globe.grid + 3, order = [];
        for (let y = 0; y < side - 1; y++) for (let x = 0; x < side - 1; x++) { const a = y * side + x; order.push(a, a + 1, a + side, a + 1, a + side + 1, a + side); }
        this.order = gpu.createBuffer({ size: order.length * 2 + 3 & ~3, usage: B.INDEX | B.COPY_DST });
        gpu.queue.writeBuffer(this.order, 0, new Uint16Array(order.length + 1 & ~1).map((_, i) => order[i] || 0));
        this.many = order.length;
        this.patches = gpu.createBuffer({ size: 36 * 4096, usage: B.VERTEX | B.COPY_DST });
        this.view = gpu.createBuffer({ size: 128, usage: B.UNIFORM | B.COPY_DST });
        const cube = t => t.createView({ dimension: '2d-array' });
        this.first = gpu.createBindGroup({ layout: first, entries: [{ buffer: this.view }, gpu.createSampler({ magFilter: 'linear', minFilter: 'linear' }), cube(globe.dye), cube(globe.slope), cube(globe.lit), cube(globe.high)].map((resource, binding) => ({ binding, resource })) });
    }

    size(w, h) {
        if (this.canvas.width === w && this.canvas.height === h && this.film) return;
        this.canvas.width = w; this.canvas.height = h;
        this.film?.forEach(t => t.destroy());
        const make = (format, sampleCount, usage) => this.gpu.createTexture({ size: [w, h], format, sampleCount, usage }), T = GPUTextureUsage, both = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING;
        this.film = [make('rgba16float', 4, T.RENDER_ATTACHMENT), make('depth32float', 4, T.RENDER_ATTACHMENT), make('rgba16float', 1, both), make('rgba16float', 1, both), make('rgba16float', 1, both)];
        const v = this.views = this.film.map(t => t.createView());
        const pair = (a, b) => this.gpu.createBindGroup({ layout: this.second, entries: [{ binding: 0, resource: v[a] }, { binding: 1, resource: v[b] }] });
        this.pairs = { direct: pair(2, 3), into: [pair(2, 4), pair(2, 3)], out: [pair(3, 4), pair(4, 3)] };
        this.sum = 0;
    }

    /** One picture. `still`: it adds to those before it instead of standing alone. */
    draw(encoder, { look, patches, sun, earth, exposure, still, now }) {
        const { width: w, height: h } = this.canvas, aspect = w / h, { eye, right: r, top: u, front: f, tan } = look;
        this.sum = still ? this.sum + 1 : 0;
        // Shifts within the pixel by the golden plane's steps, so that the sum of many pictures is a finer one.
        const jx = still ? (this.sum * .7548776662 % 1 - .5) * 2 / w : 0, jy = still ? (this.sum * .5698402910 % 1 - .5) * 2 / h : 0;
        const X = r.map((c, i) => c / (tan * aspect) + f[i] * jx), Y = u.map((c, i) => c / tan + f[i] * (jy + look.lift)), near = Math.max(.02, (Math.hypot(...eye) - this.globe.radius) * .01);
        this.gpu.queue.writeBuffer(this.view, 0, new Float32Array([X[0], Y[0], 0, f[0], X[1], Y[1], 0, f[1], X[2], Y[2], 0, f[2], 0, 0, near, 0,
            ...eye, 2 * tan / h, ...sun, still ? 1 / this.sum : 1, ...earth, exposure, this.white, this.p3 ? 1 : 0, 0]));
        const data = new ArrayBuffer(patches.length * 36), ints = new Uint32Array(data), reals = new Float32Array(data);
        let n = 0;
        this.rising = false;
        for (const p of patches) {
            const a = this.globe.nearest(p.f, p.l, p.x, p.y);
            if (!a) continue;
            const b = a.l ? this.globe.nearest(a.f, a.l - 1, a.x >> 1, a.y >> 1) || a : a, fresh = Math.min(1, (now - a.born) / 260);
            if (fresh < 1) this.rising = true;
            ints.set([p.f, p.l, p.x, p.y, a.s, p.l - a.l, b.s, p.l - b.l], n * 9);
            reals[n * 9 + 8] = b === a ? 1 : fresh;
            if (++n === 4096) break;
        }
        if (n) this.gpu.queue.writeBuffer(this.patches, 0, data, 0, n * 36);
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: this.views[0], resolveTarget: this.views[2], loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 1] }],
            depthStencilAttachment: { view: this.views[1], depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 } });
        pass.setPipeline(this.ground); pass.setBindGroup(0, this.first); pass.setVertexBuffer(0, this.patches); pass.setIndexBuffer(this.order, 'uint16');
        if (n) pass.drawIndexed(this.many, n);
        pass.end();
        const flat = (pipeline, pair, view) => {
            const p = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
            p.setPipeline(pipeline); p.setBindGroup(0, this.first); p.setBindGroup(1, pair); p.draw(3); p.end();
        };
        const side = this.sum & 1;
        if (still) flat(this.gather, this.pairs.into[side], this.views[3 + side]);
        flat(this.develop, still ? this.pairs.out[side] : this.pairs.direct, this.context.getCurrentTexture().createView());
        this.drawn = n;
    }
}
