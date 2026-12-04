import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { QuizEngine, RunStatus } from '../../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../../src/quiz/level-data-loader.js';
import { StateMachine } from '../../src/state/state-machine.js';
import { Timer } from '../../src/timer/timer.js';
import { ProgressStore } from '../../src/progress/progress-store.js';

// Feature: corrupted-quiz-game, Property 36: Input is ignored during Jumpscare and static transition
// **Validates: Requirements 10.7**

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

function makeLevel(number) {
  return {
    number,
    difficulty: number,
    timerDuration: 30,
    lessonLength: 6,
    questions: Array.from({ length: 6 }, (_, i) => ({
      id: `q${i}`,
      prompt: `Prompt ${i}`,
      options: ['A', 'B', 'C'],
      correctOptionIndex: 1,
      difficulty: 1,
    })),
  };
}

async function failedRun(failOnLastQuestion) {
  const loader = new LevelDataLoader({ levels: [makeLevel(1), makeLevel(2)] });
  await loader.load();
  const stateMachine = new StateMachine();
  const progressStore = new ProgressStore(memoryStorage());
  const engine = new QuizEngine({
    levelData: loader,
    stateMachine,
    progressStore,
    timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
  });
  engine.startRun(1);
  // Five wrong answers; optionally answer correctly first to reach the last Question.
  if (failOnLastQuestion) {
    for (let i = 0; i < 1; i += 1) {
      engine.submitAnswer(1);
      engine.advance();
    }
  }
  for (let i = 0; i < 5; i += 1) {
    engine.submitAnswer(0);
    if (i < 4) engine.advance();
  }
  return { engine, progressStore };
}

const optionArb = fc.oneof(fc.integer({ min: -3, max: 6 }), fc.constant(NaN), fc.constant(undefined));

describe('Property 36: Input is ignored during Jumpscare and static transition', () => {
  it('leaves errorCount, progress and unlocked levels unchanged for any submitAnswer sequence', async () => {
    const levelFailed = await failedRun(false);
    expect(levelFailed.engine.errorCount).toBe(5);

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('jumpscare', 'static'),
        fc.constantFrom(false, true),
        fc.array(optionArb, { minLength: 1, maxLength: 20 }),
        async (phase, lastQuestion, options) => {
          const { engine, progressStore } = await failedRun(lastQuestion);
          engine.beginJumpscare();
          if (phase === 'static') engine.beginStaticTransition();
          const expectedStatus = phase === 'static' ? RunStatus.STATIC : RunStatus.JUMPSCARE;
          expect(engine.runStatus).toBe(expectedStatus);

          const errors = engine.errorCount;
          const progress = engine.progressFraction;
          const lives = engine.livesRemaining;
          const unlocked = JSON.stringify(progressStore.getUnlockedLevels?.() ?? null);

          for (const option of options) {
            const result = engine.submitAnswer(option);
            expect(result.accepted).toBe(false);
          }

          expect(engine.runStatus).toBe(expectedStatus);
          expect(engine.errorCount).toBe(errors);
          expect(engine.livesRemaining).toBe(lives);
          expect(engine.progressFraction).toBe(progress);
          expect(JSON.stringify(progressStore.getUnlockedLevels?.() ?? null)).toBe(unlocked);
        }
      ),
      { numRuns: 100 }
    );
  });
});
