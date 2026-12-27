// The gene language's processes for a page's card: chance, noise, cells and impacts, number for number as cell.hlsl has them. Lengths in mm of the
// genome, which for a globe are kilometres. genome.js writes the genome itself after this.
fn pcg(q: vec3u) -> vec3u {
    var v = q * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> vec3u(16u);
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
}
fn chance(at: vec3i, own: u32) -> vec3f { return vec3f(pcg(vec3u(at) + own * vec3u(7919u, 104729u, 1299709u)) >> vec3u(8u)) / 16777216.; }
// Gradient noise as cell.hlsl has it, four corners at a time: no loop and no list, which a phone's compiler thanks with half the wait.
fn corners(x: vec4u, y: vec4u, z: vec4u, f: mat3x4f) -> vec4f {
    var a = x * 1664525u + 1013904223u;
    var b = y * 1664525u + 1013904223u;
    var c = z * 1664525u + 1013904223u;
    a += b * c; b += c * a; c += a * b;
    a ^= a >> vec4u(16u); b ^= b >> vec4u(16u); c ^= c >> vec4u(16u);
    a += b * c; b += c * a; c += a * b;
    let k = 1. / 8388608.;
    return (vec4f(a >> vec4u(8u)) * k - 1) * f[0] + (vec4f(b >> vec4u(8u)) * k - 1) * f[1] + (vec4f(c >> vec4u(8u)) * k - 1) * f[2];
}
fn wave(p: vec3f, own: u32) -> f32 {
    let g = floor(p);
    let c = vec3u(vec3i(g)) + own * vec3u(7919u, 104729u, 1299709u);
    let f = p - g;
    let u = f * f * f * (f * (f * 6 - 15) + 10);
    let x = c.x + vec4u(0u, 1u, 0u, 1u);
    let y = c.y + vec4u(0u, 0u, 1u, 1u);
    let fx = f.x - vec4f(0, 1, 0, 1);
    let fy = f.y - vec4f(0, 0, 1, 1);
    let n = mix(corners(x, y, vec4u(c.z), mat3x4f(fx, fy, vec4f(f.z))), corners(x, y, vec4u(c.z + 1u), mat3x4f(fx, fy, vec4f(f.z - 1))), u.z);
    let m = mix(n.xy, n.zw, u.y);
    return mix(m.x, m.y, u.x) * 1.35;
}
const TURN = mat3x3f(0, .8, .6, -.8, .36, -.48, -.6, -.48, .64);
fn seen(fine: f32) -> f32 { return saturate(.5 / max(fine, 1e-6) - .5); }
fn fbm(at: vec3f, octaves: f32, gain: f32, ridge: f32, fine_: f32, own: u32) -> f32 {
    var p = at;
    var fine = fine_;
    var sum = 0.;
    var all_ = 0.;
    var k = 1.;
    for (var i = 0; i < i32(ceil(octaves)); i++) {
        let full = k * min(octaves - f32(i), 1);
        all_ += full;
        let here = full * seen(fine);
        if (here <= 0) { fine = 1e9; } else {
            let n = wave(p, own + u32(i));
            sum += here * mix(n, 1 - 2 * abs(n), ridge);
        }
        p = (p * TURN) * 2.03 + 5.7;
        fine *= 2.03;
        k *= select(gain, min(gain, .5), i > 4);                    // broken ground is rough to a fortieth of its width; under that nothing gets steeper
    }
    return sum / max(all_, 1e-6);
}
fn shaped(x: f32, rim: vec2f, straight: bool) -> f32 {
    if (rim.x == rim.y) { return x; }
    let t = saturate((x - rim.x) / (rim.y - rim.x));
    return select(t * t * (3 - 2 * t), t, straight);
}
fn soft01(x: f32) -> f32 { let t = saturate(x); return t * t * (3 - 2 * t); }

