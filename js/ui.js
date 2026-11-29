import { CONFIG, shareUrl } from './config.js';
import * as L from './logic.js';
import { load, save } from './storage.js';
import * as Scene from './scene.js';
import { Floor } from './floor.js';
import * as Sound from './audio.js';
import * as Story from './story.js';
import { renderShareCard } from './sharecard.js';

const $ = (sel) => document.querySelector(sel);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const FLIP_MS = 400;
const STAGGER_MS = 180;

const KB_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
];

const STATE_LABEL = { [L.APPROVED]: 'approved', [L.ALIGN]: 'needs alignment', [L.SCOPE]: 'out of scope' };

const state = {
  total: 0,
  todayPuzzle: 0,
  puzzle: 0,
  entry: null,
  answer: '',
  len: 0,
  test: false,
  guesses: [],
  current: '',
  status: 'playing', // 'playing' | 'won' | 'lost'
  busy: false,
  dict: null,
  dictReady: null,
  atDesk: false, // false while on the main screen
  leaving: false, // true during the Clock In transition
};

let floor = null;
let skipFlight = null;

/**
 * Preview switches for testing, never saved:
 *   ?rank=CEO (or 0–5)       show the desk and floor at that career rank
 *   ?played=30               unlock the story as if you'd played 30 days
 *   ?when=night|weekend|weekday   force the time of day
 */
const preview = (() => {
  const q = new URLSearchParams(location.search);
  const out = {};
  const rank = q.get('rank');
  if (rank !== null) {
    const byName = L.RANKS.findIndex((r) => r.name.replace(/\s/g, '').toLowerCase() === rank.replace(/\s|%20/g, '').toLowerCase());
    const idx = byName >= 0 ? byName : Number(rank);
    if (Number.isInteger(idx) && idx >= 0 && idx < L.RANKS.length) out.rank = idx;
  }
  const played = q.get('played');
  if (played !== null && /^\d+$/.test(played)) out.played = Number(played);
  const when = q.get('when');
  if (['night', 'weekend', 'weekday'].includes(when)) out.when = when;
  return out;
})();

const extras = {
  finale: false,
  night: false,
  weekend: false,
  casual: false,
  konami: [],
  plantClicks: 0,
  rankUp: null, // set when today's result moved you up a rank
};
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** Game events. Sound listens to these. */
export const events = new EventTarget();
const emit = (type, detail = {}) => events.dispatchEvent(new CustomEvent(type, { detail }));

const SOUND_FOR = {
  key: (d) => Sound.play(d.key === 'ENTER' ? 'enter' : 'key'),
  tile: (d) => Sound.play('stamp', d.state),
  invalid: () => Sound.play('invalid'),
  boss: () => Sound.play('boss'),
  win: () => Sound.play('win'),
  print: () => Sound.play('print'),
  jam: () => Sound.play('jam'),
  share: () => Sound.play('stapler'),
  clockin: () => Sound.play('punch'),
  clockout: () => Sound.play('punch'),
  dialog: () => Sound.play('paper'),
};
for (const [type, fn] of Object.entries(SOUND_FOR)) events.addEventListener(type, (e) => fn(e.detail));

// ---------------------------------------------------------------- startup

init();

