// The page: the Moon as it stands over the Earth at this minute, grown from its genome here, and the ways to look at it.
import { Camera, HOME, R, dot } from './camera.js';
import { Globe } from './globe.js';
import { Picture, survey } from './picture.js';
import { sky, when, direction } from './sky.js';
import { Strip } from './strip.js';
import { load } from './load.js';

const $ = id => document.getElementById(id), DEEPEST = 12;
const PLACES = [['티코', -11.36, -43.31, 95, 38, 0, 14], ['코페르니쿠스', -20.08, 9.62, 92, 44, 20, 13], ['비의 바다', -14, 36, 800, 0, 0, 16], ['아리스타르코스', -47.5, 23.7, 40, 52, -30, 16],
    ['동쪽의 바다', -93, -19.4, 620, 0, 0, 14], ['치올콥스키', 129.1, -20.4, 150, 40, 10, 14], ['남극', 0, -89.5, 130, 48, 0, 1.6]];
// While it is inspected nobody looks, so it need not wait for a screen: only for the card.
const inspected = new URLSearchParams(location.search).get('inspect');
const next = f => inspected ? setTimeout(() => f(performance.now()), 4) : requestAnimationFrame(f);
export const again = f => next(f);
const stop = text => { $('why').textContent = text; $('stop').hidden = false; };

function named(age) {
    const names = ['삭', '초승달', '상현달', '차오르는 달', '보름달', '기우는 달', '하현달', '그믐달'];
    const a = (age + 360) % 360, near = [0, 90, 180, 270].findIndex(q => Math.abs((a - q + 540) % 360 - 180) < 6.5);
    return near >= 0 ? names[near * 2] : names[Math.floor(a / 90) * 2 + 1];
}

/** How a photographer would open up: for the phase first, and near the ground for how low the Sun stands there. */
function exposed(phase, high, half) {
    const g = Math.min(phase, 150) * Math.PI / 180, b = .24, c = .3, k = 1 + b * b, lobe = s => (1 - b * b) / (k + s * 2 * b * Math.cos(g)) ** 1.5;
    const f = ((1 + c) / 2 * lobe(-1) + (1 - c) / 2 * lobe(1)) * (1 + 1.6 / (1 + Math.tan(g / 2) / .066)), at30 = 1.72;
    const far = 1.04 * (at30 / f) ** 1.02, near = Math.min(1, Math.max(0, Math.log(1100 / half) / Math.log(5)));
    // Near the ground: so that level ground there comes out in middle grey, a low Sun a little darker than a high one.
    const d = g * 180 / Math.PI, i = Math.sin(Math.max(3, high) * Math.PI / 180), l = Math.min(1, Math.max(0, 1 - .019 * d + .242e-3 * d * d - 1.46e-6 * d ** 3));
    const level = .92 / Math.max(.05, f / at30 * (2 * l * i / (i + 1) + (1 - l) * i) / .904) ** .88;
    return far ** (1 - near) * level ** near;
}