struct Made { x: f32, kin: f32 }
fn crowd(at: vec3i, keep: f32, own: u32) -> f32 {
    let h = chance(vec3i((vec3f(at) + chance(at, own + 21).x * 2) / 3 + 500), own + 22).x;
    let l = chance(vec3i((vec3f(at) + chance(at, own + 23).y * 5) / 11 + 500), own + 24).y;
    return mix(1, 9 * h * h * l * l, keep);
}
fn cells(q: vec3f, shape: u32, jitter: f32, vary: f32, share: f32, keep: f32, own: u32) -> Made {
    let c = vec3i(floor(q));
    var best = 1e9;
    var next = 1e9;
    var dome = 0.;
    var r1 = vec3f(0);
    var r2 = vec3f(0);
    var m = Made(0, 0);
    for (var i = 0; i < 27; i++) {
        let o = vec3i(i % 3 - 1, i / 3 % 3 - 1, i / 9 - 1);
        let r = vec3f(c + o) + .5 + jitter * (chance(c + o, own) - .5) - q;
        let more = chance(c + o, own + 1);
        let d = dot(r, r);
        if (shape == 0) {
            let live = saturate((share * select(1., crowd(c + o, keep, own), keep > 0) - more.x) * 12);
            if (live <= 0) { continue; }
            let far = .5 * live * mix(1, more.y * more.y * more.y, vary);
            let x = 1 - d / max(far * far, 1e-6);
            if (x > dome) { dome = x; m.kin = more.z; }
            continue;
        }
        if (d < best) { next = best; r2 = r1; best = d; r1 = r; m.kin = more.z; } else if (d < next) { next = d; r2 = r; }
    }
    if (shape == 0) { m.x = saturate(dome); } else if (shape == 1) { m.x = dot(.5 * (r1 + r2), normalize(r2 - r1)); } else { m.x = m.kin; }
    return m;
}
fn bloom(at: vec3f, n_: vec3f, size: vec3f) -> f32 {                // one alone and without petals
    let n = abs(n_);
    let q = select(select(at.xy, at.zy, n.x > n.z), at.xz, n.y > max(n.x, n.z));
    return saturate(1 - length(q) / max(size.z, 1e-3));
}