async function init() {
  bindChrome();
  floor = new Floor($('#floor-canvas'));
  floor.start();
  $('#floor-canvas').addEventListener('click', onFloorClick);
  if (new URLSearchParams(location.search).has('debug')) window.pmlg = { floor, state, extras, Scene, Sound };
  document.addEventListener('keydown', onPhysicalKey);
  setInterval(tick, 1000);
  applyTimeOfDay();
  applyCareer();

  let words;
  try {
    const res = await fetch('data/words.json');
    if (!res.ok) throw new Error(res.status);
    words = await res.json();
  } catch {
    showScreen(
      'Error 404',
      'The handbook is missing',
      "Couldn't load today's puzzle. Check your connection and refresh. If you opened index.html straight from a folder, run a local server instead (see README)."
    );
    readyLobby('The handbook is missing');
    return;
  }

  state.total = words.length;
  state.todayPuzzle = L.puzzleNumberFor(CONFIG.LAUNCH_DATE);
  let puzzle = state.todayPuzzle;
  const dayParam = new URLSearchParams(location.search).get('day');
  if (dayParam !== null && /^\d+$/.test(dayParam)) {
    puzzle = parseInt(dayParam, 10);
    state.test = true;
    $('#test-tag').hidden = false;
  }

  Scene.setCorkChart(currentStats().dist);

  if (puzzle < 1) {
    const days = 1 - puzzle;
    Scene.setCalendar('–', 'Puzzle calendar: not started yet');
    Scene.setMug(6);
    showScreen(
      'Calendar invite',
      'Onboarding begins soon',
      `The first buzzword arrives in ${days} day${days === 1 ? '' : 's'}. Please complete your mandatory waiting.`
    );
    readyLobby(`Onboarding begins in ${days} day${days === 1 ? '' : 's'}`);
    return;
  }
  if (puzzle > words.length) {
    // The end of the story: the clock finally says 5:00, and the note was yours.
    extras.finale = true;
    applyTimeOfDay();
    applyCareer();
    Scene.setCalendar('OOO', 'Calendar: out of office');
    Scene.setMug(0);
    showScreen(Story.FINALE.kicker, Story.FINALE.title, `${Story.FINALE.body} ${Story.FINALE.signoff}`);
    readyLobby('Out of office');
    return;
  }

  const entry = words.find((w) => w.puzzle === puzzle);
  state.puzzle = puzzle;
  state.entry = entry;
  state.answer = entry.word.toUpperCase();
  state.len = state.answer.length;
  state.dictReady = loadDictionary(state.len, words);

  restoreProgress();
  $('#tb-info').textContent = `${state.len} letters`;
  Scene.setCalendar(String(puzzle), `Desk calendar: puzzle number ${puzzle}`);
  buildBoard();
  buildKeyboard();
  renderAll();
  syncScene();
  $('#game').hidden = false;

  if (state.status !== 'playing') {
    if (!state.test) recordStats();
    $('#btn-result').hidden = false;
    $('#btn-result').textContent = state.status === 'won' ? 'Memo' : 'Invite';
  }

  applyCareer();
  applyStory();
  readyLobby(lobbySubtitle());
}

// ---------------------------------------------------------------- career and story

function careerNow() {
  const pts = preview.rank !== undefined ? L.RANKS[preview.rank].min : L.careerPoints(currentStats());
  return L.careerInfo(pts);
}

function daysPlayed() {
  return preview.played ?? currentStats().played;
}

/** Desk, boss, nameplate, floor and main screen all follow your career rank. */
function applyCareer() {
  const c = careerNow();
  const idx = c.index;
  Scene.setPlantWatered(load('settings', {}).plantWatered === todayKey());
  Scene.setRankDecor(idx);
  Scene.setBossStyle(idx >= 5 ? 'intern' : idx >= 3 ? 'friendly' : 'boss');
  Scene.setNameplate(extras.finale ? `B-6 · R. · ${c.rank}` : `B-6 · ______ · ${c.rank}`);
  const stats = currentStats();
  Scene.setEotm(idx >= 5 ? Story.EOTM.ceo : stats.maxStreak >= 7 ? Story.EOTM.streak : Story.EOTM.default);
  floor?.setMode({ rank: idx });
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#lobby-date').textContent = `${date} · ${c.rank}`;
}

/** Notes from R. and today's PIP. */
function applyStory() {
  const notes = Story.notesUnlocked(daysPlayed());
  const read = load('settings', {}).notesRead || 0;
  Scene.setNote(notes.length > 0, notes.length > read);
  Scene.setPip(!state.test && state.status === 'lost');
}

function openNote() {
  const notes = Story.notesUnlocked(daysPlayed());
  if (!notes.length) return;
  const settings = load('settings', {});
  const read = settings.notesRead || 0;
  // Show the oldest unread note, or the newest if you've read them all.
  const i = read < notes.length ? read : notes.length - 1;
  $('#note-text').textContent = notes[i].text;
  if (preview.played === undefined) save('settings', { ...settings, notesRead: Math.max(read, i + 1) });
  else extras.previewRead = i + 1;
  const stillUnread = notes.length > Math.max(read, i + 1);
  Scene.setNote(true, stillUnread);
  openDialog('#dlg-note');
}

/** Night (midnight to 4 AM), weekends and the finale change the floor and the sound. */
function applyTimeOfDay() {
  const now = new Date();
  const when = preview.when;
  extras.night = when ? when === 'night' : now.getHours() < 4;
  extras.weekend = when ? when === 'weekend' : now.getDay() === 0 || now.getDay() === 6;
  floor?.setMode({ night: extras.night && !extras.finale, weekend: extras.weekend, finale: extras.finale, casual: extras.casual });
  Scene.setNight(extras.night && !extras.finale);
  if (extras.finale) Scene.setClock('5:00');
  Sound.setQuiet(extras.finale ? 3 : extras.night ? 2 : extras.weekend ? 1 : 0);
}

// ---------------------------------------------------------------- easter eggs

