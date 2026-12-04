// Pure, deterministic text corruption (Requirement 11).
// State names are string literals to avoid a dependency on the state machine module.

export class TextCorruptionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TextCorruptionError';
  }
}

const IDENTITY_STATES = new Set(['Clean', 'Calm', 'Glitch']);
const VALID_STATES = new Set([...IDENTITY_STATES, 'Distortion', 'Last_Life']);

// Illegible glyphs for Distortion (single UTF-16 code unit each).
const ILLEGIBLE = Array.from('▒░▓█▌▐■□◊¤¶§¿�╫╪┼');
// Non-Latin letters and symbols for Last_Life (single UTF-16 code unit each).
const NON_LATIN = Array.from(
  'ЖЩЮЯФЦжщюяфцΨΩΞΣΔΘжбдлшθξψωאבגדהוזחטשتثجحخذرزسشあいうえおカキクケコ한글ᚠᚢᚦᚨᚱᚲᛉᛊᛏ'
);

/** mulberry32 seeded PRNG returning floats in [0, 1). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isSurrogate(code) {
  return code >= 0xd800 && code <= 0xdfff;
}

/**
 * Replaces exactly `count` positions (capped by available positions) with glyphs that
 * differ from the original character. Length is preserved.
 */
function substitute(text, count, pool, rand) {
  const chars = text.split('');
  const candidates = [];
  for (let i = 0; i < chars.length; i++) {
    if (!isSurrogate(chars[i].charCodeAt(0))) candidates.push(i);
  }
  // Seeded Fisher-Yates over candidate positions.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const n = Math.min(count, candidates.length);
  for (let k = 0; k < n; k++) {
    const idx = candidates[k];
    let g = Math.floor(rand() * pool.length);
    if (pool[g] === chars[idx]) g = (g + 1) % pool.length;
    chars[idx] = pool[g];
  }
  return chars.join('');
}

/**
 * @param {string} text
 * @param {string} state one of Clean, Calm, Glitch, Distortion, Last_Life
 * @param {number} seed integer seed
 * @returns {string}
 * @throws {TextCorruptionError} on invalid state or null/non-string text
 */
export function corruptText(text, state, seed) {
  if (typeof text !== 'string') {
    throw new TextCorruptionError('Invalid input: text must be a string');
  }
  if (typeof state !== 'string' || !VALID_STATES.has(state)) {
    throw new TextCorruptionError(`Invalid input: unknown corruption state "${state}"`);
  }
  if (IDENTITY_STATES.has(state) || text.length === 0) return text;

  const n = text.length;
  const rand = mulberry32(Number.isFinite(seed) ? Math.trunc(seed) : 0);

  if (state === 'Distortion') {
    const max = Math.floor(n * 0.4);
    // Between half and all of the allowed budget, so distortion is visible but bounded.
    const count = max === 0 ? 0 : Math.max(1, Math.floor(max * (0.5 + 0.5 * rand())));
    return substitute(text, count, ILLEGIBLE, rand);
  }

  // Last_Life: 40%-70% of characters replaced; length preserved exactly.
  const lo = Math.ceil(n * 0.4);
  const hi = Math.floor(n * 0.7);
  const count = lo > hi ? hi : lo + Math.floor(rand() * (hi - lo + 1));
  return substitute(text, count, NON_LATIN, rand);
}
