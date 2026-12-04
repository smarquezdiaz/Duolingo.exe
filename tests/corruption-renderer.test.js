import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CorruptionRenderer, STATE_OVERRIDES } from '../src/render/corruption-renderer.js';
import { CorruptionState } from '../src/state/state-machine.js';

const tokens = JSON.parse(readFileSync(resolve(process.cwd(), 'src/tokens/design-tokens.fallback.json'), 'utf8'));

function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeout: (fn, ms) => {
      const id = nextId++;
      pending.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (id) => pending.delete(id),
    now: () => now,
    pendingCount: () => pending.size,
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = target;
    },
  };
}

describe('CorruptionRenderer', () => {
  let root;
  let timers;
  let reduced;
  const make = (extra = {}) =>
    new CorruptionRenderer(root, tokens, {
      setTimeout: timers.setTimeout,
      clearTimeout: timers.clearTimeout,
      now: timers.now,
      random: () => 0,
      matchMedia: () => ({ matches: reduced }),
      ...extra,
    });

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="root" class="game-area"><div class="character"></div><div class="feedback"></div><div class="timer"></div></div>';
    root = document.getElementById('root');
    timers = fakeTimers();
    reduced = false;
  });

  it('creates overlay elements and sets the jumpscare image property', () => {
    make();
    expect(root.querySelector('.static-overlay')).not.toBeNull();
    expect(root.style.getPropertyValue('--jumpscare-image')).toContain('owl-jumpscare.png');
  });

  it('keeps Calm in the clean style with no overlay or effects', () => {
    const r = make();
    r.applyState(CorruptionState.CALM);
    expect(root.style.getPropertyValue('--state-overlay-opacity')).toBe('0');
    expect(root.style.getPropertyValue('--character-scale')).toBe('1');
    expect(root.querySelector('.character').className).toBe('character');
    expect(timers.pendingCount()).toBe(0);
  });

  it('applies glitch layout and shakes for 200-500 ms on a 3-6 s schedule', () => {
    const r = make();
    r.applyState(CorruptionState.GLITCH);
    expect(root.querySelector('.feedback').classList.contains('feedback--glitch')).toBe(true);
    timers.advance(2999);
    expect(root.classList.contains('game-area--shake')).toBe(false);
    timers.advance(1);
    expect(root.classList.contains('game-area--shake')).toBe(true);
    timers.advance(200);
    expect(root.classList.contains('game-area--shake')).toBe(false);
  });

  it('flashes red for 100-300 ms on a 4-8 s schedule', () => {
    const r = make();
    r.applyState(CorruptionState.GLITCH);
    timers.advance(4000);
    expect(root.querySelector('.red-flash').classList.contains('red-flash--active')).toBe(true);
    timers.advance(100);
    expect(root.querySelector('.red-flash').classList.contains('red-flash--active')).toBe(false);
  });

  it('applies Distortion scale, skew and static opacity within bounds', () => {
    const r = make();
    r.applyState(CorruptionState.DISTORTION);
    const scale = Number(root.style.getPropertyValue('--character-scale'));
    const opacity = Number(root.style.getPropertyValue('--state-overlay-opacity'));
    expect(Math.abs(scale - 1)).toBeGreaterThanOrEqual(0.05);
    expect(Math.abs(scale - 1)).toBeLessThanOrEqual(0.15);
    expect(opacity).toBeGreaterThanOrEqual(0.1);
    expect(opacity).toBeLessThanOrEqual(0.25);
    expect(root.querySelector('.character').classList.contains('character--distortion')).toBe(true);
    expect(root.querySelector('.timer').classList.contains('timer--tense')).toBe(true);
  });

  it('shakes continuously in Last_Life and cleans up on state change', () => {
    const r = make();
    r.applyState(CorruptionState.LAST_LIFE);
    expect(root.classList.contains('game-area--shake')).toBe(true);
    r.applyState(CorruptionState.CLEAN);
    expect(root.classList.contains('game-area--shake')).toBe(false);
    expect(timers.pendingCount()).toBe(0);
  });

  it('uses no animation timers under reduced motion', () => {
    reduced = true;
    const r = make();
    r.applyState(CorruptionState.GLITCH);
    expect(timers.pendingCount()).toBe(0);
    r.applyState(CorruptionState.LAST_LIFE);
    expect(root.classList.contains('game-area--shake')).toBe(false);
    expect(root.classList.contains('game-area--reduced-motion')).toBe(true);
    expect(r.requestFlash()).toBe(false);
  });

  it('marks the root reduced-motion in every state so button transitions are disabled by CSS', () => {
    reduced = true;
    const r = make();
    for (const state of [CorruptionState.CLEAN, CorruptionState.DISTORTION, CorruptionState.LAST_LIFE]) {
      r.applyState(state);
      expect(root.classList.contains('game-area--reduced-motion')).toBe(true);
    }
    const base = readFileSync(resolve(process.cwd(), 'src/styles/base.css'), 'utf8');
    expect(base).toMatch(/\.game-area--reduced-motion \.ledge-button[^{]*\{[^}]*transition:\s*none/);
  });
  it('caps flashes at 3 per second', () => {
    const r = make();
    const results = [0, 1, 2, 3].map(() => r.requestFlash());
    expect(results).toEqual([true, true, true, false]);
    timers.advance(1000);
    expect(r.requestFlash()).toBe(true);
  });

  it('plays the jumpscare then the static transition as Promises', async () => {
    const r = make({ jumpscareHoldMs: 2000, staticTransitionMs: 1500 });
    const j = r.playJumpscare();
    expect(root.querySelector('.jumpscare').classList.contains('jumpscare--active')).toBe(true);
    expect(root.classList.contains('game-area--locked')).toBe(true);
    timers.advance(2000);
    await j;
    expect(root.querySelector('.jumpscare').classList.contains('jumpscare--active')).toBe(false);
    const s = r.playStaticTransition();
    expect(root.querySelector('.static-transition').classList.contains('static-transition--active')).toBe(true);
    timers.advance(1500);
    await s;
    expect(root.classList.contains('game-area--locked')).toBe(false);
  });

  describe('per-state visuals', () => {
    const expected = [
      [CorruptionState.CLEAN, 'clean', 'clean'],
      [CorruptionState.CALM, 'calm', 'clean'],
      [CorruptionState.GLITCH, 'glitch', 'clean'],
      [CorruptionState.DISTORTION, 'distortion', 'distortion'],
      [CorruptionState.LAST_LIFE, 'lastLife', 'lastLife'],
      [CorruptionState.GAME_OVER, 'gameOver', 'lastLife'],
    ];

    it.each(expected)('%s sets the token background, overlay opacity and character variant', (state, key, variant) => {
      const r = make();
      r.applyState(state);
      expect(r.currentState).toBe(state);
      expect(root.style.getPropertyValue('--state-background')).toBe(tokens.states[key].background);
      expect(Number(root.style.getPropertyValue('--state-overlay-opacity'))).toBe(tokens.states[key].overlayOpacity);
      expect(root.style.getPropertyValue('--character-image')).toContain(tokens.character[variant].image);
      const cls = root.querySelector('.character').classList;
      expect(cls.contains('character--distortion')).toBe(variant === 'distortion');
      expect(cls.contains('character--last-life')).toBe(variant === 'lastLife');
    });

    it('uses a red-dominant background in Distortion and a darker one in Last_Life', () => {
      const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const [r, g, b] = channels(tokens.states.distortion.background);
      expect(r).toBeGreaterThanOrEqual(1.5 * g);
      expect(r).toBeGreaterThanOrEqual(1.5 * b);
      expect(channels(tokens.states.lastLife.background)[0]).toBeLessThan(r);
      expect(tokens.states.lastLife.overlayOpacity).toBeGreaterThan(tokens.states.distortion.overlayOpacity);
    });
  });

  describe('cleanup on state change', () => {
    it('cancels pending Glitch timers and an active flash immediately', () => {
      const r = make();
      r.applyState(CorruptionState.GLITCH);
      timers.advance(4000);
      expect(root.querySelector('.red-flash').classList.contains('red-flash--active')).toBe(true);
      const before = timers.now();
      r.applyState(CorruptionState.DISTORTION);
      expect(timers.now() - before).toBeLessThanOrEqual(500);
      expect(root.querySelector('.red-flash').classList.contains('red-flash--active')).toBe(false);
      expect(root.querySelector('.character').classList.contains('character--glitch')).toBe(false);
      expect(root.classList.contains('game-area--shake')).toBe(false);
      expect(timers.pendingCount()).toBe(0);
      timers.advance(10000);
      expect(root.classList.contains('game-area--shake')).toBe(false);
    });

    it('removes the Glitch feedback layout and tense timer style when leaving their states', () => {
      const r = make();
      r.applyState(CorruptionState.GLITCH);
      r.applyState(CorruptionState.CLEAN);
      expect(root.querySelector('.feedback').classList.contains('feedback--glitch')).toBe(false);
      r.applyState(CorruptionState.LAST_LIFE);
      r.applyState(CorruptionState.CLEAN);
      expect(root.querySelector('.timer').classList.contains('timer--tense')).toBe(false);
      expect(root.querySelector('.character').className).toBe('character');
    });
  });

  describe('jumpscare and static durations', () => {
    it('holds the jumpscare for the default 1500-3000 ms range', async () => {
      for (const [rand, ms] of [[0, 1500], [0.999, 3000]]) {
        document.body.innerHTML = '<div id="root" class="game-area"></div>';
        root = document.getElementById('root');
        timers = fakeTimers();
        const r = make({ random: () => rand });
        const p = r.playJumpscare();
        const el = root.querySelector('.jumpscare');
        timers.advance(ms - 1);
        expect(el.classList.contains('jumpscare--active')).toBe(true);
        timers.advance(1);
        await p;
        expect(el.classList.contains('jumpscare--active')).toBe(false);
      }
    });

    it('shows static for the default 1000-2000 ms range and then unlocks input', async () => {
      for (const [rand, ms] of [[0, 1000], [0.999, 2000]]) {
        document.body.innerHTML = '<div id="root" class="game-area"></div>';
        root = document.getElementById('root');
        timers = fakeTimers();
        const r = make({ random: () => rand });
        timers.advance(0);
        root.classList.add('game-area--locked');
        const p = r.playStaticTransition();
        const el = root.querySelector('.static-transition');
        timers.advance(ms - 1);
        expect(el.classList.contains('static-transition--active')).toBe(true);
        expect(root.classList.contains('game-area--locked')).toBe(true);
        timers.advance(1);
        await p;
        expect(el.classList.contains('static-transition--active')).toBe(false);
        expect(root.classList.contains('game-area--locked')).toBe(false);
      }
    });

    it('stops state effects when the jumpscare starts', () => {
      const r = make();
      r.applyState(CorruptionState.LAST_LIFE);
      r.playJumpscare();
      expect(root.classList.contains('game-area--shake')).toBe(false);
    });
  });

  it('rejects an invalid state', () => {
    expect(() => make().applyState('Bogus')).toThrow(RangeError);
  });
});

