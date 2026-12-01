// The main screen: an open-plan office floor drawn as pixel art on a canvas.
// The world is W×H art pixels. A camera (centre + zoom) decides which part is
// on screen; Clock In flies the camera across the floor and down into the
// player's cubicle.

const W = 400;
const H = 240;
const INK = '#26262b';

const ROW_Y = [92, 140, 190]; // top of each cubicle row's interior
const COLS = [12, 56, 100, 144, 212, 256, 300, 344];
const CW = 44; // cubicle width
const DEPTH = 16; // visible interior strip above the front panel
const FRONT_H = 20; // front panel height
const TARGET = { row: 1, col: 5 }; // the player's cubicle
const LIGHTS = [24, 104, 184, 264, 344];
const COOLER_X = 194;

const SKIN = ['#e2b58c', '#c68b5e', '#8d5a3b', '#f0c8a0', '#a86f48'];
const HAIR = ['#3b2a20', '#1f1b1a', '#7a4b2a', '#c9a15a', '#5a5a5a', '#9c3b28'];
const SHIRT = ['#7f9cc4', '#c47f7f', '#e8e4d8', '#7fae8a', '#b49ac9', '#d9b36a', '#6b7a8f'];
const SCREENS = ['#9fd3c7', '#a9c4e8', '#c8e6a0', '#e8e0a8', '#b7d7f0'];

// Who sits where, and what they do.
const SEATED = [
  { row: 0, col: 0, kind: 'type' },
  { row: 0, col: 2, kind: 'type' },
  { row: 0, col: 3, kind: 'still' },
  { row: 0, col: 5, kind: 'prairie', phase: 4 },
  { row: 0, col: 7, kind: 'type' },
  { row: 1, col: 0, kind: 'still' },
  { row: 1, col: 1, kind: 'type' },
  { row: 1, col: 3, kind: 'prairie', phase: 0 },
  { row: 1, col: 4, kind: 'type' },
  { row: 1, col: 7, kind: 'stretch', phase: 2 },
  { row: 2, col: 1, kind: 'type' },
  { row: 2, col: 2, kind: 'still' },
  { row: 2, col: 4, kind: 'stretch', phase: 6 },
  { row: 2, col: 6, kind: 'type' },
].map((p, i) => ({
  ...p,
  phase: p.phase ?? i * 0.37,
  skin: SKIN[i % SKIN.length],
  hair: HAIR[(i * 3) % HAIR.length],
  shirt: SHIRT[(i * 2) % SHIRT.length],
}));

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const zoomLerp = (a, b, t) => a * (b / a) ** t;

function rect(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ------------------------------------------------------------ static scenery

// 3×5 digits for the wall clock
const DIGITS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};
const CLOCK = { x: 291, y: 35, w: 19, h: 11 };

function drawClock(c, text, color) {
  rect(c, CLOCK.x, CLOCK.y, CLOCK.w, CLOCK.h, '#9a9c9a');
  rect(c, CLOCK.x + 1, CLOCK.y + 1, CLOCK.w - 2, CLOCK.h - 2, '#1d1d21');
  let x = CLOCK.x + 3;
  const y = CLOCK.y + 3;
  for (const ch of text) {
    if (ch === ':') {
      rect(c, x, y + 1, 1, 1, color);
      rect(c, x, y + 3, 1, 1, color);
      x += 2;
      continue;
    }
    DIGITS[ch].forEach((row, dy) => [...row].forEach((b, dx) => b === '1' && rect(c, x + dx, y + dy, 1, 1, color)));
    x += 4;
  }
}

