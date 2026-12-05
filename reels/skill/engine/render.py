"""Render a scene.html to frames/video with Playwright.

stills:  python3 render.py stills <scene.html> <cfg.json> <out_dir> t1 t2 ...
video:   python3 render.py video  <scene.html> <cfg.json> <out.mp4> <duration> [fps]
cfg.json is passed to window.setup(cfg); window.render(t) must draw time t (seconds).
"""
import json, subprocess, sys, pathlib
from playwright.sync_api import sync_playwright

def open_page(p, scene, cfg):
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--allow-file-access-from-files"])
    pg = b.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(pathlib.Path(scene).resolve().as_uri())
    # Fonts ship with the engine: Inter (UI) and JetBrains Mono (code)
    fd = pathlib.Path(__file__).resolve().parent / "fonts"
    css = "".join(f"@font-face{{font-family:{fam};font-weight:{w};src:url({(fd / f).as_uri()})}}"
                  for fam, w, f in [("Inter", 400, "inter-latin-400-normal.woff2"), ("Inter", 600, "inter-latin-600-normal.woff2"),
                                    ("Inter", 700, "inter-latin-700-normal.woff2"), ("Inter", 800, "inter-latin-800-normal.woff2"),
                                    ("JB", 400, "jetbrains-mono-latin-400-normal.woff2"), ("JB", 700, "jetbrains-mono-latin-700-normal.woff2"),
                                    ("Hand", 500, "caveat-latin-500-normal.woff2"), ("Hand", 700, "caveat-latin-700-normal.woff2"),
                                    ("Marker", 400, "patrick-hand-latin-400-normal.woff2")])
    pg.add_style_tag(content=css)
    pg.evaluate("Promise.all(['400 20px Inter','600 20px Inter','700 20px Inter','800 20px Inter','400 20px JB','700 20px JB','500 20px Hand','700 20px Hand','400 20px Marker'].map(f=>document.fonts.load(f))).then(()=>document.fonts.ready)")
    pg.evaluate("cfg => window.setup(cfg)", cfg)
    return b, pg, errs

if __name__ == "__main__":
    mode, scene, cfgp, out = sys.argv[1:5]
    cfg = json.load(open(cfgp))
    with sync_playwright() as p:
        b, pg, errs = open_page(p, scene, cfg)
        if mode == "stills":
            pathlib.Path(out).mkdir(parents=True, exist_ok=True)
            for t in sys.argv[5:]:
                pg.evaluate("t => window.render(t)", float(t))
                pg.screenshot(path=f"{out}/t{float(t):06.2f}.png")
        else:
            dur, fps = float(sys.argv[5]), int(sys.argv[6]) if len(sys.argv) > 6 else 30
            n = int(round(dur * fps))
            ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(fps), out], stdin=subprocess.PIPE)
            for i in range(n):
                pg.evaluate("t => window.render(t)", i / fps)
                ff.stdin.write(pg.screenshot(type="jpeg", quality=93))
            ff.stdin.close(); ff.wait()
        if errs: print("PAGE ERRORS:", errs)
        b.close()
    print("done", out)
