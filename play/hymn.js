// hymn.js — sight reading in the style of the songbook.
//
// Nothing from the book itself is in here: no melodies, no harmonisations, no words. What
// is here are counts, taken from the chord symbols across the book — how often each key
// and metre came up, how often each chord followed each other chord, how often each chord
// was coloured with a seventh or a suspension or put in inversion. The generator below
// writes new music with the same habits.
//
// It also writes it the way the book is laid out, which is not the way the other
// generated exercises are. In the book the hands do not move together: the right hand
// often carries the melody over an inner voice that holds while the tune moves, or block
// chords over a left hand that syncopates, arpeggiates or sits on a pedal. So this builds
// a page per staff, the same structure an imported piece has, and works out what you
// play from that.

// Counts from the songbook's chord symbols: 3,070 chords across 101 songs whose key and
// metre could be read. Keys are in fifths (+ sharps, - flats); degrees are in the major key.
const HYMN_STATS = {
  keys: { "-5": 4, "-4": 3, "-3": 24, "-2": 13, "-1": 19, "0": 22, "1": 4, "2": 10, "3": 2 },
  meters: { "4/4": 68, "3/4": 15, "6/8": 11 },
  trans: {
    I:   { II: 130, III: 29, IV: 150, V: 169, VI: 61, VII: 6 },
    II:  { I: 55, III: 50, IV: 56, V: 158, VI: 38, VII: 11 },
    III: { I: 21, II: 18, IV: 23, V: 23, VI: 78, VII: 9 },
    IV:  { I: 117, II: 33, III: 18, V: 138, VI: 29, VII: 3 },
    V:   { I: 318, II: 53, III: 24, IV: 69, VI: 69, VII: 1 },
    VI:  { I: 28, II: 125, III: 30, IV: 37, V: 45, VII: 18 },
    VII: { I: 9, II: 3, III: 23, IV: 1, V: 2, VI: 9 }
  },
  quality: {
    I:   { maj: 636, add: 32, maj7: 40, sus4: 23, "7": 15, m: 7 },
    II:  { m: 179, maj: 55, sus4: 8, "7": 70, "7sus4": 8, m7: 139, add: 3 },
    III: { m: 76, maj: 51, "7": 44, m7: 36, sus4: 3, "7sus4": 5 },
    IV:  { maj: 281, add: 39, maj7: 32, m: 31 },
    V:   { sus4: 31, maj: 277, add: 15, "7": 298, "7sus4": 36, m: 24 },
    VI:  { m: 174, m7: 82, maj: 48, "7": 55, sus4: 14, "7sus4": 4 },
    VII: { "7": 25, maj: 23, m: 11, m7: 12 }
  },
  inversion: {
    I:   { root: 428, "1st": 187, "2nd": 98, "3rd": 23, pedal: 18 },
    II:  { root: 305, "1st": 78, "2nd": 20, "3rd": 26, pedal: 34 },
    III: { root: 138, "1st": 40, "2nd": 20, "3rd": 7, pedal: 10 },
    IV:  { root: 220, "1st": 53, "2nd": 37, "3rd": 3, pedal: 75 },
    V:   { root: 424, "1st": 96, "2nd": 66, "3rd": 56, pedal: 48 },
    VI:  { root: 271, "1st": 31, "2nd": 38, "3rd": 30, pedal: 14 },
    VII: { root: 41, "1st": 17, "2nd": 8, "3rd": 4, pedal: 5 }
  },
  // The chord before the last one, in the songs that end on the tonic.
  finalApproach: { V: 50, IV: 14 }
};

const H_DEGREES = ["I", "II", "III", "IV", "V", "VI", "VII"];

// Pick a key from a { name: weight } table, optionally only among some of them.
function wpick(rng, table, keep) {
  const entries = Object.entries(table).filter(([k, v]) => v > 0 && (!keep || keep(k)));
  if (!entries.length) return null;
  let r = rng() * entries.reduce((a, [, v]) => a + v, 0);
  for (const [k, v] of entries) { r -= v; if (r <= 0) return k; }
  return entries[entries.length - 1][0];
}

const mod7 = d => ((d % 7) + 7) % 7;
const pcOf = (step, alter) => ((STEP_SEMITONE[step] + alter) % 12 + 12) % 12;

// ---------------------------------------------------------------- chords

// Each tone as [letters above the root, semitones above the root]. Spelling a chord by
// letter steps is what keeps D7 in C as D F♯ A C rather than D G♭ A C.
const Q_TONES = {
  maj:     [[0, 0], [2, 4], [4, 7]],
  m:       [[0, 0], [2, 3], [4, 7]],
  dim:     [[0, 0], [2, 3], [4, 6]],
  maj7:    [[0, 0], [2, 4], [4, 7], [6, 11]],
  "7":     [[0, 0], [2, 4], [4, 7], [6, 10]],
  m7:      [[0, 0], [2, 3], [4, 7], [6, 10]],
  sus4:    [[0, 0], [3, 5], [4, 7]],
  "7sus4": [[0, 0], [3, 5], [4, 7], [6, 10]],
  add:     [[0, 0], [2, 4], [4, 7], [1, 2]]
};
const HAS_THIRD = q => q !== "sus4" && q !== "7sus4";
const HAS_SEVENTH = q => ["maj7", "7", "m7", "7sus4"].includes(q);

