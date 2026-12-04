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

async function setup(levels) {
  const loader = new LevelDataLoader({ levels });
  await loader.load();
  return new QuizEngine({
    levelData: loader,
    stateMachine: new StateMachine(),
    progressStore: new ProgressStore(memoryStorage()),
    timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
  });
}

// Questions with unique ids in an arbitrary (shuffled) id order.
const questionsArb = fc
  .uniqueArray(fc.integer({ min: 0, max: 100000 }), { minLength: 6, maxLength: 15 })
  .map((ids) =>
    ids.map((n) => ({
      id: `q${n}`,
      prompt: `Prompt ${n}`,
      options: ['A', 'B', 'C'],
      correctOptionIndex: 1,
      difficulty: 1,
    }))
  );

// Feature: corrupted-quiz-game, Property 10: Question order is preserved
// **Validates: Requirements 2.1**
describe('Property 10: Question order is preserved', () => {
  it('presents questions in the exact Level data order, starting with the first', async () => {
    await fc.assert(
      fc.asyncProperty(questionsArb, async (questions) => {
        const level = {
          number: 1,
          difficulty: 1,
          timerDuration: 30,
          lessonLength: questions.length,
          questions,
        };
        const engine = await setup([level]);
        engine.startRun(1);

        const seen = [];
        while (engine.runStatus === RunStatus.IN_PROGRESS && engine.currentQuestion) {
          seen.push(engine.currentQuestion.id);
          engine.submitAnswer(1);
          engine.advance();
        }

        expect(seen[0]).toBe(questions[0].id);
        expect(seen).toEqual(questions.map((q) => q.id));
        expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
      }),
      { numRuns: 100 }
    );
  });
});
