#!/usr/bin/env python3
"""HARBOUR LIGHTS FC screenshot shooter: serves game/, runs the headless
autotest, captures the 4 staged shots in headless Chrome, converts to JPEG
(<=256 KiB, 1280x720) and checks for JS errors via the #err div."""
import json
import os
import re
import subprocess
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path('/home/hatch/workspace/makefun/soccer-v1')
GAME = ROOT / 'game'
SHOTS = ROOT / 'screenshots'
CHROME = '/home/hatch/.cache/puppeteer/chrome-headless-shell/linux-158.0.8127.88/chrome-headless-shell-linux64/chrome-headless-shell'
PORT = 8902

SHOT_DEFS = [
    ('1-cover.jpg', '?seed=20261208&shot=cover&freeze=1'),
    ('2-play.jpg', '?seed=20261208&shot=pass&freeze=1'),
    ('3-second.jpg', '?seed=20261208&shot=second&freeze=1'),
    ('4-cupfinal.jpg', '?seed=20261208&shot=cupfinal&freeze=1'),
]


def serve():
    os.chdir(GAME)
    try:
        httpd = ThreadingHTTPServer(('127.0.0.1', PORT), SimpleHTTPRequestHandler)
    except OSError:
        return None
    httpd.daemon_threads = True
    import threading
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd


def run_chrome(args, timeout=180):
    return subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-sandbox'] + args,
                          capture_output=True, text=True, timeout=timeout)


def autotest():
    r = run_chrome(['--window-size=1280,720', '--virtual-time-budget=15000', '--dump-dom',
                    f'http://127.0.0.1:{PORT}/index.html?seed=20261208&autotest=1'])
    m = re.search(r'<div id="autotest"[^>]*>(.*?)</div>', r.stdout, re.S)
    if not m or not m.group(1).strip():
        print('AUTOTEST: no result div; stderr tail:', r.stderr[-500:])
        return None
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError as e:
        print('AUTOTEST: bad JSON:', e, m.group(1)[:300])
        return None


def check_errors(query):
    r = run_chrome(['--window-size=1280,720', '--virtual-time-budget=6000', '--dump-dom',
                    f'http://127.0.0.1:{PORT}/index.html{query}'])
    m = re.search(r'<div id="err"[^>]*>(.*?)</div>', r.stdout, re.S)
    if m and m.group(1).strip():
        return m.group(1).strip()[:300]
    return None


def shoot(name, query):
    png = Path('/tmp/soccer-shot.png')
    if png.exists():
        png.unlink()
    r = run_chrome(['--window-size=1280,720', '--hide-scrollbars',
                    '--virtual-time-budget=6000',
                    f'--screenshot={png}', f'http://127.0.0.1:{PORT}/index.html{query}'])
    if not png.exists():
        print(f'{name}: CHROME FAILED rc={r.returncode}\n{r.stderr[-2000:]}')
        return None
    return png


def convert(png, out):
    from PIL import Image
    im = Image.open(png).convert('RGB')
    assert im.size == (1280, 720), f'unexpected size {im.size}'
    for q in (88, 82, 75, 65):
        im.save(out, 'JPEG', quality=q)
        if out.stat().st_size <= 262144:
            return q
    return 65


def main():
    SHOTS.mkdir(exist_ok=True)
    httpd = serve()
    time.sleep(0.5)
    try:
        do_auto = '--shots-only' not in sys.argv
        do_shots = '--autotest-only' not in sys.argv
        if do_auto:
            res = autotest()
            if res:
                print(f"AUTOTEST: {res['passed']}/{res['total']} passed, js_errors={res['errors']}")
                for c in res['checks']:
                    print(f"  {'PASS' if c['ok'] else 'FAIL'} {c['name']}")
            else:
                print('AUTOTEST: no result')
        if do_shots:
            for name, query in SHOT_DEFS:
                err = check_errors(query)
                png = shoot(name, query)
                if png is None:
                    continue
                out = SHOTS / name
                q = convert(png, out)
                print(f'{name}: {out.stat().st_size} bytes, quality={q}, js_error={err!r}')
    finally:
        if httpd:
            httpd.shutdown()


if __name__ == '__main__':
    main()
