# My Steps to Addition Mastery (0 to 1,000)

An interactive practice page for the 6 steps to addition mastery. Each question is read aloud,
the child says the answer (or types it), and the page marks it ✓ or ✗ and shows the method.

| Step | What you practise |
|---|---|
| Foundation | Number bonds: pairs to 5 and pairs to 10, using rows of 5 with empty spaces |
| Step 1A | Adding 0–18 with counters in rows of 5 (fill 10 first, spill onto Row 3) |
| Step 1B | Mental addition 0–18: big number first, hide the 10, get to 10 first. Includes the 5 “Beat the Clock” sprints |
| Step 2A | Adding up to 200 with 10s and 1s in H \| T \| ★O columns: loop and trade |
| Step 2B | Mental adding up to 200: keep the big number whole, jump the tens, bridge to the next 10 |
| Step 3 | 3-digit column addition with carries and 0 placeholders |

## Features

- **Listen**: each question is read aloud (British English voice if your device has one).
- **Say your answer**: tap 🎤 and say the number (“four”, “one hundred and twenty three”). You can also type it or use the on-screen keypad.
- **Hands-free mode** (⚙️ Voice settings): read the question, listen for the answer, mark it, then move on by itself.
- **Marks and methods**: a big ✓ or ✗, plus the step-by-step method (for example “Hide the 10: 3 + 5 = 8, bring the 10 back → 18”).
- **Beat the Clock**: the 5 Step 1B sprints, with a count-up timer that starts as soon as each question appears. The goal is 10/10 in under 60 s, and a Gold Star is under 30 s.
- **Progress**: “Mastered” ticks, personal bests and a practice log, saved only in the browser (localStorage) and never uploaded.
- **Privacy**: the app has no accounts or tracking, and its fonts are included, not loaded from Google. Voice answers are recognised on the device with Vosk. If Vosk cannot load, the browser's own speech service is used instead (Chrome sends that audio to Google). Typed answers stay in the browser.

## Browser support

- Reading aloud works in all modern browsers.
- Voice answers use [Vosk](https://alphacephei.com/vosk/), which runs in the page and listens only for number words. It is about 47 MB, downloaded the first time the microphone is used. Tested in Chrome.
- If Vosk cannot load, the app falls back to the Web Speech API (Chrome, Edge or Safari). Short words work better there with “number” first, as in “number four”.
- The microphone only works over **https** (GitHub Pages is https) or on `http://localhost`, not from a `file://` page.
- The fallback in Chrome sends the audio to Google's speech service, so it needs an internet connection.

## Run locally

```bash
cd addition-mastery
python3 -m http.server 8000
# open http://localhost:8000
```

## Test in a browser

Needs Google Chrome and Python. Set up once:

```bash
python3 -m venv ~/.venvs/playwright
~/.venvs/playwright/bin/pip install playwright
```

Then run:

```bash
~/.venvs/playwright/bin/python tests/browser_test.py          # local files
~/.venvs/playwright/bin/python tests/browser_test.py --show   # watch it in a window
~/.venvs/playwright/bin/python tests/browser_test.py --url https://<your-username>.github.io/addition-mastery/
```

## Publish on GitHub Pages

```bash
cd addition-mastery
git init -b main
git add index.html styles.css logic.js listen.js app.js favicon.svg fonts vendor tests README.md .gitignore
git commit -m "Addition mastery practice app"
gh repo create addition-mastery --public --source=. --push
```

Then in the repo on GitHub, go to **Settings → Pages → Build and deployment**, choose
**Deploy from a branch**, pick `main` / `(root)`, and save. The page will be at
`https://<your-username>.github.io/addition-mastery/`.

## Files

- `index.html`: the page layout
- `styles.css`: the worksheet-style design
- `favicon.svg`: the browser tab icon
- `tests/browser_test.py`: the browser test
- `fonts/`: Nunito and Open Sans, with their open font licences
- `logic.js`: question generators, worked-method explanations, and the spoken-number parser (no DOM, so it can be tested on its own)
- `listen.js`: listens for spoken numbers with Vosk
- `vendor/vosk/`: the Vosk library and its small English model (Apache 2.0)
- `app.js`: screens, speech (speak + listen), scoring and saved progress
