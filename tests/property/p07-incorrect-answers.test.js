import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { QuizEngine } from '../../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../../src/quiz/level-data-loader.js';
import { StateMachine, stateForErrorCount } from '../../src/state/state-machine.js';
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
    lessonLength: 6,
    questions: makeQuestions(6),
    ...overrides,
  };
}

async function setup(levels = [makeLevel(1), makeLevel(2)]) {
  const loader = new LevelDataLoader({ levels });
  await loader.load();
  const stateMachine = new StateMachine();
  const progressStore = new ProgressStore(memoryStorage());
  const timers = [];
  const engine = new QuizEngine({
    levelData: loader,
    stateMachine,
    progressStore,
    timerFactory: (d) => {
      const t = new Timer(d, { setInterval: () => 1, clearInterval: () => {} });
      timers.push(t);
      return t;
    },
  });
  return { engine, stateMachine, progressStore, timers, loader };
}

describe('QuizEngine properties', () => {
  it('Property 7: Incorrect answers increment the Error_Counter by exactly one (until the cap)', async () => {
    // Feature: corrupted-quiz-game, Property 7: Incorrect answers increment the Error_Counter by exactly one (until the cap)
    // **Validates: Requirements 2.6, 4.4**
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 4 }),
        fc.boolean(),
        fc.constantFrom(0, 2),
        async (priorErrors, useTimerExpiry, wrongOption) => {
          const { engine, stateMachine } = await setup();
          engine.startRun(1);
          for (let i = 0; i < priorErrors; i++) {
            engine.submitAnswer(0);
            engine.advance();
          }
          expect(engine.errorCount).toBe(priorErrors);

          if (useTimerExpiry) engine.handleTimerExpired();
          else engine.submitAnswer(wrongOption);

          expect(engine.errorCount).toBe(priorErrors + 1);
          expect(stateMachine.errorCount).toBe(priorErrors + 1);
          expect(stateMachine.corruptionState).toBe(stateForErrorCount(priorErrors + 1));
        }
      ),
      { numRuns: 100 }
    );
  });
});
