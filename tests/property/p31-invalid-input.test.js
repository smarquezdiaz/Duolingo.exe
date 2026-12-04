import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { corruptText, TextCorruptionError } from '../../src/text/text-corruptor.js';

const VALID = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life'];
const validState = fc.constantFrom(...VALID);
const invalidState = fc.string({ maxLength: 20 }).filter((s) => !VALID.includes(s));
const seed = fc.integer();
const runs = { numRuns: 100 };

describe('TextCorruptor invalid input', () => {
  it('Property 31: Invalid inputs are rejected', () => {
    // Feature: corrupted-quiz-game, Property 31: Invalid inputs are rejected
    // **Validates: Requirements 11.9**
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), invalidState, seed, (t, s, sd) => {
        expect(() => corruptText(t, s, sd)).toThrow(TextCorruptionError);
      }),
      runs
    );
    fc.assert(
      fc.property(fc.constantFrom(null, undefined), validState, seed, (t, s, sd) => {
        expect(() => corruptText(t, s, sd)).toThrow(TextCorruptionError);
      }),
      runs
    );
  });
});
