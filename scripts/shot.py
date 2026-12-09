"""Screenshots of the running site at several scroll positions. Usage: python3 scripts/shot.py [mobile]"""
import sys
from playwright.sync_api import sync_playwright

mobile = len(sys.argv) > 1 and sys.argv[1] == 'mobile'
size = {'width': 390, 'height': 844} if mobile else {'width': 1600, 'height': 900}
tag = 'm' if mobile else 'd'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    page = b.new_page(viewport=size, device_scale_factor=1)
    logs = []
    page.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    page.goto('http://localhost:3111/', wait_until='networkidle')
    page.wait_for_timeout(22000)
    total = page.evaluate('document.querySelector("main > div").offsetHeight - innerHeight')
    stops = [0, 0.2, 0.36, 0.5, 0.66, 0.8, 0.93, 1.0] if len(sys.argv) < 3 else [float(x) for x in sys.argv[2].split(',')]
    for s in stops:
        page.evaluate(f'window.scrollTo(0, {int(total * s)})')
        page.wait_for_timeout(9000)
        page.screenshot(path=f'shots/{tag}-{int(s*100):03d}.png')
    print('\n'.join(logs[:15]))
    b.close()
