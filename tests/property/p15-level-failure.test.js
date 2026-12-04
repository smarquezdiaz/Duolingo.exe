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
    questions: makeQuestions(lessonLength),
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

describe('Property 15: Level failure', () => {
  // Feature: corrupted-quiz-game, Property 15: Reaching 5 errors before the last question fails the level without unlocking
  // Validates: Requirements 2.11
  it('fails the level and does not raise the highest unlocked level', async () => {
    const scenario = fc
      .integer({ min: 6, max: 20 })
      .chain((lessonLength) =>
        fc.record({
          lessonLength: fc.constant(lessonLength),
          // Number of correct answers before the fifth error; the fifth error
          // must still land before the last question.
          correctCount: fc.integer({ min: 0, max: lessonLength - 6 }),
          errorKinds: fc.array(fc.constantFrom('wrong', 'expired'), { minLength: 5, maxLength: 5 }),
          // Positions (0..correctCount) before which correct answers are inserted.
          seed: fc.integer({ min: 0, max: 1000 }),
        })
      );

    await fc.assert(
      fc.asyncProperty(scenario, async ({ lessonLength, correctCount, errorKinds, seed }) => {
        const { engine, progressStore } = await setup([makeLevel(1, lessonLength), makeLevel(2, lessonLength)]);
        const before = progressStore.getHighestUnlockedLevel();
        engine.startRun(1);

        // Build an ordered answer sequence of correct answers mixed with the 5 errors.
        const sequence = [...errorKinds];
        for (let i = 0; i < correctCount; i += 1) {
          const pos = (seed + i * 7) % (sequence.length + 1);
          sequence.splice(pos, 0, 'correct');
        }
        // The fifth error must be last so no error occurs after the failure.
        const errors = sequence.filter((s) => s !== 'correct');
        const corrects = sequence.filter((s) => s === 'correct');
        const ordered = [...corrects, ...errors];
        const mixed = sequence.slice();
        // Use the mixed order, ensuring it ends on an error.
        const finalOrder = mixed[mixed.length - 1] === 'correct' ? ordered : mixed;

        for (const step of finalOrder) {
          expect(engine.runStatus).toBe(RunStatus.IN_PROGRESS);
          if (step === 'correct') engine.submitAnswer(1);
          else if (step === 'wrong') engine.submitAnswer(0);
          else engine.handleTimerExpired();
          if (engine.runStatus === RunStatus.IN_PROGRESS) engine.advance();
        }

        expect(engine.errorCount).toBe(5);
        expect(engine.runStatus).toBe(RunStatus.LEVEL_FAILED);
        expect(progressStore.getHighestUnlockedLevel()).toBe(before);
      }),
      { numRuns: 100 }
    );
  });
});
