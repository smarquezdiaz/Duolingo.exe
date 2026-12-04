import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRunScreen, seedFor } from '../src/run-screen.js';
import { QuizEngine, LevelLoadError } from '../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../src/quiz/level-data-loader.js';
import { StateMachine, CorruptionState } from '../src/state/state-machine.js';
import { Timer } from '../src/timer/timer.js';
import { ProgressStore } from '../src/progress/progress-store.js';
import { AudioManager } from '../src/audio/audio-manager.js';
import { FakeAudioBackend } from '../src/audio/audio-backend.js';
import { CorruptionRenderer } from '../src/render/corruption-renderer.js';
import { corruptText } from '../src/text/text-corruptor.js';
import { createApp } from '../src/app.js';

const tokens = JSON.parse(readFileSync('src/tokens/design-tokens.fallback.json'));

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  };
}

function makeLevel(number, extra = {}) {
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
    })),
    ...extra
  };
}

// Manual interval scheduler so the Timer advances only when the test says so.
function manualClock() {
  let nowMs = 0;
  const tasks = new Map();
  let nextId = 1;
  return {
    clock: {
      now: () => nowMs,
      setInterval: (fn) => { tasks.set(nextId, fn); return nextId++; },
      clearInterval: (id) => tasks.delete(id)
    },
    advance(ms) {
      for (let t = 0; t < ms; t += 100) {
        nowMs += 100;
        for (const fn of [...tasks.values()]) fn();
      }
    }
  };
}

async function setup({ levels = [makeLevel(1), makeLevel(2)], onGameOver, renderer: useRenderer = true } = {}) {
  document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
  const root = document.getElementById('game-area');
  const loader = new LevelDataLoader({ levels });
  await loader.load();
  const stateMachine = new StateMachine();
  const progressStore = new ProgressStore(memoryStorage());
  const mc = manualClock();
  const engine = new QuizEngine({
    levelData: loader,
    stateMachine,
    progressStore,
    timerFactory: (d) => new Timer(d, mc.clock)
  });
  const backend = new FakeAudioBackend();
  const audioManager = new AudioManager({ backend, autoLoad: false });
  audioManager.unlock();
  const renderer = useRenderer ? new CorruptionRenderer(root, tokens) : undefined;
  const onExit = vi.fn();
  const screen = createRunScreen({
    document, root, engine, stateMachine, renderer, audioManager, corruptText,
    levelCount: levels.length, onExit, onGameOver
  });
  return { screen, engine, stateMachine, progressStore, backend, audioManager, renderer, root, onExit, mc, levels };
}

const $ = (sel) => document.querySelector(sel);
const options = () => [...document.querySelectorAll('.answer-option')];
const plays = (ctx, id) => ctx.backend.playCalls.filter((c) => c.soundId === id);

function answer(index) {
  options()[index].click();
  $('#confirm-button').click();
}
const wrong = () => answer(0);
const right = () => answer(1);
const next = () => $('#continue-button-run').click();

let ctx;
afterEach(() => {
  if (ctx) ctx.screen.destroy();
  ctx = null;
});

