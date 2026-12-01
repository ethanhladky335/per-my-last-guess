// Pure game rules. No DOM, no storage, so tests.html can check them directly.

export const APPROVED = 'approved';     // right letter, right spot
export const ALIGN = 'align';           // right letter, wrong spot
export const SCOPE = 'scope';           // no further copies in the word

export const TITLES = ['CEO', 'Senior VP', 'Director', 'Manager', 'Associate', 'Intern'];
export const MISS_TITLE = "Let's take this offline";

const DAY_MS = 86400000;

/**
 * Score a guess against the answer. Exact matches are marked first, then
 * each remaining answer letter can justify at most one "Needs Alignment".
 */
export function scoreGuess(guess, answer) {
  guess = guess.toUpperCase();
  answer = answer.toUpperCase();
  const result = new Array(guess.length).fill(SCOPE);
  const remaining = {};

  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) {
      result[i] = APPROVED;
    } else {
      remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < guess.length; i++) {
    if (result[i] === APPROVED) continue;
    const ch = guess[i];
    if (remaining[ch] > 0) {
      result[i] = ALIGN;
      remaining[ch]--;
    }
  }
  return result;
}

/** Best result seen so far for each letter, for colouring the keyboard. */
export function keyboardStates(guesses, answer) {
  const rank = { [SCOPE]: 1, [ALIGN]: 2, [APPROVED]: 3 };
  const states = {};
  for (const g of guesses) {
    const score = scoreGuess(g, answer);
    for (let i = 0; i < g.length; i++) {
      const ch = g[i].toUpperCase();
      if (!states[ch] || rank[score[i]] > rank[states[ch]]) states[ch] = score[i];
    }
  }
  return states;
}

/** Parse 'YYYY-MM-DD' as local midnight. */
export function parseLocalDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Puzzle number for a given moment. The launch date is puzzle 1. Values
 * below 1 mean the game has not launched yet. Rounding absorbs the hour
 * gained or lost on daylight-saving days.
 */
export function puzzleNumberFor(launchDateStr, now = new Date()) {
  const launch = parseLocalDate(launchDateStr);
  const days = Math.round((localMidnight(now) - launch) / DAY_MS);
  return days + 1;
}

/** Milliseconds until the next local midnight. */
export function msUntilMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}

export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Title for a finished game. guessCount is 1-based. */
export function titleFor(won, guessCount) {
  return won ? TITLES[guessCount - 1] : MISS_TITLE;
}

const SQUARES = { [APPROVED]: '🟦', [ALIGN]: '🟧', [SCOPE]: '⬜' };

// ------------------------------------------------------------ assignments

/**
 * Each day (from day 3) offers three assignments. You take one; harder ones
 * multiply the career points you earn. Days 1-2 had a single word.
 */
export const TIERS = {
  single: { label: '', mult: 1 },
  easy: { label: 'Easy', mult: 1, range: '4–6' },
  standard: { label: 'Standard', mult: 1.5, range: '7–8' },
  executive: { label: 'Executive', mult: 2, range: '9–10' },
};
export const TIER_ORDER = ['easy', 'standard', 'executive'];

/** Share text: puzzle number, title, score, assignment and squares. Never the answer. */
export function shareText({ puzzle, guesses, answer, won, maxGuesses = 6, url = '', tier = 'single' }) {
  const score = won ? `${guesses.length}/${maxGuesses}` : `X/${maxGuesses}`;
  const label = TIERS[tier]?.label;
  const lines = [
    `Per My Last Guess #${puzzle}`,
    `${titleFor(won, guesses.length)} · ${score}${label ? ` · ${label}` : ''}`,
    ...guesses.map((g) => scoreGuess(g, answer).map((s) => SQUARES[s]).join('')),
  ];
  if (url) lines.push(url);
  return lines.join('\n');
}

export function emptyStats() {
  return {
    played: 0,
    wins: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastWonPuzzle: null,
    lastRecordedPuzzle: null,
    dist: [0, 0, 0, 0, 0, 0], // wins on guess 1..6
    points: 0, // career points
    pip: false, // on a Performance Improvement Plan
    demotions: 0,
    tiers: { easy: 0, standard: 0, executive: 0 }, // assignments taken
    history: [], // one entry per recorded day: { p: puzzle, t: tier, w: won, g: guesses, pts }
  };
}

