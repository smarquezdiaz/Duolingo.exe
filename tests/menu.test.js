import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createApp, applyTokens, levelRowState, GAME_TITLE } from '../src/app.js';
import { ProgressStore } from '../src/progress/progress-store.js';
import { AudioManager } from '../src/audio/audio-manager.js';
import { FakeAudioBackend } from '../src/audio/audio-backend.js';

const tokens = JSON.parse(readFileSync('src/tokens/design-tokens.fallback.json'));
const levels = Array.from({ length: 4 }, (_, i) => ({ number: i + 1 }));

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; }
  };
}

function brokenStorage() {
  return {
    getItem() { throw new Error('unreadable'); },
    setItem() { throw new Error('unwritable'); },
    removeItem() {}
  };
}

function setup({ highest = 1, storage, audio = true, levelError } = {}) {
  document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
  const root = document.getElementById('game-area');
  const store = new ProgressStore(
    storage ?? memoryStorage(highest > 1 ? { 'corrupted-quiz-game:progress': JSON.stringify({ highestUnlockedLevel: highest }) } : {})
  );
  const backend = new FakeAudioBackend();
  const audioManager = audio ? new AudioManager({ backend, autoLoad: false }) : undefined;
  const startRun = vi.fn();
  const app = createApp({ document, root, tokens, progressStore: store, levels, audioManager, startRun, levelError });
  app.showMenu();
  return { app, root, store, audioManager, startRun };
}

const $ = (id) => document.getElementById(id);