// Which colours a degree can take without leaving the key signature.
const DIATONIC_Q = {
  I: ["maj", "maj7", "add", "sus4"], II: ["m", "m7", "sus4", "7sus4"],
  III: ["m", "m7", "sus4", "7sus4"], IV: ["maj", "maj7", "add"],
  V: ["maj", "7", "sus4", "7sus4", "add"], VI: ["m", "m7", "sus4", "7sus4"], VII: ["dim"]
};
// Secondary dominants — the book's II7, III7, VI7 and the rest. They are dominants of
// the chord a fifth below and only make sense going there, so they are only offered
// when that is where the progression goes next.
const SECONDARY = {
  I: { q: ["7"], to: "IV" }, II: { q: ["maj", "7"], to: "V" }, III: { q: ["maj", "7"], to: "VI" },
  VI: { q: ["maj", "7"], to: "II" }, VII: { q: ["maj", "7"], to: "III" }
};
// Borrowed from the minor: iv and v. Only with chromatic notes switched on.
const BORROWED = { IV: ["m"], V: ["m"] };

function chordTones(rootStep, rootAlter, quality) {
  const rootPc = pcOf(rootStep, rootAlter);
  return Q_TONES[quality].map(([k, s], role) => {
    const step = (rootStep + k) % 7;
    let alter = (rootPc + s) % 12 - STEP_SEMITONE[step];
    while (alter > 6) alter -= 12;
    while (alter < -6) alter += 12;
    return { step, alter, role };
  });
}

function makeChord(degree, quality, fifths) {
  const rootStep = (tonicStep(fifths, false) + H_DEGREES.indexOf(degree)) % 7;
  const rootAlter = keyAlters(fifths)[rootStep];
  return { degree, quality, rootStep, rootAlter, tones: chordTones(rootStep, rootAlter, quality) };
}

function chooseQuality(rng, degree, next, mode, fifths) {
  const book = HYMN_STATS.quality[degree] || {};
  const allowed = new Set(DIATONIC_Q[degree]);
  const sec = SECONDARY[degree];
  const secondary = mode !== "key" && sec && sec.to === next;
  if (secondary) for (const q of sec.q) allowed.add(q);
  if (mode === "chromatic" && BORROWED[degree]) for (const q of BORROWED[degree]) allowed.add(q);
  // Nothing that needs a double sharp or flat: the borrowed iv in D♭ is G♭–B𝄫–D♭, and a
  // double flat is a distraction to someone practising their reading, not a lesson.
  for (const q of [...allowed])
    if (makeChord(degree, q, fifths).tones.some(t => Math.abs(t.alter) > 1)) allowed.delete(q);
  if (!allowed.size) allowed.add(DIATONIC_Q[degree][0]);
  const table = {};
  for (const q of allowed) table[q] = (book[q] || 0) + (q === "dim" ? 3 : 0);

  // A secondary dominant is only ever offered when the chord is going where one resolves,
  // so its weight has to be its share of THOSE chords, not of every chord on the degree.
  // The book's II7 and II are a quarter of all its ii chords, but most of those lead to V:
  // weighted against all ii chords they come out at a third of the book's rate.
  if (secondary) {
    const secBook = sec.q.reduce((a, q) => a + (book[q] || 0), 0);
    const goingThere = (HYMN_STATS.trans[degree] || {})[next] || 1;
    const share = Math.min(0.7, secBook / goingThere);
    const secNow = sec.q.reduce((a, q) => a + (table[q] || 0), 0);
    const rest = Object.entries(table).reduce((a, [q, w]) => a + (sec.q.includes(q) ? 0 : w), 0);
    if (secNow > 0 && rest > 0 && share > 0)
      for (const q of sec.q) table[q] = (table[q] / secNow) * rest * share / (1 - share);
  }
  return wpick(rng, table) || DIATONIC_Q[degree][0];
}