/**
 * Record a finished puzzle. Returns new stats, plus `lastEvent` describing
 * what happened to your career: points earned, PIP started or cleared, or a
 * demotion. A puzzle is only counted once. The streak continues only if the
 * previous puzzle was won.
 *
 * PIP rules: a miss puts you on a Performance Improvement Plan. A second
 * miss while on it drops you to the bottom of the rank below. A win clears it.
 */
export function recordResult(stats, puzzle, won, guessCount, tier = 'single') {
  const before = stats || {};
  const s = {
    ...emptyStats(),
    ...before,
    dist: [...(before.dist || emptyStats().dist)],
    tiers: { ...emptyStats().tiers, ...(before.tiers || {}) },
    history: Array.isArray(before.history) ? [...before.history] : [],
  };
  // Saves from before career points were stored: work them out from past wins.
  if (typeof before.points !== 'number') s.points = careerPoints(before);
  if (s.lastRecordedPuzzle === puzzle) return s;

  const event = { points: 0, pip: null, demotedTo: null, atFloor: false };
  s.played += 1;
  s.lastRecordedPuzzle = puzzle;
  if (tier in s.tiers) s.tiers[tier] += 1;

  if (won) {
    s.wins += 1;
    s.dist[guessCount - 1] += 1;
    s.currentStreak = s.lastWonPuzzle === puzzle - 1 ? s.currentStreak + 1 : 1;
    s.lastWonPuzzle = puzzle;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
    event.points = pointsFor(true, guessCount, tier);
    s.points += event.points;
    if (s.pip) {
      s.pip = false;
      event.pip = 'cleared';
    }
  } else {
    s.currentStreak = 0;
    if (s.pip) {
      const idx = rankIndexFor(s.points);
      if (idx > 0) {
        s.points = RANKS[idx - 1].min;
        s.demotions += 1;
        event.demotedTo = RANKS[idx - 1].name;
      } else {
        event.atFloor = true; // you can't go lower than Intern
      }
      s.pip = false;
    } else {
      s.pip = true;
      event.pip = 'started';
    }
  }
  s.lastEvent = event;
  s.history.push({ p: puzzle, t: tier, w: !!won, g: guessCount, pts: event.points, ...(event.demotedTo ? { d: event.demotedTo } : {}) });
  return s;
}

// ------------------------------------------------------------ career ladder

/** Career points for a day's result: CEO 6 down to Intern 1, a miss 0. */
export const POINTS = [6, 5, 4, 3, 2, 1];

/**
 * Career ranks and the points needed for each. Tuned for the 60-day run: a
 * typical player (title worth ~3.5, assignment bonus ~1.5x) reaches CEO in
 * the last week, if they stay off PIPs.
 */
export const RANKS = [
  { name: 'Intern', min: 0 },
  { name: 'Associate', min: 25 },
  { name: 'Manager', min: 70 },
  { name: 'Director', min: 135 },
  { name: 'Senior VP', min: 210 },
  { name: 'CEO', min: 280 },
];

/** Points for a result: title points times the assignment bonus, rounded. */
export function pointsFor(won, guessCount, tier = 'single') {
  if (!won) return 0;
  return Math.round((POINTS[guessCount - 1] || 0) * (TIERS[tier]?.mult || 1));
}

/** Career points. Older saves didn't store them, so fall back to past wins. */
export function careerPoints(stats) {
  if (typeof stats?.points === 'number') return stats.points;
  const dist = stats?.dist || [];
  return POINTS.reduce((sum, p, i) => sum + p * (dist[i] || 0), 0);
}

export function rankIndexFor(points) {
  let idx = 0;
  RANKS.forEach((r, i) => {
    if (points >= r.min) idx = i;
  });
  return idx;
}

/** Everything the stats panel needs to show career progress. */
export function careerInfo(points) {
  const idx = rankIndexFor(points);
  const next = RANKS[idx + 1] || null;
  const floor = RANKS[idx].min;
  return {
    points,
    index: idx,
    rank: RANKS[idx].name,
    next: next ? next.name : null,
    toNext: next ? next.min - points : 0,
    progress: next ? (points - floor) / (next.min - floor) : 1,
  };
}

/** Current streak as of today: it lapses if yesterday's puzzle wasn't won. */
export function effectiveStreak(stats, todayPuzzle) {
  if (!stats.lastWonPuzzle) return 0;
  return stats.lastWonPuzzle >= todayPuzzle - 1 ? stats.currentStreak : 0;
}
