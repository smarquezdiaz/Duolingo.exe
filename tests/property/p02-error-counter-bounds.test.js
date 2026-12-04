import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine } from '../../src/state/state-machine.js';

describe('StateMachine properties', () => {
  it('Property 2: Error_Counter stays within bounds', () => {
    // Feature: corrupted-quiz-game, Property 2: Error_Counter stays within bounds
    // **Validates: Requirements 5.3**
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.array(fc.constantFrom('incorrect', 'correct'), { maxLength: 50 }),
        (initialCount, operations) => {
          const machine = new StateMachine();
          for (let i = 0; i < initialCount; i++) machine.registerIncorrectAnswer();
          expect(machine.errorCount).toBe(initialCount);

          for (const operation of operations) {
            if (operation === 'incorrect') machine.registerIncorrectAnswer();
            else machine.registerCorrectAnswer();
            expect(Number.isInteger(machine.errorCount)).toBe(true);
            expect(machine.errorCount).toBeGreaterThanOrEqual(0);
            expect(machine.errorCount).toBeLessThanOrEqual(5);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