describe('run screen question flow', () => {
  it('renders the question, options, progress bar, lives and timer', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    expect($('#question-prompt').textContent).toBe('Which option is the right choice number 0?');
    expect(options().map((o) => o.textContent)).toEqual(['alpha option', 'bravo option', 'charlie option']);
    expect($('#progress').getAttribute('aria-valuenow')).toBe('0');
    expect($('#lives').dataset.lives).toBe('5');
    expect($('.timer__text').textContent).toBe('30s');
    expect($('.timer__fill').style.width).toBe('100%');
  });

  it('uses the shared Clean_Style classes and marks correct and incorrect options after answering', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    expect($('#run-screen').classList.contains('card')).toBe(true);
    expect($('#confirm-button').classList.contains('ledge-button')).toBe(true);
    wrong(); // chooses option 0; the correct option is 1
    expect(options()[0].classList.contains('answer-option--incorrect')).toBe(true);
    expect(options()[1].classList.contains('answer-option--correct')).toBe(true);
  });

  it('renders end-screen buttons as ledge buttons inside a card', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    for (let i = 0; i < 6; i += 1) { right(); next(); }
    expect($('#level-complete').classList.contains('card')).toBe(true);
    expect($('#next-level-button').classList.contains('ledge-button')).toBe(true);
    expect($('#menu-button').classList.contains('ledge-button--secondary')).toBe(true);
  });

  it('keeps Check disabled until an option is selected, then shows correct feedback with Continue', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    expect($('#confirm-button').disabled).toBe(true);
    options()[1].click();
    expect($('#confirm-button').disabled).toBe(false);
    $('#confirm-button').click();
    expect($('.feedback--correct')).not.toBeNull();
    expect(options().every((o) => o.disabled)).toBe(true);
    expect($('#continue-button-run').hidden).toBe(false);
    expect(plays(ctx, 'correct')).toHaveLength(1);
    expect(ctx.stateMachine.errorCount).toBe(0);
    next();
    expect($('#question-prompt').textContent).toContain('number 1');
    expect($('#progress').getAttribute('aria-valuenow')).toBe('17');
  });

  it('evaluates by option index, so corrupted option text never changes the result', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    for (let i = 0; i < 3; i += 1) { wrong(); next(); } // reach Distortion
    right();
    expect($('.feedback--correct')).not.toBeNull();
    for (let i = 0; i < 1; i += 1) next();
    wrong(); // 4th error => Last_Life, options corrupted
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.LAST_LIFE);
    expect($('.feedback--incorrect')).not.toBeNull();
    expect(ctx.engine.livesRemaining).toBe(1);
  });

  it('plays the standard error sound once on the first error (Calm) and on later errors', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    wrong();
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.CALM);
    expect(plays(ctx, 'incorrect')).toHaveLength(1);
    next();
    wrong();
    expect(plays(ctx, 'incorrect')).toHaveLength(2);
    expect($('#lives').dataset.lives).toBe('3');
  });
});

describe('run screen corruption wiring', () => {
  it('applies the renderer state, heartbeat and refreshes the Glitch feedback layout', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    wrong(); next(); wrong();
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.GLITCH);
    expect(ctx.renderer.currentState).toBe(CorruptionState.GLITCH);
    expect($('.feedback').classList.contains('feedback--glitch')).toBe(true);
    next(); wrong();
    expect(ctx.renderer.currentState).toBe(CorruptionState.DISTORTION);
    expect(ctx.backend.playCalls.some((c) => c.soundId === 'heartbeat' && c.loop)).toBe(true);
    expect($('.timer').classList.contains('timer--tense')).toBe(true);
  });

  it('corrupts only the prompt in Distortion and keeps the original strings intact', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    wrong(); next(); wrong(); next(); wrong(); next();
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.DISTORTION);
    const original = ctx.engine.currentQuestion.prompt;
    const shown = $('#question-prompt').textContent;
    expect(shown).not.toBe(original);
    const diff = [...original].filter((c, i) => c !== shown[i]).length;
    expect(diff).toBeLessThanOrEqual(Math.floor(original.length * 0.4));
    expect(options().map((o) => o.textContent)).toEqual(['alpha option', 'bravo option', 'charlie option']);
    expect(ctx.engine.currentQuestion.prompt).toBe(original);
  });

  it('corrupts prompt, options and labels in Last_Life with lengths preserved and shows 1 of 5 lives', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    for (let i = 0; i < 4; i += 1) { wrong(); if (i < 3) next(); }
    expect(ctx.stateMachine.corruptionState).toBe(CorruptionState.LAST_LIFE);
    const q = ctx.engine.currentQuestion;
    const shown = $('#question-prompt').textContent;
    expect(shown).not.toBe(q.prompt);
    expect(shown).toHaveLength(q.prompt.length);
    expect(options().map((o) => o.textContent)).not.toContain('alpha option');
    expect(options()[0].textContent).toHaveLength('alpha option'.length);
    expect($('#continue-button-run').textContent).not.toBe('Continue');
    expect($('#lives').getAttribute('aria-label')).toBe('1 of 5 lives');
  });

  it('uses a deterministic seed per question and state', () => {
    expect(seedFor(1, 'q1', 'Distortion', 'prompt')).toBe(seedFor(1, 'q1', 'Distortion', 'prompt'));
    expect(seedFor(1, 'q1', 'Distortion', 'prompt')).not.toBe(seedFor(1, 'q1', 'Last_Life', 'prompt'));
  });
});

