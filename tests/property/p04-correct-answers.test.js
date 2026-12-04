import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine } from '../../src/state/state-machine.js';

describe('StateMachine properties', () => {
  it('Property 4: Correct answers never change state', () => {
    // Feature: corrupted-quiz-game, Property 4: Correct answers never change state
    // **Validates: Requirements 5.8**
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 10 }),
        (errors, correctCalls) => {
          const machine = new StateMachine();
          for (let i = 0; i < errors; i++) machine.registerIncorrectAnswer();
          const notifications = [];
          machine.subscribe((state, count) => notifications.push([state, count]));
          const stateBefore = machine.corruptionState;
          const countBefore = machine.errorCount;

          for (let i = 0; i < correctCalls; i++) machine.registerCorrectAnswer();

          expect(machine.errorCount).toBe(countBefore);
          expect(machine.corruptionState).toBe(stateBefore);
          expect(notifications).toEqual([]);
        }
      ),
      { numRuns: 100 }
    );
  });
});