// Which note goes in the bass. The book's own proportions, nudged towards whichever
// choice keeps the bass line moving by step — that is what all those slash chords are
// for: 37% of the book's chords are not in root position.
function chooseBass(rng, chord, prevBassPc, nextDegree, fixedRoot, fifths) {
  if (fixedRoot) return { tone: chord.tones[0], inversion: "root" };
  const book = HYMN_STATS.inversion[chord.degree] || { root: 1 };
  const opts = [{ inversion: "root", tone: chord.tones[0] }];
  if (HAS_THIRD(chord.quality)) opts.push({ inversion: "1st", tone: chord.tones[1] });
  // a second-inversion tonic is a cadential six-four or a passing chord: before V or IV only
  if (chord.degree !== "I" || nextDegree === "V" || nextDegree === "IV")
    opts.push({ inversion: "2nd", tone: chord.tones[2] });
  if (HAS_SEVENTH(chord.quality)) opts.push({ inversion: "3rd", tone: chord.tones[3] });
  // The book's pedals: IV and ii over the dominant — the F/G and Dm7/G sound of modern
  // hymn writing — and the dominant over the tonic.
  const tonic = tonicStep(fifths, false), alters = keyAlters(fifths);
  const dom = (tonic + 4) % 7;
  if (chord.degree === "IV" || chord.degree === "II")
    opts.push({ inversion: "pedal", tone: { step: dom, alter: alters[dom], role: -1 } });
  if (chord.degree === "V") opts.push({ inversion: "pedal", tone: { step: tonic, alter: alters[tonic], role: -1 } });

  // The book counts third inversions against every chord of a degree, but only a seventh
  // chord has one. Scale it up by how often that degree carries a seventh at all, or it
  // comes out at a third of the book's rate.
  const q = HYMN_STATS.quality[chord.degree] || {};
  const all = Object.values(q).reduce((a, b) => a + b, 0) || 1;
  const sevenths = ["7", "m7", "maj7", "7sus4"].reduce((a, k) => a + (q[k] || 0), 0);
  const seventhShare = Math.max(0.15, sevenths / all);

  const table = {};
  opts.forEach((o, i) => {
    let w = book[o.inversion] || 0;
    if (o.inversion === "3rd") w /= seventhShare;
    if (prevBassPc !== null) {
      let gap = Math.abs(pcOf(o.tone.step, o.tone.alter) - prevBassPc);
      gap = Math.min(gap, 12 - gap);
      w *= gap === 0 ? 1.1 : gap <= 2 ? 1.6 : gap <= 4 ? 1.1 : 0.75;
    }
    table[i] = w;
  });
  const pickIdx = wpick(rng, table);
  return pickIdx === null ? opts[0] : opts[+pickIdx];
}

// ---------------------------------------------------------------- the plan

// How the harmony divides each bar, in quarter-note beats.
const HARM_RHYTHM = {
  "4/4": [[[4], 3], [[2, 2], 6], [[2, 1, 1], 1]],
  "3/4": [[[3], 7], [[2, 1], 3]],
  "6/8": [[[3], 6], [[1.5, 1.5], 4]]
};
const PENULT_SPLIT = { "4/4": [2, 2], "3/4": [2, 1], "6/8": [1.5, 1.5] };

