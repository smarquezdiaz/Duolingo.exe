import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { QuizEngine, RunStatus } from '../../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../../src/quiz/level-data-loader.js';
import { StateMachine } from '../../src/state/state-machine.js';
import { Timer } from '../../src/timer/timer.js';
import { ProgressStore } from '../../src/progress/progress-store.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

function makeQuestions(n, prefix = 'q') {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    prompt: `Prompt ${i}`,
    options: ['A', 'B', 'C'],
    correctOptionIndex: 1,
    difficulty: 1,
  }));
}

function makeLevel(number, lessonLength) {
  return {
    number,
    difficulty: number,
    timerDuration: 30,
    lessonLength,
    questions: makeQuestions(Math.max(lessonLength, 12)),
  };
}

async function setup(levels) {
  const loader = new LevelDataLoader({ levels });
  await loader.load();
  const stateMachine = new StateMachine();
  const progressStore = new ProgressStore(memoryStorage());
  const engine = new QuizEngine({
    levelData: loader,
    stateMachine,
    progressStore,
    timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
  });
  return { engine, progressStore };
}

describe('Property 16: Completing a level with 0-4 errors unlocks the next level', () => {
  // Feature: corrupted-quiz-game, Property 16: Completing a level with 0-4 errors unlocks the next level
  // Validates: Requirements 2.7
  it('finishing a Level with at most 4 errors reports level-complete and unlocks the next Level', async () => {
    const scenario = fc
      .record({
        lessonLength: fc.integer({ min: 5, max: 12 }),
        errors: fc.integer({ min: 0, max: 4 }),
        useTimeout: fc.boolean(),
      })
      .chain((s) =>
        fc.record({
          lessonLength: fc.constant(s.lessonLength),
          useTimeout: fc.constant(s.useTimeout),
          wrongIndexes: fc.shuffledSubarray(
            Array.from({ length: s.lessonLength }, (_, i) => i),
            { minLength: s.errors, maxLength: s.errors }
          ),
        })
      );

    await fc.assert(
      fc.asyncProperty(scenario, async ({ lessonLength, useTimeout, wrongIndexes }) => {
        const { engine, progressStore } = await setup([
          makeLevel(1, lessonLength),
          makeLevel(2, lessonLength),
        ]);
        engine.startRun(1);
        expect(progressStore.getHighestUnlockedLevel()).toBe(1);
        const wrong = new Set(wrongIndexes);
        let status = engine.runStatus;
        for (let i = 0; i < lessonLength; i++) {
          if (wrong.has(i)) {
            if (useTimeout && i % 2 === 0) engine.handleTimerExpired();
            else engine.submitAnswer(0);
          } else {
            engine.submitAnswer(1);
          }
          status = engine.advance();
        }
        expect(engine.errorCount).toBe(wrongIndexes.length);
        expect(status).toBe(RunStatus.LEVEL_COMPLETE);
        expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
        expect(progressStore.getHighestUnlockedLevel()).toBeGreaterThanOrEqual(2);
      }),
      { numRuns: 100 }
    );
  });
});
