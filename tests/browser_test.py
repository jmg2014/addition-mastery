#!/usr/bin/env python3
"""Browser test for Addition Mastery, using Playwright and the installed Chrome.

  python tests/browser_test.py                 test the local files
  python tests/browser_test.py --show          the same, in visible windows
  python tests/browser_test.py --url URL       test a published copy
  python tests/browser_test.py --only steps2   run one part (see PARTS below)

The parts do not depend on each other, so they run at the same time.
Listening is tested with Vosk and a recorded voice, and the backup with a pretend speech service.
"""
import argparse
import functools
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
RECORDING = ROOT / 'tests' / 'one-zero-zero-zero-one.wav'
QUIET = "localStorage.setItem('am-settings', JSON.stringify({autoRead: false, speakFb: false}))"

# Checks the worked methods for every question Steps 2A, 2B and 3 could ask.
# Each "x + y = z" in a method must be true, and the method must reach the answer.
METHODS_JS = r"""() => {
  const bad = [];
  let count = 0;
  const verify = (name, a, b, r, end) => {
    count++;
    for (const line of r.lines) {
      for (const m of line.replace(/ traded/g, '').matchAll(/(\d+(?: \+ \d+)+) = (\d+)/g)) {
        const sum = m[1].split(' + ').reduce((t, n) => t + Number(n), 0);
        if (sum !== Number(m[2])) bad.push(`${name} ${a}+${b}: ${line}`);
      }
    }
    if (end !== a + b) bad.push(`${name} ${a}+${b}: method ends at ${end}`);
  };
  const lastNumber = (r) => Number(r.lines[r.lines.length - 1].match(/\d+/g).pop());
  for (let a = 11; a <= 99; a++) for (let b = 11; b <= 99; b++) {
    const two = AM.explain2A(a, b);
    verify('2A', a, b, two, lastNumber(two));
    const jump = AM.jumps2B(a, b);
    verify('2B', a, b, jump, jump.chain[jump.chain.length - 1].value);
    let at = jump.chain[0].value;
    for (const c of jump.chain.slice(1)) {
      at += Number(c.op);
      if (at !== c.value) bad.push(`2B ${a}+${b}: jump ${c.op} lands on ${c.value}`);
    }
  }
  for (let a = 100; a <= 899; a++) for (let b = 100; a + b <= 999; b++) {
    const r = AM.explain3(a, b);
    verify('3', a, b, r, lastNumber(r));
  }
  return { count, bad: bad.slice(0, 5) };
}"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def test_small_sums(page):
    """Every sum under 10 has the right kind of praise and shows a method."""
    for a in range(10):
        for b in range(10 - a):
            result = page.evaluate('([a, b]) => AM.explain018(a, b)', [a, b])
            want = 'swap' if a < b else 'pair' if a + b == 5 and b else 'small'
            check(result['rule'] == want, f'{a}+{b}: rule {result["rule"]}, expected {want}')
            check(result['lines'][-1] != f'{a} + {b} = {a + b}', f'{a}+{b}: no method shown')


def test_methods(page):
    result = page.evaluate(METHODS_JS)
    check(result['count'] > 300000, f'only {result["count"]} methods checked')
    check(not result['bad'], f'wrong methods: {result["bad"]}')


def solve(text):
    """Work out the answer from the question on screen, without asking the app."""
    pair = re.fullmatch(r'(\d+) \+ \? = (\d+)', text)
    if pair:
        return int(pair[2]) - int(pair[1])
    a, b = re.fullmatch(r'(\d+) \+ (\d+) = \?', text).groups()
    return int(a) + int(b)


def check_picture(page, step, answer):
    """The worked picture shown after answering must give the right answer."""
    if step == '2a':
        shown = ''.join(page.locator('#p-visual .digit').all_inner_texts())
    elif step == '2b':
        shown = page.locator('#p-hintbox .val').last.inner_text()
    elif step == '3':
        shown = ''.join(page.locator('#p-visual .ans').all_inner_texts())
    else:
        return
    check(shown.strip() == str(answer), f'Step {step}: picture shows {shown}, answer is {answer}')


def play(page, name, step=None, first_wrong=False):
    """Play the round now on screen and check the marks, picture and score."""
    for i in range(10):
        text = ' '.join(page.inner_text('#p-question').split())
        where = f'{name}, question {i + 1} ({text})'
        answer = solve(text)
        wrong = first_wrong and i == 0
        if i == 0 and page.is_visible('#p-hint'):
            page.click('#p-hint')
            check(page.locator('#p-hintbox > *').count() > 0, f'{where}: empty hint')
        typed = str(answer + wrong)
        if i == 1:  # use the on-screen keypad once
            for digit in typed:
                page.click(f'#p-keypad [data-k="{digit}"]')
        else:
            page.fill('#p-input', typed)
        page.click('#p-check')
        feedback = page.inner_text('#p-feedback')
        check(('Not quite' if wrong else 'Correct!') in feedback, f'{where}: {feedback}')
        if wrong:
            check(f'The answer is {answer}.' in feedback, f'{where}: {feedback}')
        check(page.locator('#p-feedback li').count() > 0, f'{where}: no method shown')
        check('undefined' not in feedback and 'NaN' not in feedback, f'{where}: {feedback}')
        check_picture(page, step, answer)
        page.click('#p-next')
    want = '9/10' if first_wrong else '10/10'
    score = page.inner_text('#r-score')
    check(score == want, f'{name}: score was {score}, expected {want}')


def test_steps(steps):
    def run(page):
        for step in steps:
            tick = page.locator(f'[data-master="{step}"]')
            page.click(f'[data-start="{step}"]')
            play(page, f'Step {step}', step, first_wrong=True)
            page.click('#view-results [data-nav="home"]')
            check(not tick.is_checked(), f'Step {step}: mastered after 9/10')
            page.click(f'[data-start="{step}"]')
            play(page, f'Step {step}', step)
            page.click('#view-results [data-nav="home"]')
            check(tick.is_checked(), f'Step {step}: not mastered after 10/10')
        page.reload(wait_until='networkidle')
        for step in steps:
            check(page.locator(f'[data-master="{step}"]').is_checked(), f'Step {step}: progress lost on reload')
        log = page.evaluate("JSON.parse(localStorage.getItem('am-progress')).log.map(r => r.score)")
        check(log == [9, 10] * len(steps), f'practice log scores: {log}')
    return run


def test_sprints(page):
    boss = page.locator('[data-master="1b"]')
    for sprint in ['1', '2', '3', '4', 'mixed', '5']:
        check(not boss.is_checked(), 'Step 1B mastered before the Final Boss')
        page.click('#step-list [data-nav="sprints"]')
        page.click(f'[data-sprint="{sprint}"]')
        play(page, f'Sprint {sprint}')
        seconds = float(re.search(r'[\d.]+', page.inner_text('#r-time'))[0])
        gold = page.locator('#r-badges .chip.gold').first
        check(('on' in gold.get_attribute('class').split()) == (seconds < 30),
              f'Sprint {sprint}: wrong Gold Star at {seconds}s')
        page.click('#view-results [data-nav="home"]')
    check(boss.is_checked(), 'Step 1B not mastered after the Final Boss')


def test_page(page):
    icon = page.evaluate("fetch(document.querySelector('link[rel=icon]').href).then(r => r.status)")
    check(icon == 200, f'tab icon returned {icon}')
    page.click('#view-home [data-nav="settings"]')
    check(page.is_visible('.privacy-note'), 'privacy note is not visible')
    fonts = page.evaluate(
        'Promise.all([...document.fonts].map(f => f.load().then(() => f.status, () => "error")))')
    check(len(fonts) == 4 and set(fonts) == {'loaded'}, f'fonts: {fonts}')


def test_mark_position(page):
    """The big tick must not cover the sum or the picture at any screen width."""
    page.click('#view-settings [data-nav="home"]')
    page.click('[data-start="3"]')
    page.fill('#p-input', str(solve(page.inner_text('#p-question'))))
    page.click('#p-check')
    page.evaluate("document.querySelector('#p-question').textContent = '488 + 500 = 988'")  # a wide sum
    page.wait_for_timeout(500)  # let the tick finish its animation
    for width in (320, 360, 390, 430, 600, 641, 700, 768, 800, 801, 820, 1000, 1280):
        page.set_viewport_size({'width': width, 'height': 900})
        covered = page.evaluate("""() => {
          const m = document.querySelector('#p-mark').getBoundingClientRect();
          return ['#p-question', '#p-visual'].filter((s) => {
            const range = document.createRange();
            range.selectNodeContents(document.querySelector(s));
            return [...range.getClientRects()].some((r) =>
              r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top);
          });
        }""")
        check(page.is_visible('#p-mark') and not covered, f'{width}px wide: tick covers {covered}')


# Stands in for the browser's speech service: each start() plays the next entry of `script`,
# a list of [is_final, guesses], then ends. An empty entry means nothing was heard.
FAKE_SPEECH = """
  window.Vosk = { createModel: () => Promise.reject(new Error('pretend failure')) };  // forces the backup
  window.script = []; window.starts = 0;
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      window.starts++;
      const turn = window.script.shift() || [];
      this.timer = setTimeout(() => {
        this.onaudiostart();
        for (const [isFinal, guesses] of turn) {
          const res = Object.assign(guesses.map((transcript) => ({ transcript })), { isFinal });
          this.onresult({ resultIndex: 0, results: [res] });
        }
        if (!turn.length) this.onerror({ error: 'no-speech' });
        this.onend();
      }, 50);
    }
    abort() { clearTimeout(this.timer); setTimeout(() => this.onend(), 0); }
  };
