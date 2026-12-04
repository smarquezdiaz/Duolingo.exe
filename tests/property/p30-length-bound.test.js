import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

const STATES = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life'];

describe('Property 30: length bound', () => {
  // Feature: corrupted-quiz-game, Property 30: Output length is bounded for every state
  it('keeps |out.length - in.length| <= 0.2 * in.length + 2 for all valid states', () => {
    // **Validates: Requirements 11.8**
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary', maxLength: 200 }),
        fc.constantFrom(...STATES),
        fc.integer(),
        (text, state, seed) => {
          const out = corruptText(text, state, seed);
          expect(Math.abs(out.length - text.length)).toBeLessThanOrEqual(0.2 * text.length + 2);
        }
      ),
      { numRuns: 100 }
    );
  });
});