function planHarmony(rng, meterName, per, nMeasures, mode, fifths) {
  // 1. the slots, and which of them are cadences
  const slots = [];
  for (let m = 1; m <= nMeasures; m++) {
    const pos = (m - 1) % 4;
    const final = m === nMeasures;
    const penult = m === nMeasures - 1;
    let split;
    if (final) split = [per];
    else if (penult || pos === 3) split = PENULT_SPLIT[meterName];
    else {
      const t = {};
      HARM_RHYTHM[meterName].forEach(([s, w], i) => { t[i] = w; });
      split = HARM_RHYTHM[meterName][+wpick(rng, t)][0];
    }
    let onset = 0;
    split.forEach((beats, i) => {
      slots.push({
        measure: m, onset, beats, phrase: Math.floor((m - 1) / 4),
        cadence: final ? "final" : (i === split.length - 1 && (penult || pos === 3)) ? (penult ? "approach" : "phrase") : null
      });
      onset += beats;
    });
  }

  // 2. the degrees: a walk through the book's transitions, steered into the cadences
  const forced = new Array(slots.length).fill(null);
  slots.forEach((s, i) => {
    if (s.cadence === "final") forced[i] = "I";
    if (s.cadence === "approach") forced[i] = wpick(rng, HYMN_STATS.finalApproach);
    if (s.cadence === "phrase") forced[i] = rng() < 0.6 ? "V" : "I";
  });
  // a phrase that ends on I gets there from V
  slots.forEach((s, i) => {
    if (s.cadence === "phrase" && forced[i] === "I" && i > 0 && !forced[i - 1]) forced[i - 1] = "V";
  });

  const degrees = [];
  for (let i = 0; i < slots.length; i++) {
    if (forced[i]) { degrees.push(forced[i]); continue; }
    if (i === 0) { degrees.push("I"); continue; }
    const cur = degrees[i - 1];
    const goal = forced[i + 1];
    const row = HYMN_STATS.trans[cur] || HYMN_STATS.trans.I;
    const table = {};
    for (const [d, w] of Object.entries(row)) {
      if (d === cur) continue;
      let weight = w;
      // lean towards chords that lead naturally into the cadence that is coming
      if (goal) {
        if (d === goal) weight *= 0.15;
        const into = (HYMN_STATS.trans[d] || {})[goal] || 0;
        const rowSum = Object.values(HYMN_STATS.trans[d] || {}).reduce((a, b) => a + b, 0) || 1;
        weight *= 0.3 + 3 * into / rowSum;
      }
      if (d === "VII" && mode === "key") weight *= 0.3;   // the book's VII is almost always chromatic
      table[d] = weight;
    }
    degrees.push(wpick(rng, table) || "V");
  }

  // 3. colour and bass for each, knowing what comes next
  let prevBassPc = null;
  const segs = [];
  slots.forEach((s, i) => {
    const deg = degrees[i];
    const next = degrees[i + 1] || null;
    let quality = chooseQuality(rng, deg, next, mode, fifths);
    if (s.cadence === "final") quality = "maj";
    const chord = makeChord(deg, quality, fifths);
    const fixedRoot = i === 0 || s.cadence === "final" || (s.cadence && deg === "V" && rng() < 0.7);
    const bass = chooseBass(rng, chord, prevBassPc, next, fixedRoot, fifths);
    prevBassPc = pcOf(bass.tone.step, bass.tone.alter);
    segs.push(Object.assign({}, s, { chord, bass: bass.tone, inversion: bass.inversion }));
  });

  // 4. the book's suspension: a V7sus4 resolving to V7 before the tonic. Where a V with a
  //    suspension leads home and there is time, split it into the suspension and its
  //    resolution.
  const out = [];
  segs.forEach((s, i) => {
    const next = segs[i + 1];
    const sus = s.chord.degree === "V" && (s.chord.quality === "sus4" || s.chord.quality === "7sus4");
    if (sus && next && next.chord.degree === "I" && s.beats >= 2 && rng() < 0.7) {
      const half = s.beats === 3 ? 2 : s.beats / 2;
      out.push(Object.assign({}, s, { beats: half, cadence: null }));
      const res = makeChord("V", s.chord.quality === "7sus4" ? "7" : "maj", fifths);
      out.push(Object.assign({}, s, { onset: s.onset + half, beats: s.beats - half, chord: res,
        bass: s.inversion === "pedal" ? s.bass : res.tones[0], inversion: s.inversion === "pedal" ? "pedal" : "root" }));
    } else out.push(s);
  });
  return out;
}

// ---------------------------------------------------------------- rhythm

// Melody rhythms by the length of the harmony they sit over, in quarter-note beats, each
// with the lowest rhythm setting it appears at: 0 whole and half notes, 1 quarters and
// dotted quarters, 2 eighths. "3c" is a bar of 6/8, which groups in threes.
const MEL_RHYTHM = {
  4:    [[[4], 0], [[2, 2], 0], [[3, 1], 0], [[2, 1, 1], 0], [[1, 1, 2], 0], [[1, 1, 1, 1], 1],
         [[1.5, 0.5, 2], 1], [[2, 1.5, 0.5], 1], [[1, 1, 1.5, 0.5], 1], [[1.5, 0.5, 1, 1], 1],
         [[0.5, 0.5, 1, 1, 1], 2], [[1, 0.5, 0.5, 2], 2], [[1, 1, 0.5, 0.5, 1], 2],
         [[0.5, 0.5, 0.5, 0.5, 2], 2], [[1.5, 0.5, 0.5, 0.5, 1], 2]],
  3:    [[[3], 0], [[2, 1], 0], [[1, 2], 0], [[1, 1, 1], 1], [[1.5, 0.5, 1], 1],
         [[0.5, 0.5, 1, 1], 2], [[1, 0.5, 0.5, 1], 2], [[1, 1, 0.5, 0.5], 2]],
  "3c": [[[3], 0], [[1.5, 1.5], 0], [[1, 0.5, 1.5], 0], [[1, 0.5, 1, 0.5], 1], [[1.5, 1, 0.5], 1],
         [[0.5, 0.5, 0.5, 1.5], 2], [[0.5, 0.5, 0.5, 1, 0.5], 2], [[1, 0.5, 0.5, 0.5, 0.5], 2]],
  2:    [[[2], 0], [[1, 1], 0], [[1.5, 0.5], 1], [[0.5, 0.5, 1], 2], [[1, 0.5, 0.5], 2], [[0.5, 0.5, 0.5, 0.5], 2]],
  "1.5c": [[[1.5], 0], [[1, 0.5], 0], [[0.5, 0.5, 0.5], 2]],
  1:    [[[1], 0], [[0.5, 0.5], 2]]
};

