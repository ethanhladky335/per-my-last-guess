// The cubicle: pixel-art props drawn with canvas, plus their little animations.
// Sprites are drawn at 1 canvas pixel per art pixel and scaled up by CSS
// (`--p` px per art pixel) with image-rendering: pixelated.

const INK = '#26262b';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion.matches ? Math.min(ms, 150) : ms));
const $ = (sel) => document.querySelector(sel);

// ------------------------------------------------------------ helpers

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.className = 'sprite';
  c.style.setProperty('--w', w);
  c.style.setProperty('--h', h);
  c.setAttribute('aria-hidden', 'true');
  return c;
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Draw a sprite from rows of characters. '.' is transparent. */
function drawMap(ctx, rows, palette, ox = 0, oy = 0) {
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch !== '.' && palette[ch]) rect(ctx, ox + x, oy + y, 1, 1, palette[ch]);
    });
  });
}

/** Small seeded random, so textures look the same on every visit. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noiseTexture(w, h, colors, seed, extra) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rand = rng(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      rect(ctx, x, y, 1, 1, colors[Math.floor(rand() * colors.length)]);
    }
  }
  if (extra) extra(ctx, rand);
  return `url(${c.toDataURL()})`;
}

// ------------------------------------------------------------ textures

function installTextures() {
  const root = document.documentElement.style;
  root.setProperty(
    '--tex-fabric',
    noiseTexture(8, 8, ['#878c93', '#8b9097', '#8b9097', '#80858c', '#91969d'], 7)
  );
  root.setProperty(
    '--tex-desk',
    noiseTexture(16, 8, ['#cdb98f', '#cdb98f', '#cdb98f', '#c8b389'], 11, (ctx, rand) => {
      // a couple of long wood-grain streaks
      for (let i = 0; i < 3; i++) {
        const y = Math.floor(rand() * 8);
        const x = Math.floor(rand() * 8);
        rect(ctx, x, y, 6 + Math.floor(rand() * 6), 1, '#c0aa7e');
      }
    })
  );
  root.setProperty('--tex-cork', noiseTexture(8, 8, ['#b88a53', '#a97b46', '#c49860', '#9d6f3c', '#b88a53'], 23));
  root.setProperty('--tex-ceiling', noiseTexture(8, 8, ['#d9dbd3', '#d4d6ce', '#dddfd7', '#cfd1c9'], 5));
}

// ------------------------------------------------------------ mug

let mugCtx;
let mugGold = false;
let mugLeft = 6;

function drawMug(remaining) {
  mugLeft = remaining;
  const ctx = mugCtx;
  ctx.clearRect(0, 0, 16, 16);
  // glass outline
  rect(ctx, 2, 2, 10, 14, INK);
  rect(ctx, 3, 3, 8, 12, '#dfe9ec'); // glass
  rect(ctx, 3, 3, 1, 12, '#f4fafb'); // highlight edge
  // handle
  rect(ctx, 12, 5, 3, 1, INK);
  rect(ctx, 14, 5, 1, 7, INK);
  rect(ctx, 12, 11, 3, 1, INK);
  // coffee
  const rows = Math.round((11 * remaining) / 6);
  if (rows > 0) {
    const top = 15 - rows;
    rect(ctx, 4, top, 7, rows, '#5a3a22');
    rect(ctx, 4, top, 7, 1, '#a97c50'); // crema line
    rect(ctx, 4, top + 1, 1, rows - 1, '#6d4729');
  }
  // rim
  rect(ctx, 2, 2, 10, 1, INK);
  rect(ctx, 3, 3, 8, 1, '#c8d6da');
  if (mugGold) {
    // Manager and up: a gold band with a little "#1"
    rect(ctx, 3, 10, 8, 3, '#d9a520');
    rect(ctx, 5, 10, 1, 3, '#fff3c4');
    rect(ctx, 7, 10, 1, 3, '#fff3c4');
    rect(ctx, 8, 10, 1, 1, '#fff3c4');
  }
}

export function getMugLeft() {
  return mugLeft;
}

export function setMug(remaining) {
  remaining = Math.max(0, Math.min(6, remaining));
  drawMug(remaining);
  const mug = $('#prop-mug');
  mug.setAttribute('aria-label', `Coffee mug: ${remaining} of 6 sips left`);
  mug.classList.toggle('steaming', remaining >= 3);
}

// ------------------------------------------------------------ boss

const BOSS_ROWS = [
  '.....HHHHHHHHHH.....',
  '...HHHHHHHHHHHHHH...',
  '..HHHSSSSSSSSSSHHH..',
  '..HHSSSSSSSSSSSSHH..',
  '..HSSSSSSSSSSSSSSH..',
  '.HSSBBBBSSSSBBBBSSH.',
  '.HSSSSSSSSSSSSSSSSH.',
  '.SGGGGGGSSSSGGGGGGS.',
  '.SGWWWWGGGGGGWWWWGS.',
  'SSGWWWWGSSSSGWWWWGSS',
  'SSGGGGGGSSSSGGGGGGSS',
  '.SSSSSSSSSSSSSSSSSS.',
  '.SSSSSSSSSSSSSSSSSS.',
  '..SSSSSSSSSSSSSSSS..',
];
const BOSS_PAL = { H: '#4a4038', S: '#e2b58c', B: '#3b322b', G: INK, W: '#ffffff', K: INK };
const HAND_ROWS = [
  'SSSSSSS..........SSSSSSS',
  'S.S.S.S..........S.S.S.S',
  'S.S.S.S..........S.S.S.S',
];

// At CEO the boss stops peeking; a nervous intern peeks at you instead.
const INTERN_ROWS = [
  '...HHHHHHHHHHHHH....',
  '..HHHHHHHHHHHHHHHH..',
  '..HHSHHSSSSHHSSSHH..',
  '..HSSSSSSSSSSSSSSH..',
  '..HSSSSSSSSSSSSSSH.D',
  '.HSSBBSSSSSSSSBBSSHD',
  '.HSSSSSSSSSSSSSSSSH.',
  '.SSSWWWSSSSSSWWWSSS.',
  '.SSSWWWSSSSSSWWWSSS.',
  'SSSSWWWSSSSSSWWWSSSS',
  'SSSSSSSSSSSSSSSSSSSS',
  '.SSSSSSSSSSSSSSSSSS.',
  '.SSSSSSSSSSSSSSSSSS.',
  '..SSSSSSSSSSSSSSSS..',
];
const INTERN_PAL = { H: '#c9a15a', S: '#f0c8a0', B: '#a5783a', W: '#ffffff', K: INK, D: '#8cc0ea' };

let bossCtx;
let bossTimer = null;
let bossStyle = 'boss'; // 'boss' | 'friendly' | 'intern'

function drawBoss(look) {
  bossCtx.clearRect(0, 0, 20, 14);
  if (bossStyle === 'intern') {
    const rows = INTERN_ROWS.map((r) => [...r]);
    for (const y of [7, 8, 9]) {
      rows[y][5 + look] = 'K';
      rows[y][14 + look] = 'K';
    }
    drawMap(bossCtx, rows.map((r) => r.join('')), INTERN_PAL);
    return;
  }
  const rows = BOSS_ROWS.map((r) => [...r]);
  if (bossStyle === 'friendly') {
    // Brows up: he's pleased to see you, or pretending to be.
    rows[5] = [...'.HSSSSSSSSSSSSSSSSH.'];
    rows[4] = [...'..HSBBBBSSSSBBBBSH..'];
  }
  for (const y of [8, 9]) {
    for (const base of [4, 14]) {
      rows[y][base + look] = 'K';
      rows[y][base + look + 1] = 'K';
    }
  }
  drawMap(bossCtx, rows.map((r) => r.join('')), BOSS_PAL);
}

/** Who peeks over the wall depends on your career rank. */
export function setBossStyle(style) {
  bossStyle = style;
  $('#boss').classList.toggle('nod', style === 'friendly');
  drawBoss(0);
}