/** Whiteboard: a chart heading the wrong way, and an org chart with you on it. */
function drawWhiteboard(c, rank) {
  rect(c, 129, 33, 74, 30, INK);
  rect(c, 130, 34, 72, 28, '#f7f8f3');
  rect(c, 129, 63, 74, 2, '#9a9c9a');
  // falling chart, left half
  const pts = [8, 10, 9, 13, 15, 14, 18, 22];
  pts.forEach((p, i) => i && rect(c, 133 + i * 4, 34 + Math.min(p, pts[i - 1]) + 2, 4, Math.abs(p - pts[i - 1]) + 1, '#d23a2e'));
  rect(c, 134, 58, 32, 1, INK);
  rect(c, 134, 38, 1, 21, INK);
  // org chart, right half: six levels, your box climbs with your rank
  const levels = 6;
  for (let lvl = 0; lvl < levels; lvl++) {
    const y = 58 - lvl * 4; // Intern at the bottom, CEO on top
    const count = levels - lvl;
    const w = count * 5 - 1;
    const x0 = 186 - Math.floor(w / 2);
    for (let i = 0; i < count; i++) {
      const isYou = lvl === rank && i === count - 1;
      rect(c, x0 + i * 5, y, 4, 2, isYou ? '#e8b400' : '#3e6fa8');
    }
    if (lvl < levels - 1) rect(c, 186, y - 2, 1, 2, '#9aa3a8');
  }
}

function drawStatic(c, mode) {
  const rand = rng(1234);

  // Ceiling tiles
  rect(c, 0, 0, W, 26, '#d3d5cd');
  for (let x = 0; x < W; x += 20) rect(c, x, 0, 1, 26, '#c2c4bc');
  rect(c, 0, 12, W, 1, '#c2c4bc');
  rect(c, 0, 25, W, 1, '#a9aca4');

  // Back wall
  rect(c, 0, 26, W, 48, '#d8c9a8');
  rect(c, 0, 26, W, 2, '#c4b493');
  rect(c, 0, 72, W, 2, '#9c8f73');

  // Windows with blinds and a bleak skyline
  for (const wx of [22, 316]) {
    rect(c, wx - 1, 32, 64, 30, INK);
    rect(c, wx, 33, 62, 28, '#aab8c0');
    const skyline = [8, 12, 12, 5, 5, 9, 14, 14, 7, 7, 10, 3, 3, 11, 11, 6];
    skyline.forEach((h, i) => rect(c, wx + i * 4, 61 - h, 4, h, '#8794a0'));
    for (let y = 34; y < 50; y += 3) rect(c, wx, y, 62, 1, '#d7dde0');
    rect(c, wx, 50, 62, 1, '#9aa3a8');
  }

  drawWhiteboard(c, mode.rank);

  // Wall clock, stuck at 4:59 (until the very end)
  drawClock(c, mode.finale ? '5:00' : '4:59', mode.finale ? '#7dff8a' : '#ff4a3a');

  // A motivational banner
  rect(c, 214, 36, 38, 9, '#3f6f6a');
  rect(c, 215, 37, 36, 7, '#4f8a82');
  for (let i = 0; i < 7; i++) rect(c, 218 + i * 4, 39, 3, 3, '#f5f7ef');

  // Door with an exit sign
  rect(c, 262, 40, 26, 34, INK);
  rect(c, 263, 41, 24, 33, '#9a6b3f');
  rect(c, 265, 43, 20, 14, '#a8784a');
  rect(c, 283, 56, 2, 2, '#e6c46a');
  rect(c, 268, 33, 14, 5, '#2f8f4a');
  rect(c, 269, 34, 12, 3, '#7fe0a0');

  // Carpet
  rect(c, 0, 74, W, H - 74, '#3f6f6a');
  const speckles = ['#3a6762', '#44756f', '#41726c', '#386560'];
  for (let y = 74; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (rand() < 0.18) rect(c, x, y, 1, 1, speckles[(rand() * speckles.length) | 0]);
    }
  }
  for (let y = 78; y < H; y += 6) {
    for (let x = (y / 6) % 2 ? 3 : 0; x < W; x += 6) rect(c, x, y, 1, 1, '#36615c');
  }

  // Potted plants by the wall
  for (const px of [4, 386]) drawPlant(c, px, 90);

  // Water cooler in the gap between cubicle blocks
  drawCooler(c, COOLER_X, 90);

  // Cubicle rows, back to front
  ROW_Y.forEach((y, r) => {
    COLS.forEach((x, col) => {
      const target = r === TARGET.row && col === TARGET.col;
      const occupied = SEATED.some((p) => p.row === r && p.col === col);
      drawCubicle(c, x, y, { target, occupied, rand, gold: mode.rank >= 5, screen: SCREENS[(r * 3 + col) % SCREENS.length] });
    });
    // shadow along the floor in front of each row
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(COLS[0], y + DEPTH + FRONT_H, 4 * CW, 2);
    c.fillRect(COLS[4], y + DEPTH + FRONT_H, 4 * CW, 2);
  });

  // Copier in the front aisle gap
  rect(c, 190, 202, 20, 20, INK);
  rect(c, 191, 203, 18, 18, '#cfcfc8');
  rect(c, 191, 203, 18, 4, '#e4e4de');
  rect(c, 193, 209, 14, 2, '#3a3a40');
  rect(c, 205, 205, 2, 1, '#3fbf4f');
}

