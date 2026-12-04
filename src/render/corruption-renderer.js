// CorruptionRenderer: applies the visual treatment for each Corruption_State.
// All colors, images and magnitudes come from the design tokens; timers, random
// and matchMedia are injectable so the behavior is testable without a browser.

import { CorruptionState } from '../state/state-machine.js';

const STATE_TOKEN_KEY = Object.freeze({
  [CorruptionState.CLEAN]: 'clean',
  [CorruptionState.CALM]: 'calm',
  [CorruptionState.GLITCH]: 'glitch',
  [CorruptionState.DISTORTION]: 'distortion',
  [CorruptionState.LAST_LIFE]: 'lastLife',
  [CorruptionState.GAME_OVER]: 'gameOver',
});

// Per-state token key -> custom properties it overrides on the game area root.
// Overrides sit on top of the Clean_Style values set on :root by applyTokens.
export const STATE_OVERRIDES = Object.freeze({
  surface: ['--color-panel-bg', '--button-outline-fill', '--button-secondary-fill'],
  text: [
    '--color-text',
    '--color-text-heading',
    '--color-text-dark',
    '--color-text-secondary',
    '--button-outline-text',
    '--button-secondary-text',
  ],
  cardBg: ['--color-card-bg', '--color-level-current-bg'],
  border: [
    '--color-panel-border',
    '--color-card-border',
    '--button-outline-border',
    '--button-secondary-border',
    '--button-secondary-ledge-color',
  ],
  timer: ['--state-timer-color'],
});

const STATE_CLASSES = Object.freeze({
  [CorruptionState.DISTORTION]: 'game-area--distortion',
  [CorruptionState.LAST_LIFE]: 'game-area--last-life',
});

const CHARACTER_CLASSES = ['character--distortion', 'character--last-life', 'character--glitch'];

export const MAX_FLASHES_PER_SECOND = 3;
export const CLEANUP_BUDGET_MS = 500;

const DEFAULTS = Object.freeze({
  shakeDurationMs: [200, 500],
  shakeIntervalMs: [3000, 6000],
  flashDurationMs: [100, 300],
  flashIntervalMs: [4000, 8000],
  jumpscareHoldMs: [1500, 3000],
  staticTransitionMs: [1000, 2000],
  distortionScale: 1.1,
  distortionSkewDeg: 8,
  lastLifeScale: 1.25,
  lastLifeSkewDeg: 15,
  jumpscareImage: 'assets/characters/owl-jumpscare.png',
});

