// The picture: kept tiles under the Sun and the Earth, added up while nothing moves, and the print.
struct View {
    clip: mat4x4f,          // from places about the eye to the picture
    eye: vec4f,             // km from the middle; w: km a pixel spans at 1 km away
    sun: vec4f,             // towards it; w: share of the new picture in the sum
    earth: vec4f,           // towards it; w: its light beside the Sun's
    print: vec4f,           // exposure, brightest white the screen has, 1 for a wide-gamut screen, 0
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var soft: sampler;
@group(0) @binding(2) var dye: texture_2d_array<f32>;
@group(0) @binding(3) var slope: texture_2d_array<f32>;
@group(0) @binding(4) var lit: texture_2d_array<f32>;
@group(0) @binding(5) var high: texture_2d_array<f32>;

struct Land {
    @builtin(position) at: vec4f,
    @location(0) q: vec2f,                                          // across and up the patch
    @location(1) ray: vec3f,                                        // from the eye, km
    @location(2) @interpolate(flat) patch_: vec4u,                  // face, level, across, up
    @location(3) @interpolate(flat) tile: vec4u,                    // layer and levels above the patch, of the tile it wears and of that one's parent
    @location(4) @interpolate(flat) fresh: f32,
}
fn within(p: vec4u, q: vec2f, above: u32) -> vec2f { return (vec2f(p.zw & vec2u((1u << above) - 1)) + q) / f32(1u << above) * SIZE + BORDER; }

@vertex fn land(@builtin(vertex_index) i: u32, @location(0) patch_: vec4u, @location(1) tile: vec4u, @location(2) fresh: f32) -> Land {
    let g = vec2i(i32(i % (GRID + 3)), i32(i / (GRID + 3))) - 1;
    let w = clamp(g, vec2i(0), vec2i(i32(GRID)));
    let q = vec2f(w) / f32(GRID);
    let n = f32(1u << patch_.y);
    let at = within(patch_, q, tile.y) - .5;
    let k = vec2i(floor(at));
    let f = at - vec2f(k);
    let s = tile.x;
    let h = mix(mix(textureLoad(high, k, s, 0).r, textureLoad(high, k + vec2i(1, 0), s, 0).r, f.x),
        mix(textureLoad(high, k + vec2i(0, 1), s, 0).r, textureLoad(high, k + 1, s, 0).r, f.x), f.y);
    let ray = unfold(patch_.x, (vec2f(patch_.zw) + q) / n) * (RADIUS + h - select(0., 50 / n + .02, any(g != w))) - view.eye.xyz;
    return Land(view.clip * vec4f(ray, 1), q, ray, patch_, tile, fresh);
}

// Enlarged ground is read through a cubic spline of four soft taps, so no cell shows its corners.
fn read(t: texture_2d_array<f32>, uv: vec2f, s: u32, close: bool) -> vec4f {
    if (!close) { return textureSampleLevel(t, soft, uv / f32(FULL), s, 0); }
    let at = uv - .5;
    let f = fract(at);
    let i = floor(at);
    let a = (1 - f) * (1 - f) * (1 - f) / 6;
    let d = f * f * f / 6;
    let b = (4 - 6 * f * f + 3 * f * f * f) / 6;
    let w = a + b;
    let lo = (i - .5 + b / w) / f32(FULL);
    let hi = (i + 1.5 + d / (1 - w)) / f32(FULL);
    return mix(mix(textureSampleLevel(t, soft, hi, s, 0), textureSampleLevel(t, soft, vec2f(lo.x, hi.y), s, 0), w.x),
        mix(textureSampleLevel(t, soft, vec2f(hi.x, lo.y), s, 0), textureSampleLevel(t, soft, lo, s, 0), w.x), w.y);
}

// ---- light off lunar soil: bright towards the lamp, no darker at the rim of the full Moon
// Phase curve after Hapke with b, c and the width of the surge as Sato and others (2014) mapped them; over the disc McEwen's lunar-Lambert.
fn phase(cg: f32, bright: f32) -> f32 {
    let b = mix(.26, .23, bright);
    let c = mix(.08, .38, bright);
    let k = 1 + b * b;
    let g = acos(clamp(cg, -1, 1));
    let lobes = (1 + c) / 2 * (1 - b * b) / pow(k - 2 * b * cg, 1.5) + (1 - c) / 2 * (1 - b * b) / pow(k + 2 * b * cg, 1.5);
    return lobes * (1 + 1.6 / (1 + tan(min(g, 3.1) / 2) / mix(.05, .074, bright))) * mix(1., .62, smoothstep(.5, 2.2, g));
}
fn soil(i: f32, e: f32, cg: f32, bright: f32) -> f32 {              // 1 when lit from 30 degrees and seen from above
    let g = degrees(acos(clamp(cg, -1, 1)));
    let l = clamp(1 - .019 * g + .242e-3 * g * g - 1.46e-6 * g * g * g, 0, 1);
    return phase(cg, bright) * (2 * l * i / (i + max(e, .02)) + (1 - l) * i) / (phase(.8660254, bright) * .904);
}

@fragment fn ground(v: Land) -> @location(0) vec4f {
    let far = length(v.ray);
    let to_eye = -v.ray / far;
    let st = (vec2f(v.patch_.zw) + v.q) / f32(1u << v.patch_.y);
    let t = tan((st - .5) * PI / 2);
    var faces = FACES;
    let m = faces[v.patch_.x];
    let long = sqrt(1 + dot(t, t));
    let dir = m * vec3f(t, 1) / long;
    let du = (m[0] - dir * dot(dir, m[0])) * (1 + t.x * t.x) / long;
    let dv = (m[1] - dir * dot(dir, m[1])) * (1 + t.y * t.y) / long;

    // Which width of ground a pixel covers says how much of the tile and how much of its parent it shows; a new tile comes up out of its parent.
    let foot = far * view.eye.w / sqrt(max(dot(dir, to_eye), .08));
    let level = f32(v.patch_.y - v.tile.y);
    let over = level - log2(RADIUS * PI / 2 / SIZE / foot) - .3;
    let old = max(saturate(over), 1 - v.fresh);
    let close = over < -.6;
    let uv = within(v.patch_, v.q, v.tile.y);
    var lean = read(slope, uv, v.tile.x, close);
    var map = read(dye, uv, v.tile.x, close);
    var sun = read(lit, uv, v.tile.x, close).r;
    if (old > .01 && v.tile.w > v.tile.y) {
        let up = within(v.patch_, v.q, v.tile.w);
        lean = mix(lean, read(slope, up, v.tile.z, false), old);
        map = mix(map, read(dye, up, v.tile.z, false), old);
        sun = mix(sun, read(lit, up, v.tile.z, false).r, old);
    }
    let n = normalize(cross(lean.x * dir + RADIUS * du, lean.y * dir + RADIUS * dv));
    // Where it is steep the soil that the sun has darkened slides off, and what lies bare is bright.
    let tint = map.rgb * map.rgb * (1 + .26 * smoothstep(.03, .22, 1 - dot(n, dir)));
    let bright = smoothstep(.22, .5, map.g * map.g);
    let e = dot(n, to_eye);
    var light = vec3f(0);
    let i = dot(n, view.sun.xyz);
    if (i > 0) { light = vec3f(soil(i, e, dot(view.sun.xyz, to_eye), bright) * sun); }
    light += vec3f(.007 * max(dot(dir, view.sun.xyz), 0) * (1 - sun));     // from the lit walls across
    let ie = dot(n, view.earth.xyz);
    if (ie > 0) { light += vec3f(.85, .97, 1.2) * view.earth.w * soil(ie, e, dot(view.earth.xyz, to_eye), bright); }
    return vec4f(tint * light, 1);
}

struct Whole { @builtin(position) at: vec4f }
@vertex fn whole(@builtin(vertex_index) i: u32) -> Whole { return Whole(vec4f(f32(i & 1) * 4 - 1, f32(i >> 1) * 4 - 1, 0, 1)); }
@group(1) @binding(0) var now: texture_2d<f32>;
@group(1) @binding(1) var old: texture_2d<f32>;
@fragment fn gather(v: Whole) -> @location(0) vec4f { return mix(textureLoad(old, vec2i(v.at.xy), 0), textureLoad(now, vec2i(v.at.xy), 0), view.sun.w); }

fn curve(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0)), vec3f(1 / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)); }
@fragment fn develop(v: Whole) -> @location(0) vec4f {
    var c = textureLoad(now, vec2i(v.at.xy), 0).rgb * view.print.x;
    let white = view.print.y;
    let knee = .55 * white;
    let most = max(c.r, max(c.g, c.b));
    if (most > knee) {                                              // bright light bends over towards white, its hue held
        let bent = knee + (white - knee) * (1 - exp(-(most - knee) / (white - knee)));
        c = mix(c * bent / most, vec3f(bent), smoothstep(1., 6., most / white) * .7);
    }
    if (view.print.z > 0) { c = mat3x3f(.82246, .03319, .01708, .17754, .96681, .0724, 0, 0, .91052) * c; }
    let grain = fract(52.9829189 * fract(dot(v.at.xy, vec2f(.06711056, .00583715)))) - .5;
    return vec4f(curve(c) + grain / 255, 1);
}