describe('Menu', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('shows the title, Start, Restart and one entry per Level', () => {
    setup();
    expect(document.querySelector('img.menu-wordmark').getAttribute('alt')).toBe(GAME_TITLE);
    expect($('start-button')).not.toBeNull();
    expect($('restart-button')).not.toBeNull();
    expect(document.querySelectorAll('.level-row')).toHaveLength(levels.length);
  });

  it('renders header, wordmark, two-card grid and document title', () => {
    setup();
    expect(document.title).toBe('doulingo.exe');
    expect(document.querySelector('.menu-header #home-button').textContent).toContain('MAIN MENU');
    expect($('mute-toggle').textContent).toContain('Sound: On');
    expect($('mute-toggle').querySelector('img').getAttribute('src')).toContain('speaker-on.svg');
    expect(document.querySelector('.menu-wordmark').getAttribute('src')).toContain('wordmark-doulingo-exe.svg');
    const cards = document.querySelectorAll('.menu-grid > .menu-card');
    expect(cards).toHaveLength(2);
    // The Menu root spans the full game area, so it must not carry the narrow .screen class.
    expect($('menu').classList.contains('screen')).toBe(false);
    expect($('menu').classList.contains('menu')).toBe(true);
    expect(cards[0].classList.contains('menu-card--brand')).toBe(true);
    expect(cards[1].classList.contains('menu-card--path')).toBe(true);
    expect(cards[1].querySelector('.menu-eyebrow').textContent).toBe('LESSON PATH');
    expect(cards[1].querySelector('h2').textContent).toBe('Choose a level');
    expect(cards[1].querySelector('ol.level-path')).not.toBeNull();
  });

  it('home button keeps the Menu shown', () => {
    setup();
    $('home-button').click();
    expect(document.querySelectorAll('#menu')).toHaveLength(1);
  });

  it('mute toggle swaps to the speaker-off icon when muted', () => {
    setup();
    $('mute-toggle').click();
    expect($('mute-toggle').textContent).toContain('Sound: Off');
    expect($('mute-toggle').querySelector('img').getAttribute('src')).toContain('speaker-off.svg');
  });

  it('levelRowState maps Levels to current, unlocked and locked', () => {
    expect(levelRowState(3, 3)).toBe('current');
    expect(levelRowState(2, 3)).toBe('unlocked');
    expect(levelRowState(4, 3)).toBe('locked');
  });

  it('level rows carry state modifiers, icons and a LOCKED tag only when locked', () => {
    setup({ highest: 3 });
    expect($('level-3').classList.contains('level-row--current')).toBe(true);
    expect($('level-1').classList.contains('level-row--unlocked')).toBe(true);
    expect($('level-4').classList.contains('level-row--locked')).toBe(true);
    expect($('level-4').getAttribute('aria-disabled')).toBe('true');
    expect($('level-4').querySelector('.level-row__tag').textContent).toBe('LOCKED');
    expect($('level-4').querySelector('img').getAttribute('src')).toContain('lock.svg');
    for (const id of ['level-1', 'level-3']) {
      expect($(id).querySelector('.level-row__tag')).toBeNull();
      expect($(id).querySelector('.level-row__badge img').getAttribute('src')).toContain('star.svg');
      expect($(id).querySelector('.level-row__chevron img')).not.toBeNull();
    }
    expect($('level-2').querySelector('.level-row__label').textContent).toBe('Level 2');
    expect(document.querySelectorAll('.level-row__tag')).toHaveLength(1);
  });

  it('action buttons use ledge-button classes and icons', () => {
    setup({ highest: 2 });
    expect($('start-button').classList.contains('ledge-button')).toBe(true);
    expect($('start-button').querySelector('img').getAttribute('src')).toContain('play.svg');
    expect($('continue-button').classList.contains('ledge-button')).toBe(true);
    expect($('restart-button').classList.contains('ledge-button--secondary')).toBe(true);
    expect($('restart-button').querySelector('img').getAttribute('src')).toContain('restart.svg');
  });

  it('hides Continue when the highest unlocked Level is 1', () => {
    setup({ highest: 1 });
    expect($('continue-button')).toBeNull();
  });

  it('shows Continue above Level 1 and starts a Run at the highest unlocked Level', () => {
    const { startRun } = setup({ highest: 3 });
    $('continue-button').click();
    expect(startRun).toHaveBeenCalledWith(3);
  });

  it('Start begins a Run at Level 1', () => {
    const { startRun } = setup({ highest: 3 });
    $('start-button').click();
    expect(startRun).toHaveBeenCalledWith(1);
  });

  it('selecting an unlocked Level starts a Run at that Level', () => {
    const { startRun } = setup({ highest: 3 });
    $('level-2').click();
    expect(startRun).toHaveBeenCalledWith(2);
  });

  it('disables locked Levels and ignores selection without changing state', () => {
    const { startRun, store, app } = setup({ highest: 2 });
    expect($('level-3').disabled).toBe(true);
    expect($('level-2').disabled).toBe(false);
    $('level-3').click();
    app.selectLevel(4);
    expect(startRun).not.toHaveBeenCalled();
    expect(store.getHighestUnlockedLevel()).toBe(2);
    expect($('menu')).not.toBeNull();
  });

  it('Restart resets progress to Level 1 and starts a Run at Level 1', () => {
    const { startRun, store } = setup({ highest: 3 });
    $('restart-button').click();
    expect(store.getHighestUnlockedLevel()).toBe(1);
    expect(startRun).toHaveBeenCalledWith(1);
  });

  it('shows the progress-unavailable indicator and hides Continue when storage is unreadable', () => {
    setup({ storage: brokenStorage() });
    expect($('progress-unavailable')).not.toBeNull();
    expect($('continue-button')).toBeNull();
    expect($('level-2').disabled).toBe(true);
  });

  it('does not show the unavailable indicator with readable storage', () => {
    setup({ highest: 2 });
    expect($('progress-unavailable')).toBeNull();
  });

  it('renders in the Clean style after showMenu', () => {
    const { root } = setup();
    expect(root.style.getPropertyValue('--state-overlay-opacity')).toBe('0');
    expect(root.style.getPropertyValue('--state-background')).toBe(tokens.states.clean.background);
    expect(root.classList.contains('game-area--shake')).toBe(false);
  });

  it('applies tokens as CSS custom properties', () => {
    const el = document.createElement('div');
    applyTokens(tokens, el);
    expect(el.style.getPropertyValue('--color-primary')).toBe(tokens.color.primary);
    expect(el.style.getPropertyValue('--font-size-base')).toBe(tokens.typography.fontSize.base);
    expect(el.style.getPropertyValue('--spacing-md')).toBe(tokens.spacing.md);
    expect(el.style.getPropertyValue('--radius-pill')).toBe(tokens.radius.pill);
  });

  it('mute toggle mutes and unmutes the Audio_Manager and updates its label', () => {
    const { audioManager } = setup();
    $('mute-toggle').click();
    expect(audioManager.isMuted).toBe(true);
    expect($('mute-toggle').getAttribute('aria-pressed')).toBe('true');
    $('mute-toggle').click();
    expect(audioManager.isMuted).toBe(false);
  });

  it('unlocks audio on the first user interaction', () => {
    const { audioManager } = setup();
    expect(audioManager.isUnlocked).toBe(false);
    document.body.dispatchEvent(new Event('click', { bubbles: true }));
    expect(audioManager.isUnlocked).toBe(true);
  });

  it('shows a message and stays on the Menu when startRun throws', () => {
    const { startRun } = setup();
    startRun.mockImplementation(() => { throw new Error('boom'); });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    $('start-button').click();
    spy.mockRestore();
    expect($('menu-message').textContent).toBe('Level 1 cannot be loaded.');
  });

  it('displays a level load error', () => {
    setup({ levelError: 'Levels could not be loaded.' });
    expect($('level-error').textContent).toBe('Levels could not be loaded.');
  });

  it('index.html links both stylesheets and loads the module entry', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('src/styles/base.css');
    expect(html).toContain('src/styles/corruption.css');
    expect(html).toContain('./src/app.js');
    expect(html).toContain('id="game-area"');
    expect(html).toContain('<title>doulingo.exe</title>');
  });
});
