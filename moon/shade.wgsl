// How much of the Sun's disc stands over the land, kept with each tile and asked again only when the Sun or the land about it has changed.
// Also one height asked by the page, so that its eye keeps off the ground.
@group(0) @binding(0) var<uniform> tile: vec4u;
@group(0) @binding(1) var<uniform> sun: vec4f;                      // towards it; w: the highest land there can be
@group(0) @binding(2) var high: texture_2d_array<f32>;
@group(0) @binding(3) var<storage, read> places: array<vec2u, MANY>;// where on the card a tile lies: its name plus one, its layer
@group(0) @binding(4) var shade_out: texture_storage_2d<rgba8unorm, write>;

fn layer(face: u32, level: u32, x: u32, y: u32) -> i32 {
    let name = face | (level << 3u) | (x << 7u) | (y << 19u);
    var i = (name * 2654435769u) >> 16u;
    for (var k = 0; k < 24; k++) {
        let e = places[i & (MANY - 1u)];
        if (e.x == name + 1) { return i32(e.y); }
        if (e.x == 0) { return -1; }
        i++;
    }
    return -1;
}
fn land(d: vec3f, level: i32) -> f32 {
    let a = abs(d);
    var k = 2u;
    if (a.x >= a.y && a.x >= a.z) { k = 0u; } else if (a.y >= a.z) { k = 1u; }
    let face = k + select(0u, 3u, d[k] < 0);
    var faces = FACES;
    let q = d * faces[face];
    let st = clamp(atan(q.xy / q.z) * 2 / PI + .5, vec2f(0), vec2f(.9999999));
    for (var l = level; l >= 0; l--) {
        let u = st * f32(1u << u32(l));
        let t = vec2u(u);
        let s = layer(face, u32(l), t.x, t.y);
        if (s < 0) { continue; }
        let at = (u - vec2f(t)) * SIZE + BORDER - .5;
        let i = vec2i(floor(at));
        let f = at - vec2f(i);
        return mix(mix(textureLoad(high, i, s, 0).r, textureLoad(high, i + vec2i(1, 0), s, 0).r, f.x),
            mix(textureLoad(high, i + vec2i(0, 1), s, 0).r, textureLoad(high, i + 1, s, 0).r, f.x), f.y);
    }
    return 0;
}
fn finest(km: f32) -> i32 { return i32(ceil(log2(RADIUS * PI / 2 / SIZE / km) - .01)); }

@compute @workgroup_size(8, 8) fn shade(@builtin(global_invocation_id) id: vec3u) {
    if (any(id.xy >= vec2u(FULL))) { return; }
    let st = ((vec2f(id.xy) - BORDER + .5) / SIZE + vec2f(tile.zw & vec2u(4095u))) / f32(1u << tile.y);
    let dir = unfold(tile.x, st);
    let up = dot(dir, sun.xyz);
    var gap = 1.;
    if (up < -.12) { gap = -1; }
    else if (up < .8) {
        let texel = RADIUS * PI / 2 / SIZE / f32(1u << tile.y);
        let h = textureLoad(high, id.xy, layer(tile.x, tile.y, tile.z & 4095u, tile.w & 4095u), 0).r;
        let from_ = dir * (RADIUS + h + texel * .06);
        var t = texel * .9;
        for (var i = 0; i < 80; i++) {
            let q = from_ + sun.xyz * t;
            let r = length(q);
            let over = r - RADIUS;
            if (over > sun.w || over - h > 13 * (1 - exp(-t / 9))) { break; }
            gap = min(gap, (over - land(q / r, min(i32(tile.y), finest(max(texel, t * .045))))) / (t * .00465));
            if (gap <= -1) { break; }
            t *= 1.11;
            t += texel * .12;
        }
    }
    let x = clamp(gap, -1, 1);
    textureStore(shade_out, id.xy, vec4f(.5 + (x * sqrt(max(1 - x * x, 0.)) + asin(x)) / PI, 0, 0, 1));
}

@group(1) @binding(0) var<storage, read_write> answer: array<vec4f, 2>;     // asked: two directions; told: the height there in w
@compute @workgroup_size(1) fn sound() { for (var i = 0; i < 2; i++) { answer[i].w = land(answer[i].xyz, DEEPEST); } }
