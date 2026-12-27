// The globe as six faces of tiles, as a page's card holds them. globe.js writes RADIUS, SIZE, BORDER, FULL, DEEPEST, GRID and MANY before this.
const PI = 3.14159265;
const FACES = array<mat3x3f, 6>(
    mat3x3f(0, 1, 0, 0, 0, 1, 1, 0, 0), mat3x3f(0, 0, 1, 1, 0, 0, 0, 1, 0), mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1),
    mat3x3f(0, 0, 1, 0, 1, 0, -1, 0, 0), mat3x3f(1, 0, 0, 0, 0, 1, 0, -1, 0), mat3x3f(0, 1, 0, 1, 0, 0, 0, 0, -1));
fn unfold(face: u32, st: vec2f) -> vec3f {
    var faces = FACES;
    return normalize(faces[face] * vec3f(tan((st - .5) * PI / 2), 1));
}