function onFloorClick(e) {
  if (state.atDesk || state.leaving) return;
  const hit = floor.hitTest(e.clientX, e.clientY);
  if (hit === 'clock' && floor.strikeFive()) {
    Sound.play('tick');
    Sound.hush(2200);
    setTimeout(() => Sound.play('tick'), 2200);
  } else if (hit === 'cooler') {
    floor.coolerStare();
  }
}

async function onDeskClock() {
  if (extras.finale) return toast('It is 5:00. It will always be 5:00 now.');
  Sound.play('tick');
  Sound.hush(2600);
  await Scene.clockStrikesFive(2600);
  Sound.play('tick');
}

function onMug() {
  const left = Scene.getMugLeft();
  if (left <= 0) toast(Story.MUG_LINES.empty, 2200);
  else {
    const lines = Story.MUG_LINES.full;
    toast(lines[(Math.random() * lines.length) | 0]);
    Sound.play('sip');
  }
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function onPlant() {
  Scene.wigglePlant();
  if (load('settings', {}).plantWatered === todayKey()) return toast('Already watered today. It looks smug about it.');
  extras.plantClicks += 1;
  if (extras.plantClicks >= 10) {
    extras.plantClicks = 0;
    save('settings', { ...load('settings', {}), plantWatered: todayKey() });
    Scene.setPlantWatered(true);
    Sound.play('water');
    toast('The plant perks up. It is the only one here who appreciates you.', 2600);
  }
}

function onCalendar() {
  Sound.play('paper');
  Scene.flipCalendar(Story.CALENDAR_FLIP);
}

function trackKonami(key) {
  const seq = extras.konami;
  seq.push(key.length === 1 ? key.toLowerCase() : key);
  if (seq.length > KONAMI.length) seq.shift();
  if (!extras.casual && seq.join() === KONAMI.join()) {
    extras.casual = true;
    applyTimeOfDay();
    Sound.play('win');
  }
}

/** A one-line reaction to certain guesses. They still count normally. */
function secretReaction(guess) {
  const line = Story.SECRET_GUESSES[guess];
  if (!line || guess === state.answer || state.status !== 'playing') return;
  toast(line, 2400);
  if (guess === 'BOSS' && !bossShouldPeek()) {
    Scene.setBoss(true);
    Sound.play('boss');
    setTimeout(() => Scene.setBoss(bossShouldPeek()), 1400);
  }
}

// ---------------------------------------------------------------- main screen

function lobbySubtitle() {
  const label = state.test ? `Test puzzle #${state.puzzle}` : `Puzzle #${state.puzzle}`;
  const verdict =
    state.status === 'won'
      ? `Clocked out as ${L.titleFor(true, state.guesses.length)}`
      : state.status === 'lost'
        ? 'Taken offline'
        : state.guesses.length
          ? `${CONFIG.MAX_GUESSES - state.guesses.length} tries left`
          : `${state.len} letters`;
  return `${label} · ${verdict}`;
}

function readyLobby(subtitle) {
  $('#lobby-sub').textContent = subtitle;
  $('#btn-clockin').disabled = false;
}

/** Clock In: fly across the floor into the cubicle, then sit down. */
async function clockIn() {
  if (state.atDesk || state.leaving || $('#btn-clockin').disabled) return;
  state.leaving = true;
  Sound.start(); // first sound only ever starts here, inside the click
  emit('clockin');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const lobby = $('#lobby');
  const cubicle = $('#cubicle');
  lobby.classList.add('leaving');

  let skipped = false;
  if (!reduceMotion.matches) {
    skipFlight = () => {
      skipped = true;
      floor.skip();
    };
    lobby.addEventListener('pointerdown', skipFlight);
    $('#skip-hint').hidden = false;
    await floor.flyToDesk();
    lobby.removeEventListener('pointerdown', skipFlight);
    skipFlight = null;
    $('#skip-hint').hidden = true;
  }

  cubicle.hidden = false;
  if (!reduceMotion.matches && !skipped) cubicle.classList.add('arriving');
  if (skipped) lobby.classList.add('fast');
  lobby.classList.add('fade-out');
  await new Promise((r) => setTimeout(r, skipped ? 160 : reduceMotion.matches ? 320 : 480));

  lobby.hidden = true;
  floor.stop();
  cubicle.classList.remove('arriving');
  state.leaving = false;
  state.atDesk = true;
  emit('desk');
  arriveAtDesk();
}

/** Clock Out: rise out of the cubicle back to the office floor. */
async function clockOut() {
  if (!state.atDesk || state.leaving || state.busy) return;
  state.leaving = true;
  state.atDesk = false;
  emit('clockout');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const lobby = $('#lobby');
  const cubicle = $('#cubicle');

  if (state.puzzle) $('#lobby-sub').textContent = lobbySubtitle();
  lobby.classList.remove('leaving', 'fast');
  lobby.hidden = false;
  void lobby.offsetWidth; // let the browser see opacity 0 before fading in
  lobby.classList.remove('fade-out');
  floor.start();
  if (!reduceMotion.matches) await floor.flyOut();
  else await new Promise((r) => setTimeout(r, 320));

  cubicle.hidden = true;
  state.leaving = false;
  $('#btn-clockin').focus({ preventScroll: true });
}

function arriveAtDesk() {
  const settings = load('settings', {});
  if (!settings.seenHowTo) {
    openDialog('#dlg-help');
    save('settings', { ...settings, seenHowTo: true });
  } else if (state.puzzle && state.status !== 'playing') {
    openResult();
  }
}

async function loadDictionary(len, words) {
  try {
    const res = await fetch(`data/dict/${len}.txt`);
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    const set = new Set(text.split('\n').map((w) => w.trim().toUpperCase()).filter(Boolean));
    for (const w of words) set.add(w.word.toUpperCase());
    state.dict = set;
  } catch (err) {
    // Without the list the game still works: any guess of the right length counts.
    console.warn('Word list failed to load; accepting all guesses.', err);
    state.dict = null;
  }
}

/** Bring every prop in line with the current game state (no animation). */
function syncScene() {
  Scene.setMug(CONFIG.MAX_GUESSES - state.guesses.length);
  Scene.setBoss(bossShouldPeek());
  Scene.setPrinter(state.status);
}

function bossShouldPeek() {
  return state.status === 'playing' && state.guesses.length === CONFIG.MAX_GUESSES - 1;
}

// ---------------------------------------------------------------- progress

function progressKey() {
  return state.test ? [`test:${state.puzzle}`, 'session'] : ['progress', 'local'];
}

function restoreProgress() {
  const [key, kind] = progressKey();
  const saved = load(key, null, kind);
  if (!saved || saved.puzzle !== state.puzzle || !Array.isArray(saved.guesses)) return;
  const guesses = saved.guesses
    .filter((g) => typeof g === 'string' && g.length === state.len)
    .map((g) => g.toUpperCase())
    .slice(0, CONFIG.MAX_GUESSES);
  state.guesses = guesses;
  state.status = statusFor(guesses);
}

function saveProgress() {
  const [key, kind] = progressKey();
  save(key, { puzzle: state.puzzle, guesses: state.guesses }, kind);
}

function statusFor(guesses) {
  if (guesses.includes(state.answer)) return 'won';
  if (guesses.length >= CONFIG.MAX_GUESSES) return 'lost';
  return 'playing';
}

function currentStats() {
  return { ...L.emptyStats(), ...load('stats', {}) };
}

function recordStats() {
  const next = L.recordResult(currentStats(), state.puzzle, state.status === 'won', state.guesses.length);
  save('stats', next);
  Scene.setCorkChart(next.dist);
}

// ---------------------------------------------------------------- board

function buildBoard() {
  const board = $('#board');
  board.style.setProperty('--len', state.len);
  board.innerHTML = '';
  for (let r = 0; r < CONFIG.MAX_GUESSES; r++) {
    const row = document.createElement('div');
    row.className = 'row';
    row.setAttribute('role', 'group');
    for (let c = 0; c < state.len; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      row.appendChild(tile);
    }
    board.appendChild(row);
  }
}

function rowEl(i) {
  return $('#board').children[i];
}

function paintRow(i, letters, scores = null) {
  const row = rowEl(i);
  if (!row) return;
  const tiles = row.children;
  for (let c = 0; c < state.len; c++) {
    const ch = letters[c] || '';
    const tile = tiles[c];
    tile.textContent = ch;
    tile.classList.toggle('filled', !!ch);
    if (scores) {
      tile.dataset.state = scores[c];
      tile.setAttribute('aria-label', `${ch}, ${STATE_LABEL[scores[c]]}`);
    } else {
      delete tile.dataset.state;
      tile.setAttribute('aria-label', ch || 'empty');
    }
  }
  row.setAttribute('aria-label', `Guess ${i + 1}${letters ? `: ${letters}` : ''}`);
}

function renderAll() {
  for (let r = 0; r < CONFIG.MAX_GUESSES; r++) {
    const g = state.guesses[r];
    if (g) paintRow(r, g, L.scoreGuess(g, state.answer));
    else if (r === state.guesses.length && state.status === 'playing') paintRow(r, state.current);
    else paintRow(r, '');
  }
  renderKeyboard();
}

function renderCurrentRow(popIndex = -1) {
  const r = state.guesses.length;
  paintRow(r, state.current);
  if (popIndex >= 0) {
    const tile = rowEl(r).children[popIndex];
    tile.classList.remove('pop');
    void tile.offsetWidth;
    tile.classList.add('pop');
  }
}

/** Flip each tile in turn, then resolve. */
function revealRow(i, guess) {
  const scores = L.scoreGuess(guess, state.answer);
  const tiles = rowEl(i).children;
  if (reduceMotion.matches) {
    paintRow(i, guess, scores);
    // One stamp for the whole row, rather than a pile of them at once.
    emit('tile', { index: 0, state: scores.includes(L.APPROVED) ? L.APPROVED : scores.includes(L.ALIGN) ? L.ALIGN : L.SCOPE });
    return Promise.resolve(scores);
  }
  return new Promise((resolve) => {
    scores.forEach((s, c) => {
      setTimeout(() => {
        const tile = tiles[c];
        tile.classList.add('flip');
        setTimeout(() => {
          tile.dataset.state = s;
          tile.setAttribute('aria-label', `${guess[c]}, ${STATE_LABEL[s]}`);
          emit('tile', { index: c, state: s });
        }, FLIP_MS / 2);
        setTimeout(() => tile.classList.remove('flip'), FLIP_MS);
      }, c * STAGGER_MS);
    });
    setTimeout(() => {
      paintRow(i, guess, scores);
      resolve(scores);
    }, (scores.length - 1) * STAGGER_MS + FLIP_MS + 20);
  });
}

function shakeRow(i) {
  const row = rowEl(i);
  if (!row) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
  setTimeout(() => row.classList.remove('shake'), 450);
}

function hopRow(i) {
  if (reduceMotion.matches) return;
  [...rowEl(i).children].forEach((tile, c) => {
    setTimeout(() => {
      tile.classList.add('win');
      setTimeout(() => tile.classList.remove('win'), 520);
    }, c * 90);
  });
}

// ---------------------------------------------------------------- keyboard

function buildKeyboard() {
  const kb = $('#keyboard');
  kb.innerHTML = '';
  KB_ROWS.forEach((keys, r) => {
    const row = document.createElement('div');
    row.className = 'kb-row' + (r === 1 ? ' mid' : '');
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key' + (k.length > 1 ? ' wide' : '');
      btn.dataset.key = k;
      if (k === 'BACK') {
        btn.textContent = '⌫';
        btn.setAttribute('aria-label', 'Backspace');
        btn.style.fontSize = '20px';
      } else {
        btn.textContent = k === 'ENTER' ? 'Enter' : k;
      }
      btn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        pressKey(k);
      });
      row.appendChild(btn);
    }
    kb.appendChild(row);
  });
}

