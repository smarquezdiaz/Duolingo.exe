import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { createRunScreen } from '../src/run-screen.js';
import { QuizEngine } from '../src/quiz/quiz-engine.js';
import { LevelDataLoader } from '../src/quiz/level-data-loader.js';
import { StateMachine } from '../src/state/state-machine.js';
import { Timer } from '../src/timer/timer.js';
import { ProgressStore } from '../src/progress/progress-store.js';
import { corruptText } from '../src/text/text-corruptor.js';

const TOKEN_FILES = ['src/tokens/design-tokens.json', 'src/tokens/design-tokens.fallback.json'];
const read = (p) => readFileSync(p, 'utf8');
const css = { base: read('src/styles/base.css'), corruption: read('src/styles/corruption.css') };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Text/background token pairs used for body and label text (name, foreground, background). */
function pairs(t) {
  const c = t.color, b = t.button, r = t.levelRow, d = t.states.distortion, l = t.states.lastLife;
  return [
    ['text on page', c.text, c.pageBg],
    ['text on panel', c.text, c.panelBg],
    ['text on card', c.text, c.cardBg],
    ['heading on page', c.textHeading, c.pageBg],
    ['heading on panel', c.textHeading, c.panelBg],
    ['heading on card', c.textHeading, c.cardBg],
    ['home label on header', c.textDark, c.headerBg],
    ['eyebrow on panel', c.textEyebrow, c.panelBg],
    ['secondary text on panel', c.textSecondary, c.panelBg],
    ['secondary text on card', c.textSecondary, c.cardBg],
    ['primary button text', b.primary.text, b.primary.fill],
    ['primary button hover', b.primary.text, c.brandGreenLight],
    ['secondary button text', b.secondary.text, b.secondary.fill],
    ['secondary button hover', b.secondary.text, c.cardBg],
    ['outline button text', b.outline.text, b.outline.fill],
    ['outline button hover', b.outline.text, c.cardBg],
    ['current level row', r.current.text, r.current.fill],
    ['unlocked level row', r.unlocked.text, r.unlocked.fill],
    ['locked level row', r.locked.text, r.locked.fill],
    ['locked tag', r.locked.tagText, r.locked.fill],
    ['notice', c.starStroke, c.starFill],
    ['error message', c.surface, c.danger],
    ['correct feedback', c.textOnGreen, c.success],
    ['incorrect option', c.danger, b.outline.fill],
    ['correct option', c.textOnGreen, c.levelCurrentBg],
    ['warning timer text', c.starStroke, c.cardBg],
    ['tense timer text', c.danger, c.cardBg],
    ['distortion text on surface', d.text, d.surface],
    ['distortion text on card', d.text, d.cardBg],
    ['distortion timer on card', d.timer, d.cardBg],
    ['distortion timer on surface', d.timer, d.surface],
    ['last life text on surface', l.text, l.surface],
    ['last life text on card', l.text, l.cardBg],
    ['last life timer on card', l.timer, l.cardBg],
    ['last life timer on surface', l.timer, l.surface]
  ];
}