// ---- impacts
// What one leaves, by its width and its time (0 now, 1 as old as the ground can be). Depths, rims, floors and peaks after Pike (1977) for the Moon,
// told in how many times wider it is than the largest plain bowl, `turns`. Old ones sag: the small sooner than the large.
struct Mark { h: f32, wipes: f32, bright: f32 }
// How far the block of broken rock a place is on has sunk, -.5 to .5: no two of a size, and rubble fills the gaps between them.
fn block(p: vec3f, own: u32) -> f32 {
    let c = vec3i(floor(p));
    var best = 9.;
    var next = 9.;
    var is = 0.;
    for (var i = 0; i < 27; i++) {
        let at = c + vec3i(i % 3 - 1, i / 3 % 3 - 1, i / 9 - 1);
        let r = chance(at, own);
        let d = vec3f(at) + r - p;
        let l = dot(d, d);
        if (l < best) { next = best; best = l; is = fract(r.x * 7.31 + r.y * 3.7); } else if (l < next) { next = l; }
    }
    return (is - .5) * smoothstep(0., .34, sqrt(next) - sqrt(best));
}
// How far soil has crept on a crater so wide in the time it had, as a share of its radius squared: the wide ones hold their shape longest.
fn crept(wide: f32, t: f32) -> f32 { return 1.07 * t / pow(max(wide, .01), select(.7, 1.05, wide > 1)); }
// The shape creep.js worked out for it at `x` radii: xyz bowl, floored basin and rim, w unused; and how steep each is there, per radius.
struct Worn { h: vec3f, lean: vec3f }
fn worn_at(x: f32, share: f32) -> Worn {
    let p = clamp(x / WORN_REACH, 0., 1.) * (WORN_ACROSS - 1);
    let i = floor(p);
    let f = p - i;
    let a = clamp(log(max(share, 1e-9) / WORN_FIRST) / log(WORN_LAST / WORN_FIRST), 0., 1.) * (WORN_AGES - 1);
    let row = min(floor(a), WORN_AGES - 2);
    let g = 1 - f;
    let w = vec4f(g * g * g, 4 - 6 * f * f + 3 * f * f * f, 4 - 6 * g * g + 3 * g * g * g, f * f * f) / 6;
    let v = vec4f(-g * g, 3 * f * f - 4 * f, -3 * g * g + 4 * g, f * f) / 2;
    var o = Worn(vec3f(0), vec3f(0));
    for (var k = 0; k < 4; k++) {
        let c = i32(abs(i + f32(k) - 1));                           // the middle is a mirror
        let q = i32(row) * i32(WORN_ACROSS) + min(c, i32(WORN_ACROSS) - 1);
        let r = mix(worn[q].xyz, worn[q + i32(WORN_ACROSS)].xyz, a - row);
        o.h += w[k] * r;
        o.lean += v[k] * r;
    }
    o.lean *= (WORN_ACROSS - 1) / WORN_REACH;
    return o;
}
fn mark_(x_: f32, u: vec3f, wide: f32, t: f32, turns: f32, far: f32, texel: f32, k: f32, filled: f32) -> Mark {
    let n = wide / turns;
    let own_ = select(.55 + .8 * fract(k * 13.7), 1., filled < 0);                           // no two rocks struck alike: how deep, against others as wide
    let basin = smoothstep(12., 30., n);
    // Few came straight down, and those that came in low left a hole longer than wide.
    let low_ = fract(k * 91.3);
    let lie = normalize(vec3f(fract(k * 17.1), fract(k * 23.9), fract(k * 41.7)) - .5);
    let long_ = (.012 + .18 * pow(low_, 16.)) * (1 - basin) * step(far, 5.);
    let along = dot(u, lie);
    let near = x_ < 3.;
    var x = x_ * select(1., 1 + long_ * (1 - 3 * along * along), near);
    if (wide < 9 * texel) {
        // Too few cells across to show more than a bowl, its rim and how worn it is.
        let clear_ = saturate(wide * .5 / texel - 1);
        let y = x_ * (1 + .07 * wave(u * 2.1 + k * 91, 6u)) * select(1., 1 + long_ * (1 - 3 * along * along), near);
        let w = worn_at(y, crept(wide, t));
        let deep_ = .2 * (.55 + .8 * fract(k * 13.7));
        let h_ = wide * (deep_ * w.h.x + .036 * w.h.z) * (1 - smoothstep(1.7, 2.4, y)) * clear_;
        let young_ = 1 - saturate(t / .1);
        // Where it is steeper than soil can lie, bare stone shows.
        let bare = smoothstep(.16, .62, abs(deep_ * w.lean.x + .036 * w.lean.z) * 2);
        let lit = saturate(wide * .45 / texel - .3) * max(.6 * bare * (1 - smoothstep(.95, 1.1, y)), young_ * young_ * young_ * exp(-5 * max(y - 1, 0)));
        return Mark(h_, 1 - smoothstep(.97, 1.16, y), saturate(lit));
    }
    let slow = wave(u * 1.3 + k * 91, 7u);
    // Nothing was struck round. The ground itself is pushed about, not the way out from the middle alone, or walls would stand in ribs.
    let bent = .022 + .012 * smoothstep(.5, 2.5, n) + .06 * basin;
    let ground_ = u * x_;
    let turned = wave(ground_ * 2.3 + k * 57, 8u);
    let fine = wave(ground_ * 6.1 + k * 33, 9u);
    if (near) { x = max(x + bent * min(x, 1.4) * (1.3 * wave(u * 2.1 + k * 91, 6u) + (.9 - 2.4 * abs(wave(ground_ * 4.1 + k * 27, 4u))) + .5 * fine + .35 * wave(ground_ * 14.3 + k * 21, 5u)), 0); }
    // A wall comes down in bites, each an arc open to the middle, and where two meet a spur is left: the rim follows them.
    let bites = abs(wave(u * 3.7 + k * 47, 24u) + .35 * wave(u * 9.1 + k * 83, 25u));
    if (near) { x = max(x - .07 * (bites - .24) * smoothstep(1.4, 3., n) * (1 - basin) * smoothstep(.35, .95, x) * (1 - smoothstep(1., 1.14, x)), 0); }
    let clear = saturate(wide * .5 / texel - 1);
    let large = saturate(log2(max(wide, 1)) / 6.6);
    let wear = min(1, pow(t, mix(.55, 1., large)) * mix(1.7, .62, large) * (1 - .5 * basin));
    let share = crept(wide, t);
    let sag = mix(max(smoothstep(.0012, .022, share), smoothstep(.05, .40, t)), smoothstep(.02, .55, wear), basin);        // how much of what was sharp once is gone
    let bowl = worn_at(x, share);
    let floored = smoothstep(.9, 2.6, n);
    var h = 0.;
    var floor_dark = 0.;
    if (near && clear > 0) {
        var deep = .2 * wide;
        var rim = .036 * wide * (.7 + .6 * fract(k * 5.3));
        var floor_ = 0.;
        if (n > .7) { deep = min(deep, .157 * turns * pow(n, .3)); }
        deep *= mix(own_, 1., .4);
        if (n > 1) { rim = .036 * turns * pow(n, .4); floor_ = min(.367 * pow(n, .249), .80); }
        // Rubble, as fine across the crater as the map can show: heaps on the floor, slumps on the wall, blocks thrown on the ground outside.
        let at = ground_;                                           // where it is, not where its rim was bent to: or rubble would be combed into hair
        let rubble = fbm(at * 5.3 + k * 13, 13, .56, 0, texel / (wide * .5) * 5.3, 10u) * mix(.3, 1., smoothstep(1., 4., n));
        // Of a rim only parts stand high; time takes the rest, and most from the oldest.
        let whole = mix(1., saturate(.55 + 1.5 * slow + .9 * turned), .35 * basin + .55 * sag);
        var new_ = 0.;
        var old = 0.;
        let steps = clamp(1.7 + n * .22, 1.9, 3.6);
        let crest = rim * mix(1., whole, smoothstep(.25, 1., x));   // the same height from within and from without, or a cliff would run round; and one height in the middle, where all ways meet
        if (x < 1) {
            let foot = floor_ * (1 + .16 * turned + .10 * fine + .12 * rubble);
            let w = saturate((x - foot) / max(1 - foot, .05));
            new_ = crest - deep * (1 - x * x) * (1 + .5 * rubble * x);
            if (n > 1.2) {
                // Its wall came down in slices: each sank along a curved face, so its top leans back against the scarp it left, and lies in arcs that end and overlap.
                let tw = w * steps + (.7 * bites + .6 * turned + 1.1 * wave(u * 1.5 + k * 61, 26u) + .6 * block(at * 3.6 + k * 57 + .2 * vec3f(fine, turned, -fine) + .2 * rubble, 21u) + .4 * rubble) * smoothstep(0., .25, w) * (1 - .6 * smoothstep(.8, 1., w));
                let q = fract(tw);
                let tread = -.16 * smoothstep(0., .3, q) * (1 - smoothstep(.55, .72, q));
                let stair = saturate((floor(tw) + tread + smoothstep(.6, .97, q)) / steps);
                var y = crest - deep + deep * pow(mix(saturate(mix(w, stair, (.22 + .45 * w) * saturate(.7 + 1.4 * turned) * (1 - basin) * smoothstep(1.6, 5., n))), 1., smoothstep(.95, 1., w)), 1.15);
                y += deep * rubble * (.13 * saturate(.35 + 2. * turned) * (1 - w) + .34 * w * (1 - w));
                if (n > 1.8 && n < 13) {
                    let hill = min(.0006 * pow(wide * 15 / turns, 1.97) * turns / 15, .34 * deep);
                    let peaked = saturate((1 - x / .3) * .75 + 1.1 * wave(at * 7 + k * 45, 22u) + .25 * rubble - .08);
                    y += hill * peaked * sqrt(peaked) * 1.9 * (.85 + .5 * rubble) * smoothstep(.34, .2, x);
                }
                if (n >= 11) { y += .3 * deep * smoothstep(11., 16., n) * exp(-pow((x - .52) / .06, 2.)) * saturate(.2 + 1.6 * rubble + slow); }
                new_ = mix(max(new_, crest - deep * .93), y, smoothstep(1.3, 2.4, n));      // between a bowl and a walled plain: a bowl with a little floor
            }
            new_ += crest * 1.35 * rubble * smoothstep(.78, 1., x);        // the same broken rock on both sides of the crest
            // An old one: its rim rounded and its floor filled by what crept down, gullies in the wall, and dust of its neighbours laid in it.
            let filled_up = 1 - .4 * smoothstep(.08, .9, t) * floored * (1 - smoothstep(.55, 1., x));
            old = deep * filled_up * mix(bowl.h.x, bowl.h.y, floored) + rim * mix(.8, whole, smoothstep(.25, .95, x)) * bowl.h.z + deep * rubble * .055 * smoothstep(.45, .85, x) * smoothstep(1., .9, x) * exp(-9 * share);
            if (basin > 0) {                                        // the greatest sank with the crust under them, long before soil could creep across
                let level = .42 + .38 * fract(k * 37.9);
                let v = saturate((x - level) / max(1 - level, .05) + 1.1 * rubble * w * (1 - w));
                let sunk = -.58 * deep + (.58 * deep + .6 * crest) * mix(v * v, v * v * (3 - 2 * v), sag * sag) + deep * rubble * (.015 + .10 * smoothstep(.55, .85, x)) * smoothstep(1., .9, x);
                old = mix(old, sunk, basin);
            }
        } else {
            let out = 1 / (x * x * x);
            // Heaps where it landed, drawn out along the way it flew the further it went.
            let thrown = 1.04 * rubble + .4 * wave(u * 11 + ground_ * 2.6 + k * 23, 14u) * smoothstep(1.25, 2., x) * (1 - basin);
            let end = (1 - smoothstep(1.6, 2.4, x)) * (1 - smoothstep(1.8, 2.36, x_));       // and nothing is left of it where it is no longer asked for
            new_ = rim * whole * out * (1 + 1.3 * thrown) * end;
            old = (deep * mix(bowl.h.x, bowl.h.y, floored) + rim * whole * (bowl.h.z + .5 * rubble * smoothstep(1., 1.12, x) * out * exp(-9 * share))) * end;
            old = mix(old, rim * (.6 * whole + .5 * rubble * smoothstep(1., 1.12, x)) * out * out * end, basin);
            // Round a basin stand mountains: blocks of the crust, sharp on the side towards it.
            if (basin > 0) {
                let blocks = saturate(.35 + 1.9 * rubble + .4 * fine);
                new_ += basin * smoothstep(1., 1.05, x) * rim * whole * (1.5 * blocks * exp(-pow((x - 1.05) / .09, 2.)) + .8 * blocks * exp(-pow((x - 1.36) / .10, 2.)));
            }
        }
        h = mix(new_, old, sag) * mix(1., 1 - .82 * wear * sqrt(wear), basin) * mix(1., own_, .6) * clear;      // from crisp down to a stain in the ground
        if (filled < 0 && x < 1.1) {
            // Filled from below, by lava or by what others threw in: the wall stands as it stood, and soil gathers at its foot.
            let top = .85 * rim - deep * (1 + filled) + .02 * deep * rubble;
            let soft = .05 * deep;
            let q = clamp(.5 + .5 * (h - top) / soft, 0., 1.);
            h = mix(top, h, q) + soft * q * (1 - q);
        }
        if (filled > 0 && x < 1) {
            let top = (rim - deep * (1 - filled)) * (1 - .5 * wear);
            floor_dark = smoothstep(.06, -.02, (h - top) / (.1 * deep));
            h = max(h, top + .012 * deep * turned);
        }
    }
    // Fresh ground is bright until the sun has darkened it: what was thrown out goes first, the small sooner than the large; a wall stays bright as
    // long as it is steep, for there the dark soil slides off again.
    let lasts = mix(.16, .04, saturate(log2(max(wide, 1)) / 6));
    let young = 1 - saturate(t / lasts);
    let shown = saturate(wide * .45 / texel - .3);
    // Where a wall is steeper than soil can lie, bare stone shows: all through a new bowl but its middle, on a wide one's wall alone, and nowhere once it has worn.
    let steep = smoothstep(.16, .62, 2 * abs(.2 * own_ * mix(bowl.lean.x, bowl.lean.y * min(1., .8 / max(n, .8)), floored) + .036 * bowl.lean.z));
    var bright = select(0., .8 * steep * (1 - smoothstep(.97, 1.12, x)) * shown, near);
    if (young > 0) {
        var b = select(.6 * exp(-4.5 * (x - 1)), mix(1., mix(.62, 1., smoothstep(.45, .95, x)), smoothstep(.9, 2.2, n)), x < 1) * shown;
        if (far > 5 && x > 1) {
            // What left together: a skirt of dust that thins out, few wide jets and many fine ones, no two alike, all torn into patches where they fell.
            let q = u * x;
            let a = wave(u * 1.5 + k * 63, 15u) + .7 * wave(u * 3.1 + k * 71, 16u);
            let c = wave(u * 7.3 + k * 19 + .09 * x, 17u) + .55 * wave(u * 19 + k * 29 + .05 * x, 18u);
            // Drawn out along the way it flew: many threads across, long ones outward.
            let torn = .95 * fbm(u * (9 + .32 * x) + k * 37, 8, .66, 0, texel / (wide * .5) * 9 / x, 19u) + .45 * fbm(q * .8 + k * 11, 7, .6, 0, texel / (wide * .5) * .8, 23u);
            let reach = saturate(1 - x / (far * (.45 + .75 * saturate(.5 + 1.3 * a))));
            let skirt = exp(-(x - 1) * 6 / far) * saturate(.75 + .7 * a + .9 * torn);
            let fine_ones = smoothstep(38., 90., wide);                // a small one leaves a splash, not a star
            let jet = smoothstep(-.25, .85, .75 * a + .6 * c * fine_ones + 1.2 * torn) * sqrt(reach) * (.42 + .8 / sqrt(x)) * mix(.35 * exp(-(x - 1) * .9), 1., fine_ones);
            // Glass thrown out last lies dark round the newest.
            b = max(b * exp(-(x - 1) * 2), max(.95 * skirt, .85 * jet)) * (1 - .22 * exp(-pow((x - 1.28) / .16, 2.)) * smoothstep(3., 5., n));
        }
        bright = max(bright, saturate(b) * young * young);
    }
    if (filled > 0) { bright = floor_dark; }
    // A great one buries what lies round it; a small or an old one has only its own hole.
    return Mark(h, 1 - smoothstep(.97, mix(1.16, 1.75, smoothstep(1., 4., n) * (1 - sag)), x), saturate(bright));
}

