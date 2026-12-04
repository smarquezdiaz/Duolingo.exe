import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

const VALID_STATES = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life'];

describe('Text_Corruptor empty input', () => {
  it('Property 29: Empty input always yields empty output', () => {
    // Feature: corrupted-quiz-game, Property 29: Empty input always yields empty output
    // **Validates: Requirements 11.7**
    fc.assert(
      fc.property(
        fc.constantFrom(...VALID_STATES),
        fc.integer(),
        (state, seed) => {
          expect(corruptText('', state, seed)).toBe('');
        }
      ),
      { numRuns: 100 }
    );
  });
});