function renderKeyboard() {
  const states = L.keyboardStates(state.guesses, state.answer);
  document.querySelectorAll('.key').forEach((btn) => {
    const k = btn.dataset.key;
    if (k.length !== 1) return;
    if (states[k]) {
      btn.dataset.state = states[k];
      btn.setAttribute('aria-label', `${k}, ${STATE_LABEL[states[k]]}`);
    } else {
      delete btn.dataset.state;
      btn.setAttribute('aria-label', k);
    }
  });
}

function onPhysicalKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (state.leaving) {
    // Any key skips the Clock In transition.
    skipFlight?.();
    return;
  }
  if (!state.atDesk) trackKonami(e.key);
  const active = document.activeElement;
  const onButton = active && active.tagName === 'BUTTON' && !active.classList.contains('key');
  if (!state.atDesk) {
    if (e.key === 'Enter' && !onButton) {
      e.preventDefault();
      clockIn();
    }
    return;
  }
  if (e.key === 'Enter') {
    // A keyboard user who tabbed to a prop gets the prop; everyone else submits.
    if (onButton) return;
    e.preventDefault();
    pressKey('ENTER');
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    pressKey('BACK');
  } else if (/^[a-z]$/i.test(e.key)) {
    pressKey(e.key.toUpperCase());
  }
}

