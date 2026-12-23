/* Addition Mastery — pure logic: question generators, explanations, spoken-number parsing.
   No DOM access here, so it can be tested with Node. */
(function (root) {
  'use strict';

  // ---------- helpers ----------
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // ---------- spoken number parsing ----------
  const UNITS = {
    zero: 0, oh: 0, nought: 0, nil: 0, none: 0,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  };
  const TENS = {
    twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  // Only used when the whole answer is one short word (e.g. a child just says "for").
  const HOMOPHONES = {
    won: 1, to: 2, too: 2, tu: 2, for: 4, fore: 4, ate: 8, tree: 3, free: 3,
    sex: 6, nein: 9, tin: 10, tan: 10,
  };

  // What speech services often write for a short number. Only tried when no guess has a real number in it.
  const NEAR = {
    wan: 1, wun: 1, juan: 1, chew: 2, thee: 3, phwoar: 4, fife: 5, hive: 5,
    sick: 6, sicks: 6, seeks: 6, heaven: 7, severn: 7, sven: 7, ape: 8, hate: 8, ait: 8,
    line: 9, mine: 9, den: 10, tent: 10, hen: 10, hero: 0, xero: 0, leaven: 11, twelfth: 12,
  };
  const FILLERS = new Set(['number', 'it', 'is', 's', 'its', 'the', 'answer', 'equals', 'makes', 'that',
    'i', 'think', 'say', 'um', 'uh', 'er', 'erm']);

  function normalise(text) {
    return String(text)
      .toLowerCase()
      .replace(/(\d),(\d{3})/g, '$1$2') // 1,000 -> 1000
      .replace(/-/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Returns the LAST number said in the text ("8 plus 5 is 13" -> 13), or null. */
  function parseSpokenNumber(text) {
    const norm = normalise(text);
    if (!norm) return null;
    const tokens = norm.split(' ');

    if (tokens.length <= 2) {
      const last = tokens[tokens.length - 1];
      if (tokens.length === 1 && last in HOMOPHONES) return HOMOPHONES[last];
    }

    const groups = [];
    let cur = null; // {total, current, started}
    const flush = () => {
      if (cur && cur.started) groups.push(cur.total + cur.current);
      cur = null;
    };
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^\d+$/.test(t)) {
        flush();
        groups.push(parseInt(t, 10));
        continue;
      }
      if (t in UNITS || t in TENS) {
        if (!cur) cur = { total: 0, current: 0, started: false };
        const v = t in UNITS ? UNITS[t] : TENS[t];
        // "twenty three": tens then unit add up; "three four" -> treat as a new number
        if (cur.started && cur.current % 10 !== 0 && v < 10) {
          flush();
          cur = { total: 0, current: 0, started: false };
        }
        cur.current += v;
        cur.started = true;
        continue;
      }
      if (t === 'hundred') {
        if (!cur) cur = { total: 0, current: 0, started: false };
        cur.current = (cur.current || 1) * 100;
        cur.started = true;
        continue;
      }
      if (t === 'thousand') {
        if (!cur) cur = { total: 0, current: 0, started: false };
        cur.total += (cur.current || 1) * 1000;
        cur.current = 0;
        cur.started = true;
        continue;
      }
      if (t === 'a' && (tokens[i + 1] === 'hundred' || tokens[i + 1] === 'thousand')) continue;
      if (t === 'and' && cur && cur.started) continue; // "one hundred and twenty"
      flush();
    }
    flush();
    return groups.length ? groups[groups.length - 1] : null;
  }

  /** "it's for" -> 4, "to to" -> 2, "sick" -> 6. Null unless every word left means the same number. */
  function parseNearNumber(text) {
    const words = normalise(text).split(' ').filter((t) => t && !FILLERS.has(t));
    const values = new Set(words.map((t) => (t in HOMOPHONES ? HOMOPHONES[t] : t in NEAR ? NEAR[t] : null)));
    return values.size === 1 ? [...values][0] : null;
  }

  /** Picks the first alternative with a real number; if there is none, the first that sounds like one. */
  function parseAlternatives(alts) {
    for (const parse of [parseSpokenNumber, parseNearNumber]) {
      for (const a of alts) {
        const n = parse(a);
        if (n !== null) return { value: n, heard: a };
      }
    }
    return { value: null, heard: alts[0] || '' };
  }

  // ---------- explanations ----------

  /** Mental rules 0–18: returns {lines, rule}. */
  function explain018(a, b) {
    const big = Math.max(a, b), small = Math.min(a, b), sum = a + b;
    const lines = [];
    let rule = 'pair';
    if (a < b) {
      lines.push(`Big number first: ${a} + ${b} → ${big} + ${small}`);
      rule = 'swap';
    }
    if (big >= 10) {
      const ones = big - 10;
      if (ones === 0) lines.push(`10 + ${small} = ${sum}`);
      else lines.push(`Hide the 10: ${ones} + ${small} = ${ones + small}, bring the 10 back → ${sum}`);
      if (rule !== 'swap') rule = 'hide';
    } else if (sum > 10) {
      const need = 10 - big;
      lines.push(`Get to 10 first: ${big} + ${need} = 10, plus ${small - need} left = ${sum}`);
      if (rule !== 'swap') rule = 'make10';
    } else if (sum === 10) {
      lines.push(`${big} + ${small} is a pair to 10!`);
    } else if (small === 0) {
      lines.push(`Adding 0 changes nothing: ${big} + 0 = ${sum}`);
      if (rule !== 'swap') rule = 'small';
    } else if (sum === 5) {
      lines.push(`${big} + ${small} is a pair to 5!`);
    } else if (big === 5) {
      lines.push(`Full Row 1 is 5, plus ${small} more = ${sum}`);
      if (rule !== 'swap') rule = 'small';
    } else {
      const steps = Array.from({ length: small }, (_, i) => big + i + 1).join(', ');
      lines.push(`Start at ${big}, count on ${small}: ${steps} → ${big} + ${small} = ${sum}`);
      if (rule !== 'swap') rule = 'small';
    }
    return { lines, rule };
  }

  function explain2A(a, b) {
    const oa = a % 10, ob = b % 10, ta = Math.floor(a / 10) % 10, tb = Math.floor(b / 10) % 10;
    const ha = Math.floor(a / 100), hb = Math.floor(b / 100);
    const ones = oa + ob, c1 = ones >= 10 ? 1 : 0;
    const tens = ta + tb + c1, c2 = tens >= 10 ? 1 : 0;
    const lines = [];
    lines.push(`★ Ones: ${oa} + ${ob} = ${ones}` +
      (c1 ? ` → 10 or more! Loop 10, trade for 1 ten (${ones - 10} one${ones - 10 === 1 ? '' : 's'} left)` : ` → 9 or less, write ${ones}`));
    lines.push(`Tens: ${ta} + ${tb}${c1 ? ' + 1 traded' : ''} = ${tens}` +
      (c2 ? ` → loop 10 tens, trade for 1 hundred (${tens - 10} ten${tens - 10 === 1 ? '' : 's'} left)` : ` → write ${tens}`));
    const h = ha + hb + c2;
    if (h) lines.push(`Hundreds: ${h}`);
    lines.push(`= ${a + b}`);
    return { lines, rule: c1 && c2 ? 'double' : c1 ? 'trade' : 'notrade', c1, c2 };
  }

  function jumps2B(a, b) {
    const big = Math.max(a, b), small = Math.min(a, b), sum = a + b;
    const t = Math.floor(small / 10) * 10, o = small % 10;
    const s1 = big + t;
    const chain = [{ value: big }];
    const lines = [];
    lines.push(`${a < b ? 'Swap & lock' : 'Lock'}: keep ${big} whole, ` +
      (o ? `split ${small} → ${t} + ${o}` : `${small} is just tens`));
    lines.push(`Jump the tens: ${big} + ${t} = ${s1}`);
    chain.push({ op: `+${t}`, value: s1 });
    if (o > 0) {
      const need = (10 - (s1 % 10)) % 10;
      if (need > 0 && o > need) {
        lines.push(`Bridge to the next 10: ${s1} + ${need} = ${s1 + need}, then + ${o - need} = ${sum}`);
        chain.push({ op: `+${need}`, value: s1 + need });
        chain.push({ op: `+${o - need}`, value: sum });
      } else {
        lines.push(`Add the ones: ${s1} + ${o} = ${sum}`);
        chain.push({ op: `+${o}`, value: sum });
      }
    }
    return { lines, chain, rule: 'jump', big, small, t, o };
  }

  function explain3(a, b) {
    const d = (n, p) => Math.floor(n / p) % 10;
    const ones = d(a, 1) + d(b, 1), c1 = ones >= 10 ? 1 : 0;
    const tens = d(a, 10) + d(b, 10) + c1, c2 = tens >= 10 ? 1 : 0;
    const hund = d(a, 100) + d(b, 100) + c2;
    const lines = [
      `★ Ones: ${d(a, 1)} + ${d(b, 1)} = ${ones}` + (c1 ? ` (write ${ones % 10}, carry 1)` : ` (write ${ones})`),
      `Tens: ${d(a, 10)} + ${d(b, 10)}${c1 ? ' + 1' : ''} = ${tens}` +
        (c2 ? ` (write ${tens % 10}, carry 1)` : ` (write ${tens})`) +
        (tens % 10 === 0 ? ' — never leave the 0 blank!' : ''),
      `Hundreds: ${d(a, 100)} + ${d(b, 100)}${c2 ? ' + 1' : ''} = ${hund} → ${a + b}!`,
    ];
    return { lines, c1, c2, rule: 'column' };
  }

  // ---------- question builders ----------

  function q018(a, b, visual) {
    const ex = explain018(a, b);
    const parts = [Math.max(a, b), Math.min(a, b)]; // draw the big number first, as the method says
    return {
      key: `${a}+${b}`,
      text: `${a} + ${b} = ?`,
      speak: `What is ${a} plus ${b}?`,
      answer: a + b,
      visual: visual ? { type: 'rows', parts } : null,
      hint: visual ? null : { type: 'rows', parts, label: 'Picture it — show the rows' },
      lines: ex.lines,
      rule: ex.rule,
    };
  }

  function qPair(a, target) {
    return {
      key: `${a}+?=${target}`,
      text: `${a} + ? = ${target}`,
      speak: `${a} plus what makes ${target}?`,
      answer: target - a,
      visual: { type: 'frame', filled: a, total: target },
      lines: [`${a} leaves ${target - a} empty space${target - a === 1 ? '' : 's'} → ${a} + ${target - a} = ${target}`],
      rule: 'pair',
    };
  }

  function genFoundation() {
    const r = Math.random();
    if (r < 0.55) return qPair(rand(1, 9), 10);
    if (r < 0.8) return qPair(rand(1, 4), 5);
    let q;
    if (r < 0.9) { // "5 and a bit": full Row 1 plus a few on Row 2
      const n = rand(1, 5);
      q = q018(5, n, false);
      q.visual = { type: 'rows', parts: [5, n], rows: 2 };
    } else { // small swap like 2 + 6 → 6 + 2
      const a = rand(1, 3), b = rand(a + 1, 10 - a);
      q = q018(a, b, false);
      q.visual = { type: 'rows', parts: [b, a], rows: 2 };
    }
    q.hint = null;
    return q;
  }

  function gen1A() {
    let a, b;
    do {
      a = rand(2, 9); b = rand(2, 9);
    } while (a + b < 6 || (a + b <= 10 && Math.random() < 0.7));
    return q018(a, b, true);
  }

  function gen1B() {
    const r = Math.random();
    let a, b;
    if (r < 0.2) { // Rule 1 swaps
      b = rand(5, 16); a = rand(1, Math.min(4, 18 - b));
    } else if (r < 0.5) { // Rule 2 hide the 10
      a = rand(11, 17); b = rand(1, 18 - a);
      if (Math.random() < 0.3) [a, b] = [b, a];
    } else if (r < 0.9) { // Rule 3 get to 10
      do { a = rand(5, 9); b = rand(3, 9); } while (a + b <= 10);
      if (Math.random() < 0.3) [a, b] = [b, a];
    } else { // pairs to 10 as sums
      a = rand(1, 9); b = 10 - a;
    }
    return q018(a, b, false);
  }

  function gen2A() {
    let a, b;
    const wantTrade = Math.random() < 0.85;
    do {
      a = rand(15, 99); b = rand(11, 99);
      if (b > a) [a, b] = [b, a];
    } while (a + b > 200 || (wantTrade && (a % 10) + (b % 10) < 10));
    const ex = explain2A(a, b);
    return {
      key: `${a}+${b}`,
      text: `${a} + ${b} = ?`,
      speak: `What is ${a} plus ${b}?`,
      answer: a + b,
      visual: { type: 'hto', a, b },
      lines: ex.lines,
      rule: ex.rule === 'notrade' ? 'column' : 'trade',
    };
  }

  function gen2B() {
    let a, b;
    do {
      a = rand(12, 99); b = rand(12, 99);
    } while (a + b > 200 || (a % 10) + (b % 10) < 10 && Math.random() < 0.7);
    const j = jumps2B(a, b);
    return {
      key: `${a}+${b}`,
      text: `${a} + ${b} = ?`,
      speak: `What is ${a} plus ${b}?`,
      answer: a + b,
      visual: null,
      hint: { type: 'split', big: j.big, small: j.small, t: j.t, o: j.o, label: 'Show me how to start' },
      reveal: { type: 'jumps', chain: j.chain },
      lines: j.lines,
      rule: 'jump',
    };
  }

  function gen3() {
    const r = Math.random();
    let a, b;
    for (;;) {
      if (r < 0.25) { // zero placeholder in tens: ones carry, tens digits make 9
        const oa = rand(2, 9), ob = rand(10 - oa, 9);
        const ta = rand(0, 9), tb = 9 - ta;
        const ha = rand(1, 7), hb = rand(1, 8 - ha);
        a = ha * 100 + ta * 10 + oa; b = hb * 100 + tb * 10 + ob;
      } else {
        a = rand(100, 899); b = rand(100, 899);
      }
      const ex = explain3(a, b);
      if (a + b <= 999 && (ex.c1 || ex.c2) && a >= 100 && b >= 100) break;
    }
    const ex = explain3(a, b);
    return {
      key: `${a}+${b}`,
      text: `${a} + ${b} = ?`,
      speak: `What is ${a} plus ${b}?`,
      answer: a + b,
      visual: { type: 'column', a, b },
      lines: ex.lines,
      rule: 'column',
    };
  }

  // ---------- Beat the Clock sprints (Step 1B) ----------
  const SPRINTS = [
    { id: 1, title: 'Pairs to 5 & Pairs to 10', sub: 'Find the missing partner!', color: 'blue', tick: 'Zero fingers!',
      items: [[3, 5], [8, 10], [1, 5], [6, 10], [4, 5], [9, 10], [2, 5], [7, 10], [5, 5], [5, 10]], kind: 'pair' },
    { id: 2, title: 'Rule 1 — Always Put the Big Number First', color: 'green', tick: 'Big number first!',
      items: [[2, 7], [3, 6], [2, 8], [1, 9], [3, 7], [2, 15], [3, 14], [2, 16], [4, 13], [3, 15]] },
    { id: 3, title: 'Rule 2 — Hide the 10, Add the Ones First (11–18)', color: 'orange', tick: 'Hid the 10!',
      items: [[12, 4], [15, 3], [11, 6], [14, 4], [13, 5], [16, 2], [12, 6], [11, 7], [14, 3], [13, 4]] },
    { id: 4, title: 'Rule 3 — Get to 10 First! (Crossing 10 up to 18)', color: 'purple', tick: 'Got to 10 first!',
      items: [[9, 4], [9, 6], [8, 5], [8, 4], [7, 5], [9, 7], [8, 6], [7, 6], [8, 7], [9, 9]] },
    { id: 5, title: 'Final Boss — Mixed 3-Rule Challenge', sub: 'Ready for Step 2!', color: 'red', tick: 'Zero fingers!', boss: true,
      items: [[2, 8], [14, 3], [9, 5], [3, 15], [8, 4], [12, 6], [7, 5], [2, 16], [8, 7], [9, 8]] },
  ];

  function sprintQuestions(id, shuffled) {
    if (id === 'mixed') {
      const qs = [], seen = new Set();
      while (qs.length < 10) {
        const q = gen1B();
        if (!seen.has(q.key)) { seen.add(q.key); qs.push(q); }
      }
      return qs;
    }
    const s = SPRINTS.find((x) => x.id === id);
    const items = shuffled ? shuffle(s.items) : s.items;
    return items.map(([a, b]) => (s.kind === 'pair' ? Object.assign(qPair(a, b), { visual: null }) : q018(a, b, false)));
  }

  // ---------- steps ----------
  const STEPS = [
    {
      id: 'foundation', badge: 'FOUNDATION', color: 'orange', page: 1,
      title: 'Number Bonds 1–10', sub: 'Row 1 = 5 & Row 2 = 10',
      desc: 'Spot “5 and a bit” on Row 1, then look at the empty dashed spaces on Row 2 to name the partner to 10 in under 3 seconds!',
      aim: 'Know every pair that makes 5 (4+1, 3+2) and every pair that makes 10 (9+1, 8+2, 7+3, 6+4, 5+5) instantly — without counting on fingers.',
      words: 'Full Row 1 is 5! Look at the empty spaces on Row 2 — how many more do we need to make 10?',
      example: '7 + 3 = 10', gen: genFoundation,
    },
    {
      id: '1a', badge: 'STEP 1A', color: 'blue', page: 2,
      title: 'Organised Counting & Adding 0–18', sub: 'Drawn',
      desc: 'Counters in neat rows of 5. Fill Row 1 (5) and Row 2 (10) completely before spilling leftovers onto Row 3.',
      aim: 'Build 10 first using neat rows of 5. Two full rows equal 10, plus the leftovers on Row 3 — the picture you will later see in your head.',
      words: 'Stop at 5 and start a new row! Fill the top 10 completely first, then count how many spilled onto Row 3.',
      example: '8 + 5 = 13', gen: gen1A,
    },
    {
      id: '1b', badge: 'STEP 1B', color: 'blue', page: 3,
      title: 'Fast Mental Addition 0–18', sub: 'Picture It!',
      desc: 'Picture the rows in your head! 3-Second Check: 1. Big number first → 2. Hide the 10 (11–18) → 3. Get to 10 first.',
      aim: 'Picture the 5-in-a-row grid in your head. Fast facts from 0 to 18 are the engine behind all bigger maths.',
      words: 'Close your eyes for 1 second and picture the rows! 1. Big number first! 2. Hide the 10! 3. Get to 10 first!',
      example: '13 + 5 → 18', gen: gen1B, sprints: true,
    },
    {
      id: '2a', badge: 'STEP 2A', color: 'indigo', page: 4,
      title: 'Addition up to 200 with Counters', sub: 'Loop & Trade!',
      desc: 'Draw 10s & 1s in rows of 5 inside H | T | ★O columns, then loop and trade every group of 10!',
      aim: 'See what really happens when a column overflows past 9: loop 10 ones to trade for 1 ten, and 10 tens to trade for 1 hundred.',
      words: 'Start in starred Ones on the right! Is it 10 or more? Loop two full rows of 5 in purple, cross them out, and trade up!',
      example: '68 + 55 = 123', gen: gen2A, micro: true,
    },
    {
      id: '2b', badge: 'STEP 2B', color: 'indigo', page: 5,
      title: 'Mental Addition up to 200', sub: 'Jump & Bridge',
      desc: 'Keep the big number whole, jump the tens smoothly past 100, then bridge to the next 10 and add the leftover ones!',
      aim: 'A reliable two-jump mental method that crosses 100 smoothly without overloading your memory.',
      words: 'Keep the big number whole! Jump the tens first, then get to the next 10 and add what’s left!',
      example: '68 + 50 = 118 → 120 → 123', gen: gen2B,
    },
    {
      id: '3', badge: 'STEP 3', color: 'teal', page: 6,
      title: 'Full 3-Digit Column Addition', sub: 'Ready for Year 5!',
      desc: 'Line up H | T | O digits right-to-left. Use your 0–18 bonds, carry 1s neatly underneath, and always write 0 placeholders!',
      aim: 'The formal written method used throughout Year 5 and Year 6, with written digits in H | T | O columns.',
      words: 'Start in starred Ones on the right, write your carried 1 clearly underneath, cross it off once added, and never forget your 0 placeholder!',
      example: '315 + 489 = 804', gen: gen3,
    },
  ];

  function makeRound(step, n = 10) {
    const qs = [], seen = new Set();
    let guard = 0;
    while (qs.length < n && guard++ < 500) {
      const q = step.gen();
      if (!seen.has(q.key)) { seen.add(q.key); qs.push(q); }
    }
    return qs;
  }

  const api = {
    parseSpokenNumber, parseAlternatives, explain018, explain2A, jumps2B, explain3,
    genFoundation, gen1A, gen1B, gen2A, gen2B, gen3, SPRINTS, sprintQuestions, STEPS, makeRound, shuffle, pick,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AM = api;
})(typeof window !== 'undefined' ? window : globalThis);