// ---- Clean_Style degradation (Req 18.8, 18.9) ----

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('CorruptionRenderer degradation from the Clean_Style', () => {
  let root;
  const make = () =>
    new CorruptionRenderer(root, tokens, { random: () => 0, matchMedia: () => ({ matches: false }) });
  const prop = (name) => root.style.getPropertyValue(name);

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="root" class="game-area"><div class="character"></div><div class="timer"></div></div>';
    root = document.getElementById('root');
  });

  it('derives Distortion and Last_Life surface, text and background values from tokens', () => {
    const r = make();
    for (const [state, key] of [
      [CorruptionState.DISTORTION, 'distortion'],
      [CorruptionState.LAST_LIFE, 'lastLife'],
    ]) {
      r.applyState(state);
      const t = tokens.states[key];
      expect(prop('--state-background')).toBe(t.background);
      expect(prop('--state-overlay-opacity')).toBe(String(t.overlayOpacity));
      expect(prop('--color-panel-bg')).toBe(t.surface);
      expect(prop('--color-text')).toBe(t.text);
      expect(prop('--color-card-bg')).toBe(t.cardBg);
      expect(prop('--state-timer-color')).toBe(t.timer);
    }
    expect(root.classList.contains('game-area--last-life')).toBe(true);
    expect(root.classList.contains('game-area--distortion')).toBe(false);
  });

  it('makes Last_Life darker and more opaque than Distortion, and Distortion red-dominant', () => {
    const d = tokens.states.distortion;
    const l = tokens.states.lastLife;
    const [r, g, b] = hexToRgb(d.background);
    expect(r).toBeGreaterThanOrEqual(1.5 * g);
    expect(r).toBeGreaterThanOrEqual(1.5 * b);
    expect(d.overlayOpacity).toBeGreaterThanOrEqual(0.1);
    expect(d.overlayOpacity).toBeLessThanOrEqual(0.25);
    expect(luminance(l.background)).toBeLessThan(luminance(d.background));
    expect(l.overlayOpacity).toBeGreaterThan(d.overlayOpacity);
  });

  it.each(['distortion', 'lastLife'])('keeps text legible in %s (contrast >= 4.5)', (key) => {
    const t = tokens.states[key];
    expect(contrast(t.text, t.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.text, t.cardBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.timer, t.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps Clean_Style text legible against the Clean tokens', () => {
    expect(contrast(tokens.color.text, tokens.states.clean.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.color.text, tokens.color.panelBg)).toBeGreaterThanOrEqual(4.5);
  });

  it('removes every override when Clean is applied after Last_Life', () => {
    const r = make();
    r.applyState(CorruptionState.LAST_LIFE);
    const overridden = Object.values(STATE_OVERRIDES).flat();
    for (const p of overridden) expect(prop(p)).not.toBe('');
    r.applyState(CorruptionState.CLEAN);
    for (const p of overridden) expect(prop(p)).toBe('');
    expect(prop('--state-background')).toBe(tokens.states.clean.background);
    expect(prop('--state-overlay-opacity')).toBe('0');
    expect(prop('--character-scale')).toBe('1');
    expect(root.classList.contains('game-area--last-life')).toBe(false);
    expect(root.classList.contains('game-area--distortion')).toBe(false);
    expect(root.classList.contains('game-area--shake')).toBe(false);
    expect(root.querySelector('.timer').classList.contains('timer--tense')).toBe(false);
  });

  describe('owl jumpscare layers (Req 10.1, 10.9-10.12)', () => {
    const css = () => readFileSync(resolve(process.cwd(), 'src/styles/corruption.css'), 'utf8');
    let timers;
    const make = (extra = {}) =>
      new CorruptionRenderer(root, tokens, {
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        random: () => 0,
        matchMedia: () => ({ matches: false }),
        ...extra,
      });
    beforeEach(() => {
      timers = fakeTimers();
    });

    it('creates the aria-hidden layers back to front', () => {
      make();
      const layers = [...root.querySelector('.jumpscare').children];
      expect(layers.map((l) => l.className)).toEqual([
        'jumpscare__bg',
        'jumpscare__owl',
        'jumpscare__static',
        'jumpscare__vignette',
      ]);
      expect(layers.every((l) => l.getAttribute('aria-hidden') === 'true')).toBe(true);
    });

    it('does not duplicate layers when a second renderer attaches to the same root', () => {
      make();
      make();
      expect(root.querySelectorAll('.jumpscare > div')).toHaveLength(4);
    });

    it('styles the owl layer with the image property and the static layer with a blend mode', () => {
      expect(css()).toMatch(/\.jumpscare__owl\s*\{[^}]*background-image:\s*var\(--jumpscare-image/);
      expect(css()).toMatch(/\.jumpscare__owl\s*\{[^}]*background-size:\s*cover/);
      expect(css()).toMatch(/\.jumpscare__static\s*\{[^}]*mix-blend-mode:\s*screen/);
      expect(css()).toMatch(/var\(--color-death-screen\)/);
    });

    it('has identical death-screen color tokens in both token files', () => {
      const main = JSON.parse(readFileSync(resolve(process.cwd(), 'src/tokens/design-tokens.json'), 'utf8'));
      for (const key of ['deathScreen', 'deathScreenRed', 'deathScreenEdge']) {
        expect(main.color[key]).toBeTruthy();
        expect(main.color[key]).toBe(tokens.color[key]);
      }
    });

    it('preloads the owl image at construction with the injected loader', () => {
      const urls = [];
      make({ imageLoader: (u) => (urls.push(u), Promise.resolve()) });
      expect(urls).toEqual(['assets/characters/owl-jumpscare.png']);
      expect(root.style.getPropertyValue('--jumpscare-image')).toContain('owl-jumpscare.png');
    });

    it('falls back to none when the image fails and keeps the same durations', async () => {
      const r = make({ imageLoader: () => Promise.reject(new Error('404')), jumpscareHoldMs: 2000, staticTransitionMs: 1500 });
      const j = r.playJumpscare();
      expect(root.querySelector('.jumpscare').classList.contains('jumpscare--active')).toBe(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(root.style.getPropertyValue('--jumpscare-image')).toBe('none');
      timers.advance(1999);
      expect(root.querySelector('.jumpscare').classList.contains('jumpscare--active')).toBe(true);
      timers.advance(1);
      await j;
      const s = r.playStaticTransition();
      timers.advance(1500);
      await s;
      expect(root.classList.contains('game-area--locked')).toBe(false);
    });

    it('falls back to none when the loader throws synchronously', () => {
      make({
        imageLoader: () => {
          throw new Error('boom');
        },
      });
      expect(root.style.getPropertyValue('--jumpscare-image')).toBe('none');
    });

    it('disables the zoom and flicker animations under reduced motion', () => {
      const media = css().match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)[0];
      expect(media).toContain('.jumpscare--active .jumpscare__owl');
      expect(media).toContain('.jumpscare--active .jumpscare__static');
      expect(css()).toMatch(/\.game-area--reduced-motion \.jumpscare--active \.jumpscare__owl/);
      expect(css()).toMatch(/\.game-area--reduced-motion \.jumpscare--active \.jumpscare__static/);
    });
  });

  it('contains no hard-coded colors in corruption.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/corruption.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgba?|hsla?)\(/);
  });
});