export function setBoss(visible, mood = 'watch') {
  const boss = $('#boss');
  const hands = $('#boss-hands');
  boss.classList.toggle('peek', visible);
  hands.classList.toggle('peek', visible && bossStyle !== 'intern');
  boss.classList.toggle('disappointed', visible && mood === 'disappointed');
  clearInterval(bossTimer);
  bossTimer = null;
  if (visible && !reduceMotion.matches) {
    const looks = [-1, 0, 1, 0];
    let i = 0;
    bossTimer = setInterval(() => drawBoss(looks[i++ % looks.length]), 900);
  }
  drawBoss(0);
}

// ------------------------------------------------------------ printer

let printerCtx;

function drawPrinter(led) {
  const ctx = printerCtx;
  ctx.clearRect(0, 0, 30, 20);
  // paper waiting in the input tray
  rect(ctx, 7, 0, 16, 5, INK);
  rect(ctx, 8, 1, 14, 4, '#fffef8');
  rect(ctx, 9, 2, 9, 1, '#d6d6d0');
  // body
  rect(ctx, 0, 4, 30, 13, INK);
  rect(ctx, 1, 5, 28, 11, '#cfcfc8');
  rect(ctx, 1, 5, 28, 2, '#e4e4de');
  rect(ctx, 1, 14, 28, 2, '#b4b4ad');
  // output slot
  rect(ctx, 4, 10, 22, 2, '#3a3a40');
  // control panel
  rect(ctx, 23, 7, 5, 2, '#9c9c95');
  rect(ctx, 24, 7, 2, 2, led);
  // feet
  rect(ctx, 1, 17, 4, 2, INK);
  rect(ctx, 25, 17, 4, 2, INK);
}