function melodyRhythm(rng, beats, compound, level) {
  const key = compound && beats === 3 ? "3c" : compound && beats === 1.5 ? "1.5c" : String(beats);
  const table = MEL_RHYTHM[key] || [[[beats], 0]];
  const usable = table.filter(([, lv]) => lv <= level).map(([p]) => p);
  return usable.length ? pick(rng, usable) : [beats];
}

// ---------------------------------------------------------------- melody

const MEL_LO = 28, MEL_HI = 37;          // C4 to E5: a singing range, as the book's is
const INNER_LO = 25;                      // G3: as low as an inner voice in the right hand goes
const BASS_LO = 17, BASS_HI = 28;         // F2 to C4

// The key's scale with the current chord's alterations laid over it, so a passing note
// during D7 in C is an F♯, not an F that clashes with it.
function scaleFor(fifths, chord) {
  const alters = keyAlters(fifths).slice();
  for (const t of chord.tones) alters[t.step] = t.alter;
  return alters;
}

function chordToneNear(chord, target, prev, lo, hi, rng, avoidAbove) {
  let best = null;
  for (const t of chord.tones) {
    for (let d = lo; d <= hi; d++) {
      if (mod7(d) !== t.step) continue;
      if (avoidAbove !== undefined && d >= avoidAbove) continue;
      let cost = Math.abs(d - target) * 0.6 + (prev === null ? 0 : Math.abs(d - prev));
      if (prev !== null && Math.abs(d - prev) > 4) cost += 3;
      cost += rng() * 0.9;
      if (!best || cost < best.cost) best = { cost, d, alter: t.alter };
    }
  }
  return best;
}

function writeMelody(rng, segs, fifths, compound, level, textureOf) {
  const notes = [];
  let prev = null;
  // Where the tune sits through each phrase: an arch, rising to its height a little past
  // the middle and coming back down to the cadence.
  const phraseLen = {};
  for (const s of segs) phraseLen[s.phrase] = (phraseLen[s.phrase] || 0) + s.beats;
  const phrasePos = {};
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const into = phrasePos[s.phrase] || 0;
    phrasePos[s.phrase] = into + s.beats;
    const t = into / (phraseLen[s.phrase] || 1);
    const target = 30.5 + 3.5 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + (s.phrase % 2) * 0.8;
    const block = textureOf(s.phrase) === "block";
    const lvl = block ? Math.min(level, 1) : level;
    const rhythm = s.cadence === "final" || s.cadence === "phrase" ? [s.beats]
                 : melodyRhythm(rng, s.beats, compound, lvl);
    const scale = scaleFor(fifths, s.chord);
    const tonic = tonicStep(fifths, false);

    let first;
    if (s.cadence === "final" || (s.cadence === "phrase" && s.chord.degree === "I")) {
      // home: the tonic, approached closely
      first = nearestOn([tonic, (tonic + 2) % 7], prev, s.cadence === "final" ? [tonic] : null, scale);
    } else if (s.cadence === "phrase") {
      // a half close: the second degree over V, or the fifth
      first = nearestOn([(tonic + 1) % 7, (tonic + 4) % 7], prev, null, scale);
    } else {
      const c = chordToneNear(s.chord, target, prev, MEL_LO, MEL_HI, rng);
      first = c ? c.d : (prev === null ? 31 : prev);
    }

    const next = segs[i + 1];
    const goal = next ? target + (next.phrase === s.phrase ? 0.5 : -1) : first;
    let cur = first, at = s.onset;
    rhythm.forEach((dur, k) => {
      let d = cur;
      if (k > 0) {
        const strongBeat = compound ? (at % 1.5 === 0) : (at % 2 === 0) || (s.beats === 3 && at % 3 === 0);
        if (block || strongBeat) {
          const c = chordToneNear(s.chord, goal, cur, MEL_LO, MEL_HI, rng);
          d = c ? c.d : cur;
          if (d === cur && rng() < 0.6) {          // do not just repeat: try the next chord tone along
            const c2 = chordToneNear(s.chord, cur + (goal >= cur ? 2 : -2), cur, MEL_LO, MEL_HI, rng);
            if (c2) d = c2.d;
          }
        } else {
          // a passing or neighbouring note: a step towards where the tune is heading
          const dir = goal > cur + 0.4 ? 1 : goal < cur - 0.4 ? -1 : (rng() < 0.5 ? 1 : -1);
          d = Math.max(MEL_LO, Math.min(MEL_HI, cur + dir));
        }
      }
      notes.push({ measure: s.measure, onset: at, beats: dur, d, alter: scale[mod7(d)], seg: i });
      cur = d; at += dur;
    });
    prev = cur;
  }
  return notes;

  function nearestOn(steps, prev, only, scale) {
    let best = null;
    for (let d = MEL_LO; d <= MEL_HI; d++) {
      const st = mod7(d);
      if (!steps.includes(st)) continue;
      if (only && !only.includes(st)) continue;
      let cost = prev === null ? Math.abs(d - 31) : Math.abs(d - prev);
      if (prev !== null && d > prev + 2) cost += 1.5;     // a close falls, as a rule
      if (st !== steps[0]) cost += 1.2;                    // prefer the first-named step
      if (!best || cost < best.cost) best = { cost, d };
    }
    return best ? best.d : (prev === null ? 31 : prev);
  }
}

