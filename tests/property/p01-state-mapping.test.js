import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { StateMachine, stateForErrorCount } from '../../src/state/state-machine.js';

const EXPECTED = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life', 'Game_Over'];

describe('StateMachine properties', () => {
  it('Property 1: Error_Counter to Corruption_State mapping', () => {
    // Feature: corrupted-quiz-game, Property 1: Error_Counter to Corruption_State mapping
    // **Validates: Requirements 5.1**
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), (n) => {
        const machine = new StateMachine();
        for (let i = 0; i < n; i++) machine.registerIncorrectAnswer();
        expect(machine.errorCount).toBe(n);
        expect(machine.corruptionState).toBe(EXPECTED[n]);
        expect(stateForErrorCount(n)).toBe(EXPECTED[n]);
      }),
      { numRuns: 100 }
    );
  });
});
