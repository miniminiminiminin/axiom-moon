// Grows one tile from nothing, every generation down to its own cells: so a wall, a shore and a pebble are as sharp as one another at any distance.
@group(0) @binding(0) var<uniform> tile: vec4u;                     // face, level, across, up
@group(0) @binding(3) var high_out: texture_storage_2d<r32float, write>;
@group(0) @binding(4) var dye_out: texture_storage_2d<rgba8unorm, write>;
