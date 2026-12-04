import { describe, it, expect, vi } from 'vitest';
import { QuizEngine, LevelLoadError, RunStatus } from '../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../src/quiz/level-data-loader.js';
import { StateMachine } from '../src/state/state-machine.js';
import { Timer } from '../src/timer/timer.js';
import { ProgressStore } from '../src/progress/progress-store.js';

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

describe('QuizEngine', () => {
  it('starts a run with the first question, a running timer and full lives', async () => {
    const { engine, timers } = await setup();
    engine.startRun(1);
    expect(engine.currentQuestion.id).toBe('q0');
    expect(engine.progressFraction).toBe(0);
    expect(engine.livesRemaining).toBe(5);
    expect(engine.runStatus).toBe(RunStatus.IN_PROGRESS);
    expect(timers).toHaveLength(1);
    expect(timers[0].isStopped).toBe(false);
  });

  it('resets the state machine when a run starts', async () => {
    const { engine, stateMachine } = await setup();
    stateMachine.registerIncorrectAnswer();
    engine.startRun(1);
    expect(stateMachine.errorCount).toBe(0);
  });

  it('locks the question after submission and rejects a second answer', async () => {
    const { engine } = await setup();
    engine.startRun(1);
    expect(engine.submitAnswer(0)).toEqual({ correct: false, accepted: true });
    expect(engine.errorCount).toBe(1);
    const second = engine.submitAnswer(1);
    expect(second.accepted).toBe(false);
    expect(engine.errorCount).toBe(1);
  });

  it('keeps the error count on a correct answer and updates progress after advance', async () => {
    const { engine } = await setup();
    engine.startRun(1);
    expect(engine.submitAnswer(1)).toEqual({ correct: true, accepted: true });
    expect(engine.errorCount).toBe(0);
    expect(engine.progressFraction).toBeCloseTo(1 / 6);
    engine.advance();
    expect(engine.currentQuestion.id).toBe('q1');
  });

  it('counts a timer expiry as exactly one error and locks the question', async () => {
    const { engine, timers } = await setup();
    engine.startRun(1);
    engine.handleTimerExpired();
    expect(engine.errorCount).toBe(1);
    expect(timers[0].isStopped).toBe(true);
    expect(engine.submitAnswer(1).accepted).toBe(false);
    engine.handleTimerExpired();
    expect(engine.errorCount).toBe(1);
  });

  it('completes the level with 0-4 errors and unlocks the next level', async () => {
    const { engine, progressStore } = await setup();
    engine.startRun(1);
    for (let i = 0; i < 6; i += 1) {
      engine.submitAnswer(i === 0 ? 0 : 1);
      engine.advance();
    }
    expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
    expect(progressStore.getHighestUnlockedLevel()).toBe(2);
  });

  it('fails the level at 5 errors before the last question without unlocking', async () => {
    const { engine, progressStore, timers } = await setup();
    engine.startRun(1);
    for (let i = 0; i < 5; i += 1) {
      engine.submitAnswer(0);
      engine.advance();
    }
    expect(engine.runStatus).toBe(RunStatus.LEVEL_FAILED);
    expect(engine.livesRemaining).toBe(0);
    expect(timers[timers.length - 1].isStopped).toBe(true);
    expect(progressStore.getHighestUnlockedLevel()).toBe(1);
  });

  it('reports game-over when the fifth error lands on the last question', async () => {
    const { engine, progressStore } = await setup([makeLevel(1, { lessonLength: 5, questions: makeQuestions(5) })]);
    engine.startRun(1);
    for (let i = 0; i < 5; i += 1) {
      engine.submitAnswer(0);
      engine.advance();
    }
    expect(engine.runStatus).toBe(RunStatus.GAME_OVER);
    expect(progressStore.getHighestUnlockedLevel()).toBe(1);
  });

  it('ignores answers and timer expiry during the jumpscare and static phases', async () => {
    const { engine, progressStore } = await setup();
    engine.startRun(1);
    for (let i = 0; i < 5; i += 1) {
      engine.submitAnswer(0);
      engine.advance();
    }
    engine.beginJumpscare();
    expect(engine.runStatus).toBe(RunStatus.JUMPSCARE);
    expect(engine.submitAnswer(1).accepted).toBe(false);
    engine.handleTimerExpired();
    engine.beginStaticTransition();
    expect(engine.runStatus).toBe(RunStatus.STATIC);
    expect(engine.submitAnswer(1).accepted).toBe(false);
    expect(engine.advance()).toBe(RunStatus.STATIC);
    expect(engine.errorCount).toBe(5);
    engine.finishSequence();
    expect(engine.runStatus).toBe(RunStatus.LEVEL_FAILED);
    expect(progressStore.getHighestUnlockedLevel()).toBe(1);
  });

  it('throws LevelLoadError and leaves state and progress untouched for an unknown level', async () => {
    const { engine, stateMachine, progressStore } = await setup();
    stateMachine.registerIncorrectAnswer();
    expect(() => engine.startRun(99)).toThrow(LevelLoadError);
    expect(stateMachine.errorCount).toBe(1);
    expect(progressStore.getHighestUnlockedLevel()).toBe(1);
  });

  it('throws LevelLoadError when the loader has not loaded any data', () => {
    const engine = new QuizEngine({
      levelData: new LevelDataLoader({ levels: [makeLevel(1)] }),
      stateMachine: new StateMachine(),
      progressStore: new ProgressStore(memoryStorage()),
      timerFactory: vi.fn(),
    });
    expect(() => engine.startRun(1)).toThrow(LevelLoadError);
  });

  it('completes the level when the last question is answered wrong with 4 errors total', async () => {
    const { engine, progressStore } = await setup();
    engine.startRun(1);
    for (let i = 0; i < 6; i += 1) {
      engine.submitAnswer(i < 3 || i === 5 ? 0 : 1);
      engine.advance();
    }
    expect(engine.errorCount).toBe(4);
    expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
    expect(progressStore.getHighestUnlockedLevel()).toBe(2);
  });

  it('rejects questions with a missing prompt, fewer than 2 options or no correct answer and never presents them', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = [
      { id: 'no-prompt', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 1 },
      { id: 'one-option', prompt: 'P', options: ['A'], correctOptionIndex: 0, difficulty: 1 },
      { id: 'no-correct', prompt: 'P', options: ['A', 'B'], difficulty: 1 },
    ];
    const level = makeLevel(1, {
      lessonLength: 5,
      questions: [...bad, ...makeQuestions(5, 'ok')],
    });
    const { engine, loader } = await setup([level]);
    errorSpy.mockRestore();

    expect(loader.getLevel(1).questions.map((q) => q.id)).toEqual(['ok0', 'ok1', 'ok2', 'ok3', 'ok4']);
    engine.startRun(1);
    const presented = [];
    for (let i = 0; i < 5; i += 1) {
      presented.push(engine.currentQuestion.id);
      engine.submitAnswer(1);
      engine.advance();
    }
    expect(presented).toEqual(['ok0', 'ok1', 'ok2', 'ok3', 'ok4']);
    expect(engine.runStatus).toBe(RunStatus.LEVEL_COMPLETE);
  });

  it('refuses to start when rejecting malformed questions leaves too few valid ones', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const level = makeLevel(1, {
      lessonLength: 5,
      questions: [{ id: 'no-prompt', options: ['A', 'B'], correctOptionIndex: 0 }, ...makeQuestions(4)],
    });
    const loader = new LevelDataLoader({ levels: [level] });
    await expect(loader.load()).rejects.toThrow(LevelLoadError);
    errorSpy.mockRestore();
  });

  it('skips malformed questions inside a level handed straight to the engine', () => {
    const level = makeLevel(1, {
      lessonLength: 5,
      questions: [{ id: 'no-prompt', options: ['A', 'B'], correctOptionIndex: 0 }, ...makeQuestions(5, 'ok')],
    });
    const engine = new QuizEngine({
      levelData: { getLevel: () => level },
      stateMachine: new StateMachine(),
      progressStore: new ProgressStore(memoryStorage()),
      timerFactory: (d) => new Timer(d, { setInterval: () => 1, clearInterval: () => {} }),
    });
    engine.startRun(1);
    expect(engine.currentQuestion.id).toBe('ok0');
  });

  it('throws LevelLoadError when a level has fewer valid questions than lessonLength', () => {
    const progressStore = new ProgressStore(memoryStorage());
    const unlock = vi.spyOn(progressStore, 'unlockLevel');
    const stateMachine = new StateMachine();
    const short = makeLevel(1, { lessonLength: 6, questions: makeQuestions(5) });
    const engine = new QuizEngine({
      levelData: { getLevel: () => short },
      stateMachine,
      progressStore,
      timerFactory: vi.fn(),
    });
    expect(() => engine.startRun(1)).toThrow(LevelLoadError);
    expect(unlock).not.toHaveBeenCalled();
    expect(progressStore.getHighestUnlockedLevel()).toBe(1);
  });
});