async function main() {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    // A browser that has WebGPU can still have lost the card: its own process for it fell, or it began before the card's driver was up.
    if (!adapter) return stop(navigator.gpu ? '브라우저가 그래픽카드를 잡지 못했습니다. 브라우저를 완전히 껐다 켜 주세요. Chrome이면 주소창에 chrome://restart 를 넣어도 됩니다.'
        : isSecureContext ? '이 브라우저에는 WebGPU가 없습니다. 최신 Chrome, Edge, Safari에서 열어 주세요.' : 'WebGPU는 https나 localhost 주소에서만 켜집니다. 주소를 확인해 주세요.');
    const touch = matchMedia('(pointer: coarse)').matches, layers = Math.min(adapter.limits.maxTextureArrayLayers, touch ? 448 : 1024);
    const gpu = await adapter.requestDevice({ requiredLimits: { maxTextureArrayLayers: layers } });
    gpu.lost.then(e => { if (e.reason !== 'destroyed') stop('그래픽 연결이 끊겼습니다. 새로고침해 주세요.'); });
    const faults = [];
    gpu.onuncapturederror = e => { faults.push(e.error.message); console.error(e.error.message); };

    const { genome, text, chart } = await load(), camera = new Camera();
    const globe = await Globe.make(gpu, genome, { radius: R, slots: layers, deepest: DEEPEST, grid: touch ? 16 : 32, text, chart });
    const picture = new Picture(gpu, globe, $('globe'), text);
    let clock = null, stars, sunWas = '', land = [0, 0], last = 0, sharp = 1, slow = 0, quiet = 0, place = null, shown = '';
    const moment = () => clock ?? Date.now();
    const home = t => { const s = sky(t).earth; return { lon: s.lon, lat: s.lat, half: HOME, tilt: 0, turn: 0 }; };
    Object.assign(camera.now, home(moment())); camera.aim = { ...camera.now };

    // ---- the month, the places, now
    let glide = null;
    const setClock = (t, soft, seconds = .5) => { if (soft) glide = { from: moment(), to: t, t: 0, seconds }; else { glide = null; clock = t; } quiet = 0; };
    const strip = new Strip($('month'), (t, soft) => { setClock(t, soft); if (!place && camera.now.half > 1700) follow = true; });
    let follow = true;                                              // far off, the eye stays where the Earth is
    const mark = p => { place = p; document.querySelectorAll('#places button').forEach((b, i) => b.setAttribute('aria-current', PLACES[i] === p)); };
    for (const p of PLACES) {
        const b = document.createElement('button');
        b.textContent = p[0];
        b.onclick = () => { const [, lon, lat, half, tilt, turn, sun] = p; mark(p); follow = false; camera.fly({ lon, lat, half, tilt, turn }); setClock(when(moment(), lon, lat, sun), true, 2.8); };
        $('places').append(b);
    }
    $('back').onclick = () => { mark(null); follow = true; setClock(Date.now(), true, 2.4); glide.live = true; camera.fly(home(Date.now()), 2.6); };

    // ---- hands on it
    const at = new Map(), canvas = $('globe');
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); at.set(e.pointerId, [e.clientX, e.clientY]); };
    canvas.onpointermove = e => {
        const was = at.get(e.pointerId);
        if (!was) return;
        const dx = e.clientX - was[0], dy = e.clientY - was[1];
        if (at.size === 1) { if (e.buttons & 2 || e.shiftKey) camera.lean(dx, dy); else camera.drag(dx, dy, canvas.clientHeight, camera.shape); }
        else {
            const other = [...at].find(([id]) => id !== e.pointerId)[1], far = p => Math.hypot(p[0] - other[0], p[1] - other[1]), way = p => Math.atan2(p[1] - other[1], p[0] - other[0]);
            const now = [e.clientX, e.clientY];
            camera.zoom(far(was) / Math.max(20, far(now)));
            camera.lean(((way(was) - way(now)) * 180 / Math.PI + 540) % 360 - 180 ? ((((way(was) - way(now)) * 180 / Math.PI + 540) % 360) - 180) / .3 : 0, dy * .5);
        }
        at.set(e.pointerId, [e.clientX, e.clientY]);
        follow = false; mark(null);
    };
    canvas.onpointerup = canvas.onpointercancel = e => at.delete(e.pointerId);
    canvas.oncontextmenu = e => e.preventDefault();
    canvas.addEventListener('wheel', e => { e.preventDefault(); camera.zoom(Math.exp(e.deltaY * (e.deltaMode ? .04 : .0014))); follow = false; }, { passive: false });
    canvas.onkeydown = e => {
        const step = 60, key = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
        if (key) { camera.drag(...key, canvas.clientHeight); follow = false; mark(null); e.preventDefault(); }
        if (e.key === '+' || e.key === '=') camera.zoom(.8);
        if (e.key === '-') camera.zoom(1.25);
    };

    const told = () => {
        const d = new Date(moment()), n = camera.now, km = 2 * camera.half / canvas.clientHeight, lon = (n.lon + 540) % 360 - 180;
        const line = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${named(stars.age)}`;
        const wide = 10 ** Math.floor(Math.log10(km * 110)), long = [5, 2, 1].find(k => k * wide / km <= 110) * wide;
        const spot = `${n.lat < 0 ? '남위' : '북위'} ${Math.abs(n.lat).toFixed(1)}° ${lon < 0 ? '서경' : '동경'} ${Math.abs(lon).toFixed(1)}° · ${long >= 1 ? long + ' km' : long * 1000 + ' m'}`;
        if (line + spot === shown) return;
        shown = line + spot;
        $('when').textContent = line; $('place').textContent = spot; $('scale').style.width = long / km + 'px';
        $('month').setAttribute('aria-valuetext', line);
    };

    const stats = { ms: [], frames: 0 };
    function frame(ms) {
        again(frame);
        if (ahead > 2) return;                                      // the card still has two pictures to do: a third would only wait, and push new tiles further off
        const dt = Math.min(.1, (ms - last) / 1000);
        last = ms;
        if (glide) {
            glide.t = Math.min(1, glide.t + dt / glide.seconds);
            const e = glide.t < .5 ? 4 * glide.t ** 3 : 1 - (2 - 2 * glide.t) ** 3 / 2;
            clock = glide.from + (glide.to - glide.from) * e;
            if (glide.t >= 1) { if (glide.live) clock = null; glide = null; }
        }
        stars = sky(moment());
        const free = follow && !camera.trip;
        if (free) {
            // The Earth's place creeps on without end; the eye goes after it in steps nobody sees, and the card rests in between.
            const h = home(moment()), off = ((h.lon - camera.aim.lon + 540) % 360 + 360) % 360 - 180;
            if (Math.abs(off) > .004 || Math.abs(h.lat - camera.aim.lat) > .004) { camera.aim.lon += off; camera.aim.lat = h.lat; }
        }
        const moved = camera.step(dt), w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2) * sharp;
        const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr)), look = camera.look(W / H, () => land[0]);
        camera.half = look.half;
        const sun = lamp ?? direction(stars.sun.lon, stars.sun.lat), earth = direction(stars.earth.lon, stars.earth.lat);
        // Shadows are cast again when the Sun has gone a fortieth of its own width: about two minutes of a real day.
        const key = sun.map(x => Math.round(x * 5000)).join();
        const turned = key !== sunWas;
        if (turned) { sunWas = key; globe.light(sun, 13); }
        if (picture.canvas.width !== W || picture.canvas.height !== H) quiet = 0;
        if (moved || turned || busy || picture.rising) quiet = 0; else quiet++;
        strip.draw(moment()); told();
        document.body.classList.toggle('near', camera.now.half < 1300);
        $('back').hidden = clock === null && follow && !place;
        if (quiet > 40 && !snapping) return;                                     // nothing changes and the sum is as fine as it gets: let the card rest

        picture.size(W, H);
        const { patches, wanted } = survey(look, H, W / H, R, DEEPEST, layers - 60, land[0]), encoder = gpu.createCommandEncoder();
        busy = globe.work(encoder, wanted, grows, Math.min(touch ? 40 : 120, grows * 8), ms);
        const answer = globe.ask(encoder, direction(camera.now.lon, camera.now.lat), look.eye.map(x => x / Math.hypot(...look.eye)));
        const seen = look.eye.map(x => x / Math.hypot(...look.eye)), up = direction(camera.now.lon, camera.now.lat);
        const phase = Math.acos(Math.max(-1, Math.min(1, dot(seen, sun)))) * 180 / Math.PI, high = Math.asin(dot(up, sun)) * 180 / Math.PI, full = (1 + Math.cos((180 - stars.age) * Math.PI / 180)) / 2;
        picture.draw(encoder, { look, patches, sun, earth: [...earth, 1e-4 * (1 - full)], exposure: exposed(phase, high, camera.now.half) * bright, still: quiet > 1, now: ms });
        gpu.queue.submit([encoder.finish()]);
        // How long the card was at it says how many tiles it may be given next: about ten milliseconds a picture, whatever card this is.
        const began = performance.now(), gave = grows, grew = globe.grown - grownWas;
        grownWas = globe.grown; ahead++;
        gpu.queue.onSubmittedWorkDone().then(() => {
            ahead--;
            const took = performance.now() - began;
            if (took > 14) grows = Math.max(1, Math.floor(gave * .7)); else if (took < 8 && grew >= gave) grows = Math.min(24, grows + 1);
        });
        if (snapping) { snapping(canvas); snapping = null; }
        answer?.().then(v => { land = [Math.max(v[0], v[1]), v[1]]; });
        // A card that cannot keep up is asked for fewer pixels while things move, and for fewer new tiles at once.
        if (quiet === 0 && !busy && dt > 0 && dt < .1 && !document.hidden) { slow = slow * .95 + dt * 50; stats.ms.push(dt * 1000); if (stats.ms.length > 600) stats.ms.shift(); }
        if (slow > 26 && stats.ms.length > 60) { sharp = Math.max(.55, sharp * .85); slow = 14; }
        stats.frames++;
    }
    let lamp = null, snapping = null, busy = true, bright = 1, grows = touch ? 2 : 6, grownWas = 0, ahead = 0;
    window.moon = { camera, globe, picture, gpu, faults, stats, view(o) { follow = false; Object.assign(camera.now, { tilt: 0, turn: 0 }, o); camera.aim = { ...camera.now }; camera.trip = null; quiet = 0; }, time(t) { setClock(t); }, light(x) { bright = x; quiet = 0; }, sun(d) { lamp = d; quiet = 0; }, snap(f) { snapping = f; }, state: () => ({ busy, quiet, sharp, grows, drawn: picture.drawn, kept: globe.at.size, grown: globe.grown, faults }) };
    again(frame);
    if (inspected) (await import('./inspect.js')).inspect(window.moon, inspected, again);
}
main().catch(e => { console.error(e); stop('달을 기르지 못했습니다.\n' + e.message); });
