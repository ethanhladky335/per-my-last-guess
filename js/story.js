// The side story, in one place so it's easy to edit.
//
// Who is R.? R. sat at desk B-6 before you, climbed to CEO, then vanished,
// leaving only an out-of-office reply. On the final day the reply turns out
// to be signed by you, and the clock finally reaches 5:00.

/**
 * Notes from R. Each unlocks after you've played `at` days (any days, not
 * calendar dates), so a missed day never skips part of the story.
 */
export const NOTES = [
  { at: 1, text: "Welcome to B-6. Don't touch the thermostat. Don't trust the clock." },
  { at: 3, text: 'The coffee is free. That should have been my first red flag.' },
  { at: 5, text: "If the boss peeks over the wall, keep typing. He can't see you if you look busy." },
  { at: 8, text: "Found a memo with my name on it. It said 'Effective immediately.' It never said effective immediately WHAT." },
  { at: 12, text: 'The clock has said 4:59 for as long as I have worked here. Nobody else notices. Do you?' },
  { at: 17, text: 'Dave fixed the printer again. Nobody has ever seen Dave.' },
  { at: 23, text: "Promoted. New title, same desk. The corner office is 'on the roadmap.'" },
  { at: 28, text: "There's a door on the far wall marked EXIT. I have never seen anyone use it." },
  { at: 35, text: "Senior VP now. The boss stopped peeking. I think he's scared of me. Or of something behind me." },
  { at: 42, text: 'Made CEO. My first act was to set the clock to 5:00. It would not move.' },
  { at: 49, text: "I'm taking some time off. If you're reading this, you're doing my job now. You're doing it well." },
  { at: 57, text: "When it's all over, check the nameplate. I left you the one thing I couldn't take with me." },
];

export const SIGNATURE = '— R.';

/** Shown on the monitor after the last puzzle. */
export const FINALE = {
  kicker: 'Automatic reply',
  title: 'Out of office',
  body:
    'Thank you for your message. I am currently out of the office with limited access to buzzwords. ' +
    'I will be returning to the workplace at my earliest convenience and will circle back shortly ' +
    'to touch base, align on next steps and action any outstanding deliverables. ' +
    'For anything urgent, please reach out to whoever is sitting at desk B-6.',
  signoff: '— R.',
};

/** Pinned to the cork board while you're on a PIP (after a miss, until your next win). */
export const PIP = 'PERFORMANCE IMPROVEMENT PLAN. Step 1: Improve. Step 2: Plan. Miss your next assignment and you will be demoted. — HR';

/** A P.S. from Management on the promotion memo, by career rank (0 = Intern … 5 = CEO). */
export const MEMO_PS = [
  'P.S. Interns may not use the good stapler.',
  'P.S. You may now use the good stapler. Supervised.',
  "P.S. Please stop ending emails with 'per my last guess.'",
  'P.S. Your parking spot is on the roadmap.',
  'P.S. The boss asked us to ask you if you need anything.',
  'P.S. This memo was sent by you, to you. Please advise.',
];

/** A P.S. on the meeting invite after a loss, by career rank. */
export const INVITE_PS = [
  'P.S. Bring your own chair.',
  'P.S. Bring your own chair. And a pen. And a better word.',
  'P.S. Optional. (Mandatory.)',
  'P.S. Optional. (Mandatory.) Snacks will not be provided.',
  'P.S. You are the organizer. You may not decline.',
  'P.S. You are the organizer, the attendee and the agenda.',
];

/** Lines for the career-update stamp when a result pushes you up a rank. */
export const RANK_UP = {
  Associate: 'Someone has learned your name. They are using it wrong.',
  Manager: 'You now have a team. They are also you.',
  Director: 'You have been issued a desk lamp. Use it wisely.',
  'Senior VP': 'The boss has started knocking on your partition.',
  CEO: 'There is nobody left to report to. Except R.',
};

/** Employee of the Month frame. */
export const EOTM = {
  default: 'Not you',
  streak: 'Possibly you?',
  ceo: 'You. Every month. Forever.',
};

/**
 * Valid words that get a one-line reaction when guessed. They still count as
 * normal guesses. Only words of today's length can ever be typed.
 */
export const SECRET_GUESSES = {
  COFFEE: 'Refill request denied. Budget freeze.',
  RAISE: "Let's revisit that in Q3.",
  QUIT: 'HR has been notified.',
  BOSS: 'He heard that.',
  MEMO: 'Noted. Filed. Ignored.',
  LUNCH: 'Lunch is a social construct. Back to work.',
  PROMOTE: "Nice try. That's not how promotions work.",
  HELP: 'Your ticket has been escalated to the void.',
  SLEEP: 'Not on company time.',
};

/** Clicking the mug. */
export const MUG_LINES = {
  full: ['Ah. Lukewarm.', 'Tastes like the break room smells.', 'Sip. Productivity +1.'],
  empty: 'It was decaf. It was always decaf.',
};

export const CALENDAR_FLIP = { head: 'DAYS W/O INCIDENT', num: '0' };

/** The notes you have unlocked after playing this many days, oldest first. */
export function notesUnlocked(daysPlayed) {
  return NOTES.filter((n) => daysPlayed >= n.at);
}
