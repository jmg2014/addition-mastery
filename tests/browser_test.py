#!/usr/bin/env python3
"""Browser test for Addition Mastery, using Playwright and the installed Chrome.

  python tests/browser_test.py                 test the local files
  python tests/browser_test.py --show          the same, in a visible window
  python tests/browser_test.py --url URL       test a published copy

Speaking and listening are not tested: they need real sound.
"""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
QUIET = "localStorage.setItem('am-settings', JSON.stringify({autoRead: false, speakFb: false}))"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(ok, message):
    if not ok:
        raise SystemExit(f'FAIL: {message}')


def test_small_sums(page):
    """Every sum under 10 has the right kind of praise and shows a method."""
    for a in range(10):
        for b in range(10 - a):
            result = page.evaluate('([a, b]) => AM.explain018(a, b)', [a, b])
            want = 'swap' if a < b else 'pair' if a + b == 5 and b else 'small'
            check(result['rule'] == want, f'{a}+{b}: rule {result["rule"]}, expected {want}')
            check(result['lines'][-1] != f'{a} + {b} = {a + b}', f'{a}+{b}: no method shown')
    print('ok  small sums')


def test_round(page):
    """Play one Step 1A round with the first answer wrong and the rest right."""
    page.click('[data-start="1a"]')
    for i in range(10):
        a, b = map(int, re.findall(r'\d+', page.inner_text('#p-question'))[:2])
        wrong = i == 0
        page.fill('#p-input', str(a + b + wrong))
        page.click('#p-check')
        feedback = page.inner_text('#p-feedback')
        check(('Not quite' if wrong else 'Correct!') in feedback, f'{a}+{b}: {feedback}')
        page.click('#p-next')
    score = page.inner_text('#r-score')
    check(score == '9/10', f'score was {score}, expected 9/10')
    page.click('#view-results [data-nav="home"]')
    print('ok  Step 1A round')


def test_settings_and_fonts(page):
    page.click('#view-home [data-nav="settings"]')
    check(page.is_visible('.privacy-note'), 'privacy note is not visible')
    fonts = page.evaluate(
        'Promise.all([...document.fonts].map(f => f.load().then(() => f.status, () => "error")))')
    check(len(fonts) == 4 and set(fonts) == {'loaded'}, f'fonts: {fonts}')
    print('ok  privacy note and fonts')


def main():
    ap = argparse.ArgumentParser(description='Browser test for Addition Mastery')
    ap.add_argument('--url', help='test this address instead of the local files')
    ap.add_argument('--show', action='store_true', help='show the browser window')
    args = ap.parse_args()

    server = None
    url = args.url
    if not url:
        handler = functools.partial(QuietHandler, directory=str(ROOT))
        server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
    url = url.rstrip('/') + '/'

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome', headless=not args.show)
            page = browser.new_page()
            requests, errors = [], []
            page.on('request', lambda r: requests.append(r.url))
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(f'{m.text} {m.location.get("url", "")}')
                    if m.type == 'error' else None)
            page.add_init_script(QUIET)
            page.goto(url, wait_until='networkidle')

            test_small_sums(page)
            test_round(page)
            test_settings_and_fonts(page)

            icon = page.evaluate("fetch(document.querySelector('link[rel=icon]').href).then(r => r.status)")
            check(icon == 200, f'tab icon returned {icon}')
            print('ok  tab icon')
            outside = [r for r in requests if not r.startswith(url)]
            check(not outside, f'requests to other places: {outside}')
            check(not errors, f'browser errors: {errors}')
            print('ok  no outside requests or browser errors')
            browser.close()
    finally:
        if server:
            server.shutdown()
    print('All tests passed.')


if __name__ == '__main__':
    main()
