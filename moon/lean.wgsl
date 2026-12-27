// The slopes of a grown tile, in km of rise per radian across its face.
@group(0) @binding(0) var<uniform> tile: vec4u;
@group(0) @binding(1) var high: texture_2d<f32>;
@group(0) @binding(2) var slope_out: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn lean(@builtin(global_invocation_id) id: vec3u) {
    if (any(id.xy >= vec2u(FULL))) { return; }
    let q = vec2i(id.xy);
    let l = max(q - 1, vec2i(0));
    let r = min(q + 1, vec2i(FULL - 1));
    let cell = PI / 2 / SIZE / f32(1u << tile.y);
    let d = vec2f(textureLoad(high, vec2i(r.x, q.y), 0).r - textureLoad(high, vec2i(l.x, q.y), 0).r,
        textureLoad(high, vec2i(q.x, r.y), 0).r - textureLoad(high, vec2i(q.x, l.y), 0).r) / (vec2f(r - l) * cell);
    textureStore(slope_out, q, vec4f(d, 0, 1));
}
