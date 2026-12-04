import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateLevels } from '../../src/quiz/level-data-loader.js';

// Builds levels with strictly increasing difficulty so only timer ordering matters.
const buildLevels = (timers) =>
  timers.map((timerDuration, i) => ({
    number: i + 1,
    difficulty: i + 1,
    timerDuration,
    lessonLength: 5,
    questions: [],
  }));

const timerViolations = (result) =>
  result.violations.filter((v) => v.includes('timerDuration must not exceed the previous Level'));

describe('Property 19: Level Timer_Duration is non-increasing', () => {
  // Feature: corrupted-quiz-game, Property 19: Level Timer_Duration is non-increasing
  // **Validates: Requirements 3.3**
  it('accepts non-increasing timer durations', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 10, max: 120 }), { minLength: 1, maxLength: 10 }),
        (values) => {
          const sorted = [...values].sort((a, b) => b - a);
          const result = validateLevels(buildLevels(sorted));
          expect(result.valid).toBe(true);
          expect(result.violations).toEqual([]);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Feature: corrupted-quiz-game, Property 19: Level Timer_Duration is non-increasing
  // **Validates: Requirements 3.3**
  it('validity matches non-increasing order for any timer sequence', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 10, max: 120 }), { minLength: 1, maxLength: 10 }),
        (timers) => {
          const nonIncreasing = timers.every((t, i) => i === 0 || t <= timers[i - 1]);
          const result = validateLevels(buildLevels(timers));
          expect(result.valid).toBe(nonIncreasing);
          if (!nonIncreasing) {
            expect(timerViolations(result).length).toBeGreaterThan(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
