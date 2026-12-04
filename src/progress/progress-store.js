export const PROGRESS_KEY = 'corrupted-quiz-game:progress';

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export class ProgressStore {
  /** @param {Storage} [storage] - injectable (defaults to window.localStorage) */
  constructor(storage) {
    this._storage = storage === undefined ? defaultStorage() : storage;
    this._unavailable = false;
    // In-memory value, authoritative only after a failed write.
    this._memory = null;
    this._writeFailed = false;
  }

  /** Returns highest unlocked level; 1 if unreadable/missing (Req 1.8) */
  getHighestUnlockedLevel() {
    if (this._writeFailed && this._memory !== null) {
      return this._memory;
    }
    const stored = this._read();
    this._memory = stored;
    return stored;
  }

  /** Unlocks levelNumber if greater than current highest; persists immediately */
  unlockLevel(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1) return;
    const current = this.getHighestUnlockedLevel();
    if (levelNumber > current) {
      this._write(levelNumber);
    }
  }

  /** Resets highest unlocked level to 1 */
  reset() {
    this._write(1);
  }

  /** True if storage was unreadable or unwritable on the last access */
  get isUnavailable() {
    return this._unavailable;
  }

  _read() {
    try {
      const raw = this._storage.getItem(PROGRESS_KEY);
      this._unavailable = false;
      if (raw === null || raw === undefined) return 1;
      const level = JSON.parse(raw)?.highestUnlockedLevel;
      if (Number.isInteger(level) && level >= 1) return level;
    } catch {
      // fall through to unavailable
    }
    this._unavailable = true;
    return 1;
  }

  _write(level) {
    this._memory = level;
    try {
      this._storage.setItem(PROGRESS_KEY, JSON.stringify({ highestUnlockedLevel: level }));
      this._writeFailed = false;
      this._unavailable = false;
    } catch {
      this._writeFailed = true;
      this._unavailable = true;
    }
  }
}
