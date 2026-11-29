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

/** Share text: puzzle number, title, score and squares. Never the answer. */
export function shareText({ puzzle, guesses, answer, won, maxGuesses = 6, url = '' }) {
  const score = won ? `${guesses.length}/${maxGuesses}` : `X/${maxGuesses}`;
  const lines = [
    `Per My Last Guess #${puzzle}`,
    `${titleFor(won, guesses.length)} · ${score}`,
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
  };
}

/**
 * Record a finished puzzle. Returns a new stats object. A puzzle is only
 * counted once. The streak continues only if the previous puzzle was won.
 */
export function recordResult(stats, puzzle, won, guessCount) {
  const s = { ...emptyStats(), ...stats, dist: [...(stats?.dist || emptyStats().dist)] };
  if (s.lastRecordedPuzzle === puzzle) return s;
  s.played += 1;
  s.lastRecordedPuzzle = puzzle;
  if (won) {
    s.wins += 1;
    s.dist[guessCount - 1] += 1;
    s.currentStreak = s.lastWonPuzzle === puzzle - 1 ? s.currentStreak + 1 : 1;
    s.lastWonPuzzle = puzzle;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  } else {
    s.currentStreak = 0;
  }
  return s;
}

// ------------------------------------------------------------ career ladder

/** Career points for a day's result: CEO 6 down to Intern 1, a miss 0. */
export const POINTS = [6, 5, 4, 3, 2, 1];

/**
 * Career ranks and the points needed for each. Points never go down.
 * Tuned for a 100-day run: a typical player (about 3.5 points a day) reaches
 * CEO in the last week or two.
 */
export const RANKS = [
  { name: 'Intern', min: 0 },
  { name: 'Associate', min: 20 },
  { name: 'Manager', min: 60 },
  { name: 'Director', min: 130 },
  { name: 'Senior VP', min: 220 },
  { name: 'CEO', min: 330 },
];

export function pointsFor(won, guessCount) {
  return won ? POINTS[guessCount - 1] || 0 : 0;
}

/** Career points come straight from the win distribution, so old saves just work. */
export function careerPoints(stats) {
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
