import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine } from '../../src/state/state-machine.js';

describe('StateMachine reset properties', () => {
  it('Property 5: Reset always returns to Clean', () => {
    // Feature: corrupted-quiz-game, Property 5: Reset always returns to Clean
    // **Validates: Requirements 5.6, 3.5**
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 4 }),
        (n, listenerCount) => {
          const machine = new StateMachine();
          for (let i = 0; i < n; i++) machine.registerIncorrectAnswer();

          const calls = Array.from({ length: listenerCount }, () => []);
          calls.forEach((log) => machine.subscribe((state, count) => log.push([state, count])));

          machine.reset();

          expect(machine.errorCount).toBe(0);
          expect(machine.corruptionState).toBe('Clean');
          for (const log of calls) {
            expect(log).toEqual([['Clean', 0]]);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
