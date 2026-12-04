import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine, CorruptionState } from '../../src/state/state-machine.js';

describe('StateMachine increment at maximum', () => {
  it('Property 3: Incrementing at the maximum is a no-op', () => {
    // Feature: corrupted-quiz-game, Property 3: Incrementing at the maximum is a no-op
    // **Validates: Requirements 5.4**
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), (extraCalls) => {
        const machine = new StateMachine();
        for (let i = 0; i < 5; i++) machine.registerIncorrectAnswer();

        const notifications = [];
        machine.subscribe((state, count) => notifications.push([state, count]));

        for (let i = 0; i < extraCalls; i++) machine.registerIncorrectAnswer();

        expect(machine.errorCount).toBe(5);
        expect(machine.corruptionState).toBe(CorruptionState.GAME_OVER);
        expect(notifications).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });
});