// ---------------------------------------------------------------- the right hand's other notes

function writeInner(rng, segs, melody, use) {
  const notes = [];
  let prev = null;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const mel = melody.filter(n => n.seg === i);
    if (!mel.length || !use(i)) { prev = null; continue; }
    const lowest = Math.min(...mel.map(n => n.d));
    // a third or a sixth under the tune, kept clear of it by at least a third throughout
    const ceiling = lowest - 1;
    const target = mel[0].d - (rng() < 0.7 ? 2 : 5);
    const c = chordToneNear(s.chord, target, prev, INNER_LO, Math.min(MEL_HI, ceiling - 1), rng);
    if (!c) { prev = null; continue; }
    // While the tune holds, the inner voice may move instead — the book's alto often does.
    const moves = mel.length === 1 && s.beats >= 2 && rng() < 0.35;
    if (moves) {
      const half = s.beats === 3 ? (rng() < 0.5 ? 2 : 1.5) : s.beats / 2;
      const c2 = chordToneNear(s.chord, c.d + (rng() < 0.5 ? 1 : -1), c.d, INNER_LO, ceiling - 1, rng);
      notes.push({ measure: s.measure, onset: s.onset, beats: half, d: c.d, alter: c.alter, seg: i });
      const d2 = c2 && c2.d !== c.d ? c2 : c;
      notes.push({ measure: s.measure, onset: s.onset + half, beats: s.beats - half, d: d2.d, alter: d2.alter, seg: i });
      prev = d2.d;
    } else {
      const last = notes[notes.length - 1];
      // Held over from the chord before when it is a note of both — the book ties these.
      const tie = last && last.d === c.d && last.alter === c.alter && last.seg === i - 1 && rng() < 0.6;
      notes.push({ measure: s.measure, onset: s.onset, beats: s.beats, d: c.d, alter: c.alter, seg: i, tied: tie });
      prev = c.d;
    }
  }
  return notes;
}

// Block chords: every note of the tune with the chord's other notes packed underneath it.
function blockUnder(rng, seg, melNote) {
  const under = [];
  const size = rng() < 0.7 ? 2 : 1;
  for (let d = melNote.d - 1; d >= INNER_LO && under.length < size; d--) {
    const t = seg.chord.tones.find(x => x.step === mod7(d));
    if (!t) continue;
    if (pcOf(t.step, t.alter) === pcOf(mod7(melNote.d), melNote.alter)) continue;
    if (under.some(u => pcOf(mod7(u.d), u.alter) === pcOf(t.step, t.alter))) continue;
    under.push({ d, alter: t.alter });
  }
  return under;
}

// ---------------------------------------------------------------- the left hand

function bassPattern(rng, meterName, level, texture) {
  const t = { held: 5, rootFifth: 4 };
  if (level >= 1) t.arpeggio = texture === "inner" ? 5 : 2;
  if (level >= 2 && meterName === "4/4") t.syncopated = texture === "block" ? 5 : 2;
  if (level >= 1 && texture === "block") t.rootFifth += 2;
  return wpick(rng, t);
}

// The chord's notes above a given bass note, in order going up.
function tonesAbove(chord, from, count, ceiling) {
  const out = [];
  for (let d = from + 1; out.length < count && d < ceiling; d++) {
    const t = chord.tones.find(x => x.step === mod7(d));
    if (t) out.push({ d, alter: t.alter });
  }
  return out;
}

