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

describe('Property 9: Lives indicator mirrors Error_Counter', () => {
  // Feature: corrupted-quiz-game, Property 9: Lives indicator mirrors Error_Counter
  // Validates: Requirements 2.8, 9.6
  it('livesRemaining equals 5 minus the error count (0..5) after every outcome', async () => {
    const outcomes = fc.array(fc.constantFrom('correct', 'wrong', 'expired'), { minLength: 0, maxLength: 12 });
    await fc.assert(
      fc.asyncProperty(outcomes, async (sequence) => {
        const { engine } = await setup();
        engine.startRun(1);
        expect(engine.livesRemaining).toBe(5);
        let errors = 0;
        for (const outcome of sequence) {
          if (engine.runStatus !== RunStatus.IN_PROGRESS) break;
          if (outcome === 'correct') {
            engine.submitAnswer(1);
          } else if (outcome === 'wrong') {
            engine.submitAnswer(0);
            errors += 1;
          } else {
            engine.handleTimerExpired();
            errors += 1;
          }
          expect(engine.errorCount).toBe(errors);
          expect(engine.livesRemaining).toBe(5 - errors);
          expect(engine.livesRemaining).toBeGreaterThanOrEqual(0);
          expect(engine.livesRemaining).toBeLessThanOrEqual(5);
          engine.advance();
          expect(engine.livesRemaining).toBe(5 - errors);
        }
      }),
      { numRuns: 100 }
    );
  });
});
