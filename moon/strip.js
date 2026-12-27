// A month of moons to push along with a finger: the one in the middle is the one overhead.
import { sky } from './sky.js';
const DAY = 86400000;

export class Strip {
    constructor(canvas, moved) {
        Object.assign(this, { canvas, moved, at: 0 });
        let held = null;
        canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); held = { x: e.clientX, at: this.at, far: 0 }; };
        canvas.onpointermove = e => { if (!held) return; const d = e.clientX - held.x; held.far = Math.max(held.far, Math.abs(d)); moved(held.at - d / this.step * DAY, false); };
        canvas.onpointerup = e => { if (held && held.far < 5) { const b = canvas.getBoundingClientRect(); moved(this.at + (e.clientX - b.left - b.width / 2) / this.step * DAY, true); } held = null; };
        canvas.onpointercancel = () => { held = null; };
        canvas.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { moved(this.at + d * DAY / (e.shiftKey ? 1 : 4), true); e.preventDefault(); } };
    }

    draw(at) {
        this.at = at;
        const c = this.canvas, dpr = Math.min(devicePixelRatio, 2), w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d');
        if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        this.step = Math.max(30, Math.min(44, w / 21));
        const first = Math.floor((at - w / 2 / this.step * DAY) / DAY) - 1, count = Math.ceil(w / this.step) + 3, zone = new Date(at).getTimezoneOffset() * 60000, y = 17;
        g.textAlign = 'center'; g.font = '500 11px system-ui, sans-serif';
        for (let i = 0; i < count; i++) {
            const t = (first + i + .5) * DAY + zone, x = w / 2 + (t - at) / DAY * this.step, near = Math.max(0, 1 - Math.abs(x - w / 2) / (w / 2));
            if (x < -20 || x > w + 20) continue;
            const age = sky(t).age, r = 8, k = Math.cos(age * Math.PI / 180), side = age < 180 ? 1 : -1;
            g.globalAlpha = .25 + .75 * Math.sqrt(near);
            g.fillStyle = '#2b2c2f'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
            // The lit limb, then back along the terminator, half an ellipse that bulges to one side before the half moon and to the other after it.
            g.fillStyle = '#e9e7e2'; g.beginPath();
            for (let j = 0; j <= 48; j++) { const v = j <= 24 ? j / 24 : 2 - j / 24, u = Math.PI * v, e = Math.sin(u) * r * side * (j <= 24 ? 1 : k); g.lineTo(x + e, y - Math.cos(u) * r); }
            g.fill();
            const day = new Date(t).getDate();
            g.fillStyle = '#fff'; g.globalAlpha *= .72; g.fillText(day === 1 ? new Date(t).getMonth() + 1 + '월' : day, x, y + 26);
        }
        g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(w / 2 - .5, y + 32, 1, 7);
    }
}
