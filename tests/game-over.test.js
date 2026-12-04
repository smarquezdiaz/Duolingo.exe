import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runGameOverSequence } from '../src/game-over.js';
import { createRunScreen } from '../src/run-screen.js';
import { createApp } from '../src/app.js';
import { QuizEngine, RunStatus } from '../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../src/quiz/level-data-loader.js';
import { StateMachine, CorruptionState } from '../src/state/state-machine.js';
import { Timer } from '../src/timer/timer.js';
import { ProgressStore } from '../src/progress/progress-store.js';
import { AudioManager } from '../src/audio/audio-manager.js';
import { FakeAudioBackend } from '../src/audio/audio-backend.js';
import { CorruptionRenderer } from '../src/render/corruption-renderer.js';
import { corruptText } from '../src/text/text-corruptor.js';

const tokens = JSON.parse(readFileSync('src/tokens/design-tokens.fallback.json'));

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

describe('runGameOverSequence (injected fakes)', () => {
  it('runs jumpscare, then static, then exits, in order, and stops the Timer', async () => {
    const log = [];
    const engine = {
      timer: { stop: () => log.push('timer.stop') },
      beginJumpscare: () => log.push('beginJumpscare'),
      beginStaticTransition: () => log.push('beginStatic'),
      finishSequence: () => log.push('finish')
    };
    const renderer = {
      playJumpscare: async () => { log.push('jumpscare'); },
      playStaticTransition: async () => { log.push('static'); }
    };
    await runGameOverSequence({ engine, renderer, onExit: () => log.push('exit') });
    expect(log).toEqual([
      'timer.stop', 'beginJumpscare', 'jumpscare', 'beginStatic', 'static', 'finish', 'exit'
    ]);
  });

  it('continues visually and still exits when audio and effects throw', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const engine = {
      timer: null,
      beginJumpscare: vi.fn(),
      beginStaticTransition: vi.fn(),
      finishSequence: vi.fn()
    };
    const audioManager = { stopAllLoops: () => { throw new Error('sound failed'); } };
    const renderer = {
      playJumpscare: vi.fn().mockResolvedValue(undefined),
      playStaticTransition: vi.fn().mockResolvedValue(undefined)
    };
    const onExit = vi.fn();
    await runGameOverSequence({ engine, renderer, audioManager, onExit });
    expect(renderer.playJumpscare).toHaveBeenCalledTimes(1);
    expect(renderer.playStaticTransition).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('Game_Over sequence in the full app wiring', () => {
  async function setup({ highest = 3 } = {}) {
    document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
    const root = document.getElementById('game-area');
    const loader = new LevelDataLoader({ levels: [makeLevel(1), makeLevel(2), makeLevel(3)] });
    await loader.load();
    const stateMachine = new StateMachine();
    const store = new ProgressStore(memoryStorage());
    for (let n = 2; n <= highest; n += 1) store.unlockLevel(n);
    const engine = new QuizEngine({
      levelData: loader, stateMachine, progressStore: store,
      timerFactory: (d) => new Timer(d, { now: () => 0, setInterval: () => 1, clearInterval: () => {} })
    });
    const backend = new FakeAudioBackend();
    const audioManager = new AudioManager({ backend, autoLoad: false });
    audioManager.unlock();
    let runScreen;
    const app = createApp({
      document, root, tokens, progressStore: store, levels: [{ number: 1 }, { number: 2 }, { number: 3 }],
      audioManager, startRun: () => {}
    });
    // The app renderer is replaced by one with fixed durations for deterministic timing.
    const renderer = new CorruptionRenderer(root, tokens, { jumpscareHoldMs: 2000, staticTransitionMs: 1500 });
    runScreen = createRunScreen({
      document, root, engine, stateMachine, renderer, audioManager, corruptText, levelCount: 3,
      onExit: () => app.showMenu(),
      onGameOver: () => runGameOverSequence({ engine, renderer, audioManager, onExit: () => runScreen.exit() })
    });
    return { runScreen, engine, stateMachine, store, backend, root };
  }

  const answerWrong = () => {
    document.querySelectorAll('.answer-option')[0].click();
    document.getElementById('confirm-button').click();
  };

  async function reachFifthError(ctx) {
    ctx.runScreen.start(1);
    for (let i = 0; i < 4; i += 1) {
      answerWrong();
      document.getElementById('continue-button-run').click();
    }
    answerWrong(); // fifth error
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the jumpscare at once, ignores input, then static, then the Menu in Clean style', async () => {
    const ctx = await setup({ highest: 3 });
    await reachFifthError(ctx);

    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.GAME_OVER);
    expect(document.querySelector('.jumpscare--active')).not.toBeNull();
    expect(document.querySelector('.jumpscare--active .jumpscare__owl')).not.toBeNull();
    expect(document.querySelector('.jumpscare--active .jumpscare__static')).not.toBeNull();
    expect(ctx.backend.playCalls.some((c) => c.soundId === 'jumpscare')).toBe(true);
    expect(ctx.backend.activeHandles.some((h) => h.soundId === 'heartbeat')).toBe(false);
    expect(ctx.engine.runStatus).toBe(RunStatus.JUMPSCARE);
    expect(ctx.engine.submitAnswer(1).accepted).toBe(false);

    await vi.advanceTimersByTimeAsync(2000);
    expect(document.querySelector('.jumpscare--active')).toBeNull();
    expect(document.querySelector('.static-transition--active')).not.toBeNull();
    expect(ctx.engine.runStatus).toBe(RunStatus.STATIC);
    expect(document.getElementById('start-button')).toBeNull();

    await vi.advanceTimersByTimeAsync(1500);
    expect(document.querySelector('.static-transition--active')).toBeNull();
    expect(document.getElementById('start-button')).not.toBeNull();
    expect(document.getElementById('continue-button')).not.toBeNull();
    expect(document.getElementById('restart-button')).not.toBeNull();
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.CLEAN);
    expect(ctx.root.style.getPropertyValue('--state-overlay-opacity')).toBe('0');
    expect(ctx.store.getHighestUnlockedLevel()).toBe(3); // progress unchanged
  });

  it('offers no Continue button when only Level 1 is unlocked', async () => {
    const ctx = await setup({ highest: 1 });
    await reachFifthError(ctx);
    await vi.advanceTimersByTimeAsync(3500);
    expect(document.getElementById('start-button')).not.toBeNull();
    expect(document.getElementById('continue-button')).toBeNull();
    expect(ctx.store.getHighestUnlockedLevel()).toBe(1);
  });
});
