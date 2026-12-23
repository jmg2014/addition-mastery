/* Addition Mastery — UI, speech (listen + speak), scoring and progress. */
(function () {
  'use strict';
  const L = window.AM;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------- storage ----------------
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const settings = Object.assign(
    { autoRead: true, handsFree: false, speakFb: true, voice: '', rate: 0.9, micUsed: false },
    store.get('am-settings', {})
  );
  const progress = Object.assign({ mastered: {}, best: {}, log: [] }, store.get('am-progress', {}));
  const saveSettings = () => store.set('am-settings', settings);
  const saveProgress = () => store.set('am-progress', progress);

  // ---------------- views ----------------
  let current = 'home';
  function show(name) {
    if (current === 'practice' && name !== 'practice') leavePractice();
    $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
    current = name;
    if (name === 'home') renderHome();
    if (name === 'log') renderLog();
    if (name === 'sprints') renderSprints();
    if (name === 'settings') renderSettings();
    window.scrollTo({ top: 0 });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) show(b.dataset.nav);
  });

  // ---------------- home ----------------
  function bestText(key) {
    const b = progress.best[key];
    if (!b) return '';
    return `Best: ${b.score}/10 in ${b.time.toFixed(1)}s`;
  }

  function renderHome() {
    const list = $('#step-list');
    list.innerHTML = '';
    L.STEPS.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'step' + (s.id === '2a' ? ' boxed' : s.id === '3' ? ' boxed teal' : '');
      row.innerHTML = `
        <div class="badge-cell"><span class="badge c-${s.color}">${s.badge}</span></div>
        <div>
          <h2>${esc(s.title)} (${esc(s.sub)})</h2>
          <p>${esc(s.desc)}</p>
        </div>
        <div class="step-actions">
          <div class="example">${esc(s.example)}</div>
          <button class="btn btn-go" data-start="${s.id}">Practise ▸</button>
          ${s.sprints ? '<button class="btn btn-go alt" data-nav="sprints">⏱ Beat the Clock</button>' : ''}
        </div>
        <div>
          <label class="mastered">
            <input type="checkbox" data-master="${s.id}" ${progress.mastered[s.id] ? 'checked' : ''}>
            <span class="box" aria-hidden="true"></span>
            MASTERED
          </label>
          <div class="best">${bestText(s.id)}</div>
        </div>
        ${s.micro ? `
        <div class="micro">
          <h3>MICRO-STEPS FOR COLUMN COUNTERS (FOLLOW 1 → 4 IN ORDER!)</h3>
          <ol>
            <li><span class="num">1</span><b>Place Value Partition:</b> 10s in T and 1s in ★ O, in neat rows of 5.</li>
            <li><span class="num">2</span><b>Right-to-Left:</b> start in starred ★ Ones, then Tens, then Hundreds.</li>
            <li><span class="num">3</span><b>Is It 10 or More?</b> 9 or less → GO! 10+ → STOP &amp; GROUP 10!</li>
            <li><span class="num">4</span><b>Purple Loop &amp; Trade:</b> loop 10, cross out, draw 1 dashed counter left!</li>
          </ol>
        </div>` : ''}`;
      list.appendChild(row);
    });
  }
  $('#step-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-start]');
    if (b) startRound({ stepId: b.dataset.start });
  });
  $('#step-list').addEventListener('change', (e) => {
    const c = e.target.closest('[data-master]');
    if (!c) return;
    if (c.checked) progress.mastered[c.dataset.master] = true;
    else delete progress.mastered[c.dataset.master];
    saveProgress();
  });
  try { localStorage.removeItem('am-name'); } catch (e) { /* tidy up the old name field */ }

  // ---------------- sprints ----------------
  function sprintItemText(s) {
    return s.items.map(([a, b]) => (s.kind === 'pair' ? `${a} + _ = ${b}` : `${a} + ${b}`)).join('  ·  ');
  }
  function renderSprints() {
    const list = $('#sprint-list');
    list.innerHTML = '';
    const all = L.SPRINTS.concat([{ id: 'mixed', title: 'Mixed Practice Sprint', sub: 'New random questions every time', color: 'grey' }]);
    all.forEach((s) => {
      const d = document.createElement('div');
      d.className = `sprint s-${s.color}`;
      d.innerHTML = `
        <div>
          <h3>Sprint ${s.id === 'mixed' ? '★' : s.id}: ${esc(s.title)}${s.sub ? ` <small>(${esc(s.sub)})</small>` : ''}</h3>
          <div class="items">${s.items ? sprintItemText(s) : '10 mixed questions using all 3 rules'}</div>
          <div class="pb">Goal: 10/10 in under 1 min (60s) • Gold under 30s ${bestText('1b-s' + s.id) ? '• ' + bestText('1b-s' + s.id) : ''}</div>
        </div>
        <button class="btn btn-go" data-sprint="${s.id}">Start ⏱</button>`;
      list.appendChild(d);
    });
  }
  $('#sprint-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sprint]');
    if (!b) return;
    const id = b.dataset.sprint === 'mixed' ? 'mixed' : Number(b.dataset.sprint);
    startRound({ stepId: '1b', sprintId: id });
  });

  // ---------------- speech: speaking ----------------
  const canSpeak = 'speechSynthesis' in window;
  let voices = [];
  function loadVoices() {
    if (!canSpeak) return;
    voices = speechSynthesis.getVoices();
    if (current === 'settings') renderVoiceSelect();
  }
  if (canSpeak) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  function pickVoice() {
    if (!voices.length) return null;
    if (settings.voice) {
      const v = voices.find((x) => x.voiceURI === settings.voice);
      if (v) return v;
    }
    return voices.find((v) => /en[-_]GB/i.test(v.lang) && /google|natural|online/i.test(v.name)) ||
      voices.find((v) => /en[-_]GB/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) || null;
  }
  function speak(text) {
    return new Promise((resolve) => {
      if (!canSpeak) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      speak.current = u; // keep a reference: Chrome can drop onend if the utterance is garbage-collected
      const v = pickVoice();
      u.lang = v ? v.lang : 'en-GB';
      if (v) u.voice = v;
      u.rate = settings.rate;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
      u.onend = fin;
      u.onerror = fin;
      const t = setTimeout(fin, 2000 + text.length * 110); // safety net if onend never fires
      speechSynthesis.speak(u);
    });
  }

  // ---------------- speech: listening ----------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canListen = () => Ear.usable() || !!SR; // Vosk on this device, or else the browser's own service
  let rec = null;
  let listening = false;

  // "Google heard: “seven” · “7” · “heaven”" — every alternative the speech service sent back
  function guessesText(alts) {
    const seen = new Set();
    const list = [];
    alts.forEach((a) => {
      const t = String(a).trim();
      if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); list.push(`“${t}”`); }
    });
    return (list.length > 1 ? 'Google’s guesses: ' : 'Google heard: ') + list.join(' · ');
  }

  function setMic(on) {
    listening = on;
    const b = $('#p-mic');
    b.classList.toggle('listening', on);
    b.textContent = on ? '🎙️ Listening… (tap to stop)' : '🎤 Say answer';
  }
  function heard(msg, isErr) {
    const h = $('#p-heard');
    h.textContent = msg || '';
    h.classList.toggle('err', !!isErr);
  }

  function micError(e) {
    if (e.name === 'NotAllowedError') return 'The microphone is blocked. Click the icon at the left of the address bar and allow the microphone for this page.';
    if (e.name === 'NotFoundError') return 'No microphone found. Check the input device in your system sound settings.';
    return 'Could not start listening: ' + e.message;
  }

  function startListening() {
    if (!S || S.answered || listening || current !== 'practice') return;
    if (Ear.usable()) startVosk();
    else startBrowserSpeech();
  }

  async function startVosk() {
    if (canSpeak) speechSynthesis.cancel();
    const token = S.qToken;
    const live = () => S && token === S.qToken && !S.answered;
    let session = null;
    const me = { abort: () => { if (session) session.abort(); } };
    rec = me;
    setMic(true);
    if (!Ear.ready()) {
      heard('Getting the voice helper ready… The first time can take a minute. You can type your answer while you wait.');
      timerPause(); // the download must not count against the clock
      let ok = true;
      try { await Ear.load(); } catch (e) { ok = false; }
      if (live()) timerRun();
      if (rec !== me) return; // stopped, answered or moved on while loading
      if (!ok) {
        rec = null;
        setMic(false);
        startBrowserSpeech();
        return;
      }
      if (!settings.micUsed) { settings.micUsed = true; saveSettings(); }
    }
    const finish = (fn) => (...args) => {
      if (rec !== me) return;
      rec = null;
      setMic(false);
      if (live()) fn(...args);
    };
    session = Ear.listen({
      start: () => { if (rec === me) heard('Listening… say your answer.'); },
      hearing: (text) => { if (rec === me) heard(`Hearing: “${text}”…`); },
      number: finish((value, text) => {
        heard(`You said ${value}. Heard: “${text}”`);
        submit(value, 'voice', `Heard: “${text}”`);
      }),
      nothing: finish(() => heard('I didn’t hear a number — tap 🎤 and say it again, or type it.', true)),
      error: finish((e) => {
        heard(micError(e), true);
        if (e.name === 'NotAllowedError') S.micBlocked = true;
      }),
    }, settings.handsFree ? 25000 : 10000);
  }

  // Backup for when Vosk cannot load: the browser's own speech service (Chrome sends the sound to Google).
  function startBrowserSpeech(isRetry) {
    if (!S || S.answered || listening || current !== 'practice') return;
    if (!SR) {
      heard('Voice answers do not work in this browser. You can type your answer instead.', true);
      return;
    }
    if (canSpeak) speechSynthesis.cancel();
    const token = S.qToken;
    let retry = false;
    let done = false;        // a final answer (or a clear error) was handled
    let gotAudio = false;    // the microphone actually started
    let lastInterim = '';
    const interims = [];     // every guess so far, newest first
    const live = () => S && token === S.qToken && !S.answered;
    const handle = (alts) => {
      const r = L.parseAlternatives(alts);
      const g = guessesText(alts);
      if (r.value === null) {
        heard(`No number found. ${g} — say “number”, then your answer, or type it.`, true);
        retry = true;
      } else {
        heard(`You said ${r.value}. ${g}`);
        submit(r.value, 'voice', g);
      }
    };
    const me = new SR();
    rec = me;
    rec.lang = 'en-GB';
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    rec.onaudiostart = () => { gotAudio = true; };
    rec.onspeechstart = () => { if (live()) heard('Hearing you…'); };
    rec.onresult = (e) => {
      if (!live() || done) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          done = true;
          handle(Array.from(res).map((a) => a.transcript));
          return;
        }
        lastInterim = res[0].transcript;
        interims.unshift(...Array.from(res).map((a) => a.transcript));
        heard(`Hearing: “${lastInterim.trim()}”…`);
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        heard('The microphone is blocked. Click the icon at the left of the address bar and allow the microphone for this page.', true);
        S.micBlocked = true;
        done = true;
      } else if (e.error === 'no-speech') {
        heard('I didn’t hear anything — tap 🎤 and say “number”, then your answer.', true);
        retry = true;
        done = true;
      } else if (e.error === 'audio-capture') {
        heard('No microphone found. Check the input device in your system sound settings.', true);
        done = true;
      } else if (e.error === 'network') {
        heard('Chrome could not reach its speech service (it needs an internet connection).', true);
        done = true;
      } else if (e.error !== 'aborted') {
        heard('Voice error: ' + e.error, true);
        done = true;
      }
    };
    rec.onend = () => {
      if (rec !== me) return; // stopped on purpose, or a newer one has started
      setMic(false);
      rec = null;
      if (!done && live()) {
        // Chrome sometimes stops without a final result (often for one short word): use what it heard so far.
        const r = L.parseAlternatives(interims).value;
        if (r !== null) {
          const g = guessesText(interims);
          heard(`You said ${r}. ${g}`);
          submit(r, 'voice', g);
          return;
        }
        if (!gotAudio) heard('The microphone did not start. Check Chrome’s microphone permission and your system input device.', true);
        else if (lastInterim) heard(`I heard “${lastInterim.trim()}” — say “number”, then your answer, or type it.`, true);
        else heard('I didn’t catch that — tap 🎤 and say “number”, then your answer.', true);
        retry = true;
      }
      // Short words are often missed the first time, so listen again without needing another tap.
      if (gotAudio && retry && live() && !S.micBlocked && current === 'practice' && S.listenTries < (settings.handsFree ? 3 : 2)) {
        S.listenTries++;
        setTimeout(() => { if (live()) startBrowserSpeech(true); }, 350);
      }
    };
    try {
      rec.start();
      setMic(true);
      heard(isRetry ? 'Still listening… say “number” first, then your answer.' : 'Listening… say “number”, then your answer.');
    } catch (err) {
      setMic(false);
      heard('Could not start listening: ' + err.message, true);
    }
  }
  function stopListening() {
    if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } }
    rec = null;
    setMic(false);
  }

  // ---------------- practice round ----------------
  let S = null;

  function startRound({ stepId, sprintId }) {
    const step = L.STEPS.find((s) => s.id === stepId);
    const sprint = sprintId != null ? (sprintId === 'mixed'
      ? { id: 'mixed', title: 'Mixed Practice Sprint', tick: 'Zero fingers!' }
      : L.SPRINTS.find((s) => s.id === sprintId)) : null;
    const qs = sprint ? L.sprintQuestions(sprintId) : L.makeRound(step);
    if (S && S.interval) clearInterval(S.interval);
    S = {
      step, sprint, sprintId, qs, i: 0, results: [],
      elapsed: 0, running: false, tStart: 0, interval: null,
      answered: false, qToken: 0, listenTries: 0, micBlocked: false,
    };

    const banner = $('#p-banner');
    banner.className = `banner banner-step c-${step.color}`;
    $('#p-title').textContent = sprint
      ? `Sprint ${sprint.id === 'mixed' ? '★' : sprint.id}: ${sprint.title}`
      : `${step.badge}: ${step.title} (${step.sub})`;
    $('#p-page').textContent = sprint ? 'BEAT THE CLOCK' : `PAGE ${step.page} OF 6`;
    $('#p-sub').textContent = sprint ? 'Goal: 10/10 in under 1 minute (60s) • Gold Star under 30s' : step.desc;
    $('#p-words').innerHTML = `<span class="lbl">Exact words to use:</span> “${esc(step.words)}”`;
    $('#p-timer').classList.toggle('big', !!sprint);
    $('#p-mic').hidden = !canListen();
    if ((settings.micUsed || settings.handsFree) && Ear.usable()) Ear.load().catch(() => {}); // ready before it is needed

    S.interval = setInterval(() => { $('#p-timer').textContent = (elapsedMs() / 1000).toFixed(1) + 's'; }, 100);
    show('practice');
    showQuestion();
  }

  function elapsedMs() { return S ? S.elapsed + (S.running ? performance.now() - S.tStart : 0) : 0; }
  function timerRun() { if (S && !S.running) { S.running = true; S.tStart = performance.now(); } }
  function timerPause() { if (S && S.running) { S.elapsed += performance.now() - S.tStart; S.running = false; } }

  function leavePractice() {
    stopListening();
    if (canSpeak) speechSynthesis.cancel();
    if (S) { timerPause(); clearInterval(S.interval); S.qToken++; }
  }

  function renderDots() {
    const d = $('#p-dots');
    d.innerHTML = S.qs.map((_, k) => {
      const r = S.results[k];
      const cls = r ? (r.correct ? 'ok' : 'no') : k === S.i ? 'now' : '';
      return `<span class="dot ${cls}"></span>`;
    }).join('');
  }

  function questionHTML(text) {
    return esc(text).replace('?', '<span class="blank">?</span>');
  }

  function setControls(enabled) {
    $('#p-input').disabled = !enabled;
    $('#p-check').disabled = !enabled;
    $('#p-mic').disabled = !enabled;
    $$('#p-keypad button').forEach((b) => { b.disabled = !enabled; });
  }

  async function showQuestion() {
    const q = S.qs[S.i];
    S.answered = false;
    S.qToken++;
    S.listenTries = 0;
    const token = S.qToken;

    renderDots();
    $('#p-count').textContent = `Question ${S.i + 1} of ${S.qs.length}`;
    $('#p-question').innerHTML = questionHTML(q.text);
    $('#p-visual').innerHTML = renderVisual(q.visual, false);
    const hb = $('#p-hint'), hbox = $('#p-hintbox');
    hbox.hidden = true;
    hbox.innerHTML = '';
    if (q.hint) { hb.hidden = false; hb.textContent = '💡 ' + q.hint.label; } else hb.hidden = true;
    $('#p-mark').hidden = true;
    $('#p-feedback').hidden = true;
    $('#p-next').hidden = true;
    $('#p-input').value = '';
    heard('');
    setControls(true);
    if (window.matchMedia('(pointer: fine)').matches) $('#p-input').focus();

    timerRun(); // the clock starts as soon as the question appears
    if (settings.autoRead) {
      await sayQuestion();
      if (!S || token !== S.qToken) return;
    }
    if (settings.handsFree && canListen() && !S.micBlocked && !S.answered) startListening();
  }

  async function sayQuestion() {
    if (!S || S.answered) return;
    const token = S.qToken;
    stopListening();
    await speak(S.qs[S.i].speak);
  }

  const PRAISE = {
    swap: 'Great swap — big number first!',
    hide: 'You hid the 10!',
    make10: 'You got to 10 first!',
    pair: 'Instant pair!',
    small: 'Good adding!',
    trade: 'Great loop and trade!',
    column: 'Super column work!',
    jump: 'Great jumping!',
  };
  function fullSentence(q) {
    const n = q.key.match(/\d+/g).map(Number);
    if (q.key.includes('?')) return `${n[0]} plus ${q.answer} makes ${n[1]}`;
    return `${n[0]} plus ${n[1]} is ${q.answer}`;
  }
  function filledText(q) {
    return q.text.replace('?', String(q.answer));
  }

  async function submit(value, how, guesses) {
    if (!S || S.answered) return;
    if (value === null || value === '' || Number.isNaN(Number(value))) return;
    value = Number(value);
    const q = S.qs[S.i];
    S.answered = true;
    timerPause();
    stopListening();
    if (canSpeak) speechSynthesis.cancel();
    const token = S.qToken;

    const correct = value === q.answer;
    S.results.push({ q, given: value, correct, how, guesses });
    $('#p-input').value = String(value);
    setControls(false);

    const mark = $('#p-mark');
    mark.className = 'mark ' + (correct ? 'ok' : 'no');
    mark.textContent = correct ? '✓' : '✗';
    mark.hidden = false;
    $('#p-question').innerHTML = esc(filledText(q));

    const fb = $('#p-feedback');
    fb.className = 'feedback ' + (correct ? 'ok' : 'no');
    const praise = PRAISE[q.rule] || 'Correct!';
    fb.innerHTML = `
      <h4>${correct ? '✓ Correct! ' + esc(praise) : `✗ Not quite — you said ${value}. The answer is ${q.answer}.`}</h4>
      <ul>${q.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    fb.hidden = false;

    // reveal the worked picture
    $('#p-visual').innerHTML = renderVisual(q.visual, true);
    const hbox = $('#p-hintbox');
    if (q.reveal) { hbox.innerHTML = renderVisual(q.reveal, true); hbox.hidden = false; }
    else if (q.hint && !hbox.hidden) hbox.innerHTML = renderVisual(q.hint, true);
    $('#p-hint').hidden = true;
    renderDots();

    const last = S.i === S.qs.length - 1;
    $('#p-next').textContent = last ? 'See my score →' : 'Next →';

    if (settings.speakFb) {
      await speak(correct ? 'Correct! ' + praise : `Not quite. ${fullSentence(q)}.`);
    }
    if (!S || token !== S.qToken) return;
    if (settings.handsFree) {
      await wait(correct ? 700 : 2200);
      if (S && token === S.qToken) next();
    } else {
      $('#p-next').hidden = false;
      $('#p-next').focus();
    }
  }

  function next() {
    if (!S) return;
    S.i++;
    if (S.i >= S.qs.length) finish();
    else showQuestion();
  }

  // ---------------- results ----------------
  function finish() {
    timerPause();
    clearInterval(S.interval);
    S.qToken++;
    const score = S.results.filter((r) => r.correct).length;
    const time = Math.round(elapsedMs() / 100) / 10;
    const key = S.sprint ? '1b-s' + S.sprint.id : S.step.id;
    const label = S.sprint
      ? `Step 1B • Sprint ${S.sprint.id === 'mixed' ? '★' : S.sprint.id}`
      : `${S.step.badge} • ${S.step.title}`;

    const prev = progress.best[key];
    const isPB = !prev || score > prev.score || (score === prev.score && time < prev.time);
    if (isPB) progress.best[key] = { score, time };

    let newlyMastered = false;
    if (!S.sprint && score === S.qs.length) {
      newlyMastered = !progress.mastered[S.step.id];
      progress.mastered[S.step.id] = true;
    }
    if (S.sprint && S.sprint.boss && score === 10 && time < 60) {
      newlyMastered = !progress.mastered['1b'];
      progress.mastered['1b'] = true;
    }
    progress.log.push({ date: new Date().toISOString(), label, score, total: S.qs.length, time,
      gold: !!S.sprint && score === 10 && time < 30 });
    if (progress.log.length > 500) progress.log.shift();
    saveProgress();

    $('#r-banner').className = `banner banner-step c-${S.step.color}`;
    $('#r-title').textContent = score === 10 ? 'Brilliant! 🎉' : 'Well done!';
    $('#r-sub').textContent = label;
    $('#r-score').textContent = `${score}/${S.qs.length}`;
    $('#r-time').textContent = `Time: ${time.toFixed(1)}s`;

    const chips = [];
    if (S.sprint) {
      chips.push([score === 10 && time < 60, 'Goal: 10/10 under 1 min', '']);
      chips.push([score === 10 && time < 30, '⭐ Gold (<30s)', 'gold']);
      chips.push([S.results.every((r) => r.correct), S.sprint.tick || 'Zero fingers!', '']);
    } else {
      chips.push([score === 10, '10/10', '']);
    }
    chips.push([isPB, 'Personal Best!', '']);
    if (S.sprint ? S.sprint.boss : true) chips.push([!!progress.mastered[S.step.id], `${S.step.badge} MASTERED!`, 'gold']);
    $('#r-badges').innerHTML = chips.map(([on, t, c]) => `<span class="chip ${c} ${on ? 'on' : ''}">${on ? '✓ ' : '☐ '}${esc(t)}</span>`).join('');

    $('#r-review').innerHTML = S.results.map((r) => `
      <div class="ri">
        <span class="m ${r.correct ? 'ok' : 'no'}">${r.correct ? '✓' : '✗'}</span>
        <span class="q">${esc(filledText(r.q))}</span>
        <span class="x">${r.correct ? '' : `you said ${r.given} • ` + esc(r.q.lines[r.q.lines.length - 1])}${r.guesses ? `<br><span class="guess">${esc(r.guesses)}</span>` : ''}</span>
      </div>`).join('');

    show('results');
    if (settings.speakFb) {
      speak(`You got ${score} out of ${S.qs.length}${newlyMastered ? `. ${S.step.badge.toLowerCase()} mastered!` : '!'}`);
    }
  }
  $('#r-again').addEventListener('click', () => {
    if (S) startRound({ stepId: S.step.id, sprintId: S.sprintId });
  });

  // ---------------- practice controls ----------------
  const input = $('#p-input');
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 4); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(input.value, 'typed'); }
  });
  $('#p-check').addEventListener('click', () => submit(input.value, 'typed'));
  $('#p-next').addEventListener('click', next);
  $('#p-listen').addEventListener('click', () => sayQuestion());
  $('#p-mic').addEventListener('click', () => {
    if (listening) { stopListening(); heard(''); if (S && !S.answered) timerRun(); return; }
    if (S) S.listenTries = 0;
    startListening();
  });
  $('#p-hint').addEventListener('click', () => {
    const q = S.qs[S.i];
    const box = $('#p-hintbox');
    box.hidden = !box.hidden;
    if (!box.hidden) box.innerHTML = renderVisual(q.hint, false);
  });

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '⌫', 'C'];
  $('#p-keypad').innerHTML = keys.map((k) => `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k === 'C' ? 'Clear' : k}">${k}</button>`).join('');
  $('#p-keypad').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b || input.disabled) return;
    const k = b.dataset.k;
    if (k === '⌫') input.value = input.value.slice(0, -1);
    else if (k === 'C') input.value = '';
    else if (input.value.length < 4) input.value += k;
  });

  document.addEventListener('keydown', (e) => {
    if (current !== 'practice' || !S) return;
    if (e.key === 'Enter' && S.answered && !$('#p-next').hidden && document.activeElement !== $('#p-next')) {
      e.preventDefault();
      next();
    }
  });

  // ---------------- visuals ----------------
  function ctr(cls, label) { return `<span class="ctr ${cls}">${label}</span>`; }

  function renderVisual(v, reveal) {
    if (!v) return '';
    switch (v.type) {
      case 'frame': return renderFrame(v, reveal);
      case 'rows': return renderRows(v, reveal);
      case 'hto': return renderHTO(v, reveal);
      case 'jumps': return renderJumps(v);
      case 'split': return renderSplit(v);
      case 'column': return renderColumn(v, reveal);
      default: return '';
    }
  }

  // Foundation: filled counters + empty dashed spaces to find the partner
  function renderFrame({ filled, total }, reveal) {
    const rows = total / 5;
    const gaps = total - filled;
    let html = '<div class="rows">';
    for (let r = 0; r < rows; r++) {
      let cells = '';
      for (let c = 0; c < 5; c++) {
        const k = r * 5 + c;
        cells += k < filled ? ctr('o', 1) : ctr('e', reveal ? '' : '');
      }
      let lbl = '';
      if (r === 0 && filled >= 5) lbl = '<span class="row-lbl">= 5!</span>';
      if (r === rows - 1) lbl = `<span class="row-lbl">${reveal ? `${gaps} gap${gaps === 1 ? '' : 's'}!` : '? gaps'}</span>`;
      if (r === 0 && rows === 1) lbl = `<span class="row-lbl">${reveal ? `${gaps} gap${gaps === 1 ? '' : 's'}!` : '? gaps'}</span>`;
      html += `<div class="row">${cells}${lbl}</div>`;
    }
    return html + '</div>';
  }

  // Rows of 5: first number orange, second blue; fill Row 1 & 2 before spilling to Row 3
  function renderRows({ parts, rows }, reveal) {
    const [a, b] = parts;
    const sum = a + b;
    const nRows = rows || (sum <= 10 ? 2 : 4);
    const rowSizes = nRows === 4 ? [5, 5, 5, 3] : Array(nRows).fill(5);
    const lastRow = Math.floor((sum - 1) / 5);
    let k = 0;
    let html = '<div class="rows">';
    rowSizes.forEach((size, r) => {
      let cells = '';
      for (let c = 0; c < size; c++, k++) {
        cells += k < a ? ctr('o', 1) : k < sum ? ctr('b', 1) : ctr('e', '');
      }
      const filledHere = Math.min(Math.max(sum - r * 5, 0), size);
      let lbl = '';
      if (reveal && r === lastRow && sum !== 5 && sum !== 10) lbl = `<span class="row-lbl">= ${sum}</span>`;
      else if (r === 0 && filledHere === 5) lbl = '<span class="row-lbl">= 5</span>';
      else if (r === 1 && filledHere === 5) lbl = '<span class="row-lbl">= 10!</span>';
      else if (r >= 2) lbl = `<span class="row-lbl plain">Row ${r + 1} (${r === 2 ? 15 : 18})</span>`;
      html += `<div class="row">${cells}${lbl}</div>`;
    });
    return html + '</div>';
  }

  // H | T | ★O columns with 10s and 1s counters; reveal shows the purple loop & trade
  function renderHTO({ a, b }, reveal) {
    const ta = Math.floor(a / 10), tb = Math.floor(b / 10), oa = a % 10, ob = b % 10;
    const ones = oa + ob, c1 = ones >= 10 ? 1 : 0;
    const tens = ta + tb + c1, c2 = tens >= 10 ? 1 : 0;

    const onesCtrs = [];
    for (let i = 0; i < oa; i++) onesCtrs.push(['o', 1]);
    for (let i = 0; i < ob; i++) onesCtrs.push(['b', 1]);
    const tensCtrs = [];
    for (let i = 0; i < ta; i++) tensCtrs.push(['g t', 10]);
    for (let i = 0; i < tb; i++) tensCtrs.push(['b t', 10]);

    let onesHTML, tensHTML, hHTML = '';
    if (reveal) {
      onesHTML = onesCtrs.map(([c, l], i) => ctr(c + (c1 && i < 10 ? ' looped' : ''), l)).join('');
      if (c1) tensCtrs.push(['t dashed', 10]);
      tensHTML = tensCtrs.map(([c, l], i) => ctr(c + (c2 && i < 10 ? ' looped' : ''), l)).join('');
      if (c2) hHTML = ctr('h dashed', 100);
    } else {
      onesHTML = onesCtrs.map(([c, l]) => ctr(c, l)).join('');
      tensHTML = tensCtrs.map(([c, l]) => ctr(c, l)).join('');
    }
    const sum = a + b;
    const dH = reveal && sum >= 100 ? Math.floor(sum / 100) : '';
    const dT = reveal ? Math.floor(sum / 10) % 10 : '';
    const dO = reveal ? sum % 10 : '';
    return `
      <div class="hto">
        <div class="hd">H</div><div class="hd">T</div><div class="hd">★ O</div>
        <div class="col">${hHTML}<div class="digit">${dH}</div></div>
        <div class="col"><div class="grid5">${tensHTML}</div><div class="digit">${dT}</div></div>
        <div class="col"><div class="grid5">${onesHTML}</div><div class="digit">${dO}</div></div>
      </div>`;
  }

  function renderJumps({ chain }) {
    return '<div class="jumps">' + chain.map((c, i) =>
      (i === 0 ? '' : `<span class="op">${esc(c.op)} →</span>`) + `<span class="val">${c.value}</span>`).join('') + '</div>';
  }
  function renderSplit({ big, small, t, o }) {
    return `<div class="split">Keep <b>${big}</b> whole, ${o ? `split ${small} → ${t} + ${o}` : `${small} is just tens`}.<br>Jump the tens first: ${big} + ${t} = ?</div>`;
  }

  // Written column addition with carries underneath
  function renderColumn({ a, b }, reveal) {
    const d = (n) => [Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
    const A = d(a), B = d(b), sum = a + b, Sd = d(sum);
    const c1 = A[2] + B[2] >= 10 ? 1 : 0;
    const c2 = A[1] + B[1] + c1 >= 10 ? 1 : 0;
    const cell = (x, cls = '') => `<div class="${cls}">${x}</div>`;
    let h = '<div class="colsum">';
    h += cell('') + cell('H', 'h') + cell('T', 'h') + cell('★O', 'h');
    h += cell('') + A.map((x) => cell(x)).join('');
    h += cell('+') + B.map((x) => cell(x)).join('');
    h += '<div></div><div class="rule"></div>';
    h += cell('') + Sd.map((x) => (reveal ? cell(x, 'ans') : cell('<div class="box"></div>'))).join('');
    h += '<div></div><div class="rule"></div>';
    h += cell('') + [c2, c1, 0].map((c) => cell(reveal && c ? '1' : '', 'carry used')).join('');
    return h + '</div>';
  }

  // ---------------- log ----------------
  function renderLog() {
    const body = $('#log-body');
    if (!progress.log.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">No sessions yet — finish a practice round or sprint and it will appear here.</td></tr>';
      return;
    }
    const rows = progress.log.map((r, i) => ({ r, i })).reverse();
    body.innerHTML = rows.map(({ r, i }) => {
      const dt = new Date(r.date);
      const stars = r.score === r.total ? (r.gold ? '⭐⭐' : '⭐') : '';
      return `<tr><td>${i + 1}</td><td>${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
        <td>${esc(r.label)}</td><td>${r.score} / ${r.total}</td><td>${r.time.toFixed(1)} s</td><td>${stars}</td></tr>`;
    }).join('');
  }
  $('#log-clear').addEventListener('click', () => {
    if (confirm('Clear the whole practice log? (Mastered ticks are kept.)')) {
      progress.log = [];
      saveProgress();
      renderLog();
    }
  });

  // ---------------- settings ----------------
  function renderVoiceSelect() {
    const sel = $('#s-voice');
    const en = voices.filter((v) => /^en/i.test(v.lang));
    const list = en.length ? en : voices;
    sel.innerHTML = '<option value="">Automatic (British English if available)</option>' +
      list.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === settings.voice ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
  }
  function renderSettings() {
    $('#s-autoread').checked = settings.autoRead;
    $('#s-handsfree').checked = settings.handsFree;
    $('#s-speakfb').checked = settings.speakFb;
    $('#s-rate').value = settings.rate;
    $('#s-rate-val').textContent = settings.rate.toFixed(2) + '×';
    renderVoiceSelect();
    const msgs = [];
    msgs.push(canSpeak ? '✓ This browser can read questions aloud.' : '✗ This browser cannot read aloud.');
    if (!window.isSecureContext) msgs.push('⚠ Voice answers need the page opened over https (e.g. GitHub Pages) or http://localhost.');
    else if (!canListen()) msgs.push('✗ Voice answers are not supported in this browser. You can still type answers.');
    else msgs.push('✓ Voice answers are supported. The first time, your browser will ask to use the microphone.');
    $('#s-support').innerHTML = msgs.map(esc).join('<br>');
    $('#s-status').textContent = '';
  }
  $('#s-autoread').addEventListener('change', (e) => { settings.autoRead = e.target.checked; saveSettings(); });
  $('#s-handsfree').addEventListener('change', (e) => {
    settings.handsFree = e.target.checked;
    if (settings.handsFree) settings.autoRead = true;
    $('#s-autoread').checked = settings.autoRead;
    saveSettings();
  });
  $('#s-speakfb').addEventListener('change', (e) => { settings.speakFb = e.target.checked; saveSettings(); });
  $('#s-voice').addEventListener('change', (e) => { settings.voice = e.target.value; saveSettings(); });
  $('#s-rate').addEventListener('input', (e) => {
    settings.rate = Number(e.target.value);
    $('#s-rate-val').textContent = settings.rate.toFixed(2) + '×';
    saveSettings();
  });
  $('#s-test-voice').addEventListener('click', () => speak('What is 8 plus 5?'));
  let micTest = null;
  $('#s-test-mic').addEventListener('click', async () => {
    const st = $('#s-status');
    if (micTest) return;
    if (Ear.usable()) {
      micTest = true;
      try {
        if (!Ear.ready()) { st.textContent = 'Getting the voice helper ready… The first time can take a minute.'; await Ear.load(); }
        await new Promise((resolve) => {
          const say = (text) => { st.textContent = text; resolve(); };
          Ear.listen({
            start: () => { st.textContent = '🎙️ Microphone on — say a number…'; },
            hearing: (text) => { st.textContent = `Hearing: “${text}”…`; },
            number: (value, text) => say(`✓ Number: ${value}. Heard: “${text}”`),
            nothing: () => say('✗ No number heard. Try again, a little louder or closer.'),
            error: (e) => say('✗ ' + micError(e)),
          }, 10000);
        });
        micTest = null;
        return;
      } catch (e) { micTest = null; } // Vosk could not load: test the browser's own service below
    }
    if (!SR) { st.textContent = 'Voice answers are not supported in this browser.'; return; }
    const r = new SR();
    r.lang = 'en-GB';
    r.maxAlternatives = 5;
    r.interimResults = true;
    let final = false, audio = false, interim = '';
    st.textContent = '🎙️ Listening… say “number thirteen”.';
    r.onaudiostart = () => { audio = true; st.textContent = '🎙️ Microphone on — say a number…'; };
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      if (!res.isFinal) { interim = res[0].transcript; st.textContent = `Hearing: “${interim.trim()}”…`; return; }
      final = true;
      const alts = Array.from(res).map((x) => x.transcript);
      const p = L.parseAlternatives(alts);
      st.textContent = (p.value === null ? '✗ No number found. ' : `✓ Number: ${p.value}. `) + guessesText(alts);
    };
    r.onerror = (e) => { final = true; st.textContent = 'Microphone error: ' + e.error; };
    r.onend = () => {
      if (final) return;
      const n = L.parseAlternatives([interim]).value;
      if (n !== null) st.textContent = `✓ Heard “${interim.trim()}” → ${n}`;
      else if (!audio) st.textContent = '✗ The microphone did not start — check Chrome’s permission and your system input device.';
      else st.textContent = '✗ Chrome stopped without hearing a number. Try again, a little louder or closer.';
    };
    try { r.start(); } catch (err) { st.textContent = 'Could not start the microphone.'; }
  });

  // ---------------- go ----------------
  show('home');
})();
