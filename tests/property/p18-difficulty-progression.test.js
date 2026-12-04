import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateLevels } from '../../src/quiz/level-data-loader.js';

// Builds a level whose other fields are valid so only difficulty ordering matters.
// Timer durations are non-increasing and valid (10-120).
const buildLevels = (difficulties) =>
  difficulties.map((difficulty, i) => ({
    number: i + 1,
    difficulty,
    timerDuration: 120 - i * 5,
    lessonLength: 5,
    questions: [],
  }));

const difficultyViolations = (result) =>
  result.violations.filter((v) => v.includes('difficulty must be strictly greater'));

describe('Property 18: Level difficulty strictly increases', () => {
  // Feature: corrupted-quiz-game, Property 18: Level difficulty strictly increases
  // **Validates: Requirements 3.2**
  it('accepts strictly increasing difficulties', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 10 }), { minLength: 1, maxLength: 10 }),
        (values) => {
          const sorted = [...values].sort((a, b) => a - b);
          const result = validateLevels(buildLevels(sorted));
          expect(result.valid).toBe(true);
          expect(result.violations).toEqual([]);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: corrupted-quiz-game, Property 18: Level difficulty strictly increases
  // **Validates: Requirements 3.2**
  it('validity matches strict increase for any difficulty sequence', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 1, maxLength: 10 }),
        (difficulties) => {
          const strictlyIncreasing = difficulties.every((d, i) => i === 0 || d > difficulties[i - 1]);
          const result = validateLevels(buildLevels(difficulties));
          expect(result.valid).toBe(strictlyIncreasing);
          if (!strictlyIncreasing) {
            expect(difficultyViolations(result).length).toBeGreaterThan(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
