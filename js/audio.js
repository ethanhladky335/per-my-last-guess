// Every sound in the game, synthesized with the Web Audio API. No audio files.
//
// Signal path:  sound → ambience bus ─┐
//               sound → effects bus  ─┴→ master (mute) → compressor → speakers
//
// Nothing is created until start() runs inside the Clock In click, so the
// browser's autoplay rules are satisfied and the office stays silent before.

import { load, save } from './storage.js';

let ctx = null;
let master;
let ambBus;
let fxBus;
let farBus; // ambience heard through cubicle walls: muffled
let noiseBuf;
let started = false;
let settings = readSettings();

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// ------------------------------------------------------------ settings

function readSettings() {
  const s = load('settings', {});
  const a = s.audio || {};
  const num = (v, d) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  return {
    // Stage 2 saved a plain on/off switch as `sound`.
    muted: typeof a.muted === 'boolean' ? a.muted : s.sound === false,
    ambience: num(a.ambience, 0.5),
    effects: num(a.effects, 0.8),
  };
}

export function getSettings() {
  return { ...settings };
}

export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  const s = load('settings', {});
  save('settings', { ...s, audio: settings });
  applyGains();
}

/** True if anything would be heard. */
export function isAudible() {
  return !settings.muted && (settings.ambience > 0 || settings.effects > 0);
}

export function isStarted() {
  return started;
}

function applyGains() {
  if (!ctx) return;
  const t = ctx.currentTime;
  // Squared, so the sliders feel even to the ear.
  master.gain.setTargetAtTime(settings.muted ? 0 : 1, t, 0.04);
  ambBus.gain.setTargetAtTime(settings.ambience ** 2, t, 0.04);
  fxBus.gain.setTargetAtTime(settings.effects ** 2, t, 0.04);
}

// ------------------------------------------------------------ startup

/**
 * iPhones treat web-page sound like a ringtone: the ring/silent switch mutes
 * it, even though music and videos still play. Asking for the "playback"
 * audio session (iOS 16.4+) makes the game sound behave like media instead.
 * Older iPhones get the classic workaround: a silent <audio> clip started
 * inside the tap switches the page to media sound too.
 */
function preferMediaAudio() {
  try {
    if (navigator.audioSession) {
      navigator.audioSession.type = 'playback';
      return;
    }
  } catch {
    /* not supported */
  }
  try {
    const a = new Audio(silentWav());
    a.setAttribute('playsinline', '');
    a.play().catch(() => {});
  } catch {
    /* not supported */
  }
}

/** A tenth of a second of silence as a WAV data URL (no file needed). */
export function silentWav() {
  const rate = 8000;
  const n = rate / 10;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true); // 8-bit
  str(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128); // 8-bit silence is 128
  let bin = '';
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/** Phones only let sound (re)start during a tap, so try again on every tap. */
function wakeOnTap() {
  const wake = () => {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume().catch(() => {});
  };
  document.addEventListener('pointerdown', wake, true);
  document.addEventListener('keydown', wake, true);
  document.addEventListener('touchend', wake, true);
}

/** Call from inside a user gesture (the Clock In click). */
export function start() {
  if (started) {
    ctx?.resume().catch(() => {});
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  preferMediaAudio();
  try {
    ctx = new AC();
  } catch {
    return;
  }
  started = true;
  wakeOnTap();

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 4;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.connect(comp);
  ambBus = ctx.createGain();
  ambBus.connect(master);
  fxBus = ctx.createGain();
  fxBus.connect(master);
  farBus = ctx.createBiquadFilter();
  farBus.type = 'lowpass';
  farBus.frequency.value = 1600;
  farBus.connect(ambBus);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  applyGains();
  ctx.resume().catch(() => {});
  // Build the office hum a moment later, so the first frames of the Clock In
  // flight aren't spent wiring up oscillators.
  setTimeout(startAmbience, 250);

  // Don't keep the office running in a background tab. Coming back, the
  // resume may be refused on phones until the next tap (see wakeOnTap).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });
}

/** Schedulers skip their turn while the context is paused, so sounds don't pile up. */
function live() {
  return ctx && ctx.state === 'running' && !document.hidden;
}

function loop(fn, minMs, maxMs) {
  const next = () =>
    setTimeout(() => {
      if (live()) fn();
      next();
    }, rand(minMs, maxMs));
  next();
}

// ------------------------------------------------------------ building blocks

function now(offset = 0) {
  return ctx.currentTime + 0.01 + offset;
}

function envelope(param, t, peak, attack, decay) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/** A pitched blip. */
function tone({ t = now(), type = 'sine', freq, freqEnd, glide, dur, peak = 0.3, attack = 0.005, lp, out = fxBus }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + (glide ?? dur));
  const g = ctx.createGain();
  envelope(g.gain, t, peak, attack, dur);
  let node = osc;
  if (lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    node.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + attack + dur + 0.05);
}

