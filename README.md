# A Moon that grows in your browser

**[Open it](https://miniminiminiminin.github.io/axiom-moon/)** · [한국어](README.ko.md)

![The Moon as the page draws it](docs/moon.jpg)

One HTML file of 280 kB, and not a picture in it. Your own graphics card grows the ground where you look, from the whole disc down to a few metres, and keeps it while you stay. It opens on the Moon as it stands in the sky right now.

Drag to turn it, scroll or pinch to come closer, drag with the right button (or Shift) to lean. Slide the row of moons to move through the month.

It needs a browser with WebGPU: a current Chrome, Edge or Safari.

## What was measured and what is grown

| Measured, sent as numbers (124 kB) | Grown on your card |
|---|---|
| 6,928 craters 20 to 250 km wide: where, how wide, how deep they still are | every crater narrower than 20 km, by chance, as many as the ground is old |
| height of the land every 34 km | hills, crater walls and their terraces, central peaks, rubble |
| where lava lies, how light the ground is, its hue, its roughness, every 21 to 57 km | shores, wrinkle ridges, secondary craters, rays, soil |

So the seas and the named craters are where they are on the Moon; a crater a few kilometres wide is not. Use it to look, not to navigate.

## How it stays light

- The globe is six faces of tiles, 128 cells a side. A tile is grown once, at its own resolution, when it comes into view, and then only lit.
- Impacts come in the order they fell: a later one wipes out what is smaller than itself. A tile is told only of the few dozen that touch it.
- A crater wears as soil creeps downhill. That is a diffusion equation, solved once at the start for craters of any width and age (`creep.js`).
- Shadows are kept with each tile and cast again only when the Sun has moved. When nothing changes the card rests.

## Build and test

```sh
python moon/build.py --genome moon/moon.json --out dist/index.html
node --test moon/test_sky.mjs moon/test_moon.mjs
python moon/opens.py dist/index.html          # needs playwright; add --soft without a graphics card
```

Every push runs these three and, if they pass, puts the page live. `moon/moon.gene` is the genome, in the language of [axiom-texture](https://github.com/miniminiminiminin/axiom-texture); `moon/moon.json` holds its rows as the engine wrote them. `moon/chart.py` drew `chart.bin` from the measurements.

## Sources

- Craters: S. J. Robbins, *A New Global Database of Lunar Impact Craters >1–2 km*, JGR Planets 124 (2019), [doi:10.1029/2018JE005592](https://doi.org/10.1029/2018JE005592), from the USGS archive
- Height and colour: NASA's Scientific Visualization Studio, [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), from the LOLA and LROC instruments of the Lunar Reconnaissance Orbiter
- Sun and Earth are worked out in `sky.js` and agree with JPL Horizons to within 0.06° on the days tested

Not affiliated with or endorsed by NASA or the USGS. Code under [MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE), as you like.
