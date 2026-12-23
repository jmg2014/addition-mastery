/* Addition Mastery — listens for spoken numbers with Vosk, on this device.
   Nothing is downloaded until load() is called (about 47 MB the first time). */
(function (root) {
  'use strict';
  const FILES = 'vendor/vosk/';
  const MODEL = FILES + 'model-small-en-us-0.15.tar.gz';
  const LOAD_LIMIT = 180000;
  // The only words Vosk listens for; anything else becomes [unk].
  const WORDS = ['zero', 'nought', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
    'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
    'hundred', 'thousand', 'and', 'a', 'number', '[unk]'];

  const AC = root.AudioContext || root.webkitAudioContext;
  const url = (path) => new URL(path, document.baseURI).href;
  let model = null;
  let loading = null;
  let failed = false;

  function addScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('could not load ' + src));
      document.head.appendChild(s);
    });
  }

  function load() {
    if (!loading) {
      const work = (async () => {
        if (!root.Vosk) await addScript(url(FILES + 'vosk.js'));
        return root.Vosk.createModel(url(MODEL));
      })();
      const limit = new Promise((_, reject) => { setTimeout(() => reject(new Error('took too long')), LOAD_LIMIT); });
      loading = Promise.race([work, limit]).then((m) => { model = m; }, (e) => { failed = true; throw e; });
      loading.catch(() => {}); // callers handle it; this stops a warning when loading in the background
    }
    return loading;
  }

  /** Listens until a number is heard. on: {start, hearing(text), number(value, text), nothing(lastText), error(e)}.
      Exactly one of number, nothing or error is called, unless abort() comes first. Call load() before this. */
  function listen(on, limitMs) {
    let over = false;
    let stream, ctx, node, src, rec, timer;
    let last = '';
    const clean = (t) => t.replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
    function close() {
      over = true;
      clearTimeout(timer);
      if (node) { node.onaudioprocess = null; node.disconnect(); }
      if (src) src.disconnect();
      if (rec) rec.remove();
      if (ctx) ctx.close();
      if (stream) stream.getTracks().forEach((t) => t.stop());
    }
    const end = (name, ...args) => { if (!over) { close(); on[name](...args); } };

    (async () => {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
      if (over) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      ctx = new AC();
      await ctx.resume();
      if (over) return;
      rec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(WORDS));
      rec.on('partialresult', (m) => {
        const t = clean(m.result.partial || '');
        if (t && !over) { last = t; on.hearing(t); }
      });
      rec.on('result', (m) => {
        const t = clean(m.result.text || '');
        if (!t || over) return;
        last = t;
        const n = root.AM.parseSpokenNumber(t);
        if (n !== null) end('number', n, t);
      });
      rec.on('error', (m) => end('error', new Error(m.error)));
      node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => rec.acceptWaveform(e.inputBuffer);
      src = ctx.createMediaStreamSource(stream);
      src.connect(node);
      node.connect(ctx.destination); // silent, but Chrome only runs the node when it is connected
      timer = setTimeout(() => {
        const n = root.AM.parseSpokenNumber(last);
        if (n !== null) end('number', n, last); else end('nothing', last);
      }, limitMs);
      on.start();
    })().catch((e) => end('error', e));

    return { abort: () => { if (!over) close(); } };
  }

  root.Ear = {
    load,
    listen,
    usable: () => !failed && !!(AC && root.WebAssembly && root.Worker && navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    ready: () => !!model,
  };
})(window);