function drawPlant(c, x, footY) {
  const y = footY - 18;
  const L = '#4f8a3c';
  const D = '#3a6a2c';
  rect(c, x + 4, y, 2, 3, L);
  rect(c, x + 1, y + 2, 3, 2, D);
  rect(c, x + 6, y + 2, 3, 2, L);
  rect(c, x, y + 4, 4, 2, L);
  rect(c, x + 6, y + 4, 4, 2, D);
  rect(c, x + 3, y + 3, 4, 6, D);
  rect(c, x + 1, y + 9, 8, 1, INK);
  rect(c, x + 2, y + 10, 6, 8, '#b5603a');
  rect(c, x + 2, y + 10, 6, 1, '#934a2b');
}

function drawCooler(c, x, footY) {
  const y = footY - 26;
  rect(c, x + 3, y, 4, 1, '#3e6fa8');
  rect(c, x + 1, y + 1, 8, 9, '#8cc0ea');
  rect(c, x + 1, y + 1, 8, 2, '#b4d8f4');
  rect(c, x + 2, y + 3, 1, 6, '#c6e3f7');
  rect(c, x + 3, y + 10, 4, 1, '#5c8fc4');
  rect(c, x, y + 11, 10, 15, INK);
  rect(c, x + 1, y + 12, 8, 13, '#e6e8e6');
  rect(c, x + 1, y + 12, 8, 1, '#f6f7f6');
  rect(c, x + 3, y + 14, 1, 2, '#d23a2e');
  rect(c, x + 6, y + 14, 1, 2, '#3e6fa8');
  rect(c, x + 2, y + 18, 6, 1, '#9a9c9a');
}