// ---- the heavy work, once in the shader however many genes ask for it: history.js lays before each tile what befell it, in the order it did
struct Cloud { from_: vec4f, size: vec4f, a: vec4f, warp: vec4f }     // its place and what is added; 1 / size, 1 / least; octaves, gain, ridge, own; push, 1 / swirl
// kind (0 one impact, 1 code, 2 a crowd of small ones), how much of it lava filled, or which code, or spacing; turns, far; place and number, or share, own, gain and the time since the last;
// width, time, height, much; colour, paints or stains; curve, how it goes by the ground's age (0 not, 1 only where that is older, 2 always), of a crowd its first and last generation, of a filled one the height the lava stands at
struct Blow { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f }
@group(0) @binding(5) var<storage, read> clouds: array<Cloud>;
@group(0) @binding(6) var<storage, read> blows: array<Blow>;
@group(0) @binding(7) var<storage, read> worn: array<vec4f>;          // creep.js
@group(0) @binding(8) var<storage, read> tables: array<f32>;         // chart.js: what was measured, one table behind another; CHARTS says where each lies

// A measured table at a place, through a cubic spline: it runs round the globe, and at the poles into its own last row.
fn charted(k: u32, dir: vec3f) -> f32 {
    var charts = CHARTS;
    let c = charts[k];
    let p = vec2f((atan2(dir.x, dir.z) / 6.2831853 + .5) * f32(c.y), (.5 - asin(clamp(dir.y, -1, 1)) / 3.14159265) * f32(c.z)) - .5;
    let i = floor(p);
    let f = p - i;
    let g = 1 - f;
    let wx = vec4f(g.x * g.x * g.x, 4 - 6 * f.x * f.x + 3 * f.x * f.x * f.x, 4 - 6 * g.x * g.x + 3 * g.x * g.x * g.x, f.x * f.x * f.x) / 6;
    let wy = vec4f(g.y * g.y * g.y, 4 - 6 * f.y * f.y + 3 * f.y * f.y * f.y, 4 - 6 * g.y * g.y + 3 * g.y * g.y * g.y, f.y * f.y * f.y) / 6;
    var sum = 0.;
    for (var y = 0; y < 4; y++) {
        let row = c.x + u32(clamp(i32(i.y) + y - 1, 0, i32(c.z) - 1)) * c.y;
        for (var x = 0; x < 4; x++) { sum += wx[x] * wy[y] * tables[row + u32((i32(i.x) + x - 1 + 2 * i32(c.y)) % i32(c.y))]; }
    }
    return sum;
}
// Light and hue as measured. The table is too coarse for a shore and runs across it softly: there the land is taken a little lighter and the lava (`shored`)
// a little darker than the middle it gives, and both leave it alone further in.
fn bare(pale: f32, tint: f32, sea: f32) -> vec3f { return pale * pale * vec3f(exp(-.5 * tint), 1, exp(.5 * tint)) * (1 + .12 * smoothstep(.12, .6, sea)); }
fn shored(cover: f32, sea: f32) -> f32 { return mix(1., mix(.88, 1., smoothstep(.35, .95, sea)) / (1 + .12 * smoothstep(.12, .6, sea)), cover); }

