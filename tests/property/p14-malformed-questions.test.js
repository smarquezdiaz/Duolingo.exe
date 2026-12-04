import { describe, it, expect, vi, afterEach } from 'vitest';
import fc from 'fast-check';
import { LevelDataLoader, validateQuestion } from '../../src/quiz/level-data-loader.js';

const optionsArb = (min, max) =>
  fc.array(fc.string({ minLength: 1, maxLength: 8 }), { minLength: min, maxLength: max });

// Malformed questions: no correct option, several correct options, or fewer than 2 options.
const malformedArb = fc.oneof(
  // No correct option: index out of range or not an integer
  optionsArb(2, 6).chain((options) =>
    fc
      .oneof(
        fc.constant(undefined),
        fc.constant(null),
        fc.constant(-1),
        fc.integer({ min: options.length, max: options.length + 20 }),
        fc.constant([])
      )
      .map((correctOptionIndex) => ({ prompt: 'Q?', options, correctOptionIndex }))
  ),
  // More than one correct option
  optionsArb(3, 6).chain((options) =>
    fc
      .uniqueArray(fc.integer({ min: 0, max: options.length - 1 }), { minLength: 2, maxLength: options.length })
      .map((correctOptionIndex) => ({ prompt: 'Q?', options, correctOptionIndex }))
  ),
  // Fewer than 2 options
  optionsArb(0, 1).map((options) => ({ prompt: 'Q?', options, correctOptionIndex: 0 }))
);

const validQuestion = (id) => ({
  id: `valid-${id}`,
  prompt: 'Pick one',
  options: ['a', 'b', 'c'],
  correctOptionIndex: id % 3,
  difficulty: 1,
});

describe('Level_Data_Loader malformed questions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Property 14: Malformed questions are rejected and excluded', async () => {
    // Feature: corrupted-quiz-game, Property 14: Malformed questions are rejected and excluded
    // **Validates: Requirements 2.10**
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await fc.assert(
      fc.asyncProperty(malformedArb, fc.integer({ min: 0, max: 5 }), async (bad, position) => {
        const result = validateQuestion(bad);
        expect(result.valid).toBe(false);
        expect(typeof result.violation).toBe('string');
        expect(result.violation.length).toBeGreaterThan(0);

        const badWithId = { ...bad, id: 'malformed' };
        const questions = Array.from({ length: 5 }, (_, i) => validQuestion(i));
        questions.splice(position, 0, badWithId);
        const loader = new LevelDataLoader({
          levels: [{ number: 1, difficulty: 1, timerDuration: 30, lessonLength: 5, questions }],
        });
        const [level] = await loader.load();
        expect(level.questions).toHaveLength(5);
        expect(level.questions.some((q) => q.id === 'malformed')).toBe(false);
      }),
      { numRuns: 100 }
    );
  });
});
