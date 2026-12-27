"""Does the finished page open and grow a Moon? python moon/opens.py FILE.html [--soft] [--shot OUT.png]

Opens it in a Chromium without a window, looks at a small piece of ground and at the whole disc, and fails when a shader does not compile, the card
complains, or the picture stays black. --soft is for a machine without a graphics card: there the processor stands in (SwiftShader), and it would take
many minutes to grow a Moon. So it only sees that every shader compiles and that the first tiles are accepted without a complaint; no picture is judged.
"""
import argparse
import base64
import json
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

LOOK = """() => new Promise(done => moon.snap(c => {
  const f = new OffscreenCanvas(c.width, c.height), g = f.getContext('2d'); g.drawImage(c, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, two = 0, n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { sum += d[i + 1]; two += d[i + 1] ** 2; }
  f.convertToBlob({ type: 'image/png' }).then(b => { const r = new FileReader(); r.onload = () => done({ mean: sum / n, spread: Math.sqrt(two / n - (sum / n) ** 2), png: r.result.split(',')[1] }); r.readAsDataURL(b); });
}))"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


if __name__ == "__main__":
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("page", type=Path)
    ask.add_argument("--soft", action="store_true")
    ask.add_argument("--shot", type=Path)
    ask.add_argument("--chrome", help="a browser to use in place of Playwright's own")
    told = ask.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(told.page.resolve().parent)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    began, slow = time.time(), 90_000 if told.soft else 60_000
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=told.chrome, headless=True, args=["--headless=new", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist"] + ["--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] * told.soft)
        side = 96 if told.soft else 256
        page = browser.new_page(viewport=dict(width=side, height=side))
        said = []
        page.on("console", lambda m: said.append(m.text[:800]) if m.type == "error" and "favicon" not in m.text else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/{told.page.name}")
        page.wait_for_function("window.moon || document.getElementById('why').textContent", timeout=slow)
        why = page.evaluate("document.getElementById('why').textContent")
        if why:
            raise SystemExit(f"the page stopped: {why}")
        print(f"compiled in {time.time() - began:.1f} s", flush=True)
        if told.soft:
            page.wait_for_function("moon.state().faults.length || moon.state().grown > 0", timeout=slow)
            page.wait_for_timeout(5000)
            state = page.evaluate("moon.state()")
            print(f"{state['grown']} tiles handed over, faults {state['faults'][:3]}, console {said[:3]}")
            raise SystemExit(1 if state["faults"] or said else 0)
        for name, view in (("ground", dict(lon=-20, lat=9.6, half=90, tilt=0)), ("disc", dict(lon=0, lat=0, half=1850, tilt=0))):
            page.evaluate("v => { moon.sun([Math.cos(.9), Math.sin(-.9), 0]); moon.view(v); }", view)
            page.wait_for_function("(n => moon.state().faults.length || moon.state().grown > n && !moon.state().busy && moon.state().quiet > 1)(0)", timeout=slow)
            seen, state = page.evaluate(LOOK), page.evaluate("moon.state()")
            print(f"{name}: {state['grown']} tiles, {time.time() - began:.0f} s, light {seen['mean']:.0f}, spread {seen['spread']:.0f}")
            if told.shot:
                told.shot.parent.mkdir(parents=True, exist_ok=True)
                told.shot.with_stem(f"{told.shot.stem}_{name}").write_bytes(base64.b64decode(seen["png"]))
            if state["faults"] or said:
                raise SystemExit(json.dumps([state["faults"][:3], said[:3]], indent=1))
            if seen["mean"] < 8 or seen["spread"] < 4:
                raise SystemExit(f"{name}: the picture is empty")
        browser.close()