const LED = { ok: '#3fbf4f', busy: '#f2c230', jam: '#e0352b' };

/** Show the finished state without animation (after a reload). */
export function setPrinter(status) {
  const p = $('#prop-printer');
  p.classList.remove('printing', 'jammed', 'printed', 'shake');
  if (status === 'won') p.classList.add('printed');
  if (status === 'lost') p.classList.add('jammed');
  drawPrinter(status === 'lost' ? LED.jam : LED.ok);
  p.disabled = status === 'playing';
  p.setAttribute('aria-label', status === 'won' ? 'Printer: read your promotion memo' : status === 'lost' ? 'Printer: jammed. Read the meeting invite' : 'Printer');
}

export async function playPrint() {
  const p = $('#prop-printer');
  drawPrinter(LED.busy);
  p.classList.add('printing');
  await wait(1100);
  p.classList.remove('printing');
  setPrinter('won');
}

export async function playJam() {
  const p = $('#prop-printer');
  drawPrinter(LED.busy);
  p.classList.add('shake');
  await wait(700);
  drawPrinter(LED.jam);
  setPrinter('lost');
  p.classList.add('shake');
  await wait(600);
  p.classList.remove('shake');
}

// ------------------------------------------------------------ speaker

let speakerCtx;

export function setSpeaker(on) {
  const ctx = speakerCtx;
  ctx.clearRect(0, 0, 19, 16);
  rect(ctx, 0, 0, 12, 16, INK);
  rect(ctx, 1, 1, 10, 14, '#4b4e55');
  rect(ctx, 1, 1, 10, 1, '#62666e');
  // tweeter
  rect(ctx, 5, 3, 2, 2, '#2a2c31');
  // woofer
  rect(ctx, 3, 7, 6, 6, '#2a2c31');
  rect(ctx, 2, 8, 8, 4, '#2a2c31');
  rect(ctx, 5, 9, 2, 2, '#7a7e86');
  if (on) {
    rect(ctx, 14, 6, 1, 4, INK);
    rect(ctx, 16, 4, 1, 8, INK);
    rect(ctx, 15, 5, 1, 1, INK);
    rect(ctx, 15, 10, 1, 1, INK);
    rect(ctx, 18, 3, 1, 10, INK);
    rect(ctx, 17, 2, 1, 1, INK);
    rect(ctx, 17, 13, 1, 1, INK);
  } else {
    const red = '#d8342a';
    for (let i = 0; i < 5; i++) {
      rect(ctx, 13 + i, 6 + i, 1, 1, red);
      rect(ctx, 17 - i, 6 + i, 1, 1, red);
    }
  }
  const btn = $('#prop-speaker');
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', `Speaker settings (desk speaker, sound ${on ? 'on' : 'off'})`);
}

