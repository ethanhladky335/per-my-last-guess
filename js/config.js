// Game settings you may want to change before launch.
export const CONFIG = {
  // Local date (YYYY-MM-DD) on which Puzzle 1 goes live. A new puzzle
  // starts at each player's local midnight after that.
  LAUNCH_DATE: '2026-11-28',

  // Public address of the game, added as the last line of the share text.
  // Leave empty to use the address the game is being played at (on a real
  // https site only, so local testing never shares a localhost link).
  GAME_URL: '',

  MAX_GUESSES: 6,
};

/** The link that goes at the end of the share text, or '' for none. */
export function shareUrl() {
  if (CONFIG.GAME_URL) return CONFIG.GAME_URL;
  if (location.protocol !== 'https:') return '';
  return location.origin + location.pathname.replace(/index\.html$/, '');
}