function pressKey(k) {
  if (!state.puzzle || !state.atDesk || state.status !== 'playing' || state.busy) return;
  if (k === 'ENTER') {
    emit('key', { key: k });
    return submitGuess();
  }
  if (k === 'BACK') {
    if (!state.current) return;
    state.current = state.current.slice(0, -1);
    emit('key', { key: k });
    return renderCurrentRow();
  }
  if (state.current.length >= state.len) return;
  state.current += k;
  emit('key', { key: k });
  renderCurrentRow(state.current.length - 1);
}

async function submitGuess() {
  const row = state.guesses.length;
  const guess = state.current;
  if (guess.length < state.len) {
    toast(`This deliverable needs ${state.len} letters`);
    shakeRow(row);
    emit('invalid', { reason: 'length' });
    return;
  }
  state.busy = true;
  await state.dictReady;
  if (state.dict && !state.dict.has(guess)) {
    state.busy = false;
    toast('Not in the company handbook');
    shakeRow(row);
    emit('invalid', { reason: 'word' });
    return;
  }

  state.guesses.push(guess);
  state.current = '';
  state.status = statusFor(state.guesses);
  saveProgress();
  Scene.setMug(CONFIG.MAX_GUESSES - state.guesses.length);
  emit('guess', { guess, index: row, remaining: CONFIG.MAX_GUESSES - state.guesses.length });

  await revealRow(row, guess);
  renderKeyboard();

  if (state.status === 'playing') {
    state.busy = false;
    renderCurrentRow();
    if (bossShouldPeek()) {
      Scene.setBoss(true);
      emit('boss');
    } else {
      secretReaction(guess);
    }
    return;
  }

  const won = state.status === 'won';
  if (!state.test) {
    const before = careerNow().index;
    recordStats();
    const after = careerNow().index;
    extras.rankUp = after > before ? L.RANKS[after].name : null;
    applyCareer();
    applyStory();
  }
  emit(won ? 'win' : 'loss', { guesses: state.guesses.length });
  $('#btn-result').textContent = won ? 'Memo' : 'Invite';

  if (won) {
    Scene.setBoss(false);
    hopRow(row);
    toast(`Promoted to ${L.titleFor(true, state.guesses.length)}`);
    await pause(700);
    emit('print');
    await Scene.playPrint();
  } else {
    Scene.setBoss(true, 'disappointed');
    toast(state.answer, 2600);
    emit('jam');
    await Scene.playJam();
    await pause(700); // let the sad beeps finish
    Scene.setBoss(false);
  }
  $('#btn-result').hidden = false;
  state.busy = false;
  openResult();
  if (extras.rankUp) setTimeout(() => Sound.play('rankup'), 500);
}