// ------------------------------------------------------------ calendar, cork board

/** Tiny bar chart pinned to the cork board mirrors the player's titles. */
export function setCorkChart(dist) {
  const bars = document.querySelectorAll('#cork-chart i');
  const max = Math.max(1, ...dist);
  bars.forEach((bar, i) => {
    const v = dist[i] || 0;
    bar.style.height = `${Math.max(12, Math.round((v / max) * 100))}%`;
  });
}

// ------------------------------------------------------------ static decorations

const POT_ROWS = [
  '...KKKKKKKK...',
  '..KPPPPPPPPK..',
  '..KQQQQQQQQK..',
  '...KPPPPPPK...',
  '...KPPPPPPK...',
  '...KPPPPPPK...',
  '....KPPPPK....',
  '....KKKKKK....',
];
const PLANT_TOPS = [
  // 0: droopy, the default state of office plants
  [
    '......L.......',
    '....L.L..L....',
    '...LL.LL.LL...',
    '..LDL.DL.LDL..',
    '.LD..LDLL..DY.',
    'L....DLD....Y.',
    'Y...LD.DL....Y',
    '....D...D.....',
  ],
  // 1: perked up
  [
    '..L...L...L...',
    '..LL..L..LL...',
    '...LL.L.LL....',
    '.L..LDLDL..L..',
    '.LL..DLD..LL..',
    '..LL.DLD.LL...',
    '....LDLDL.....',
    '.....DLD......',
  ],
  // 2: flowering
  [
    '..F...W...F...',
    '..LL..L..LL...',
    '...LL.L.LL....',
    '.F..LDLDL..F..',
    '.LL..DLD..LL..',
    '..LL.DLD.LL...',
    '....LDLDL.....',
    '.....DLD......',
  ],
];
const PLANT_PAL = { L: '#4f8a3c', D: '#3a6a2c', Y: '#8ea84a', P: '#b5603a', Q: '#934a2b', K: INK, F: '#e86a8a', W: '#f6d84a' };
let plantCtx;

function drawPlant(ctx, level) {
  ctx.clearRect(0, 0, 14, 16);
  drawMap(ctx, PLANT_TOPS[level], PLANT_PAL);
  drawMap(ctx, POT_ROWS, PLANT_PAL, 0, 8);
}

function drawLamp(ctx) {
  // A green banker's lamp: Director and up.
  rect(ctx, 1, 0, 12, 5, INK);
  rect(ctx, 2, 1, 10, 3, '#2f7a4a');
  rect(ctx, 2, 1, 10, 1, '#4fa36a');
  rect(ctx, 3, 5, 8, 1, '#fff3c4');
  rect(ctx, 6, 5, 2, 8, '#c9a227');
  rect(ctx, 3, 13, 8, 3, INK);
  rect(ctx, 4, 13, 6, 2, '#c9a227');
}

