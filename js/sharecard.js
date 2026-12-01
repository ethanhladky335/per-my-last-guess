// The share card: a 1080x1080 pixel-art picture of today's result, for
// sending to a group chat. Like the share text, it never shows the answer:
// only colored squares, the title earned and the score.

import { scoreGuess, titleFor, APPROVED, ALIGN, TIERS } from './logic.js';

const ART = 135; // art pixels per side
const SCALE = 8; // 135 x 8 = 1080 real pixels
const INK = '#26262b';
const COLORS = { approved: '#1c58d6', align: '#ee7a0e', scope: '#5a5e66' };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Draw the card and resolve with a PNG Blob.
 * opts: { puzzle, guesses, answer, won, maxGuesses, rank, url }
 */
export async function renderShareCard({ puzzle, guesses, answer, won, maxGuesses = 6, rank = '', url = '', tier = 'single' }) {
  try {
    await document.fonts.load('700 10px "Pixelify Sans PMLG"');
  } catch {
    /* falls back to monospace */
  }
  const canvas = document.createElement('canvas');
  canvas.width = ART * SCALE;
  canvas.height = ART * SCALE;
  const c = canvas.getContext('2d');
  c.scale(SCALE, SCALE);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const text = (str, x, y, size, color, align = 'center') => {
    c.font = `700 ${size}px "Pixelify Sans PMLG", monospace`;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(str, x, y);
  };

  // Cubicle wall with fabric speckle, desk along the bottom
  rect(0, 0, ART, ART, '#8b9097');
  const rand = rng(puzzle * 97 + 13);
  const speckle = ['#858a91', '#91969d', '#80858c'];
  for (let i = 0; i < 1400; i++) rect((rand() * ART) | 0, (rand() * 112) | 0, 1, 1, speckle[(rand() * 3) | 0]);
  rect(0, 112, ART, 23, '#cdb98f');
  rect(0, 112, ART, 1, '#e3d4ae');
  rect(0, 113, ART, 1, '#a8936a');

  // Title plaque
  rect(9, 5, 118, 19, INK);
  rect(10, 6, 116, 17, '#f5f7ef');
  rect(10, 22, 116, 1, '#c9ccc3');
  text('PER MY LAST GUESS', 68, 11.5, 8.2, INK);
  text(`Puzzle #${puzzle}`, 68, 18.8, 5, '#55565d');

  // Monitor
  rect(19, 28, 97, 74, INK);
  rect(20, 29, 95, 72, '#d9d2bf');
  rect(20, 29, 95, 1, '#ece6d6');
  rect(24, 33, 87, 62, INK);
  rect(25, 34, 85, 60, '#eef2e9');
  rect(25, 34, 85, 5, '#3f6f6a');
  rect(62, 101, 11, 6, '#b3ab95');
  rect(54, 107, 27, 3, INK);
  rect(55, 107, 25, 2, '#d9d2bf');
  rect(108, 97, 2, 2, '#3fbf4f');

  // The grid: one row per guess, no letters
  const len = answer.length;
  const rows = guesses.length;
  const tile = Math.min(9, Math.floor((79 - (len - 1)) / len), Math.floor((53 - (rows - 1)) / rows));
  const gap = 1;
  const gridW = len * tile + (len - 1) * gap;
  const gridH = rows * tile + (rows - 1) * gap;
  const gx = Math.round(25 + (85 - gridW) / 2);
  const gy = Math.round(40 + (53 - gridH) / 2);
  guesses.forEach((g, r) => {
    scoreGuess(g, answer).forEach((s, i) => {
      const x = gx + i * (tile + gap);
      const y = gy + r * (tile + gap);
      rect(x, y, tile, tile, COLORS[s]);
      // shape cues, same as the game: a check or a two-way arrow
      if (tile >= 7 && s === APPROVED) {
        rect(x + tile - 2, y + 1, 1, 1, '#fff');
        rect(x + tile - 3, y + 2, 1, 1, '#fff');
        rect(x + tile - 5, y + 2, 1, 1, '#fff');
        rect(x + tile - 4, y + 3, 1, 1, '#fff');
      }
      if (tile >= 7 && s === ALIGN) {
        rect(x + tile - 6, y + 2, 5, 1, '#fff');
        rect(x + tile - 5, y + 1, 1, 1, '#fff');
        rect(x + tile - 5, y + 3, 1, 1, '#fff');
        rect(x + tile - 3, y + 1, 1, 1, '#fff');
        rect(x + tile - 3, y + 3, 1, 1, '#fff');
      }
    });
  });

  // The verdict, on a stamped slip lying on the desk
  const title = titleFor(won, guesses.length);
  const score = won ? `${guesses.length}/${maxGuesses}` : `X/${maxGuesses}`;
  const stampColor = won ? '#1c58d6' : '#c8402f';
  const label = won ? title.toUpperCase() : 'TAKEN OFFLINE';
  c.save();
  c.translate(100, 111);
  c.rotate(-0.07);
  c.font = '700 7px "Pixelify Sans PMLG", monospace';
  const w = Math.max(46, Math.ceil(c.measureText(label).width) + 10);
  rect(-w / 2 - 1, -9, w + 2, 18, '#fbfdf8');
  c.strokeStyle = stampColor;
  c.lineWidth = 1.6;
  c.strokeRect(-w / 2 + 1, -7, w - 2, 14);
  text(label, 0, -2, 7, stampColor);
  const tierLabel = TIERS[tier]?.label;
  text(tierLabel ? `${score} · ${tierLabel.toUpperCase()}` : score, 0, 4.4, 4.4, stampColor);
  c.restore();

  // Mug on the desk
  rect(9, 102, 10, 12, INK);
  rect(10, 103, 8, 10, '#dfe9ec');
  const level = Math.round((9 * (maxGuesses - guesses.length)) / maxGuesses);
  if (level) rect(11, 112 - level, 6, level, '#5a3a22');
  rect(19, 105, 2, 1, INK);
  rect(20, 105, 1, 5, INK);
  rect(19, 109, 2, 1, INK);

  // Footer: career rank and where to play
  if (rank) text(`Career: ${rank}`, 6, 120, 5, INK, 'left');
  text(url ? url.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'A daily corporate buzzword game', 6, 128, 4.2, '#55565d', 'left');

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
