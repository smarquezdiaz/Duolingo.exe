import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

// Corrupted characters are positions where output differs from input (length is preserved in Last_Life).
function countChanged(original, corrupted) {
  let changed = 0;
  for (let i = 0; i < original.length; i++) {
    if (original[i] !== corrupted[i]) changed++;
  }
  return changed;
}

describe('Property 27: Last_Life ratio', () => {
  // Feature: corrupted-quiz-game, Property 27: Last_Life corrupts between 40% and 70% of characters
  it('changes between floor(0.4 * len) and floor(0.7 * len) character positions', () => {
    // **Validates: Requirements 11.5**
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme-ascii', maxLength: 200 }),
        fc.integer(),
        (text, seed) => {
          const out = corruptText(text, 'Last_Life', seed);
          const changed = countChanged(text, out);
          expect(out.length).toBe(text.length);
          expect(changed).toBeGreaterThanOrEqual(Math.floor(0.4 * text.length));
          expect(changed).toBeLessThanOrEqual(Math.floor(0.7 * text.length));
        }
      ),
      { numRuns: 200 }
    );
  });
});