/** A burst of filtered noise. */
function hiss({ t = now(), filter = 'bandpass', freq = 1000, freqEnd, q = 1, dur, peak = 0.3, attack = 0.002, out = fxBus }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  envelope(g.gain, t, peak, attack, dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t, rand(0, 1.5));
  src.stop(t + attack + dur + 0.05);
}

// ------------------------------------------------------------ ambience

function startAmbience() {
  // Air conditioning: low rumbling noise that slowly breathes.
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220;
  const g = ctx.createGain();
  g.gain.value = 0.32;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoAmt = ctx.createGain();
  lfoAmt.gain.value = 60;
  lfo.connect(lfoAmt);
  lfoAmt.connect(lp.frequency);
  src.connect(lp);
  lp.connect(g);
  g.connect(ambBus);
  src.start();
  lfo.start();

  // Fluorescent ballast buzz, barely there.
  const buzz = ctx.createOscillator();
  buzz.type = 'sawtooth';
  buzz.frequency.value = 120;
  const buzzLp = ctx.createBiquadFilter();
  buzzLp.type = 'lowpass';
  buzzLp.frequency.value = 400;
  const buzzG = ctx.createGain();
  buzzG.gain.value = 0.012;
  buzz.connect(buzzLp);
  buzzLp.connect(buzzG);
  buzzG.connect(ambBus);
  buzz.start();

  loop(typingBurst, 2500, 9000);
  loop(conversation, 3000, 8000);
  loop(oneOff, 8000, 20000);
}

// How busy the office sounds: 0 weekday, 1 weekend, 2 night, 3 empty (the end).
let quiet = 0;

export function setQuiet(level) {
  quiet = level;
}

/** The office goes silent for a moment (the clock struck 5:00), then carries on. */
export function hush(ms = 2400) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const level = settings.ambience ** 2;
  ambBus.gain.cancelScheduledValues(t);
  ambBus.gain.setTargetAtTime(0, t, 0.08);
  ambBus.gain.setTargetAtTime(level, t + ms / 1000, 0.3);
}

/** Someone a few desks away typing an email they will regret. */
function typingBurst() {
  if (quiet === 3 || (quiet === 2 && Math.random() < 0.5)) return;
  const keys = Math.round(rand(6, 26));
  let t = now();
  const loud = rand(0.03, 0.07);
  for (let i = 0; i < keys; i++) {
    hiss({ t, freq: rand(1800, 3200), q: 1.2, dur: 0.018, peak: loud * rand(0.6, 1), out: farBus });
    t += rand(0.06, 0.16) + (Math.random() < 0.1 ? 0.35 : 0);
  }
}

const VOICES = [105, 125, 160, 190, 220];

/** Muffled talk through the partitions: no real words, just the shape of them. */
function conversation() {
  if (quiet >= 2 || (quiet === 1 && Math.random() < 0.6)) return;
  const a = pick(VOICES);
  const b = pick(VOICES.filter((v) => v !== a));
  let t = now();
  const turns = Math.round(rand(1, 4));
  for (let i = 0; i < turns; i++) {
    t = murmur(t, i % 2 ? b : a, rand(0.8, 2.6)) + rand(0.2, 0.6);
  }
}

function murmur(t0, base, length) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  const formant = ctx.createBiquadFilter();
  formant.type = 'bandpass';
  formant.Q.value = 3;
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 650;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  osc.frequency.setValueAtTime(base, t0);
  formant.frequency.setValueAtTime(600, t0);

  let t = t0;
  const level = rand(0.05, 0.1);
  while (t < t0 + length) {
    const syl = rand(0.08, 0.22);
    osc.frequency.linearRampToValueAtTime(base * rand(0.85, 1.25), t + syl * 0.6);
    formant.frequency.linearRampToValueAtTime(rand(350, 1100), t + syl * 0.5);
    g.gain.linearRampToValueAtTime(level * rand(0.5, 1), t + 0.03);
    g.gain.linearRampToValueAtTime(level * 0.1, t + syl);
    t += syl + (Math.random() < 0.12 ? rand(0.15, 0.35) : 0.02);
  }
  osc.frequency.linearRampToValueAtTime(base * 0.8, t + 0.1); // trailing off
  g.gain.linearRampToValueAtTime(0, t + 0.12);
  osc.connect(formant);
  formant.connect(muffle);
  muffle.connect(g);
  g.connect(ambBus);
  osc.start(t0);
  osc.stop(t + 0.2);
  return t;
}

