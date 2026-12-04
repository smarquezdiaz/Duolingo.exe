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

// Feature: corrupted-quiz-game, Property 33: Restart resets progress to Level 1
describe('Property 33: Restart resets progress to Level 1', () => {
  it('reset() returns highest unlocked level to 1 and persists across a new ProgressStore', () => {
    // Validates: Requirements 1.7, 16.5
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000 }), (highest) => {
        const storage = memoryStorage();
        const store = new ProgressStore(storage);
        store.unlockLevel(highest);
        expect(store.getHighestUnlockedLevel()).toBe(highest);
        store.reset();
        expect(store.getHighestUnlockedLevel()).toBe(1);
        expect(new ProgressStore(storage).getHighestUnlockedLevel()).toBe(1);
      }),
      { numRuns: 100 },
    );
  });
});
