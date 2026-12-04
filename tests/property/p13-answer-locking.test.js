import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { QuizEngine } from '../../src/quiz/quiz-engine.js';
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

function makeLevel(number, overrides = {}) {
  return {
    number,
    difficulty: number,
    timerDuration: 30,
    lessonLength: 12,
    questions: makeQuestions(12),
    ...overrides,
  };
}

async function setup(levels = [makeLevel(1), makeLevel(2)]) {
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
  return { engine, stateMachine };
}

describe('Property 13: Answer submission locks the question', () => {
  // Feature: corrupted-quiz-game, Property 13: Answer submission locks the question
  // Validates: Requirements 2.4
  it('rejects a different option after submission without changing the result or Error_Counter', async () => {
    const scenario = fc.record({
      first: fc.integer({ min: 0, max: 2 }),
      offset: fc.integer({ min: 1, max: 2 }),
      priorWrong: fc.integer({ min: 0, max: 3 }),
    });
    await fc.assert(
      fc.asyncProperty(scenario, async ({ first, offset, priorWrong }) => {
        const { engine } = await setup();
        engine.startRun(1);
        for (let i = 0; i < priorWrong; i++) {
          engine.submitAnswer(0);
          engine.advance();
        }
        const question = engine.currentQuestion;
        const firstResult = engine.submitAnswer(first);
        expect(firstResult.accepted).toBe(true);
        const errorsAfterFirst = engine.errorCount;
        const second = (first + offset) % 3;

        const secondResult = engine.submitAnswer(second);

        expect(secondResult.accepted).toBe(false);
        expect(secondResult.correct).toBe(firstResult.correct);
        expect(engine.errorCount).toBe(errorsAfterFirst);
        expect(engine.currentQuestion).toBe(question);
      }),
      { numRuns: 100 }
    );
  });
});