describe('contrast of token color pairs (Req 18.14)', () => {
  for (const file of TOKEN_FILES) {
    const tokens = JSON.parse(read(file));
    it(`${file}: every body and label text pair is at least 4.5:1`, () => {
      for (const [name, fg, bg] of pairs(tokens)) {
        expect(contrast(fg, bg), `${name} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('responsive and motion CSS (Req 18.10, 18.13)', () => {
  it('stacks menu-grid in one column below the 768px breakpoint', () => {
    const m = css.base.match(/@media \(max-width: 768px\) \{[\s\S]*?\n\}/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/\.menu-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  });

  it('avoids horizontal scrolling: shrinkable cards, wrapping header, bounded wordmark', () => {
    expect(css.base).toMatch(/\.menu-card\s*\{[^}]*min-width:\s*0/);
    expect(css.base).toMatch(/\.menu-header\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css.base).toMatch(/\.menu-wordmark\s*\{[^}]*max-width:\s*100%/);
    expect(css.base).toMatch(/\.level-row__label\s*\{[^}]*min-width:\s*0/);
    expect(css.base).toMatch(/overflow-x:\s*hidden/);
    // No fixed min-width in px that could exceed a 320px viewport.
    expect(css.base).not.toMatch(/min-width:\s*\d+px/);
  });

  it('has a :focus-visible outline covering buttons', () => {
    expect(css.base).toMatch(/:focus-visible\s*\{[^}]*outline:\s*var\(--spacing-xxs\) solid/);
    expect(css.base).toMatch(/:where\(button[^)]*\):focus-visible/);
  });

  it('disables transitions and animations under prefers-reduced-motion', () => {
    const m = css.base.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    expect(m).not.toBeNull();
    for (const sel of ['.ledge-button', '.level-row', '.answer-option', '.menu-header__sound']) {
      expect(m[0]).toContain(sel);
    }
    expect(m[0]).toMatch(/transition:\s*none/);
    expect(css.corruption).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(css.corruption).toMatch(/\.game-area--reduced-motion \.jumpscare--active/);
  });
});

describe('keyboard operability and semantics (Req 18.13)', () => {
  const tokens = JSON.parse(read(TOKEN_FILES[1]));
  const levels = Array.from({ length: 4 }, (_, i) => ({ number: i + 1 }));
  const memoryStorage = () => {
    const data = { 'corrupted-quiz-game:progress': JSON.stringify({ highestUnlockedLevel: 2 }) };
    return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  };
  const tabbable = (root) =>
    [...root.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')].filter(
      (n) => !n.disabled && n.getAttribute('tabindex') !== '-1'
    );

  it('Menu controls are native buttons in a sensible tab order and locked rows are skipped', () => {
    document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
    const startRun = vi.fn();
    const app = createApp({
      document, root: document.getElementById('game-area'), tokens,
      progressStore: new ProgressStore(memoryStorage()), levels, startRun
    });
    app.showMenu();
    const order = tabbable(document.getElementById('menu')).map((n) => n.id);
    expect(order).toEqual([
      'home-button', 'mute-toggle', 'start-button', 'continue-button', 'restart-button', 'level-1', 'level-2'
    ]);
    for (const n of tabbable(document.getElementById('menu'))) {
      expect(n.tagName).toBe('BUTTON');
      expect(n.type).toBe('button');
    }
    for (const id of ['level-3', 'level-4']) {
      const row = document.getElementById(id);
      expect(row.disabled).toBe(true);
      expect(row.getAttribute('aria-disabled')).toBe('true');
    }
    expect(document.getElementById('level-2').getAttribute('aria-current')).toBe('step');
    // A native button focused and clicked (what Enter/Space do) starts the Level.
    document.getElementById('level-1').focus();
    expect(document.activeElement.id).toBe('level-1');
    document.activeElement.click();
    expect(startRun).toHaveBeenCalledWith(1);
  });

  async function runSetup() {
    document.body.innerHTML = '<main id="game-area" class="game-area"></main>';
    const root = document.getElementById('game-area');
    const level = {
      number: 1, difficulty: 1, timerDuration: 30, lessonLength: 6,
      questions: [0, 1, 2, 3, 4, 5].map((i) => ({
        id: `q${i}`, prompt: `Prompt ${i}`, options: ['one', 'two', 'three'], correctOptionIndex: 1, difficulty: 1
      }))
    };
    const loader = new LevelDataLoader({ levels: [level] });
    await loader.load();
    const stateMachine = new StateMachine();
    const engine = new QuizEngine({
      levelData: loader, stateMachine,
      progressStore: new ProgressStore(memoryStorage()),
      timerFactory: (d) => new Timer(d, { now: () => 0, setInterval: () => 1, clearInterval() {} })
    });
    const screen = createRunScreen({ document, root, engine, stateMachine, corruptText, onExit: vi.fn() });
    screen.start(1);
    return screen;
  }

  it('run screen exposes labelled live regions and keeps keyboard focus through the flow', async () => {
    const screen = await runSetup();
    expect(document.getElementById('lives').getAttribute('aria-label')).toBe('5 of 5 lives');
    const progress = document.getElementById('progress');
    expect(progress.getAttribute('role')).toBe('progressbar');
    expect(progress.getAttribute('aria-valuenow')).toBe('0');
    expect(progress.getAttribute('aria-label')).toBe('Level progress');
    expect(document.getElementById('timer').getAttribute('role')).toBe('timer');
    expect(document.getElementById('feedback-area').getAttribute('role')).toBe('status');

    const options = () => [...document.querySelectorAll('.answer-option')];
    options()[1].click();
    // Selecting re-renders the options; focus must stay on the chosen one.
    expect(document.activeElement).toBe(options()[1]);
    expect(document.getElementById('confirm-button').disabled).toBe(false);
    document.getElementById('confirm-button').click();
    expect(document.getElementById('feedback-area').textContent).toContain('Correct!');
    expect(document.activeElement.id).toBe('continue-button-run');
    document.getElementById('continue-button-run').click();
    expect(document.activeElement).toBe(options()[0]);
    screen.destroy();
  });

  it('every run screen control is a native, enabled-or-disabled button', async () => {
    const screen = await runSetup();
    for (const b of document.querySelectorAll('#run-screen button')) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.type).toBe('button');
    }
    screen.destroy();
  });
});
