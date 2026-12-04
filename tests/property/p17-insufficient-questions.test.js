import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { QuizEngine, LevelLoadError } from '../../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../../src/quiz/level-data-loader.js';
import { StateMachine } from '../../src/state/state-machine.js';
import { ProgressStore } from '../../src/progress/progress-store.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

function validQuestions(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `q${i}`,
    prompt: `Prompt ${i}`,
    options: ['A', 'B', 'C'],
    correctOptionIndex: 1,
    difficulty: 1,
  }));
}

// Malformed questions that validateQuestion must reject.
const malformedArb = fc.constantFrom(
  null,
  'text',
  { id: 'bad', prompt: '', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 1 },
  { id: 'bad', prompt: 'P', options: [], correctOptionIndex: 0, difficulty: 1 },
  { id: 'bad', prompt: 'P', options: ['A', 'B'], correctOptionIndex: 9, difficulty: 1 },
);

const scenarioArb = fc
  .integer({ min: 1, max: 30 })
  .chain((lessonLength) => {
    const needed = Math.max(lessonLength, 5);
    return fc.record({
      lessonLength: fc.constant(lessonLength),
      validCount: fc.integer({ min: 0, max: needed - 1 }),
      malformed: fc.array(malformedArb, { maxLength: 10 }),
    });
  });

function buildEngine(level) {
  const progressStore = new ProgressStore(memoryStorage());
  const unlock = vi.spyOn(progressStore, 'unlockLevel');
  const stateMachine = new StateMachine();
  const reset = vi.spyOn(stateMachine, 'reset');
  const timerFactory = vi.fn();
  const engine = new QuizEngine({
    levelData: { getLevel: () => level },
    stateMachine,
    progressStore,
    timerFactory,
  });
  return { engine, progressStore, unlock, reset, timerFactory };
}

describe('Property 17: levels with insufficient valid questions never start', () => {
  // Feature: corrupted-quiz-game, Property 17: Levels with insufficient valid questions never start
  // Validates: Requirements 2.12, 3.4, 3.7
  it('startRun throws LevelLoadError and leaves ProgressStore unchanged', () => {
    fc.assert(
      fc.property(scenarioArb, ({ lessonLength, validCount, malformed }) => {
        const level = {
          number: 1,
          difficulty: 1,
          timerDuration: 30,
          lessonLength,
          questions: [...validQuestions(validCount), ...malformed],
        };
        const { engine, progressStore, unlock, reset, timerFactory } = buildEngine(level);
        expect(() => engine.startRun(1)).toThrow(LevelLoadError);
        expect(unlock).not.toHaveBeenCalled();
        expect(progressStore.getHighestUnlockedLevel()).toBe(1);
        expect(reset).not.toHaveBeenCalled();
        expect(timerFactory).not.toHaveBeenCalled();
        expect(engine.currentQuestion).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  // Validates: Requirements 3.4, 3.7
  it('LevelDataLoader.load rejects such a level as well', async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArb, async ({ lessonLength, validCount, malformed }) => {
        const loader = new LevelDataLoader({
          levels: [
            {
              number: 1,
              difficulty: 1,
              timerDuration: 30,
              lessonLength,
              questions: [...validQuestions(validCount), ...malformed],
            },
          ],
        });
        await expect(loader.load()).rejects.toBeInstanceOf(LevelLoadError);
      }),
      { numRuns: 100 },
    );
  });
});