function pause(ms) {
  return new Promise((r) => setTimeout(r, reduceMotion.matches ? 0 : ms));
}

// ---------------------------------------------------------------- messages

function toast(msg, ms = 1600) {
  const el = document.createElement('div');
  el.className = 'toast-msg';
  el.textContent = msg;
  $('#toast').prepend(el);
  setTimeout(() => el.remove(), ms);
}

function showScreen(kicker, title, body) {
  $('#game').hidden = true;
  $('#screen-kicker').textContent = kicker;
  $('#screen-title').textContent = title;
  $('#screen-body').textContent = body;
  $('#screen-message').hidden = false;
}

// ---------------------------------------------------------------- dialogs

function bindChrome() {
  Scene.initScene({
    onHelp: () => openDialog('#dlg-help'),
    onStats: () => openStats(),
    onSound: () => openSoundPanel(),
    onPrinter: () => openResult(),
    onMug,
    onPlant,
    onCalendar,
    onClock: onDeskClock,
    onNote: openNote,
  });
  renderSound();
  bindSoundPanel();

  const click = (sel, fn) =>
    $(sel).addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      fn();
    });
  click('#btn-result', openResult);
  click('#btn-clockin', clockIn);
  click('#btn-clockout', clockOut);
  click('#lobby-help', () => openDialog('#dlg-help'));
  click('#lobby-stats', openStats);
  click('#lobby-sound', openSoundPanel);
  document.querySelectorAll('dialog').forEach((dlg) => {
    dlg.querySelector('.dlg-close').addEventListener('click', () => dlg.close());
    // Click on the dimmed backdrop closes the dialog.
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) {
        const r = dlg.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) dlg.close();
      }
    });
  });
}

// ---------------------------------------------------------------- sound panel

function bindSoundPanel() {
  for (const kind of ['ambience', 'effects']) {
    const input = $(`#vol-${kind}`);
    input.addEventListener('input', () => {
      Sound.updateSettings({ [kind]: Number(input.value) / 100 });
      renderSound();
    });
    // A sample of what the slider controls, once you let go.
    input.addEventListener('change', () => {
      if (kind === 'effects') Sound.play('stamp', 'approved');
    });
  }
  $('#btn-mute').addEventListener('click', () => {
    Sound.updateSettings({ muted: !Sound.getSettings().muted });
    renderSound();
  });
}

function openSoundPanel() {
  renderSound();
  openDialog('#dlg-sound');
}

