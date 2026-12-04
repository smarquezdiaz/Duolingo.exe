import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { createRunScreen } from '../src/run-screen.js';
import { runGameOverSequence } from '../src/game-over.js';
import { QuizEngine, RunStatus } from '../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../src/quiz/level-data-loader.js';
import { StateMachine, CorruptionState } from '../src/state/state-machine.js';
import { Timer } from '../src/timer/timer.js';
import { ProgressStore } from '../src/progress/progress-store.js';
import { AudioManager } from '../src/audio/audio-manager.js';
import { FakeAudioBackend } from '../src/audio/audio-backend.js';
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

describe('end-to-end smoke: Menu -> 5 errors -> Jumpscare -> static -> Menu', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('triggers the Jumpscare exactly once and returns to the Menu', async () => {
    document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
    const root = document.getElementById('game-area');
    const levels = [makeLevel(1), makeLevel(2)];
    const loader = new LevelDataLoader({ levels });
    await loader.load();
    const stateMachine = new StateMachine();
    const progressStore = new ProgressStore(memoryStorage());
    const engine = new QuizEngine({
      levelData: loader, stateMachine, progressStore,
      timerFactory: (d) => new Timer(d)
    });
    const backend = new FakeAudioBackend();
    const audioManager = new AudioManager({ backend, autoLoad: false });
    audioManager.unlock();

    let app;
    let runScreen;
    app = createApp({
      document, root, tokens, progressStore, levels, audioManager,
      startRun: (n) => { app.hideMenu(); runScreen.start(n); }
    });
    const renderer = app.renderer;
    const jumpscareSpy = vi.spyOn(renderer, 'playJumpscare');
    const staticSpy = vi.spyOn(renderer, 'playStaticTransition');
    const onGameOver = vi.fn(() =>
      runGameOverSequence({ engine, renderer, audioManager, onExit: () => runScreen.exit() })
    );
    runScreen = createRunScreen({
      document, root, engine, stateMachine, renderer, audioManager, corruptText,
      levelCount: levels.length, onExit: () => app.showMenu(), onGameOver
    });

    // Menu -> Start
    app.showMenu();
    expect(document.getElementById('menu')).not.toBeNull();
    document.getElementById('start-button').click();
    expect(document.getElementById('menu')).toBeNull();
    expect(document.getElementById('run-screen')).not.toBeNull();

    // Five incorrect answers
    for (let i = 0; i < 5; i += 1) {
      document.querySelectorAll('.answer-option')[0].click();
      document.getElementById('confirm-button').click();
      if (i < 4) document.getElementById('continue-button-run').click();
    }
    expect(stateMachine.corruptionState).toBe(CorruptionState.GAME_OVER);
    expect(engine.runStatus).toBe(RunStatus.JUMPSCARE);
    expect(document.querySelector('.jumpscare--active')).not.toBeNull();
    expect(document.querySelectorAll('.jumpscare--active > [aria-hidden="true"]')).toHaveLength(4);

    // Let the whole sequence (Jumpscare, static, exit) play out.
    await vi.advanceTimersByTimeAsync(10000);

    expect(document.querySelector('.jumpscare--active')).toBeNull();
    expect(document.querySelector('.static-transition--active')).toBeNull();
    expect(document.getElementById('menu')).not.toBeNull();
    expect(document.getElementById('start-button')).not.toBeNull();
    expect(stateMachine.corruptionState).toBe(CorruptionState.CLEAN);

    // The Jumpscare happened exactly once, in sound and visual.
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(jumpscareSpy).toHaveBeenCalledTimes(1);
    expect(staticSpy).toHaveBeenCalledTimes(1);
    expect(backend.playCalls.filter((c) => c.soundId === 'jumpscare')).toHaveLength(1);

    runScreen.destroy();
    app.destroy();
  });
});
