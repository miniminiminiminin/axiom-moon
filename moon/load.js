// Fetches the genome and the shaders; build.py replaces this with what it found when it makes the one-file page.
const TEXTS = ['globe', 'process', 'grow', 'lean', 'shade', 'view'];
import { inflate } from './chart.js';
export async function load() {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(`${f}: ${r.status}`); return r; };
    const [genome, chart, ...text] = await Promise.all([get('moon.json').then(r => r.json()), get('chart.bin').then(async r => inflate(await r.arrayBuffer())), ...TEXTS.map(t => get(t + '.wgsl').then(r => r.text()))]);
    return { genome, chart, text: Object.fromEntries(TEXTS.map((t, i) => [t, text[i]])) };
}