function drawPoster(ctx) {
  // A sunset over mountains, every motivational poster ever.
  const bands = ['#f3b562', '#f08a4b', '#d9614c', '#9c4a6b', '#5a3b6b'];
  rect(ctx, 0, 0, 24, 22, INK);
  bands.forEach((c, i) => rect(ctx, 1, 1 + i * 3, 22, 3, c));
  rect(ctx, 1, 16, 22, 5, '#3b2d4d');
  rect(ctx, 10, 6, 4, 2, '#ffe08a'); // sun
  rect(ctx, 9, 7, 6, 1, '#ffe08a');
  const ridge = [16, 15, 13, 11, 10, 9, 10, 12, 13, 12, 10, 8, 7, 8, 9, 11, 12, 13, 14, 13, 12, 13, 15, 16];
  ridge.forEach((top, x) => x > 0 && x < 23 && rect(ctx, x, top, 1, 21 - top, '#2b2238'));
  rect(ctx, 11, 7, 1, 1, '#f6f2e8'); // snowcap
}

function drawSilhouette(ctx) {
  rect(ctx, 0, 0, 12, 12, '#cfd4da');
  rect(ctx, 4, 2, 4, 4, '#8d949c');
  rect(ctx, 2, 7, 8, 5, '#8d949c');
}

// ------------------------------------------------------------ setup

// ------------------------------------------------------------ career and story props

let plantLevel = 0;
let plantWatered = false;

/** Desk upgrades by career rank: 0 Intern … 5 CEO. */
export function setRankDecor(idx) {
  plantLevel = idx >= 4 ? 2 : idx >= 1 ? 1 : 0;
  drawPlant(plantCtx, plantWatered ? Math.max(1, plantLevel) : plantLevel);
  mugGold = idx >= 2;
  drawMug(mugLeft);
  $('#deco-cert').hidden = idx < 3;
  $('#deco-lamp').hidden = idx < 3;
  const plate = $('#nameplate');
  plate.classList.toggle('brass', idx >= 2 && idx < 5);
  plate.classList.toggle('gold', idx >= 5);
}

export function setNameplate(text) {
  $('#nameplate').textContent = text;
}

export function setEotm(text) {
  $('#eotm-name').textContent = text;
}

export function setPlantWatered(watered) {
  plantWatered = watered;
  drawPlant(plantCtx, watered ? Math.max(1, plantLevel) : plantLevel);
}

export function wigglePlant() {
  const p = $('#deco-plant');
  p.classList.remove('wiggle');
  void p.offsetWidth;
  p.classList.add('wiggle');
}

export function setClock(text) {
  $('#clock-face').textContent = text;
  $('#prop-clock').setAttribute('aria-label', `Wall clock: ${text}`);
}

/** How long the 5:00 moment lasts, start to snap-back. */
export const FIVE_MS = 6000;

/**
 * 5:00, at last. Then, not. About six seconds: the lights die one by one,
 * the dark creeps in around the monitor, a heartbeat, the screen glitches and
 * someone asks if you're still here. Then a tick and it's 4:59 again.
 * `fx` gets called at each beat so the caller can play the matching sound.
 * Resolves false if the moment was already playing.
 */
export async function clockStrikesFive(fx = {}) {
  const clock = $('#prop-clock');
  if (clock.classList.contains('five')) return false;
  const body = document.body;
  const monitor = $('#monitor');
  const ghost = $('#screen-ghost');
  const lights = [...document.querySelectorAll('.beyond .light')];
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));

  setClock('5:00');
  clock.classList.add('five');
  body.classList.add('after-hours');

  // Lights out, far end first.
  [2, 0, 1].forEach((i, n) => {
    at(500 + n * 550, () => {
      lights[i]?.classList.add('dying');
      fx.lightOut?.();
    });
    at(920 + n * 550, () => lights[i]?.classList.replace('dying', 'dead'));
  });
  // A heartbeat in the dark.
  for (let ms = 2100; ms < 5000; ms += 820) at(ms, () => fx.beat?.());
  at(2500, () => monitor.classList.add('glitch'));
  at(3700, () => ghost.classList.add('show'));
  at(3950, () => ghost.classList.remove('show'));
  // Dead silence, then the snap.
  at(5100, () => {
    monitor.classList.remove('glitch');
    fx.silence?.();
  });
  await new Promise((r) => at(FIVE_MS - 300, r));

  body.classList.add('snap-back');
  body.classList.remove('after-hours');
  lights.forEach((l) => l.classList.remove('dying', 'dead'));
  clock.classList.remove('five');
  setClock('4:59');
  fx.snap?.();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  body.classList.remove('snap-back');
  return true;
}

