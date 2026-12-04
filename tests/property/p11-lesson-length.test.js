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

describe('Property 11: lesson length', () => {
  // Feature: corrupted-quiz-game, Property 11: Exactly Lesson_Length questions are presented
  // Validates: Requirement 2.2
  it('presents exactly lessonLength questions in a completed run', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 0, max: 20 }),
        async (lessonLength, extra) => {
          const poolSize = Math.max(lessonLength, 5) + extra;
          const engine = await setup({
            number: 1,
            difficulty: 1,
            timerDuration: 30,
            lessonLength,
            questions: makeQuestions(poolSize),
          });
          engine.startRun(1);
          const presented = [];
          while (engine.runStatus === RunStatus.IN_PROGRESS && presented.length <= lessonLength) {
            presented.push(engine.currentQuestion.id);
            engine.submitAnswer(1);
            engine.advance();
          }
          expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
          expect(presented).toHaveLength(lessonLength);
          expect(new Set(presented).size).toBe(lessonLength);
        },
      ),
      { numRuns: 100 },
    );
  });
});
