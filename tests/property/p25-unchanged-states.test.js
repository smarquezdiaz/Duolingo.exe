import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

describe('Text_Corruptor unchanged states', () => {
  it('Property 25: Clean, Calm and Glitch leave text unchanged', () => {
    // Feature: corrupted-quiz-game, Property 25: Clean, Calm and Glitch leave text unchanged
    // **Validates: Requirements 11.3, 7.4**
    fc.assert(
      fc.property(
        fc.constantFrom('Clean', 'Calm', 'Glitch'),
        fc.string({ unit: 'binary', maxLength: 200 }),
        fc.integer(),
        (state, text, seed) => {
          expect(corruptText(text, state, seed)).toBe(text);
        }
      ),
      { numRuns: 100 }
    );
  });
});