const ONE_OFFS = {
  phone() {
    // A desk phone two rows over, ringing twice. Nobody answers.
    const t0 = now();
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(farBus);
    const am = ctx.createGain();
    am.gain.value = 0.5;
    am.connect(out);
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 20;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.5;
    lfo.connect(lfoAmt);
    lfoAmt.connect(am.gain);
    const oscs = [440, 480].map((f) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(am);
      return o;
    });
    for (let ring = 0; ring < 2; ring++) {
      const s = t0 + ring * 3;
      for (const [on, off] of [[0, 0.4], [0.6, 1.0]]) {
        out.gain.setValueAtTime(0.09, s + on);
        out.gain.setValueAtTime(0, s + off);
      }
    }
    [...oscs, lfo].forEach((o) => {
      o.start(t0);
      o.stop(t0 + 4.2);
    });
  },
  printer() {
    let t = now();
    tone({ t, type: 'sawtooth', freq: 55, dur: 1.6, peak: 0.07, attack: 0.1, lp: 250, out: farBus });
    for (let i = 0; i < 14; i++) {
      hiss({ t: t + i * 0.1, freq: 1300, q: 2, dur: 0.05, peak: 0.09, out: farBus });
    }
    hiss({ t: t + 1.5, freq: 3000, freqEnd: 700, dur: 0.3, peak: 0.1, out: farBus });
  },
  glug() {
    // The water cooler, as someone fills a cone cup.
    let t = now();
    for (let i = 0; i < 4; i++) {
      tone({ t, freq: rand(280, 360), freqEnd: rand(110, 150), dur: 0.09, peak: 0.2, out: farBus });
      tone({ t: t + 0.05, freq: rand(800, 1000), freqEnd: 1500, dur: 0.04, peak: 0.05, out: farBus });
      t += rand(0.15, 0.22);
    }
  },
  stapler() {
    const t = now();
    hiss({ t, filter: 'highpass', freq: 2800, dur: 0.02, peak: 0.12, out: farBus });
    tone({ t, freq: 220, freqEnd: 100, dur: 0.06, peak: 0.18, out: farBus });
    hiss({ t: t + 0.09, filter: 'highpass', freq: 3500, dur: 0.012, peak: 0.08, out: farBus });
  },
  chair() {
    const t = now();
    tone({ t, type: 'sawtooth', freq: 700, freqEnd: 1150, glide: 0.2, dur: 0.32, peak: 0.04, attack: 0.04, lp: 2200, out: ambBus });
    tone({ t: t + 0.4, type: 'sawtooth', freq: 950, freqEnd: 760, dur: 0.18, peak: 0.03, attack: 0.03, lp: 2200, out: ambBus });
  },
  ding() {
    // You've got mail. It's a reply-all. (Your own desk, so not muffled.)
    const t = now();
    tone({ t, freq: 1318.5, dur: 0.8, peak: 0.09, out: ambBus });
    tone({ t, freq: 2637, dur: 0.45, peak: 0.02, out: ambBus });
  },
};

function oneOff() {
  if (quiet === 3) return;
  const names = quiet === 2 ? ['ding', 'chair', 'printer'] : Object.keys(ONE_OFFS);
  ONE_OFFS[pick(names)]();
}

// ------------------------------------------------------------ effects