describe('run screen timer', () => {
  it('shows the warning style and one tick per second from 5 to 1', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    ctx.mc.advance(24000);
    expect($('.timer').classList.contains('timer--warning')).toBe(false);
    expect(plays(ctx, 'tick')).toHaveLength(0);
    ctx.mc.advance(1000); // 5 s left
    expect($('.timer').classList.contains('timer--warning')).toBe(true);
    ctx.mc.advance(4000);
    expect(plays(ctx, 'tick')).toHaveLength(5);
    expect($('.timer__text').textContent).toBe('1s');
  });

  it('counts timer expiry as an error and shows feedback', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    ctx.mc.advance(30000);
    expect(ctx.stateMachine.errorCount).toBe(1);
    expect($('.feedback--incorrect').textContent).toContain("Time's up!");
    expect(options().every((o) => o.disabled)).toBe(true);
    expect($('.timer').classList.contains('timer--warning')).toBe(false);
  });

  it('pauses on tab hide and resumes on show', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    ctx.mc.advance(3000);
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.dispatchEvent(new Event('visibilitychange'));
    ctx.mc.advance(60000);
    expect(ctx.engine.timer.remainingSeconds).toBe(27);
    expect(ctx.stateMachine.errorCount).toBe(0);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    ctx.mc.advance(1000);
    expect(ctx.engine.timer.remainingSeconds).toBe(26);
    delete document.visibilityState;
  });

  it('marks the timer tense in Distortion and Last_Life', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    wrong(); next(); wrong(); next(); wrong(); next();
    expect($('.timer').classList.contains('timer--tense')).toBe(true);
    ctx.mc.advance(100);
    expect($('.timer').classList.contains('timer--tense')).toBe(true);
  });
});

describe('run screen end states', () => {
  it('shows the level-complete screen, plays the sound and offers Next level and Menu', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    for (let i = 0; i < 6; i += 1) { right(); next(); }
    expect($('#level-complete')).not.toBeNull();
    expect(plays(ctx, 'levelComplete')).toHaveLength(1);
    expect(ctx.progressStore.getHighestUnlockedLevel()).toBe(2);
    $('#next-level-button').click();
    expect($('#run-screen')).not.toBeNull();
    expect($('#question-prompt').textContent).toContain('number 0');
    for (let i = 0; i < 6; i += 1) { right(); next(); }
    expect($('#next-level-button')).toBeNull(); // last level
    $('#menu-button').click();
    expect(ctx.onExit).toHaveBeenCalledTimes(1);
  });

  it('calls the game-over hook at 5 errors without showing any end screen itself', async () => {
    const onGameOver = vi.fn();
    ctx = await setup({ onGameOver });
    ctx.screen.start(1);
    for (let i = 0; i < 5; i += 1) { wrong(); if (i < 4) next(); }
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0].levelNumber).toBe(1);
    expect($('#level-failed')).toBeNull();
    expect($('#continue-button-run').hidden).toBe(true);
    expect(options().every((o) => o.disabled)).toBe(true);
    expect(ctx.progressStore.getHighestUnlockedLevel()).toBe(1);
  });

  it('shows the level-failed screen with retry and menu when no game-over hook is injected', async () => {
    ctx = await setup();
    ctx.screen.start(1);
    for (let i = 0; i < 5; i += 1) { wrong(); if (i < 4) next(); }
    expect($('#level-failed')).not.toBeNull();
    expect(ctx.stateMachine.errorCount).toBe(0);
    $('#retry-button').click();
    expect($('#run-screen')).not.toBeNull();
    expect($('#lives').dataset.lives).toBe('5');
    ctx.screen.exit();
    expect(ctx.onExit).toHaveBeenCalled();
  });

  it('throws LevelLoadError from start for an unloadable level and shows a load error for the next level', async () => {
    const levels = [makeLevel(1), makeLevel(2)];
    ctx = await setup({ levels });
    expect(() => ctx.screen.start(9)).toThrow(LevelLoadError);
    ctx.screen.showLoadError('Level 2 cannot be loaded.');
    expect($('#level-load-error [role="alert"]').textContent).toBe('Level 2 cannot be loaded.');
  });
});

describe('app integration', () => {
  it('shows the Menu message when startRun throws LevelLoadError', async () => {
    document.body.innerHTML = '<main id="game-area"></main>';
    const root = document.getElementById('game-area');
    const startRun = vi.fn(() => { throw new LevelLoadError('nope'); });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp({
      document, root, tokens, progressStore: new ProgressStore(memoryStorage()),
      levels: [{ number: 1 }], startRun
    });
    app.showMenu();
    document.getElementById('start-button').click();
    expect(document.getElementById('menu-message').textContent).toBe('Level 1 cannot be loaded.');
    spy.mockRestore();
  });
});
