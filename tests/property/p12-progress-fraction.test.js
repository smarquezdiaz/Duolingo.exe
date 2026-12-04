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

function makeQuestions(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `q${i}`,
    prompt: `Prompt ${i}`,
    options: ['A', 'B', 'C'],
    correctOptionIndex: 1,
    difficulty: 1,
  }));
}

async function setup(level) {
  const loader = new LevelDataLoader({ levels: [level] });
  await loader.load();
  return new QuizEngine({
    levelData: loader,
    stateMachine: new StateMachine(),
    progressStore: new ProgressStore(memoryStorage()),
    timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
  });
}

describe('Property 12: progress fraction', () => {
  // Feature: corrupted-quiz-game, Property 12: Progress fraction is answered-over-lessonLength
  // Validates: Requirement 2.3
  it('progressFraction equals answered / lessonLength and stays within [0, 1]', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 50 }).chain((lessonLength) =>
          fc.record({
            lessonLength: fc.constant(lessonLength),
            answered: fc.integer({ min: 0, max: lessonLength }),
          }),
        ),
        async ({ lessonLength, answered }) => {
          const engine = await setup({
            number: 1,
            difficulty: 1,
            timerDuration: 30,
            lessonLength,
            questions: makeQuestions(Math.max(lessonLength, 5)),
          });
          engine.startRun(1);
          expect(engine.progressFraction).toBe(0);
          for (let i = 0; i < answered; i++) {
            engine.submitAnswer(1);
            engine.advance();
          }
          const fraction = engine.progressFraction;
          expect(fraction).toBeCloseTo(answered / lessonLength, 10);
          expect(fraction).toBeGreaterThanOrEqual(0);
          expect(fraction).toBeLessThanOrEqual(1);
          if (answered === lessonLength) {
            expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