function writeBass(rng, segs, meterName, compound, level, rhFloor, patterns, nMeasures) {
  const notes = [];
  let prev = null;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ceiling = Math.min(BASS_HI + 3, rhFloor[i] - 1);
    // the bass note itself: as near the last one as the range allows
    let best = null;
    const lo = s.cadence === "final" ? 14 : BASS_LO, hi = s.cadence === "final" ? 22 : Math.min(BASS_HI, ceiling);
    for (let d = lo; d <= hi; d++) {
      if (mod7(d) !== s.bass.step) continue;
      const cost = prev === null ? Math.abs(d - 21) : Math.abs(d - prev) + (Math.abs(d - prev) > 5 ? 2 : 0);
      if (!best || cost < best.cost) best = { cost, d };
    }
    if (!best) { for (let d = 12; d <= 24; d++) if (mod7(d) === s.bass.step) { best = { d }; break; } }
    const b = { d: best.d, alter: s.bass.alter };
    const put = (on, dur, n, tied) => notes.push({ measure: s.measure, onset: s.onset + on, beats: dur, d: n.d, alter: n.alter, seg: i, tied: !!tied });

    const pattern = s.cadence === "final" ? "held" : patterns[s.phrase];
    const up = tonesAbove(s.chord, b.d, 3, ceiling);
    const fifth = up[1] || up[0];
    const last = notes[notes.length - 1];

    // the bar before the end: down the octave onto the dominant, as the book's endings do
    if (s.measure === nMeasures - 1 && s.chord.degree === "V" && s.beats >= 2 && b.d - 7 >= 13 && rng() < 0.5) {
      const h = s.beats === 3 ? 2 : s.beats / 2;
      put(0, h, b); put(h, s.beats - h, { d: b.d - 7, alter: b.alter });
    } else if (pattern === "held" || s.beats < 1.5) {
      // a pedal: the same note held on under a change of chord
      const pedal = last && last.d === b.d && last.alter === b.alter && last.seg === i - 1 && s.inversion === "pedal";
      put(0, s.beats, b, pedal);
    } else if (pattern === "rootFifth" && fifth) {
      const h = compound ? 1.5 : s.beats === 3 ? 2 : s.beats / 2;
      put(0, h, b); put(h, s.beats - h, fifth);
    } else if (pattern === "arpeggio" && up.length >= 2) {
      if (compound && s.beats === 3) {
        [b, up[0], up[1], up[0], up[1], up[0]].forEach((n, k) => put(k * 0.5, 0.5, n));
      } else if (s.beats === 4) {
        [b, up[0], up[1], up[0]].forEach((n, k) => put(k * 0.5, 0.5, n));
        put(2, 2, b);
      } else if (s.beats === 3) {
        if (level >= 2) { [b, up[0], up[1], up[0]].forEach((n, k) => put(k * 0.5, 0.5, n)); put(2, 1, b); }
        else [b, up[0], up[1]].forEach((n, k) => put(k, 1, n));
      } else if (s.beats === 2) {
        put(0, 0.5, b); put(0.5, 0.5, up[0]); put(1, 1, up[1]);
      } else put(0, s.beats, b);
    } else if (pattern === "syncopated" && fifth && (s.beats === 4 || s.beats === 2)) {
      // the book's left-hand figure: an eighth, then quarters that land off the beat
      if (s.beats === 4) { put(0, 0.5, b); put(0.5, 1, fifth); put(1.5, 1, b); put(2.5, 1, fifth); put(3.5, 0.5, b); }
      else { put(0, 0.5, b); put(0.5, 1, fifth); put(1.5, 0.5, b); }
    } else {
      put(0, s.beats, b);
    }
    prev = b.d;
  }
  return notes;
}

// ---------------------------------------------------------------- putting it on the page

const TYPE_FOR = [[4, "whole", 0], [3, "half", 1], [2, "half", 0], [1.5, "quarter", 1],
                  [1, "quarter", 0], [0.75, "eighth", 1], [0.5, "eighth", 0], [0.25, "16th", 0]];
function typeDots(beats) {
  for (const [b, type, dots] of TYPE_FOR) if (Math.abs(beats - b) < 1e-6) return { type, dots };
  return { type: typeForBeats(beats), dots: 0 };
}

