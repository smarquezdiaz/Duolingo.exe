import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

const states = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life'];

describe('TextCorruptor determinism', () => {
  it('Property 24: same text, state and seed give identical output and the input is not mutated', () => {
    // Feature: corrupted-quiz-game, Property 24: Text corruption is deterministic
    // **Validates: Requirements 11.2, 11.6**
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(''), fc.string({ maxLength: 120 })),
        fc.constantFrom(...states),
        fc.integer(),
        (text, state, seed) => {
          const original = text.slice();
          const first = corruptText(text, state, seed);
          const second = corruptText(text, state, seed);
          expect(first).toBe(second);
          expect(text).toBe(original);
        }
      ),
      { numRuns: 100 }
    );
  });
});