const EFFECTS = {
  key() {
    const t = now();
    hiss({ t, freq: rand(2000, 2800), q: 0.9, dur: 0.03, peak: 0.16 });
    tone({ t, type: 'triangle', freq: rand(150, 180), freqEnd: 85, dur: 0.04, peak: 0.12 });
  },
  enter() {
    const t = now();
    hiss({ t, freq: 1500, q: 0.8, dur: 0.06, peak: 0.2 });
    tone({ t, type: 'triangle', freq: 120, freqEnd: 60, dur: 0.07, peak: 0.2 });
  },
  stamp(state) {
    // A rubber stamp coming down on each tile's performance review.
    const t = now();
    tone({ t, freq: 150, freqEnd: 52, dur: 0.13, peak: 0.45 });
    hiss({ t, filter: 'lowpass', freq: 900, dur: 0.06, peak: 0.28 });
    if (state === 'approved') tone({ t: t + 0.02, type: 'triangle', freq: 1046.5, dur: 0.12, peak: 0.07 });
    if (state === 'align') tone({ t: t + 0.02, type: 'triangle', freq: 784, dur: 0.1, peak: 0.05 });
  },
  invalid() {
    const t = now();
    tone({ t, type: 'square', freq: 140, dur: 0.08, peak: 0.07, lp: 900 });
    tone({ t: t + 0.12, type: 'square', freq: 120, dur: 0.12, peak: 0.07, lp: 900 });
  },
  boss() {
    const t = now();
    tone({ t, type: 'triangle', freq: 196, dur: 0.35, peak: 0.12, attack: 0.02 });
    tone({ t: t + 0.4, type: 'triangle', freq: 185, dur: 0.6, peak: 0.12, attack: 0.02 });
  },
  win() {
    // A short, slightly too cheerful corporate jingle.
    const t = now();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      tone({ t: t + i * 0.11, type: 'square', freq: f, dur: 0.12, peak: 0.15, lp: 3000 });
      tone({ t: t + i * 0.11, type: 'triangle', freq: f / 2, dur: 0.12, peak: 0.15 });
    });
    for (const f of [1046.5, 1318.5, 1568]) {
      tone({ t: t + 0.46, type: 'square', freq: f, dur: 0.5, peak: 0.08, lp: 2600 });
    }
  },
  print() {
    const t = now();
    tone({ t, type: 'sawtooth', freq: 58, dur: 1.1, peak: 0.07, attack: 0.08, lp: 300 });
    for (let i = 0; i < 10; i++) hiss({ t: t + 0.05 + i * 0.09, freq: 1400, q: 2, dur: 0.04, peak: 0.1 });
    hiss({ t: t + 0.95, freq: 3200, freqEnd: 800, dur: 0.22, peak: 0.13 });
  },
  jam() {
    // Starts printing, grinds, gives up, beeps sadly.
    const t = now();
    tone({ t, type: 'sawtooth', freq: 58, dur: 0.6, peak: 0.07, attack: 0.05, lp: 300 });
    for (let i = 0; i < 5; i++) hiss({ t: t + 0.05 + i * 0.09, freq: 1400, q: 2, dur: 0.04, peak: 0.1 });
    for (let i = 0; i < 6; i++) {
      tone({ t: t + 0.55 + i * 0.07, type: 'sawtooth', freq: rand(70, 95), dur: 0.06, peak: 0.12, lp: 700 });
      hiss({ t: t + 0.55 + i * 0.07, filter: 'lowpass', freq: 500, dur: 0.06, peak: 0.12 });
    }
    tone({ t: t + 1.0, type: 'sawtooth', freq: 220, freqEnd: 55, dur: 0.55, peak: 0.08, lp: 600 });
    tone({ t: t + 1.5, freq: 90, freqEnd: 40, dur: 0.15, peak: 0.4 });
    tone({ t: t + 1.75, type: 'square', freq: 493.9, dur: 0.12, peak: 0.05, lp: 2000 });
    tone({ t: t + 1.95, type: 'square', freq: 392, dur: 0.35, peak: 0.05, lp: 2000 });
  },
  punch() {
    // The time clock: ka-CHUNK, ding.
    const t = now();
    hiss({ t, filter: 'lowpass', freq: 1200, dur: 0.05, peak: 0.25 });
    tone({ t, freq: 110, freqEnd: 50, dur: 0.16, peak: 0.45 });
    tone({ t: t + 0.12, freq: 1568, dur: 0.5, peak: 0.06 });
  },
  stapler() {
    const t = now();
    hiss({ t, filter: 'highpass', freq: 2800, dur: 0.02, peak: 0.18 });
    tone({ t, freq: 220, freqEnd: 100, dur: 0.06, peak: 0.25 });
  },
  paper() {
    hiss({ freq: 2500, freqEnd: 900, q: 0.7, dur: 0.15, peak: 0.08 });
  },
  tick() {
    // The clock finally moves: one loud tick into the silence.
    const t = now();
    tone({ t, type: 'square', freq: 2200, dur: 0.02, peak: 0.12, lp: 5000 });
    tone({ t: t + 0.03, freq: 400, freqEnd: 200, dur: 0.05, peak: 0.15 });
  },
  drone(ms = 5000) {
    // The office hum sinks into something lower and wronger. Cuts out dead.
    const t = now();
    const end = t + ms / 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 1.8);
    g.gain.setValueAtTime(0.32, end - 0.03);
    g.gain.linearRampToValueAtTime(0, end);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, t);
    lp.frequency.linearRampToValueAtTime(320, end);
    lp.connect(g);
    g.connect(fxBus);
    const oscs = [41.2, 41.9, 61.7].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.94, end); // sagging
      o.connect(lp);
      return o;
    });
    // A thin whine just at the edge of hearing.
    const whine = ctx.createOscillator();
    whine.frequency.value = 2960;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, t);
    wg.gain.exponentialRampToValueAtTime(0.012, t + 3);
    wg.gain.setValueAtTime(0.012, end - 0.03);
    wg.gain.linearRampToValueAtTime(0, end);
    whine.connect(wg);
    wg.connect(fxBus);
    [...oscs, whine].forEach((o) => {
      o.start(t);
      o.stop(end + 0.05);
    });
  },
  heartbeat() {
    const t = now();
    tone({ t, freq: 62, freqEnd: 38, dur: 0.14, peak: 0.6, attack: 0.01 });
    tone({ t: t + 0.19, freq: 55, freqEnd: 34, dur: 0.18, peak: 0.42, attack: 0.01 });
  },
  lightOff() {
    // A ballast giving up: buzz, click, thunk.
    const t = now();
    tone({ t, type: 'sawtooth', freq: 120, dur: 0.18, peak: 0.05, lp: 500 });
    tone({ t: t + 0.2, type: 'square', freq: 2400, dur: 0.01, peak: 0.06, lp: 6000 });
    hiss({ t: t + 0.2, filter: 'lowpass', freq: 600, dur: 0.05, peak: 0.22 });
    tone({ t: t + 0.2, freq: 95, freqEnd: 42, dur: 0.12, peak: 0.32 });
  },
  snapBack() {
    // One loud tick, and the lights slam back on.
    const t = now();
    tone({ t, type: 'square', freq: 2200, dur: 0.025, peak: 0.2, lp: 6000 });
    tone({ t: t + 0.03, freq: 420, freqEnd: 180, dur: 0.07, peak: 0.3 });
    hiss({ t: t + 0.03, filter: 'lowpass', freq: 900, dur: 0.08, peak: 0.25 });
    tone({ t: t + 0.05, type: 'sawtooth', freq: 120, dur: 0.5, peak: 0.04, lp: 450 });
  },
  water() {
    let t = now();
    for (let i = 0; i < 3; i++) {
      tone({ t, freq: rand(500, 700), freqEnd: rand(900, 1200), dur: 0.06, peak: 0.08 });
      t += 0.09;
    }
  },
  sip() {
    hiss({ filter: 'lowpass', freq: 700, dur: 0.18, peak: 0.1, attack: 0.04 });
  },
  rankup() {
    // A fanfare for being slightly more important.
    const t = now();
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone({ t: t + i * 0.09, type: 'square', freq: f, dur: 0.1, peak: 0.1, lp: 3200 });
    });
    tone({ t: t + 0.5, type: 'triangle', freq: 523.25, dur: 0.6, peak: 0.12 });
    tone({ t: t + 0.5, type: 'square', freq: 1046.5, dur: 0.6, peak: 0.06, lp: 2600 });
  },
};

/** Play a named effect. Does nothing before Clock In or if audio is unavailable. */
export function play(name, arg) {
  // Effects only happen when the player does something, so it's safe to
  // queue one while sound is still waking up: it plays the moment it does.
  if (!ctx || ctx.state === 'closed' || document.hidden || !EFFECTS[name]) return;
  try {
    EFFECTS[name](arg);
  } catch (err) {
    console.warn('Sound failed:', name, err);
  }
}

/** For testing: play one of the ambient one-offs right now. */
export function playOneOff(name) {
  if (!ctx || !ONE_OFFS[name]) return;
  ONE_OFFS[name]();
}

/** For testing: a tap on the master output to measure loudness. */
export function debugTap() {
  if (!ctx) return null;
  const an = ctx.createAnalyser();
  an.fftSize = 2048;
  master.connect(an);
  return () => {
    const buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf);
    return Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
  };
}
