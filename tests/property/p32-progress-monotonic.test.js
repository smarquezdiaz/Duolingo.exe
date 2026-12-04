import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { ProgressStore } from '../../src/progress/progress-store.js';

function memoryStorage() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

// Feature: corrupted-quiz-game, Property 32: ProgressStore unlock is monotonic and persists
describe('Property 32: ProgressStore unlock is monotonic and persists', () => {
  it('highest unlocked level equals max unlocked (or 1) and persists across instances', () => {
    // Validates: Requirement 16.5
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 1000 }), { maxLength: 30 }), (levels) => {
        const storage = memoryStorage();
        const store = new ProgressStore(storage);
        let previous = store.getHighestUnlockedLevel();
        expect(previous).toBe(1);
        for (const n of levels) {
          store.unlockLevel(n);
          const current = store.getHighestUnlockedLevel();
          expect(current).toBeGreaterThanOrEqual(previous);
          previous = current;
        }
        const expected = levels.length ? Math.max(1, ...levels) : 1;
        expect(store.getHighestUnlockedLevel()).toBe(expected);
        expect(new ProgressStore(storage).getHighestUnlockedLevel()).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });
});
