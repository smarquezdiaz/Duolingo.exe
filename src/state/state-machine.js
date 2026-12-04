// Corruption_State values, in increasing severity order.
export const CorruptionState = Object.freeze({
  CLEAN: 'Clean',
  CALM: 'Calm',
  GLITCH: 'Glitch',
  DISTORTION: 'Distortion',
  LAST_LIFE: 'Last_Life',
  GAME_OVER: 'Game_Over',
});

export const MAX_ERRORS = 5;

const STATE_BY_COUNT = Object.freeze([
  CorruptionState.CLEAN,
  CorruptionState.CALM,
  CorruptionState.GLITCH,
  CorruptionState.DISTORTION,
  CorruptionState.LAST_LIFE,
  CorruptionState.GAME_OVER,
]);

/**
 * Maps an Error_Counter value to its Corruption_State.
 * @param {number} count integer from 0 to 5
 * @returns {string}
 * @throws {RangeError} if count is not an integer from 0 to 5
 */
export function stateForErrorCount(count) {
  if (!Number.isInteger(count) || count < 0 || count > MAX_ERRORS) {
    throw new RangeError(`Error count out of range (0-${MAX_ERRORS}): ${count}`);
  }
  return STATE_BY_COUNT[count];
}

/** Owns the Error_Counter and derives the Corruption_State from it. */
export class StateMachine {
  #errorCount = 0;
  #listeners = [];

  /** @param {{onStateChange?: (state: string, errorCount: number) => void}} [listeners] */
  constructor(listeners = {}) {
    if (typeof listeners.onStateChange === 'function') {
      this.subscribe(listeners.onStateChange);
    }
  }

  /** Current Error_Counter, integer 0..5. */
  get errorCount() {
    return this.#errorCount;
  }

  /** Current Corruption_State, derived from errorCount. */
  get corruptionState() {
    return STATE_BY_COUNT[this.#errorCount];
  }

  /**
   * Registers a listener invoked synchronously as (state, errorCount).
   * @returns {() => void} unsubscribe function
   */
  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('Listener must be a function');
    }
    this.#listeners.push(listener);
    return () => {
      const index = this.#listeners.indexOf(listener);
      if (index !== -1) this.#listeners.splice(index, 1);
    };
  }

  /** Increments Error_Counter by 1, clamped at 5; silent no-op at the cap. */
  registerIncorrectAnswer() {
    if (this.#errorCount >= MAX_ERRORS) return;
    this.#errorCount += 1;
    this.#notify();
  }

  /** No-op: correct answers leave the state unchanged. */
  registerCorrectAnswer() {}

  /** Resets to 0 errors / Clean and always notifies listeners. */
  reset() {
    this.#errorCount = 0;
    this.#notify();
  }

  #notify() {
    const state = this.corruptionState;
    const count = this.#errorCount;
    for (const listener of [...this.#listeners]) {
      listener(state, count);
    }
  }
}
