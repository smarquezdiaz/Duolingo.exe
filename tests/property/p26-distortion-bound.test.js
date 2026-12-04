import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

/** Edit distance: substitutions, insertions and removals each count as one corrupted character. */
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

describe('Property 26: Distortion bound', () => {
  // Feature: corrupted-quiz-game, Property 26: Distortion corrupts at most 40% of characters
  it('corrupts at most floor(0.4 * length) characters in Distortion', () => {
    // **Validates: Requirements 11.4, 8.5**
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary', maxLength: 200 }),
        fc.integer(),
        (text, seed) => {
          const out = corruptText(text, 'Distortion', seed);
          expect(editDistance(text, out)).toBeLessThanOrEqual(Math.floor(0.4 * text.length));
        }
      ),
      { numRuns: 200 }
    );
  });
});