fn cloud(k: u32, dir: vec3f, texel: f32) -> f32 {
    let c = clouds[k];
    var p = dir * RADIUS + c.from_.xyz;
    let own = u32(c.a.w);
    for (var i = select(3, 0, c.warp.x != 0); i < 4; i++) {
        var q = p * c.size.xyz + c.from_.w;
        var o = vec4f(c.a.xyz, texel * c.size.w);
        var seed = own;
        if (i < 3) { q = p * c.warp.y + vec3f(0, 31.7, 77.1)[i]; o = vec4f(3, .5, 0, 0); seed = own + 50 + u32(i) * 4; }
        let x = fbm(q, o.x, o.y, o.z, o.w, seed);
        if (i == 3) { return x; }
        push_[i] = x;
        if (i == 2) { p += c.warp.x * push_; }
    }
    return 0;
}
var<private> push_: vec3f;

// `h` is all the relief there is; `by` how much of it is as wide as 2^i, so that a blow can wipe out what is smaller than itself and leave the rest.
struct State { h: f32, dye: vec3f, rough: f32, age: f32 }
var<private> by: array<f32, 12>;
fn wide_as(km: f32) -> i32 { return clamp(i32(round(log2(max(km, 1)))), 0, 11); }
fn raise(s: ptr<function, State>, h: f32, km: f32) { (*s).h += h; by[wide_as(km)] += h; }
fn wipe(s: ptr<function, State>, much: f32, km: f32) {
    if (much <= 0) { return; }
    for (var i = 0; i <= wide_as(km); i++) { let d = by[i] * much; by[i] -= d; (*s).h -= d; }
}
fn flood_to(s: ptr<function, State>, level: f32, cover: f32) {
    // It sinks as it cools, most where it is deepest: what lies drowned shows through as a ghost.
    let left = 1 - .95 * cover;
    (*s).h = level + ((*s).h - level) * left;
    for (var i = 0; i < 12; i++) { by[i] *= left; }
}
fn strike(g: Blow, who: vec4f, way: vec3f, before: f32, texel: f32, s: ptr<function, State>) -> f32 {
    let m = mark_(who.y, way, who.z, who.x, g.a.z, g.a.w, texel, who.w, g.a.y);
    let there = select(smoothstep(who.x, who.x * 1.25 + .004, before), 1., g.e.z != 1);
    wipe(s, m.wipes * there * smoothstep(0., .3, m.wipes), who.z * select(.9, 1.5, who.z < 340));
    raise(s, m.h * there * g.c.z, who.z);
    // What it dug up is not what lay on top: a little lighter or darker, redder or bluer, as far as it was thrown.
    let dug = vec2f(fract(who.w * 31.7), fract(who.w * 57.3)) - .5;
    (*s).dye *= 1 + m.wipes * there * (.16 * dug.x + .035 * dug.y * vec3f(1, .15, -1.15));
    if (g.e.z > 0) { (*s).age = mix((*s).age, min((*s).age, who.x), m.wipes * there); }
    var seen_ = m.bright;
    if (g.a.y > 0 && g.e.w != 0) {
        // Lava stands level whatever the ground under it does, and shows where it stands.
        seen_ = smoothstep(.05, -.05, (*s).h - g.e.w) * (1 - smoothstep(.97, 1., who.y));
        flood_to(s, g.e.w, seen_);
    }
    if (g.d.w > 0 && seen_ > 0) {
        let cover = saturate(shaped(seen_ * there, g.e.xy, false) * g.c.w);
        (*s).dye = select((*s).dye * mix(vec3f(1), g.d.xyz, cover), mix((*s).dye, g.d.xyz, cover), g.d.w == 1);
    }
    return m.wipes;
}
// Blocks thrown out by a great one fell again round it, in swarms and in strings that point away from it, and each dug a shallow hole longer than wide.
// They lie on a net of rings and spokes that widens outward; reach() in history.js says from how far a tile has to know of them.
fn swarm(g: Blow, who: vec4f, away: vec3f, texel: f32, s: ptr<function, State>) {
    if (who.z < 20 || who.z > 340 || who.y < 1.3 || who.y > 5.4 || .05 * who.z * who.y < 2.5 * texel) { return; }
    let mid = g.b.xyz;
    let side = normalize(cross(mid, vec3f(.37, .21, .9)));
    let round_ = atan2(dot(away, cross(mid, side)), dot(away, side)) / 6.2831853;
    let own = 900u + u32(who.w * 65536);
    for (var o = 0; o < 3; o++) {
        let many = 15. * exp2(f32(o));
        let spokes = round(6.2831853 * many);
        let p = vec2f(round_ * spokes, log(who.y) * many);
        let c = vec2i(floor(p));
        for (var i = 0; i < 9; i++) {
            let at = c + vec2i(i % 3 - 1, i / 3 - 1);
            let spoke = (at.x + 4 * i32(spokes)) % i32(spokes);
            let h = chance(vec3i(spoke, at.y, o), own);
            let q = vec2f(at) + .2 + .6 * h.xy - p;
            let r = .12 + .24 * h.z * h.z * h.z;                     // 1.7 of it must stay within the next ring and spoke, or it would be cut off there
            let d = length(q * vec2f(1, .66)) / r;
            if (d >= 1.7) { continue; }
            // Where they fell: in swarms, in strings, seldom alone.
            let angle = f32(at.x) / spokes * 6.2831853;
            let x = exp((f32(at.y) + .5) / many);
            let way = vec3f(cos(angle), sin(angle), 0);
            let string_ = smoothstep(.16, .42, wave(way * 7.3 + vec3f(0, 0, who.w * 71 + x * .35), 27u));
            let swarm_ = smoothstep(.10, .40, wave(way * x * 1.7 + who.w * 37, 28u));
            let share = (.012 + .62 * max(string_, swarm_ * .8)) * smoothstep(1.35, 1.9, x) * (1 - smoothstep(2.8, 5.2, x)) * (1 - .8 * smoothstep(.04, .22, who.x));
            if (chance(vec3i(spoke, at.y, o + 7), own).x >= share) { continue; }
            let wide = r * who.y / many * who.z;
            let clear = saturate(wide / texel * .4 - .8);
            let w = worn_at(d, crept(wide, who.x));
            raise(s, wide * (.10 * w.h.x + .022 * w.h.z) * (1 - smoothstep(1.2, 1.7, d)) * clear, wide);
            let young = 1 - saturate(who.x / .06);
            (*s).dye = mix((*s).dye, vec3f(.86, .84, .81), .55 * young * young * clear * (1 - smoothstep(.7, 1.2, d)));
        }
    }
}
fn one(g: Blow, dir: vec3f, texel: f32, s: ptr<function, State>) {
    let r = g.c.x * .5;
    let away = dir - g.b.xyz;
    let d = length(away);
    let reach = max(g.a.w, select(0., 5.4, g.c.x > 20 && g.c.x <= 340));
    if (d * RADIUS >= r * reach * 1.08 || (g.e.z == 1 && g.c.y >= (*s).age)) { return; }
    let who = vec4f(g.c.y, d * RADIUS / r, g.c.x, g.b.w);
    if (who.y < g.a.w * 1.08) { strike(g, who, away / max(d, 1e-9), (*s).age, texel, s); }
    swarm(g, who, away / max(d, 1e-9), texel, s);
}
// Those too small to be told one by one: each generation half as wide as the last, as many as the ground is old, the oldest first.
fn crowd_of(g: Blow, dir: vec3f, texel: f32, s: ptr<function, State>) {
    let last = i32(g.e.w) >> 6u;
    var each = g;
    each.a.y = 0;
    for (var o = i32(g.e.w) & 63; o <= last; o++) {
        var many = 0;
        var who: array<vec4f, 4>;                                   // time, how far in radii, width, its number
        var way: array<vec3f, 4>;
        let before = select(2., (*s).age, g.e.z > 0);
        let every = g.a.y * exp2(-f32(o));
        let own = u32(g.b.y) + u32(o) * 5u;
        let share = g.b.x * pow(g.b.z, f32(o));
        let c = vec3i(floor(dir * RADIUS / every));
        for (var i = 0; i < 27; i++) {
            let at = c + vec3i(i % 3 - 1, i / 3 % 3 - 1, i / 9 - 1);
            let k = chance(at, own);
            let q = (vec3f(at) + k) * every;
            let up = length(q);
            if (abs(up - RADIUS) > .5 * every) { continue; }
            let l = chance(at, own + 1);
            let t = mix(g.b.w, 1., l.z) * g.c.y;
            // They came in crowds, and left quiet ground between.
            let h = chance(vec3i(floor(vec3f(at) / 3)), own + 2).x;
            if (l.x >= share * (.05 + 3.8 * h * h * h) || t >= before) { continue; }
            let r = .866 * every / g.a.w * inverseSqrt(1 + 3 * l.y);
            let away = dir - q / up;
            let d = length(away) * RADIUS;
            if (d >= r * g.a.w) { continue; }
            var j = min(many, 3);
            while (j > 0 && who[max(j - 1, 0)].x < t) { who[j] = who[j - 1]; way[j] = way[j - 1]; j--; }
            who[j] = vec4f(t, d / r, 2 * r, k.x);
            way[j] = away * RADIUS / max(d, 1e-6);
            many = min(many + 1, 4);
        }
        for (var i = 0; i < many; i++) { strike(each, who[i], way[i], before, texel, s); }
    }
}