function generateHymn(settings, seed) {
  const s = Object.assign({}, DEFAULTS, settings || {});
  const rng = makeRng(seed === undefined ? (Math.random() * 1e9) | 0 : seed);

  const cap = { c: 0, two: 2, four: 4, all: 7 }[s.keyMode];
  const fifths = +(wpick(rng, HYMN_STATS.keys, k => Math.abs(+k) <= (cap === undefined ? 7 : cap)) || 0);
  const meterName = ["4/4", "3/4", "6/8"].includes(s.timeSigName) ? s.timeSigName
                  : wpick(rng, HYMN_STATS.meters);
  const timeSig = meterName.split("/").map(Number);
  const compound = meterName === "6/8";
  const per = timeSig[0] * 4 / timeSig[1];
  const nMeasures = Math.max(4, s.measures || 8);
  const level = s.rhythm === "simple" ? 0 : s.rhythm === "quarters" ? 1 : 2;
  const mode = s.accidentals || "key";

  const phrases = Math.ceil(nMeasures / 4);
  const textures = [], patterns = [];
  for (let p = 0; p < phrases; p++) {
    textures.push(s.texture === "inner" || s.texture === "block" ? s.texture : (rng() < 0.55 ? "inner" : "block"));
    patterns.push(bassPattern(rng, meterName, level, textures[p]));
  }
  const textureOf = p => textures[p] || "inner";

  const segs = planHarmony(rng, meterName, per, nMeasures, mode, fifths);
  const melody = writeMelody(rng, segs, fifths, compound, level, textureOf);

  // the right hand: tune plus either an inner voice or chords under every note
  const inner = writeInner(rng, segs, melody, i => textureOf(segs[i].phrase) === "inner");
  const rh = [];
  for (const n of melody) {
    const blk = textureOf(segs[n.seg].phrase) === "block" ? blockUnder(rng, segs[n.seg], n) : [];
    rh.push({ measure: n.measure, onset: n.onset, beats: n.beats, voice: 1, notes: [n, ...blk] });
  }
  for (const n of inner) rh.push({ measure: n.measure, onset: n.onset, beats: n.beats, voice: 2, notes: [n] });

  // the lowest the right hand reaches over each stretch of harmony, which the left must stay under
  const rhFloor = segs.map((sg, i) => {
    const lows = rh.filter(g => g.notes.some(n => n.seg === i)).flatMap(g => g.notes.map(n => n.d));
    return lows.length ? Math.min(...lows) : MEL_LO;
  });
  const lh = writeBass(rng, segs, meterName, compound, level, rhFloor, patterns, nMeasures)
    .map(n => ({ measure: n.measure, onset: n.onset, beats: n.beats, voice: 1, notes: [n] }));

  // a pickup into the first bar, half the time: the book starts most songs on one
  const measures = [];
  const clefs = { treble: "treble", bass: "bass" };
  const beamUnit = compound ? 1.5 : 1;
  if (rng() < 0.5 && melody.length && s.hands !== "left") {
    const pb = compound ? 0.5 : 1;
    const first = melody[0];
    const tonic = tonicStep(fifths, false);
    // up a fourth into the tonic, or up a step into whatever the tune starts on
    let d = mod7(first.d) === tonic && first.d - 3 >= MEL_LO ? first.d - 3 : first.d - 1;
    if (d < MEL_LO) d = first.d + 1;
    const sc = keyAlters(fifths);
    measures.push({ index: 0, pickup: true, beats: pb, timeSig, fifths, clefs, beamUnit,
      staves: { treble: [], bass: [] } });
    rh.push({ measure: 0, onset: 0, beats: pb, voice: 1, notes: [{ d, alter: sc[mod7(d)] }] });
  }
  for (let m = 1; m <= nMeasures; m++)
    measures.push({ index: m, beats: per, timeSig, fifths, clefs, beamUnit, staves: { treble: [], bass: [] } });
  const byIndex = new Map(measures.map(m => [m.index, m]));

  const toGroup = (g) => {
    const td = typeDots(g.beats);
    return { onset: g.onset, beats: g.beats, type: td.type, dots: td.dots, voice: g.voice, rest: false,
             notes: g.notes.map(n => Object.assign(noteAt(n.d, n.alter), { tied: !!n.tied })) };
  };
  if (s.hands !== "left") for (const g of rh) byIndex.get(g.measure).staves.treble.push(toGroup(g));
  if (s.hands !== "right") for (const g of lh) byIndex.get(g.measure).staves.bass.push(toGroup(g));

  separateHands(measures);

  for (const m of measures) {
    for (const k of ["treble", "bass"]) {
      if (!m.staves[k].length) {
        const td = m.pickup ? typeDots(m.beats) : { type: "whole", dots: 0 };
        m.staves[k].push({ onset: 0, beats: m.beats, type: td.type, dots: td.dots, voice: 1, rest: true, notes: [] });
      }
      m.staves[k].sort((a, b) => a.onset - b.onset || a.voice - b.voice);
    }
  }

  const ex = {
    hymn: true, fifths, minor: false, timeSig, measures, events: [], seed, settings: s,
    name: keyName(fifths, false) + " · songbook style",
    // what was planned, kept so the result can be checked against the book's habits
    harmony: segs.map((sg, i) => ({ measure: sg.measure, onset: sg.onset, degree: sg.chord.degree,
                                quality: sg.chord.quality, inversion: sg.inversion,
                                fixed: i === 0 || !!sg.cadence || !!(segs[i + 1] && segs[i + 1].cadence === "phrase") })),
    textures
  };
  buildSlices(ex);
  applyAccidentalsToLayout(ex);
  return ex;
}

// One key cannot be pressed by both hands at once, and the left hand belongs under the
// right. Anything in the left hand that reaches up into the right drops an octave.
function separateHands(measures) {
  for (const m of measures) {
    const rhNotes = [];
    for (const g of m.staves.treble)
      for (const n of g.notes) rhNotes.push({ from: g.onset, to: g.onset + g.beats, midi: midiOf(n) });
    for (const g of m.staves.bass) {
      for (const n of g.notes) {
        const over = rhNotes.filter(r => r.from < g.onset + g.beats && r.to > g.onset);
        if (!over.length) continue;
        const floor = Math.min(...over.map(r => r.midi));
        while (midiOf(n) >= floor && midiOf(n) - 12 >= 21) n.octave -= 1;
      }
    }
  }
}