export function setNote(visible, unread) {
  const n = $('#prop-note');
  n.hidden = !visible;
  n.classList.toggle('unread', unread);
  n.setAttribute('aria-label', unread ? 'A new note from R.' : 'Notes from R.');
}

export function setPip(visible) {
  $('#prop-cork .pip').hidden = !visible;
}

let calendarText = ['PUZZLE', '–'];

export function setCalendar(text, label) {
  calendarText = ['PUZZLE', text];
  $('#cal-head').textContent = 'PUZZLE';
  $('#cal-num').textContent = text;
  $('#prop-calendar').setAttribute('aria-label', label);
}

export async function flipCalendar({ head, foot, num }) {
  const cal = $('#prop-calendar');
  if (cal.classList.contains('flipped')) return;
  cal.classList.add('flipped');
  $('#cal-head').textContent = head;
  $('#cal-num').textContent = num;
  cal.dataset.foot = foot;
  await new Promise((r) => setTimeout(r, 3000));
  cal.classList.remove('flipped');
  [$('#cal-head').textContent, $('#cal-num').textContent] = calendarText;
}

export function setNight(on) {
  document.body.classList.toggle('night', on);
}

export function initScene({ onHelp, onStats, onSound, onPrinter, onMug, onPlant, onCalendar, onClock, onNote }) {
  installTextures();

  const mug = makeCanvas(16, 16);
  mugCtx = mug.getContext('2d');
  $('#prop-mug').prepend(mug);

  const boss = makeCanvas(20, 14);
  bossCtx = boss.getContext('2d');
  $('#boss').appendChild(boss);
  const hands = makeCanvas(24, 3);
  drawMap(hands.getContext('2d'), HAND_ROWS, BOSS_PAL);
  $('#boss-hands').appendChild(hands);
  drawBoss(0);

  const printer = makeCanvas(30, 20);
  printerCtx = printer.getContext('2d');
  $('#prop-printer').prepend(printer);
  drawPrinter(LED.ok);

  const speaker = makeCanvas(19, 16);
  speakerCtx = speaker.getContext('2d');
  $('#prop-speaker').prepend(speaker);

  const plant = makeCanvas(14, 16);
  plantCtx = plant.getContext('2d');
  drawPlant(plantCtx, 0);
  $('#deco-plant').appendChild(plant);

  const lamp = makeCanvas(14, 16);
  drawLamp(lamp.getContext('2d'));
  $('#deco-lamp').appendChild(lamp);

  const poster = makeCanvas(24, 22);
  drawPoster(poster.getContext('2d'));
  $('#deco-poster').prepend(poster);

  const sil = makeCanvas(12, 12);
  drawSilhouette(sil.getContext('2d'));
  $('#deco-eotm .eotm-photo').appendChild(sil);

  const click = (sel, fn) =>
    $(sel).addEventListener('click', (e) => {
      // A mouse or touch click shouldn't leave focus on the prop, or the
      // next Enter (to submit a guess) would press it again.
      if (e.detail > 0) e.currentTarget.blur();
      fn(e);
    });
  click('#prop-sticky', onHelp);
  click('#prop-cork', onStats);
  click('#prop-speaker', onSound);
  click('#prop-printer', onPrinter);
  click('#prop-mug', onMug);
  click('#deco-plant', onPlant);
  click('#prop-calendar', onCalendar);
  click('#prop-clock', onClock);
  click('#prop-note', onNote);
}
