import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

describe('Last_Life length property', () => {
  it('Property 28: Last_Life preserves text length exactly', () => {
    // Feature: corrupted-quiz-game, Property 28: Last_Life preserves text length exactly
    // **Validates: Requirements 9.4**
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(''), fc.string({ maxLength: 200 }), fc.string({ unit: 'grapheme', maxLength: 50 })),
        fc.integer(),
        (text, seed) => {
          expect(corruptText(text, 'Last_Life', seed).length).toBe(text.length);
        }
      ),
      { numRuns: 200 }
    );
  });
});