function drawCubicle(c, x, y, { target, occupied, rand, screen, gold }) {
  // Back partition, seen from the front
  rect(c, x, y, CW, 7, '#737880');
  rect(c, x, y, CW, 1, '#b9bdc2');
  // Floor inside
  rect(c, x + 1, y + 7, CW - 2, DEPTH - 7, '#35605b');
  // Desk along the back, with a return on the right
  rect(c, x + 1, y + 7, CW - 2, 5, '#cdb98f');
  rect(c, x + 1, y + 12, CW - 2, 1, '#a8936a');
  rect(c, x + CW - 10, y + 7, 9, 8, '#cdb98f');
  rect(c, x + CW - 10, y + 15, 9, 1, '#a8936a');
  // Side partitions' top rails
  rect(c, x, y, 1, DEPTH, '#b9bdc2');
  rect(c, x + CW - 1, y, 1, DEPTH, '#b9bdc2');

  // Monitor, screen facing us
  rect(c, x + 16, y + 1, 12, 8, INK);
  rect(c, x + 17, y + 2, 10, 5, target ? '#e9efe6' : screen);
  if (target) {
    // a tiny game grid on the player's screen
    const cols = ['#1c58d6', '#ee7a0e', '#5a5e66'];
    for (let i = 0; i < 4; i++) rect(c, x + 18 + i * 2, y + 3, 1, 1, cols[i % 3]);
    for (let i = 0; i < 4; i++) rect(c, x + 18 + i * 2, y + 5, 1, 1, '#c9ccc3');
    rect(c, x + 26, y + 1, 3, 3, '#f6d84a'); // sticky note
  } else {
    rect(c, x + 18, y + 3, 4, 1, 'rgba(255,255,255,0.5)');
  }
  rect(c, x + 21, y + 9, 2, 1, INK);
  rect(c, x + 19, y + 10, 6, 1, INK);
  rect(c, x + 17, y + 11, 10, 1, '#e7e0cd'); // keyboard

  // Desk clutter
  if (rand() < 0.7) {
    rect(c, x + 4, y + 8, 6, 3, '#fffef8');
    rect(c, x + 4, y + 9, 6, 1, '#d6d6d0');
  }
  if (target || rand() < 0.5) {
    rect(c, x + CW - 7, y + 8, 3, 3, target ? '#dfe9ec' : '#fffef8');
    rect(c, x + CW - 7, y + 9, 3, 2, '#5a3a22');
  }
  if (rand() < 0.4) rect(c, x + 11, y + 8, 3, 3, '#4f8a3c');

  // Chair. Seated coworkers hide it; it shows round their legs when they stand.
  const cx = target ? x + 24 : x + 18;
  rect(c, cx, y + 10, 8, 6, '#2f3238');
  rect(c, cx + 1, y + 11, 6, 1, '#45484f');
  if (occupied) rect(c, cx + 3, y + 15, 2, 1, '#1f2126'); // the post under the seat

  // Front partition
  rect(c, x, y + DEPTH, CW, FRONT_H, '#8b9097');
  for (let i = 0; i < 40; i++) {
    rect(c, x + 1 + ((rand() * (CW - 2)) | 0), y + DEPTH + 3 + ((rand() * (FRONT_H - 3)) | 0), 1, 1, rand() < 0.5 ? '#858a91' : '#91969d');
  }
  rect(c, x, y + DEPTH, CW, 2, '#c3c6ca');
  rect(c, x, y + DEPTH + 2, CW, 1, '#6f747b');
  rect(c, x, y + DEPTH, 1, FRONT_H, '#6f747b');
  rect(c, x + CW - 1, y + DEPTH, 1, FRONT_H, '#6f747b');
  // Nameplate
  rect(c, x + 18, y + DEPTH + 7, 8, 3, target ? (gold ? '#ffd23a' : '#f6d84a') : '#e8dcc0');
  rect(c, x + 19, y + DEPTH + 8, 6, 1, target ? (gold ? '#fff6c0' : '#b39b2a') : '#9c9077');
}

// ------------------------------------------------------------ people

const LOUD = ['#f05a7e', '#2bb3a3', '#ff9f1c', '#7b5cff', '#3ec95a'];

/** A shirt, or on Casual Friday, a very loud shirt. */
function shirt(c, x, y, w, h, color, casual, seed = 0) {
  if (!casual) return rect(c, x, y, w, h, color);
  rect(c, x, y, w, h, LOUD[seed % LOUD.length]);
  for (let yy = 0; yy < h; yy += 2) {
    for (let xx = (yy / 2 + seed) % 3; xx < w; xx += 3) rect(c, x + xx, y + yy, 1, 1, '#ffe14d');
  }
}