/** Default loader: resolves when the browser has loaded the image, rejects on error. No-op without Image. */
function defaultImageLoader(url) {
  if (typeof globalThis.Image !== 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const img = new globalThis.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export class CorruptionRenderer {
  /**
   * @param {HTMLElement} rootElement game area element
   * @param {object} tokens design tokens (design-tokens.json shape)
   * @param {object} [options]
   * @param {Function} [options.setTimeout]
   * @param {Function} [options.clearTimeout]
   * @param {() => number} [options.random] returns a number in [0, 1)
   * @param {() => number} [options.now] milliseconds clock
   * @param {(query: string) => {matches: boolean}} [options.matchMedia]
   * @param {number} [options.jumpscareHoldMs] fixed hold, default random 1500-3000
   * @param {number} [options.staticTransitionMs] fixed duration, default random 1000-2000
   * @param {(url: string) => Promise<unknown>} [options.imageLoader] preloads the owl image; a rejection
   *        sets --jumpscare-image to none (Death_Screen with static only)
   */
  constructor(rootElement, tokens, options = {}) {
    if (!rootElement) throw new TypeError('rootElement is required');
    this.root = rootElement;
    this.tokens = tokens || {};
    this.options = { ...DEFAULTS, ...options };
    this._setTimeout = options.setTimeout || ((fn, ms) => globalThis.setTimeout(fn, ms));
    this._clearTimeout = options.clearTimeout || ((id) => globalThis.clearTimeout(id));
    this._random = options.random || Math.random;
    this._now = options.now || (() => Date.now());
    this._matchMedia =
      options.matchMedia ||
      ((q) =>
        typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(q) : { matches: false });

    this._timers = new Set();
    this._flashTimes = [];
    this._state = null;
    this._sequenceTimers = new Set();

    const doc = this.root.ownerDocument;
    this.overlay = this._ensure(doc, 'static-overlay');
    this.flash = this._ensure(doc, 'red-flash');
    this.jumpscare = this._ensure(doc, 'jumpscare');
    this.staticTransition = this._ensure(doc, 'static-transition');
    this._ensureJumpscareLayers(doc);
    this._applyTokenProperties();
    this._preloadJumpscareImage();
  }

  get currentState() {
    return this._state;
  }

  get reducedMotion() {
    const mq = this._matchMedia('(prefers-reduced-motion: reduce)');
    return Boolean(mq && mq.matches);
  }

  /** Applies the full visual treatment for the state; cancels the previous state's effects first. */
  applyState(corruptionState) {
    const key = STATE_TOKEN_KEY[corruptionState];
    if (!key) throw new RangeError(`Invalid Corruption_State: ${corruptionState}`);

    this._cleanup();
    this._state = corruptionState;

    const stateTokens = (this.tokens.states && this.tokens.states[key]) || {};
    const style = this.root.style;
    if (stateTokens.background !== undefined) style.setProperty('--state-background', stateTokens.background);
    style.setProperty('--state-overlay-opacity', String(stateTokens.overlayOpacity ?? 0));
    this._applyOverrides(stateTokens);
    for (const cls of Object.values(STATE_CLASSES)) this.root.classList.remove(cls);
    if (STATE_CLASSES[corruptionState]) this.root.classList.add(STATE_CLASSES[corruptionState]);
    this._applyCharacter(stateTokens.character || 'clean', corruptionState);

    const tense = corruptionState === CorruptionState.DISTORTION || corruptionState === CorruptionState.LAST_LIFE;
    this.root.querySelectorAll('.timer').forEach((el) => el.classList.toggle('timer--tense', tense));

    const reduced = this.reducedMotion;
    this.root.classList.toggle('game-area--reduced-motion', reduced);

    if (corruptionState === CorruptionState.GLITCH) {
      this.refreshLayout();
      if (!reduced) {
        this._scheduleRepeating(this.options.shakeIntervalMs, () => this._shake());
        this._scheduleRepeating(this.options.flashIntervalMs, () => this._flashRed());
      }
    } else if (corruptionState === CorruptionState.LAST_LIFE) {
      if (!reduced) this.root.classList.add('game-area--shake');
    }
    if (corruptionState !== CorruptionState.GLITCH) this.refreshLayout();
  }

  /** Re-applies the glitch layout class to feedback elements (call after new feedback is rendered). */
  refreshLayout() {
    const on = this._state === CorruptionState.GLITCH;
    this.root.querySelectorAll('.feedback').forEach((el) => el.classList.toggle('feedback--glitch', on));
  }

  /** Shows the owl jumpscare image over the full game area. Resolves after the hold time. */
  playJumpscare() {
    this._cleanup();
    this.root.classList.add('game-area--locked');
    this.jumpscare.classList.add('jumpscare--active');
    return this._wait(this._pick(this.options.jumpscareHoldMs)).then(() => {
      this.jumpscare.classList.remove('jumpscare--active');
    });
  }

  /** Shows FNAF-style static. Resolves after 1-2 s and unlocks input. */
  playStaticTransition() {
    this.staticTransition.classList.add('static-transition--active');
    return this._wait(this._pick(this.options.staticTransitionMs)).then(() => {
      this.staticTransition.classList.remove('static-transition--active');
      this.root.classList.remove('game-area--locked');
    });
  }

  /** Cancels all pending effects. */
  destroy() {
    this._cleanup();
    for (const id of this._sequenceTimers) this._clearTimeout(id);
    this._sequenceTimers.clear();
  }

  // ---- internals ----

  _ensure(doc, cls) {
    let el = this.root.querySelector(`:scope > .${cls}`);
    if (!el) {
      el = doc.createElement('div');
      el.className = cls;
      el.setAttribute('aria-hidden', 'true');
      this.root.appendChild(el);
    }
    return el;
  }

  /** Creates the Jumpscare layers, back to front: Death_Screen, owl, static, vignette. */
  _ensureJumpscareLayers(doc) {
    for (const name of ['bg', 'owl', 'static', 'vignette']) {
      const cls = `jumpscare__${name}`;
      if (this.jumpscare.querySelector(`:scope > .${cls}`)) continue;
      const el = doc.createElement('div');
      el.className = cls;
      el.setAttribute('aria-hidden', 'true');
      this.jumpscare.appendChild(el);
    }
  }

  /** Preloads the owl image without blocking the Jumpscare; on failure the image is dropped. */
  _preloadJumpscareImage() {
    const loader = this.options.imageLoader || defaultImageLoader;
    const fail = () => this.root.style.setProperty('--jumpscare-image', 'none');
    try {
      Promise.resolve(loader(this.options.jumpscareImage)).catch(fail);
    } catch {
      fail();
    }
  }

  _applyTokenProperties() {
    this.root.style.setProperty('--jumpscare-image', `url("${this.options.jumpscareImage}")`);
  }

  /** Removes every previous color override, then sets the ones the state's tokens define. */
  _applyOverrides(stateTokens) {
    const style = this.root.style;
    for (const props of Object.values(STATE_OVERRIDES)) {
      for (const prop of props) style.removeProperty(prop);
    }
    for (const [key, props] of Object.entries(STATE_OVERRIDES)) {
      if (stateTokens[key] === undefined) continue;
      for (const prop of props) style.setProperty(prop, stateTokens[key]);
    }
  }

  _applyCharacter(variantKey, corruptionState) {
    const variant = (this.tokens.character && this.tokens.character[variantKey]) || {};
    const style = this.root.style;
    if (variant.image) style.setProperty('--character-image', `url("${variant.image}")`);
    style.setProperty('--character-filter', variant.filter || 'none');
    if (variant.color) style.setProperty('--character-color', variant.color);

    let scale = 1;
    let skew = 0;
    if (variantKey === 'distortion') {
      scale = this.options.distortionScale;
      skew = this.options.distortionSkewDeg;
    } else if (variantKey === 'lastLife') {
      scale = this.options.lastLifeScale;
      skew = this.options.lastLifeSkewDeg;
    }
    style.setProperty('--character-scale', String(scale));
    style.setProperty('--character-skew', `${skew}deg`);

    this.root.querySelectorAll('.character').forEach((el) => {
      el.classList.remove(...CHARACTER_CLASSES);
      if (variantKey === 'distortion') el.classList.add('character--distortion');
      else if (variantKey === 'lastLife') el.classList.add('character--last-life');
    });
    this._corruptionStateForCharacter = corruptionState;
  }

  _characters() {
    return this.root.querySelectorAll('.character');
  }

  _pick(value) {
    return Array.isArray(value) ? this._range(value) : value;
  }

  _range([min, max]) {
    return Math.round(min + this._random() * (max - min));
  }

  _track(fn, ms) {
    const id = this._setTimeout(() => {
      this._timers.delete(id);
      fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _wait(ms) {
    return new Promise((resolve) => {
      const id = this._setTimeout(() => {
        this._sequenceTimers.delete(id);
        resolve();
      }, ms);
      this._sequenceTimers.add(id);
    });
  }

  _scheduleRepeating(rangeMs, action) {
    const stateAtSchedule = this._state;
    const loop = () => {
      this._track(() => {
        if (this._state !== stateAtSchedule) return;
        action();
        loop();
      }, this._range(rangeMs));
    };
    loop();
  }

  _shake() {
    const els = [...this._characters(), this.root];
    const cls = (el) => (el === this.root ? 'game-area--shake' : 'character--glitch');
    els.forEach((el) => el.classList.add(cls(el)));
    this._track(() => els.forEach((el) => el.classList.remove(cls(el))), this._range(this.options.shakeDurationMs));
  }

  _flashRed() {
    const t = this._now();
    this._flashTimes = this._flashTimes.filter((x) => t - x < 1000);
    if (this._flashTimes.length >= MAX_FLASHES_PER_SECOND) return false;
    this._flashTimes.push(t);
    this.flash.classList.add('red-flash--active');
    this._track(() => this.flash.classList.remove('red-flash--active'), this._range(this.options.flashDurationMs));
    return true;
  }

  /** Requests a red flash, honoring the 3-per-second cap and reduced motion. Returns true if rendered. */
  requestFlash() {
    if (this.reducedMotion) return false;
    return this._flashRed();
  }

  _cleanup() {
    for (const id of this._timers) this._clearTimeout(id);
    this._timers.clear();
    this.root.classList.remove('game-area--shake');
    this.flash.classList.remove('red-flash--active');
    this._characters().forEach((el) => el.classList.remove('character--glitch'));
  }
}