"""


def test_heard_numbers(page):
    """Short numbers are understood, and real numbers win over words that only sound like one."""
    for guesses, want in [
        (['two'], 2), (['to'], 2), (['it\'s for'], 4), (['number four'], 4), (['number for'], 4), (['number to'], 2), (['Number 8'], 8), (['number'], None), (['to to'], 2), (['Sick.'], 6), (['heaven'], 7),
        (['ape', 'hate'], 8), (['heaven', 'eleven'], 11), (['sick', '6'], 6), (['it is ten'], 10),
        (['one hundred and twenty three'], 123), (['8 plus 5 is 13'], 13),
        (['banana'], None), (['it is'], None), ([''], None), (['to for'], None), ([], None),
    ]:
        got = page.evaluate('(g) => AM.parseAlternatives(g).value', guesses)
        check(got == want, f'heard {guesses}: got {got}, expected {want}')


def test_listening(page):
    page.add_init_script(FAKE_SPEECH)
    page.reload(wait_until='networkidle')
    page.click('[data-start="1a"]')

    def say(script):
        page.evaluate('(s) => { window.script = s; window.starts = 0; }', script)
        page.click('#p-mic')

    # nothing heard, then an unfinished guess that Chrome never confirms
    say([[], [[False, ['six']], [False, ['']]]])
    page.wait_for_selector('#p-mark', state='visible')
    check(page.input_value('#p-input') == '6', 'the unfinished guess "six" was not used')
    check(page.evaluate('window.starts') == 2, 'it did not listen again after hearing nothing')
    page.click('#p-next')

    # never heard: gives up after two more tries
    say([])
    page.wait_for_timeout(2000)
    check(page.evaluate('window.starts') == 3, f'listened {page.evaluate("window.starts")} times, expected 3')

    # tapping stop really stops
    page.evaluate("""() => {
      window.script = []; window.starts = 0;
      const mic = document.querySelector('#p-mic');
      mic.click(); mic.click();  // both at once, before the pretend service can finish
    }""")
    page.wait_for_timeout(800)
    check(page.evaluate('window.starts') == 1, 'it kept listening after stop was tapped')


def test_vosk(page):
    """A recorded voice says "one zero zero zero one"; the app takes the last number."""
    page.click('[data-start="1a"]')
    check(not page.evaluate('!!window.Vosk'), 'Vosk was downloaded before the microphone was used')
    page.click('#p-mic')
    page.wait_for_selector('#p-mark', state='visible', timeout=60000)
    heard = page.inner_text('#p-heard')
    check(page.input_value('#p-input') == '1' and 'zero one' in heard, f'Vosk test: {heard}')
    check('listening' not in page.get_attribute('#p-mic', 'class'), 'the microphone stayed on')
    page.click('#p-next')
    page.click('#p-mic')  # starts at once now, and stops when tapped
    page.wait_for_function("document.querySelector('#p-heard').textContent.startsWith('Listening')")
    page.click('#p-mic')
    check('listening' not in page.get_attribute('#p-mic', 'class'), 'tapping did not stop the microphone')
    page.reload(wait_until='networkidle')
    page.click('#view-home [data-nav="settings"]')
    page.click('#s-test-mic')
    page.wait_for_function("document.querySelector('#s-status').textContent.startsWith('✓ Number')", timeout=60000)


PARTS = {
    'vosk': ('Vosk hears a recorded voice', [test_vosk]),
    'voice': ('short spoken numbers and the backup speech service', [test_heard_numbers, test_listening]),
    'page': ('all methods, fonts, privacy note, tab icon and tick position', [test_small_sums, test_methods, test_page, test_mark_position]),
    'steps1': ('Foundation, Step 1A and Step 1B', [test_steps(['foundation', '1a', '1b'])]),
    'steps2': ('Step 2A, Step 2B and Step 3', [test_steps(['2a', '2b', '3'])]),
    'sprints': ('all 6 Beat the Clock sprints', [test_sprints]),
}


def run_part(part, url, show):
    """Run one part in its own browser. Returns an error message, or None."""
    requests, errors = [], []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome', headless=not show, args=[
                '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
                f'--use-file-for-fake-audio-capture={RECORDING}'])
            page = browser.new_page()
            page.set_default_timeout(10000)
            page.on('request', lambda r: requests.append(r.url))
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(f'{m.text} {m.location.get("url", "")}')
                    if m.type == 'error' else None)
            page.add_init_script(QUIET)
            page.goto(url, wait_until='networkidle')
            for test in PARTS[part][1]:
                test(page)
            browser.close()
        outside = [r for r in requests if not r.startswith((url, 'blob:' + url))]
        check(not outside, f'requests to other places: {outside}')
        check(not errors, f'browser errors: {errors}')
    except Exception as e:  # report every part, even if one fails
        return f'{type(e).__name__}: {e}'
    return None


def main():
    ap = argparse.ArgumentParser(description='Browser test for Addition Mastery')
    ap.add_argument('--url', help='test this address instead of the local files')
    ap.add_argument('--show', action='store_true', help='show the browser windows')
    ap.add_argument('--only', choices=PARTS, help='run one part only')
    args = ap.parse_args()

    server = None
    url = args.url
    if not url:
        handler = functools.partial(QuietHandler, directory=str(ROOT))
        server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
    url = url.rstrip('/') + '/'

    parts = [args.only] if args.only else list(PARTS)
    try:
        with ThreadPoolExecutor(len(parts)) as pool:
            results = list(pool.map(lambda part: run_part(part, url, args.show), parts))
    finally:
        if server:
            server.shutdown()
    for part, error in zip(parts, results):
        print(f'FAIL  {part}: {error}' if error else f'ok    {part}: {PARTS[part][0]}')
    if any(results):
        raise SystemExit(1)
    print('All tests passed.')


if __name__ == '__main__':
    main()