function drawSeated(c, p, t, o = {}) {
  const x = COLS[p.col];
  const y = ROW_Y[p.row];
  let bob = 0;
  let rise = 0;
  let facing = !!o.stare;
  let arms = false;

  if (o.stare) {
    // everyone turns around to look at you
  } else if (p.kind === 'type') bob = Math.floor(t * 3 + p.phase * 7) % 4 === 0 ? 1 : 0;
  else if (p.kind === 'prairie') {
    const k = (t + p.phase) % 11;
    rise = k < 0.4 ? (k / 0.4) * 8 : k < 2.4 ? 8 : k < 2.8 ? (1 - (k - 2.4) / 0.4) * 8 : 0;
    rise = Math.round(rise);
    facing = rise > 5;
  }
  if (!o.stare && p.kind === 'stretch') arms = (t + p.phase) % 9 < 1.4;

  c.save();
  c.beginPath();
  c.rect(x, 0, CW, y + DEPTH);
  c.clip();
  const hx = x + 20;
  const hy = y + 4 - rise + bob;
  // Standing up: legs reach back down to the chair, so the body never floats.
  if (rise > 0) rect(c, x + 19, hy + 15, 6, y + DEPTH - (hy + 15), '#3b4252');
  shirt(c, x + 16, hy + 6, 12, 10, p.shirt, o.casual, p.col + p.row);
  if (arms) {
    rect(c, x + 15, hy - 3, 2, 10, p.shirt);
    rect(c, x + 27, hy - 3, 2, 10, p.shirt);
    rect(c, x + 15, hy - 4, 2, 1, p.skin);
    rect(c, x + 27, hy - 4, 2, 1, p.skin);
  }
  if (facing) {
    rect(c, hx, hy, 4, 2, p.hair);
    rect(c, hx, hy + 2, 4, 4, p.skin);
    rect(c, hx, hy + 3, 1, 1, INK);
    rect(c, hx + 3, hy + 3, 1, 1, INK);
  } else {
    rect(c, hx, hy, 4, 6, p.hair);
    rect(c, hx - 1, hy + 1, 6, 4, p.hair);
    rect(c, hx - 1, hy + 3, 1, 1, p.skin);
    rect(c, hx + 4, hy + 3, 1, 1, p.skin);
  }
  c.restore();
}

/** A standing person 8 wide and 20 tall, feet at (x, footY). */
function drawStanding(c, x, footY, o) {
  const y = footY - 20;
  const right = o.facing > 0;
  const front = o.facing === 0;
  rect(c, x + 2, y, 4, 2, o.hair);
  rect(c, x + 2, y + 2, 4, 3, o.skin);
  if (front) {
    rect(c, x + 2, y + 3, 1, 1, INK);
    rect(c, x + 5, y + 3, 1, 1, INK);
  } else {
    rect(c, right ? x + 2 : x + 5, y + 1, 1, 3, o.hair);
    rect(c, right ? x + 5 : x + 2, y + 3, 1, 1, INK);
  }
  shirt(c, x + 1, y + 5, 6, 7, o.shirt, o.casual, x);
  if (!o.casual) rect(c, front ? x + 4 : right ? x + 5 : x + 2, y + 6, 1, 4, o.tie || '#7a2e2e');
  if (front) {
    // arms at both sides, hands still: staring
    rect(c, x, y + 6, 1, 5, o.shirt);
    rect(c, x + 7, y + 6, 1, 5, o.shirt);
    rect(c, x, y + 11, 1, 1, o.skin);
    rect(c, x + 7, y + 11, 1, 1, o.skin);
    rect(c, x + 2, y + 12, 4, 4, o.pants);
    rect(c, x + 2, y + 16, 2, 3, o.pants);
    rect(c, x + 4, y + 16, 2, 3, o.pants);
    rect(c, x + 2, y + 19, 4, 1, INK);
    return;
  }
  rect(c, x + 2, y + 12, 4, 4, o.pants);
  if (o.frame) {
    rect(c, x + 1, y + 16, 2, 3, o.pants);
    rect(c, x + 5, y + 16, 2, 3, o.pants);
    rect(c, x + 1, y + 19, 2, 1, INK);
    rect(c, x + 5, y + 19, 2, 1, INK);
  } else {
    rect(c, x + 2, y + 16, 2, 3, o.pants);
    rect(c, x + 4, y + 16, 2, 3, o.pants);
    rect(c, x + 2, y + 19, 4, 1, INK);
  }
  const hand = right ? x + 7 : x;
  if (o.armUp) {
    rect(c, hand, y + 4, 1, 5, o.shirt);
    rect(c, right ? x + 6 : x, y + 3, 2, 2, o.carry === 'papers' ? '#fffef8' : '#fbfbf6');
  } else {
    rect(c, hand, y + 6, 1, 5, o.shirt);
    rect(c, hand, y + 11, 1, 1, o.skin);
    if (o.carry === 'mug') rect(c, right ? x + 8 : x - 2, y + 10, 2, 2, '#fbfbf6');
    if (o.carry === 'papers') rect(c, right ? x + 7 : x - 3, y + 8, 4, 5, '#fffef8');
  }
}

