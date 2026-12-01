// Save codes: your whole career as one line of text, so it can move between
// browsers and devices (for example out of Snapchat's built-in browser and
// into Safari). No server involved: the code is the save.

const PREFIX = 'PMLG1-';
const KEYS = ['stats', 'progress', 'settings'];

/** Pack the saved keys ({ stats, progress, settings }) into a code. */
export function encodeSave(data) {
  const picked = {};
  for (const k of KEYS) if (data[k] != null) picked[k] = data[k];
  const json = JSON.stringify(picked);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Unpack a code. Returns { stats, progress, settings } or null if it isn't a valid code. */
export function decodeSave(code) {
  try {
    const clean = String(code).replace(/\s+/g, '');
    if (!clean.startsWith(PREFIX)) return null;
    let b64 = clean.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== 'object' || typeof data.stats !== 'object' || data.stats === null) return null;
    if (typeof data.stats.played !== 'number') return null;
    const out = {};
    for (const k of KEYS) if (data[k] != null) out[k] = data[k];
    return out;
  } catch {
    return null;
  }
}

/** The kind of browser that tends to forget saves, or null. */
export function inAppBrowser(ua = navigator.userAgent || '') {
  const apps = [
    [/Snapchat/i, 'Snapchat'],
    [/Instagram/i, 'Instagram'],
    [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'],
    [/musical_ly|TikTok|BytedanceWebview/i, 'TikTok'],
    [/Twitter/i, 'X'],
    [/LinkedInApp/i, 'LinkedIn'],
    [/\bLine\//i, 'LINE'],
    [/Discord/i, 'Discord'],
  ];
  const hit = apps.find(([re]) => re.test(ua));
  return hit ? hit[1] : null;
}