/** Keep the speaker, the lobby button and the panel in step with the settings. */
function renderSound() {
  const s = Sound.getSettings();
  const audible = Sound.isAudible();
  Scene.setSpeaker(audible);
  const btn = $('#lobby-sound');
  btn.textContent = audible ? 'Sound: On' : 'Sound: Off';
  btn.setAttribute('aria-pressed', String(audible));
  for (const kind of ['ambience', 'effects']) {
    const pct = Math.round(s[kind] * 100);
    const input = $(`#vol-${kind}`);
    input.value = pct;
    input.style.setProperty('--fill', `${pct}%`);
    $(`#vol-${kind}-out`).textContent = `${pct}%`;
  }
  const mute = $('#btn-mute');
  mute.setAttribute('aria-pressed', String(s.muted));
  mute.textContent = s.muted ? 'Unmute all' : 'Mute all';
}

function openDialog(sel) {
  const dlg = $(sel);
  document.querySelectorAll('dialog[open]').forEach((d) => d !== dlg && d.close());
  if (!dlg.open) dlg.showModal();
  emit('dialog', { id: dlg.id });
}

function openStats() {
  const stats = currentStats();
  const winPct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  const streak = L.effectiveStreak(stats, state.todayPuzzle);
  const losses = stats.played - stats.wins;
  const rows = [...L.TITLES.map((t, i) => [t, stats.dist[i] || 0, i + 1]), ['Offline', losses, 0]];
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const finishedToday = !state.test && state.puzzle && state.status !== 'playing';
  const currentIdx = finishedToday ? (state.status === 'won' ? state.guesses.length : 0) : -1;

  $('#stats-body').innerHTML = `
    ${careerBlock()}
    <div class="stat-grid">
      <div><div class="stat-num">${stats.played}</div><div class="stat-label">Played</div></div>
      <div><div class="stat-num">${winPct}</div><div class="stat-label">Win %</div></div>
      <div><div class="stat-num">${streak}</div><div class="stat-label">Current streak</div></div>
      <div><div class="stat-num">${stats.maxStreak}</div><div class="stat-label">Best streak</div></div>
    </div>
    <h3>Titles earned</h3>
    <div class="dist">
      ${rows
        .map(
          ([label, n, idx]) => `
        <div class="dist-row${idx === currentIdx ? ' current' : ''}">
          <span>${label}</span>
          <span class="dist-bar" style="width:${Math.max(8, (n / max) * 100)}%">${n}</span>
        </div>`
        )
        .join('')}
    </div>
    ${state.test ? '<p class="small">Test puzzles never count toward stats.</p>' : ''}
    ${storyBoard()}
  `;
  openDialog('#dlg-stats');
}

/** Career progress, for the top of the performance review. */
function careerBlock() {
  const c = careerNow();
  const next = c.next ? `${c.toNext} point${c.toNext === 1 ? '' : 's'} to ${c.next}` : 'Top of the org chart. Nowhere left to climb';
  return `
    <div class="career">
      <p class="result-label">Career rank</p>
      <p class="career-rank">${escapeHtml(c.rank)} <span class="small">· ${c.points} pts</span></p>
      <div class="career-bar" role="img" aria-label="${Math.round(c.progress * 100)}% of the way to the next rank"><i style="width:${Math.round(c.progress * 100)}%"></i></div>
      <p class="career-next small">${next}.</p>
    </div>`;
}

/** The cork board: today's PIP and every note from R. so far. */
function storyBoard() {
  const notes = Story.notesUnlocked(daysPlayed());
  const pip = !state.test && state.status === 'lost';
  if (!notes.length && !pip) return '';
  return `
    <h3>Pinned to the cork board</h3>
    <div class="notes-list">
      ${pip ? `<p class="pip-note">${escapeHtml(Story.PIP)}</p>` : ''}
      ${notes
        .slice()
        .reverse()
        .map((n) => `<p>${escapeHtml(n.text)} ${Story.SIGNATURE}</p>`)
        .join('')}
    </div>`;
}