const WALKERS = [
  { footY: 187, speed: 12, from: 6, to: 386, offset: 0, look: { hair: HAIR[1], skin: SKIN[0], shirt: '#e8e4d8', pants: '#3b4252', carry: 'mug' } },
  { footY: 137, speed: 8, from: 30, to: 360, offset: 20, look: { hair: HAIR[3], skin: SKIN[2], shirt: '#7f9cc4', pants: '#4a4038', carry: 'papers', tie: '#2c4a7a' } },
];

function drawWalker(c, w, t, o = {}) {
  const span = w.to - w.from;
  const d = (t * w.speed + w.offset) % (span * 2);
  const forward = d < span;
  const x = Math.round(forward ? w.from + d : w.to - (d - span));
  const facing = o.stare ? 0 : forward ? 1 : -1;
  drawStanding(c, x, w.footY, { ...w.look, casual: o.casual, facing, frame: o.stare ? 0 : Math.floor(t * 5) % 2 });
}

function drawCoolerScene(c, t, o = {}) {
  const sip = !o.stare && t % 6 < 1.2;
  const gesture = !o.stare && Math.floor(t * 2) % 5 === 0;
  const look = { casual: o.casual };
  drawStanding(c, COOLER_X - 13, 90, { ...look, hair: HAIR[0], skin: SKIN[1], shirt: '#c47f7f', pants: '#2f3542', facing: o.stare ? 0 : 1, armUp: sip });
  drawStanding(c, COOLER_X + 12, 90, { ...look, hair: HAIR[4], skin: SKIN[3], shirt: '#7fae8a', pants: '#4a4038', facing: o.stare ? 0 : -1, armUp: gesture, tie: '#3b3b6b' });
  // a bubble glugs up the bottle now and then
  const b = t % 7;
  if (b < 1) rect(c, COOLER_X + 4 + (Math.floor(b * 6) % 2), 64 + 9 - Math.floor(b * 8), 1, 1, '#ffffff');
}

function drawLights(c, t, allOff = false) {
  LIGHTS.forEach((lx, i) => {
    const k = (t + i * 1.7) % 8;
    const off = allOff || (i === 2 && ((k > 3 && k < 3.12) || (k > 3.3 && k < 3.5) || (k > 3.6 && k < 3.66)));
    rect(c, lx - 1, 7, 34, 7, '#b9bdc2');
    rect(c, lx, 8, 32, 5, off ? '#c9ccc3' : '#fbfdf6');
    if (!off) {
      c.fillStyle = 'rgba(255,255,235,0.35)';
      c.fillRect(lx - 4, 14, 40, 3);
    }
  });
}

// ------------------------------------------------------------ the floor

export class Floor {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = document.createElement('canvas');
    this.world.width = W;
    this.world.height = H;
    this.wctx = this.world.getContext('2d');
    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = W;
    this.staticLayer.height = H;
    this.mode = { rank: 0, night: false, weekend: false, casual: false, finale: false };
    drawStatic(this.staticLayer.getContext('2d'), this.mode);
    this.stareUntil = 0; // whole office (the 5:00 moment)
    this.coolerStareUntil = 0;

