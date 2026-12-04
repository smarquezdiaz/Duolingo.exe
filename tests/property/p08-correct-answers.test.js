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
    lessonLength: 8,
    questions: makeQuestions(8),
    ...overrides,
  };
}

async function setup() {
  const loader = new LevelDataLoader({ levels: [makeLevel(1)] });
  await loader.load();
  const stateMachine = new StateMachine();
  const engine = new QuizEngine({
    levelData: loader,
    stateMachine,
    progressStore: new ProgressStore(memoryStorage()),
    timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
  });
  return { engine, stateMachine };
}

describe('Property 8: correct answers never change the Error_Counter', () => {
  // Feature: corrupted-quiz-game, Property 8: Correct answers never change the Error_Counter
  it('leaves errorCount and state unchanged after a correct answer at any errorCount 0-4', async () => {
    const { engine, stateMachine } = await setup();
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 2 }),
        (errors, wrongIndexPick) => {
          engine.startRun(1);
          const wrongIndex = wrongIndexPick === 1 ? 2 : wrongIndexPick; // never the correct index 1
          for (let i = 0; i < errors; i++) {
            expect(engine.submitAnswer(wrongIndex).correct).toBe(false);
            engine.advance();
          }
          expect(engine.errorCount).toBe(errors);
          const stateBefore = stateMachine.state;

          const result = engine.submitAnswer(1);

          expect(result).toEqual({ correct: true, accepted: true });
          expect(engine.errorCount).toBe(errors);
          expect(stateMachine.errorCount).toBe(errors);
          expect(stateMachine.state).toBe(stateBefore);
        }
      ),
      { numRuns: 100 }
    );
  });
});
