// Browser storage with every call guarded, so the game still runs when
// storage is blocked (private windows, strict settings, full quota).

const PREFIX = 'pmlg:';

function area(kind) {
  try {
    const s = kind === 'session' ? window.sessionStorage : window.localStorage;
    return s || null;
  } catch {
    return null;
  }
}

export function load(key, fallback, kind = 'local') {
  try {
    const raw = area(kind)?.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value, kind = 'local') {
  try {
    area(kind)?.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