    this.running = false;
    this.cam = null;
    this.flight = null;
    this.t0 = performance.now();
    this.onResize = () => this.resize();
    this.frame = this.frame.bind(this);
  }

  /** rank (0–5), night, weekend, casual, finale. Redraws the scenery. */
  setMode(patch) {
    this.mode = { ...this.mode, ...patch };
    const c = this.staticLayer.getContext('2d');
    c.clearRect(0, 0, W, H);
    drawStatic(c, this.mode);
  }

  /** What's under a click on the floor canvas: 'clock', 'cooler' or null. */
  hitTest(clientX, clientY) {
    const v = this.view;
    if (!v) return null;
    const r = this.canvas.getBoundingClientRect();
    const wx = v.sx + ((clientX - r.left) * v.dpr) / v.z;
    const wy = v.sy + ((clientY - r.top) * v.dpr) / v.z;
    const pad = 3;
    if (wx >= CLOCK.x - pad && wx <= CLOCK.x + CLOCK.w + pad && wy >= CLOCK.y - pad && wy <= CLOCK.y + CLOCK.h + pad) return 'clock';
    if (wx >= COOLER_X - 15 && wx <= COOLER_X + 22 && wy >= 62 && wy <= 92) return 'cooler';
    return null;
  }

  /** The clock hits 5:00 and the whole office turns to look at you. */
  strikeFive(ms = 2200) {
    if (this.mode.finale) return false;
    const now = performance.now();
    if (now < this.stareUntil) return false;
    this.stareUntil = now + ms;
    this.frozenAt = (now - this.t0) / 1000;
    // When the stare ends, everyone carries on from where they froze rather
    // than jumping ahead to where they'd have been.
    this.t0 += ms;
    return true;
  }

  /** The two at the water cooler stop talking and stare. */
  coolerStare(ms = 3000) {
    this.coolerStareUntil = performance.now() + ms;
  }

  start() {
    if (this.running) return;
    this.running = true;
    window.addEventListener('resize', this.onResize);
    this.resize();
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    window.removeEventListener('resize', this.onResize);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    // Just enough zoom to fill the screen. (Rounding up to a whole number
    // would keep art pixels perfectly even, but can crop half the office.)
    this.baseZoom = Math.max(w / W, h / H);
  }

  /** Where the idle camera sits at time t (seconds). */
  idleCamera(t) {
    const z = this.baseZoom;
    const viewW = this.canvas.width / z;
    const viewH = this.canvas.height / z;
    const spanX = Math.max(0, W - viewW);
    const spanY = Math.max(0, H - viewH);
    // Drift slowly from side to side, starting near the player's cubicle.
    const x = W / 2 + (spanX / 2) * Math.sin(t * ((2 * Math.PI) / 70) + 0.6);
    const y = H / 2 + spanY * 0.05;
    return { x, y, z };
  }

  /** Rise out of the cubicle back to the wandering overview. */
  flyOut() {
    const ms = 1200;
    const t = (performance.now() - this.t0) / 1000;
    const from = this.lastCam || this.cam || this.idleCamera(t);
    const to = this.idleCamera(t + ms / 1000);
    return new Promise((resolve) => {
      this.flight = { start: performance.now(), ms, from, to, pos: easeInOut, zoom: easeInOut, returnToIdle: true, resolve };
    });
  }

  /**
   * Fly to the player's cubicle in one unbroken move: the camera glides over
   * while zooming gently, then dives in faster and faster. Resolves on landing.
   */
  flyToDesk() {
    const t = (performance.now() - this.t0) / 1000;
    const from = this.lastCam || this.cam || this.idleCamera(t);
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const to = { x: COLS[TARGET.col] + CW / 2, y: ROW_Y[TARGET.row] + 7, z: Math.max(cw / 30, ch / 20) };
    return new Promise((resolve) => {
      this.flight = {
        start: performance.now(),
        ms: 1650,
        from,
        to,
        pos: (u) => easeInOut(Math.min(1, u / 0.8)), // over the desk by 80%
        zoom: (u) => u ** 2.4, // slow at first, then the dive
        resolve,
      };
    });
  }

  /** Jump to the end of the flight. */
  skip() {
    if (!this.flight) return;
    this.cam = this.flight.returnToIdle ? null : this.flight.to;
    const done = this.flight.resolve;
    this.flight = null;
    done();
  }

  cameraAt(now, t) {
    const f = this.flight;
    if (!f) return this.idleCamera(t);
    const u = Math.min(1, Math.max(0, (now - f.start) / f.ms));
    const p = f.pos(u);
    const cam = { x: lerp(f.from.x, f.to.x, p), y: lerp(f.from.y, f.to.y, p), z: zoomLerp(f.from.z, f.to.z, f.zoom(u)) };
    if (u >= 1) {
      this.flight = null;
      this.cam = f.returnToIdle ? null : f.to; // stay landed, or resume drifting
      f.resolve();
    }
    return cam;
  }

  frame(now) {
    if (!this.running) return;
    const stare = now < this.stareUntil;
    const t = stare ? this.frozenAt : (now - this.t0) / 1000;
    const m = this.mode;

    // Who's in today: nobody at the end, one person at night, half on weekends.
    let seated = SEATED;
    let walkers = WALKERS;
    let cooler = true;
    if (m.finale) {
      seated = [];
      walkers = [];
      cooler = false;
    } else if (m.night) {
      seated = SEATED.filter((p) => p.row === 0 && p.col === 7);
      walkers = [];
      cooler = false;
    } else if (m.weekend) {
      seated = SEATED.filter((_, i) => i % 2 === 0);
      walkers = [WALKERS[0]];
      cooler = false;
    }
    const look = { casual: m.casual, stare };
    // At Senior VP and up, the water cooler goes quiet when you're around.
    const coolerLook = { casual: m.casual, stare: stare || m.rank >= 4 || now < this.coolerStareUntil };

    // Compose the world: scenery, then everything that moves, back to front.
    const c = this.wctx;
    c.drawImage(this.staticLayer, 0, 0);
    drawLights(c, t, m.night || stare);
    if (stare) drawClock(c, '5:00', '#7dff8a');
    if (cooler) drawCoolerScene(c, t, coolerLook);
    const row = (r) => seated.filter((p) => p.row === r).forEach((p) => drawSeated(c, p, t, look));
    row(0);
    if (walkers.includes(WALKERS[1])) drawWalker(c, WALKERS[1], t, look);
    row(1);
    if (walkers.includes(WALKERS[0])) drawWalker(c, WALKERS[0], t, look);
    row(2);

    if (m.night) {
      // Lights out. Two monitors still glow: yours, and someone else's.
      c.fillStyle = 'rgba(10, 14, 30, 0.62)';
      c.fillRect(0, 0, W, H);
      for (const [r, col] of [[TARGET.row, TARGET.col], [0, 7]]) {
        const x = COLS[col];
        const y = ROW_Y[r];
        c.fillStyle = 'rgba(170, 210, 255, 0.18)';
        c.fillRect(x + 8, y - 4, 28, 20);
        rect(c, x + 17, y + 2, 10, 5, r === TARGET.row ? '#e9efe6' : '#b7d7f0');
      }
      drawClock(c, '4:59', '#ff4a3a');
    }

    // Point the camera.
    const cam = this.flight ? this.cameraAt(now, t) : this.cam || this.idleCamera(t);
    this.lastCam = cam;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const sw = cw / cam.z;
    const sh = ch / cam.z;
    let sx = cam.x - sw / 2;
    let sy = cam.y - sh / 2;
    if (sw <= W) sx = clamp(sx, 0, W - sw);
    if (sh <= H) sy = clamp(sy, 0, H - sh);
    sx = Math.round(sx * cam.z) / cam.z;
    sy = Math.round(sy * cam.z) / cam.z;
    this.view = { sx, sy, z: cam.z, dpr: Math.min(window.devicePixelRatio || 1, 2) };

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#3f6f6a';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(this.world, sx, sy, sw, sh, 0, 0, cw, ch);

    requestAnimationFrame(this.frame);
  }
}
