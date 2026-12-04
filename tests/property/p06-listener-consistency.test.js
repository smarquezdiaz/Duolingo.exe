import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine, stateForErrorCount } from '../../src/state/state-machine.js';

// Feature: corrupted-quiz-game, Property 6: State notifications are consistent across listeners
describe('Property 6: State notifications are consistent across listeners', () => {
  it('every listener receives the same state and count for each change', () => {
    // **Validates: Requirements 5.2**
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 6 }),
        fc.array(fc.constantFrom('wrong', 'correct', 'reset'), { maxLength: 30 }),
        (listenerCount, ops) => {
          const sm = new StateMachine();
          const logs = Array.from({ length: listenerCount }, () => []);
          logs.forEach((log) => sm.subscribe((state, count) => log.push([state, count])));

          for (const op of ops) {
            if (op === 'wrong') sm.registerIncorrectAnswer();
            else if (op === 'correct') sm.registerCorrectAnswer();
            else sm.reset();
          }

          for (const log of logs) {
            expect(log).toEqual(logs[0]);
          }
          for (const [state, count] of logs[0]) {
            expect(state).toBe(stateForErrorCount(count));
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
