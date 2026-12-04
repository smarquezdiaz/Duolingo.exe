import { describe, it, expect, vi, afterEach } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { runGameOverSequence } from '../../src/game-over.js';
import { createRunScreen } from '../../src/run-screen.js';
import { createApp } from '../../src/app.js';
import { QuizEngine } from '../../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../../src/quiz/level-data-loader.js';
import { StateMachine, CorruptionState } from '../../src/state/state-machine.js';
import { Timer } from '../../src/timer/timer.js';
import { ProgressStore } from '../../src/progress/progress-store.js';
import { AudioManager } from '../../src/audio/audio-manager.js';
import { FakeAudioBackend } from '../../src/audio/audio-backend.js';
import { CorruptionRenderer } from '../../src/render/corruption-renderer.js';
import { corruptText } from '../../src/text/text-corruptor.js';

const tokens = JSON.parse(readFileSync('src/tokens/design-tokens.fallback.json'));
const LEVEL_COUNT = 5;

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  };
}

function makeLevel(number) {
  return {
    number,
    difficulty: number,
    timerDuration: 30,
    lessonLength: 6,
    questions: Array.from({ length: 6 }, (_, i) => ({
      id: `l${number}q${i}`,
      prompt: `Which option is the right choice number ${i}?`,
      options: ['alpha option', 'bravo option', 'charlie option'],
      correctOptionIndex: 1,
      difficulty: number
    }))
  };
}

async function runToMenu(highest) {
  document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
  const root = document.getElementById('game-area');
  const levels = Array.from({ length: LEVEL_COUNT }, (_, i) => makeLevel(i + 1));
  const loader = new LevelDataLoader({ levels });
  await loader.load();
  const stateMachine = new StateMachine();
  const store = new ProgressStore(memoryStorage());
  for (let n = 2; n <= highest; n += 1) store.unlockLevel(n);
  const before = store.getHighestUnlockedLevel();
  const engine = new QuizEngine({
    levelData: loader, stateMachine, progressStore: store,
    timerFactory: (d) => new Timer(d, { now: () => 0, setInterval: () => 1, clearInterval: () => {} })
  });
  const audioManager = new AudioManager({ backend: new FakeAudioBackend(), autoLoad: false });
  audioManager.unlock();
  const app = createApp({
    document, root, tokens, progressStore: store,
    levels: levels.map((l) => ({ number: l.number })),
    audioManager, startRun: () => {}
  });
  const renderer = new CorruptionRenderer(root, tokens, { jumpscareHoldMs: 2000, staticTransitionMs: 1500 });
  const runScreen = createRunScreen({
    document, root, engine, stateMachine, renderer, audioManager, corruptText, levelCount: LEVEL_COUNT,
    onExit: () => app.showMenu(),
    onGameOver: () => runGameOverSequence({ engine, renderer, audioManager, onExit: () => runScreen.exit() })
  });

  const answerWrong = () => {
    document.querySelectorAll('.answer-option')[0].click();
    document.getElementById('confirm-button').click();
  };
  runScreen.start(1);
  for (let i = 0; i < 4; i += 1) {
    answerWrong();
    document.getElementById('continue-button-run').click();
  }
  answerWrong(); // fifth error
  const reachedGameOver = stateMachine.corruptionState === CorruptionState.GAME_OVER;
  await vi.advanceTimersByTimeAsync(3500);
  return { before, after: store.getHighestUnlockedLevel(), reachedGameOver, menu: document.getElementById('start-button') };
}

describe('Game_Over progress', () => {
  afterEach(() => vi.useRealTimers());

  // Feature: corrupted-quiz-game, Property 35: Game_Over preserves prior progress exactly
  // **Validates: Requirements 10.6**
  it('keeps the highest unlocked Level identical after the Game_Over sequence and Menu return', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: LEVEL_COUNT }), async (highest) => {
        vi.useFakeTimers();
        try {
          const r = await runToMenu(highest);
          expect(r.reachedGameOver).toBe(true);
          expect(r.menu).not.toBeNull();
          expect(r.after).toBe(r.before);
          expect(r.after).toBe(highest);
        } finally {
          vi.useRealTimers();
        }
      }),
      { numRuns: 100 }
    );
  });
});
