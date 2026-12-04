import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText } from '../../src/text/text-corruptor.js';

const diff = (a, b) => [...a].filter((c, i) => c !== b[i]).length;
const spanishChar = fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzñáéíóúü¿¡ ?!,'.split(''));
const spanishText = fc.array(spanishChar, { minLength: 1, maxLength: 80 }).map((a) => a.join('').normalize('NFC'));

// Feature: corrupted-quiz-game, Property 41: Text_Corruptor handles accented characters as single characters
describe('Property 41: Text_Corruptor handles accented characters as single characters', () => {
  it('preserves length, bounds, determinism and input for accented text', () => {
    fc.assert(
      fc.property(spanishText, fc.integer({ min: 0, max: 100000 }), (text, seed) => {
        const copy = `${text}`;
        const last = corruptText(text, 'Last_Life', seed);
        expect(last.length).toBe(text.length);
        expect(last).toBe(corruptText(text, 'Last_Life', seed));
        expect(diff(text, last)).toBeLessThanOrEqual(Math.floor(text.length * 0.7));
        const dist = corruptText(text, 'Distortion', seed);
        expect(dist.length).toBe(text.length);
        expect(diff(text, dist)).toBeLessThanOrEqual(Math.floor(text.length * 0.4));
        expect(text).toBe(copy);
      }),
      { numRuns: 100 }
    );
  });
});
