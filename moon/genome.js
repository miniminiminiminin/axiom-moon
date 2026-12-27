// A genome's rows (gene.rs wrote them) as a page's card reads them. What is heavy, clouds and impacts, lies in the shader once (process.wgsl) and
// is asked for by lists; only the light work between, which signal goes through which curve into what, is written out as code.
const NOISE = 1, CELLS = 2, IS = 7, BLOOM = 14, IMPACTS = 16, CHART = 17, LEFT = -90;
const f = x => { const s = String(Number(Number(x).toPrecision(9))); return /[.e]/.test(s) ? s : s + '.'; };
const v = (a, n = 3) => `vec${n}f(${a.slice(0, n).map(f).join(', ')})`;

export function express({ genes, ground }, radius) {
    const clouds = [], blows = [], age = genes.find(g => g.name === 'age')?.row.slots[0] ?? -1;
    const told = (slot, who) => {
        const s = { 0: 's.h', 1: 's.dye.x', 2: 's.dye.y', 3: 's.dye.z', 4: 's.rough', 64: '(.5 + .5 * dir.y)', 66: '(.5 + .5 * dir.x)', 67: '(.5 + .5 * dir.y)', 68: '(.5 + .5 * dir.z)' }[slot]
            ?? (slot === age ? 's.age' : slot >= 18 && slot < 36 ? 's' + slot : null);
        if (!s) throw Error(`${who}: a page cannot tell signal ${slot}`);
        return s;
    };
    const cloud = (r, { size = r.size, add = 0, oct = r.size[3], gain = r.a[0], ridge = r.e[2], own = 0, least = Math.min(...size.slice(0, 3)), warp = true }) => {
        const shift = r.what[0] === NOISE || r.what[0] === CELLS ? -500 : 0;
        clouds.push([...r.from.slice(0, 3).map(x => shift - x), add, ...size.slice(0, 3).map(x => 1 / x), 1 / least, oct, gain, ridge, r.what[3] * 64 + own, warp ? r.warp[0] : 0, 1 / Math.max(r.warp[1], 1e-3), 0, 0]);
        return `mist[${clouds.length - 1}]`;
    };

    function blow({ name, row: r }) {
        if (r.when.some(w => w[0] >= 0) || r.slots[0] >= 0 || r.slots[1] >= 0) throw Error(`${name}: on a page impacts neither wait for a signal nor give one yet`);
        if (r.slots[3] >= 0 && r.slots[3] !== age) throw Error(`${name}: on a page impacts go by the gene called age`);
        const [every, turns, far, oct] = r.size, aged = r.slots[3] >= 0;
        blows.push({ name, every, turns: Math.min(turns, 1e6), far, oct: oct | 0, over: r.from.slice(0, 3), share: r.a[3], gain: r.a[0], since: r.a[2], own: r.what[3] * 64, wide: r.b[0], old: r.b[1], filled: r.c[0], level: r.more[2] > LEFT ? r.more[2] : 0,
            high: r.body[0] > LEFT ? r.body[0] : 0, much: r.curve[2], dye: r.dye, curve: r.curve.slice(0, 2), aged });
        return blows.length - 1;
    }

    function light({ name, row: r }) {
        const [kind, shape] = r.what, size = r.size, flat = r.curve[0] === r.curve[1], rag = r.e[1], o = [];
        const fail = w => { throw Error(`${name}: a page cannot grow ${w} yet`); };
        if (![0, NOISE, CELLS, IS, BLOOM, CHART].includes(kind)) fail('process ' + kind);
        if (r.what[2] !== 0 || r.warp[2] || r.warp[3] || r.ripple[1] || r.tend[0] >= 0) fail('this space, tilt, steps or deflect');
        o.push('var on = 1.; var kin = 0.;');
        for (const [slot, a, b] of r.when) if (slot >= 0) o.push(`on *= soft01((${told(slot, name)} - ${f(a)}) / ${f(b - a || 1e-6)});`);
        if (kind === 0) o.push('var x = 1.;');
        if (kind === NOISE) o.push(`var x = .5 + .5 * ${cloud(r, {})};`);
        if (kind === CELLS) {
            if (shape > 2 || size[3] > 1) fail('cells of this shape');
            if (r.warp[0]) fail('warped cells');
            o.push(`let made = cells((dir * RADIUS - 500 - ${v(r.from)}) / ${v(size)}, ${shape}u, ${f(r.a[1])}, ${f(r.a[2])}, ${f(r.a[3])}, ${f(r.c[0])}, ${r.what[3] * 64}u); var x = made.x; kin = made.kin;`);
        }
        if (kind === IS) o.push(`var x = ${told(r.slots[2], name)};`);
        if (kind === CHART) {
            if (shape === 0) return `// ${name}\n            lie = chart_[0];`;              // the land itself: all heights are told from it, and it is added at the end
            o.push(`var x = chart_[${shape === 5 ? 4 : shape}];`);
            if (shape === 2) { o.push(`s.dye = ${v(r.dye)} * bare(chart_[2], chart_[3], chart_[1]);`); return `// ${name}\n            ${o.join('\n            ')}`; }
        }
        if (kind === BLOOM) { if (size[0] || size[1] || r.a[1]) fail('more than one bloom, or its petals'); o.push(`var x = bloom(dir * RADIUS - ${v(r.from)}, dir, ${v(size)});`); }
        if (kind >= 1 && kind <= 6 && r.slots[2] >= 0) o.push(`x += ${f(r.bed[2])} * ${told(r.slots[2], name)};`);
        if (r.ripple[0] > 0) o.push(`x = .5 - .5 * cos(6.2831853 * ${f(r.ripple[0])} * x);`);
        o.push(`var rim = ${v(r.curve, 2)};`);
        const least = Math.min(size[0], size[1], size[2]);
        if (kind === NOISE && rag > 0) {
            const g = `${f(rag * 1.5)} * ${cloud(r, { size: size.map(s => s / 6.3), add: 19.1, oct: 5, gain: .74, ridge: 0, own: 30, least: least / 6.3 })}`;
            o.push(flat ? `x += .22 * ${g};` : `x += (rim.y - rim.x) * ${g}; rim = mix(rim, vec2f(.5 * (rim.x + rim.y)), ${f(.45 * Math.min(1, rag * 1.6))});`);
        }
        if (!flat) o.push(`x = shaped(x, rim, ${r.from[3] > 0});`);
        if (r.curve[3] !== 1) o.push(`x = pow(saturate(x), ${f(r.curve[3])});`);
        if ((kind === NOISE && !flat || kind === IS) && rag > 0 && r.e[3] !== -3 && r.e[3] !== -5) {
            const wide = Math.min(1.7, least * .25), stretch = size.slice(0, 3).map(s => Math.min(s / least, 8) * wide);
            o.push(`if (x > .004 && x < .996 && on > 0) { let w = .03 + .3 * saturate(5 * x * (1 - x)); let t = .5 + .5 * tanh(3.4 * ${cloud(r, { size: stretch, add: 11.3, oct: 5, gain: .8, ridge: 0, own: 36, least: wide })}); x = mix(x, smoothstep(-w, w, x - t), ${f(Math.min(1, rag * 1.5))}); }`);
        }
        o.push(`let much = x * on * ${f(r.curve[2])}; let cover = saturate(much);`);
        if (r.slots[0] >= 0) o.push(`${told(r.slots[0], name)} = x * on;`);
        if (r.slots[1] >= 0) o.push(`${told(r.slots[1], name)} = kin;`);
        if (r.more[2] > LEFT) o.push(`flood_to(&s, ${f(r.more[2])}, cover);`);
        if (r.body[0] > LEFT) o.push(kind === NOISE && flat ? `raise(&s, ${f(r.body[0] * r.curve[2] / 2)} * on, 2000.); raise(&s, ${f(r.body[0] * r.curve[2])} * (x - .5) * on, ${f(least / 5)});`      // its middle is the land's own height, no hill
            : `raise(&s, ${f(r.body[0])} * much, ${f(kind === NOISE ? least / 5 : kind === IS ? 60 : 2000)});`);
        if (r.body[1] > LEFT) o.push(`s.rough = mix(s.rough, ${f(r.body[1])}, cover);`);
        if (name === 'shored') o.push('s.dye *= shored(cover, chart_[1]);');
        else if (r.dye[3] > 0) {
            const by = r.e[3], t = by >= 0 ? `saturate(${told(by, name)})` : by === -3 || by === -5 ? 'saturate(x)' : by < -1 ? 'kin' : '0.';
            const dyed = by === -3 || by === -4 ? `saturate(on * ${f(r.curve[2])})` : 'cover', to = `mix(${v(r.dye)}, ${v(r.dye2)}, ${t})`;
            o.push(r.dye[3] === 1 ? `s.dye = mix(s.dye, ${to}, ${dyed});` : `s.dye *= mix(vec3f(1), ${to}, ${dyed});`);
        }
        return `// ${name}\n            ${o.join('\n            ')}`;
    }

    // The genome in its own order, impacts by the list and the rest by code, as steps one loop walks through: so that the work stands there once.
    let text = '', cases = 0;
    const order = [];
    let run = '';
    const close = () => { if (run) { text += `        case ${cases}: {\n${run}        }\n`; order.push(-1 - cases++); run = ''; } };
    for (const g of genes) {
        if (g.row.what[0] === IMPACTS) { close(); order.push(blow(g)); }
        else if (g.row.what[0] === CHART && g.row.what[1] === 4) {     // the craters of the catalogue; which of them a tile feels, history.js finds
            const r = g.row;
            close();
            order.push(blows.push({ known: true, turns: 15, far: 2.4, high: r.body[0] > LEFT ? r.body[0] : 1, much: r.dye[3] > 0 ? r.curve[2] : 0, dye: r.dye, curve: r.curve[0] === r.curve[1] ? [0, 1] : r.curve.slice(0, 2) }) - 1);
        }
        else run += `            {   ${light(g)}\n            }\n`;
    }
    close();
    const own = [...new Set(genes.flatMap(g => g.row.slots.slice(0, 2)).filter(s => s >= 18 && s !== age))];
    const code = `
var<private> lie: f32;
var<private> chart_: array<f32, 5>;
var<private> mist: array<f32, ${Math.max(1, clouds.length)}>;
@compute @workgroup_size(8, 8) fn grow(@builtin(global_invocation_id) id: vec3u) {
    if (any(id.xy >= vec2u(FULL))) { return; }
    let st = ((vec2f(id.xy) - BORDER + .5) / SIZE + vec2f(tile.zw & vec2u(4095u))) / f32(1u << tile.y);
    let dir = unfold(tile.x, st).yzx;                               // the genome's own axes: y up, z towards the Earth
    let texel = RADIUS * 1.5707963 / SIZE / f32(1u << tile.y);
    var s = State(${f(ground.body[0] > LEFT ? ground.body[0] : 0)}, ${v(ground.dye)}, ${f(ground.body[1])}, 1.);
    ${own.map(x => `var s${x} = 0.;`).join(' ')}
    // Every cloud the genes will read depends on the place alone: all of them in one go, or each would stand in the shader by itself.
    for (var i = 0u; i < ${clouds.length}u; i++) { mist[i] = cloud(i, dir, texel); }
    for (var i = 0u; i < 5u; i++) { chart_[i] = charted(i, dir); }
    let end = tile.w >> 12u;
    for (var i = tile.z >> 12u; i < end; i++) {
        let g = blows[i];
        if (g.a.x == 0) { one(g, dir, texel, &s); continue; }
        if (g.a.x == 2) { crowd_of(g, dir, texel, &s); continue; }
        switch (i32(g.a.y)) {
${text}        default: {}
        }
    }
    textureStore(high_out, id.xy, vec4f(s.h + lie, 0, 0, 1));
    textureStore(dye_out, id.xy, vec4f(sqrt(saturate(s.dye)), sqrt(saturate(s.age))));
}`;
    return { code, clouds: new Float32Array(clouds.flat()), history: order.map(k => k >= 0 ? blows[k] : { code: -1 - k }) };
}
