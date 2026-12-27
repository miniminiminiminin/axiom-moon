"""Make the Moon's page, one HTML file that holds the genome and no picture: python moon/build.py [--loose] [--genome ROWS.json] [--out FILE.html]

--loose leaves the files apart, as they are written, for working on them. Serve it with body/core/web/serve.py matter/build/moon PORT.
"""
import argparse
import base64
import json
import re
import shutil
import subprocess
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[min(2, len(HERE.parents) - 1)]
OUT = ROOT / "matter" / "build" / "moon"
SCRIPTS = ("sky", "camera", "genome", "history", "creep", "chart", "globe", "picture", "strip", "load", "moon")
TEXTS = ("globe", "process", "grow", "lean", "shade", "view")


def genome():
    """The rows gene.rs makes of matter/genes/moon.gene."""
    out = OUT / "moon.json"
    subprocess.run(["cargo", "run", "-q", "--release", "-p", "axiom-matter", "--example", "rows", "--", "moon", str(out)], cwd=ROOT, check=True)
    return json.loads(out.read_text(encoding="utf8"))


def bundled(rows):
    """Every script as a module of its own inside the page; each finds the others by an import map."""
    code = {n: (HERE / f"{n}.js").read_text(encoding="utf8") for n in SCRIPTS}
    texts = {n: (HERE / f"{n}.wgsl").read_text(encoding="utf8") for n in TEXTS}
    # The genome and the shaders pressed, and the measured numbers, which chart.py has pressed already.
    tight = zlib.compressobj(9, zlib.DEFLATED, -15)
    told = tight.compress(json.dumps(dict(genome=rows, text=texts), ensure_ascii=False, separators=(",", ":")).encode("utf8")) + tight.flush()
    code["load"] = """import { inflate } from './chart.js';
const kept = id => inflate(Uint8Array.from(atob(document.getElementById(id).textContent), c => c.charCodeAt(0)));
export const load = async () => { const [told, chart] = await Promise.all([kept('told'), kept('chart')]); return { ...JSON.parse(new TextDecoder().decode(told)), chart }; };"""
    kept = "".join(f'<script type="text/plain" id="{k}">{base64.b64encode(v).decode()}</script>\n' for k, v in (("told", told), ("chart", (HERE / "chart.bin").read_bytes())))
    urls = {}
    for n in SCRIPTS:
        text = re.sub(r"from '\./(\w+)\.js'", r"from 'axiom/\1'", code[n])
        urls[f"axiom/{n}"] = "data:text/javascript;base64," + base64.b64encode(text.encode("utf8")).decode()
    page = (HERE / "index.html").read_text(encoding="utf8")
    start = '<script type="module" src="moon.js"></script>'
    assert page.count(start) == 1
    return page.replace(start, kept + f'<script type="importmap">{json.dumps(dict(imports=urls))}</script>\n<script type="module">import "axiom/moon";</script>')


if __name__ == "__main__":
    ask = argparse.ArgumentParser(description=__doc__)
    ask.add_argument("--loose", action="store_true")
    ask.add_argument("--keep-genome", action="store_true", help="use the rows of the last build")
    ask.add_argument("--genome", type=Path, help="rows written before, where there is no engine to write them")
    ask.add_argument("--out", type=Path, help="the page alone, to this file")
    told = ask.parse_args()
    if told.out:
        told.out.parent.mkdir(parents=True, exist_ok=True)
        told.out.write_text(bundled(json.loads(told.genome.read_text(encoding="utf8")) if told.genome else genome()), encoding="utf8", newline="\n")
        raise SystemExit(print(f"{told.out} {told.out.stat().st_size / 1000:.0f} kB"))
    OUT.mkdir(parents=True, exist_ok=True)
    rows = json.loads((OUT / "moon.json").read_text(encoding="utf8")) if told.keep_genome else genome()
    if told.loose:
        for f in ["index.html", *(f"{n}.js" for n in (*SCRIPTS, "inspect")), *(f"{n}.wgsl" for n in TEXTS), "chart.bin"]:
            shutil.copyfile(HERE / f, OUT / f)
    page = OUT / "Moon.html"
    page.write_text(bundled(rows), encoding="utf8", newline="\n")
    print(f"{page} {page.stat().st_size / 1000:.0f} kB")