function openResult() {
  if (!state.puzzle || state.status === 'playing') return;
  const won = state.status === 'won';
  const n = state.guesses.length;
  const title = L.titleFor(won, n);
  const e = state.entry;
  const isLast = state.puzzle >= state.total && !state.test;
  const countdownLabel = isLast ? 'Out of office in' : 'Next buzzword in';
  const rankIdx = careerNow().index;
  const ps = `<p class="small">${escapeHtml((won ? Story.MEMO_PS : Story.INVITE_PS)[rankIdx])}</p>`;
  const rankUp = extras.rankUp
    ? `<p class="career-up"><b>Career update:</b> you are now ${escapeHtml(extras.rankUp)}. ${escapeHtml(Story.RANK_UP[extras.rankUp] || '')}</p>`
    : '';
  const organizer = rankIdx >= 4 ? 'You' : 'Your manager';

  const wordBlock = `
    <p class="result-label">${won ? 'Word of the day' : 'Agenda item'}</p>
    <p class="result-word">${escapeHtml(state.answer)}</p>
    <p class="result-def">${escapeHtml(e.definition)}</p>
    <p class="result-example">“${escapeHtml(e.example)}”</p>
    <div class="result-actions">
      <button type="button" class="btn" id="btn-share">Share</button>
      <button type="button" class="btn secondary" id="btn-card">Share card</button>
      <button type="button" class="btn secondary" id="btn-result-out">Clock out</button>
      <div class="countdown">${countdownLabel}<b id="countdown">${L.formatCountdown(L.msUntilMidnight())}</b></div>
    </div>
    ${ps}`;

  const dlg = $('#dlg-result');
  dlg.className = won ? 'dlg-memo' : 'dlg-invite';

  $('#result-body').innerHTML = won
    ? `
    <h2 id="result-title" class="memo-head">MEMO</h2>
    <dl class="memo-fields">
      <dt>TO:</dt><dd>You</dd>
      <dt>FROM:</dt><dd>Management</dd>
      <dt>RE:</dt><dd>Your promotion</dd>
    </dl>
    <hr class="memo-rule">
    <p>Effective immediately, you are promoted to</p>
    <p class="stamp">${escapeHtml(title)}</p>
    <p class="small">You solved today's buzzword in ${n}/${CONFIG.MAX_GUESSES}. Please do not let this go to your head.</p>
    ${rankUp}
    ${wordBlock}`
    : `
    <div class="invite-head"><span class="cal-icon" aria-hidden="true"></span><span>Meeting invite</span></div>
    <div class="invite-body">
      <h2 id="result-title" class="invite-title">Let's take this offline</h2>
      <dl class="invite-fields">
        <dt>When</dt><dd>Tomorrow, 9:00 AM (recurring)</dd>
        <dt>Where</dt><dd>Conference Room B (no windows)</dd>
        <dt>Organizer</dt><dd>${organizer}</dd>
        <dt>Result</dt><dd>X/${CONFIG.MAX_GUESSES}</dd>
      </dl>
      ${rankUp}
      ${wordBlock}
    </div>`;
  $('#btn-share').addEventListener('click', share);
  $('#btn-card').addEventListener('click', shareCard);
  $('#btn-result-out').addEventListener('click', clockOut);
  openDialog('#dlg-result');
}

async function share() {
  const text = L.shareText({
    puzzle: state.puzzle,
    guesses: state.guesses,
    answer: state.answer,
    won: state.status === 'won',
    maxGuesses: CONFIG.MAX_GUESSES,
    url: shareUrl(),
  });
  const ok = await copyText(text);
  emit('share', { ok });
  showShareNote(ok ? 'Copied to clipboard. Circle back tomorrow.' : "Couldn't copy. Your clipboard is in a meeting.");
}

/** The picture version: opens the phone's share sheet, or saves the image. */
async function shareCard() {
  const btn = $('#btn-card');
  btn.disabled = true;
  try {
    const opts = {
      puzzle: state.puzzle,
      guesses: state.guesses,
      answer: state.answer,
      won: state.status === 'won',
      maxGuesses: CONFIG.MAX_GUESSES,
      url: shareUrl(),
    };
    const blob = await renderShareCard({ ...opts, rank: careerNow().rank });
    if (!blob) throw new Error('no image');
    const name = `per-my-last-guess-${state.puzzle}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    emit('share', { ok: true });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: L.shareText(opts) });
        showShareNote('Card sent. Circle back tomorrow.');
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // they closed the share sheet
      }
    }
    // No share sheet here: save the picture instead.
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    showShareNote('Card saved to your downloads.');
  } catch {
    showShareNote("Couldn't make the card. The printer is out of toner.");
  } finally {
    btn.disabled = false;
  }
}

function showShareNote(msg) {
  const actions = document.querySelector('#dlg-result .result-actions');
  let note = document.querySelector('#share-note');
  if (!note) {
    note = document.createElement('p');
    note.id = 'share-note';
    note.className = 'small';
    note.setAttribute('role', 'status');
    actions.after(note);
  }
  note.textContent = msg;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    (document.querySelector('dialog[open]') || document.body).appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------------------------------------------------------------- clock

function tick() {
  const cd = $('#countdown');
  if (cd) cd.textContent = L.formatCountdown(L.msUntilMidnight());
  // At midnight, load the new puzzle, unless the player is mid-game at the desk.
  const idle = !state.atDesk || state.status !== 'playing';
  if (!state.test && idle && !state.leaving && state.total && L.puzzleNumberFor(CONFIG.LAUNCH_DATE) !== state.todayPuzzle) {
    location.reload();
  }
}
